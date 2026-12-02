import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { AgentRunnerService } from './agent-runner.service.js';
import { EmailService } from '../email/email.service.js';
import { SchemaClassifierService, visibleFaqs } from './schema-classifier.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { SiteUrlInventoryService } from '../sites/site-url-inventory.service.js';
import { LinkValidatorService } from './link-validator.service.js';
import { QaGateService } from './qa-gate.service.js';
import { stripHeroPlaceholder, isHeroPlaceholder } from './hero-placeholder.js';
import {
  AGENT_01_KEYWORD,
  AGENT_02_OUTLINE,
  AGENT_03_WRITER,
  AGENT_04_EDITOR,
  AGENT_05_VISUALS,
  checkGeoGate,
  extractFAQs,
  parseFrontmatter,
  turkishSlug,
  resolveContentType,
  withContentTemplate,
} from '@luviai/shared';
import type { AgentContext, ContentTypeDecision, ExtractedFaq, GeoGateOptions, GeoGateResult } from '@luviai/shared';
import { findRankerTopicHint, readStoredContentPlan, type RankerTopicHint } from './content-plan.js';
import { readSiteAuthor, type SiteAuthor } from '../audit/author-profile.service.js';
import { safeParseJson } from '../common/safe-json.js';
// Tek kaynak: canonical (publisher.service.ts) ile JSON-LD (burası) aynı URL'i üretsin.
import { resolveArticleUrl as buildArticleUrl } from './article-url.util.js';
// Yayindaki yazinin kamusal adresi: site haritasi ve llms-full'un ILAN ettigi adresle AYNI kural
import { advertisedArticleEntry, loadArticleTargets, parseSiteUrl } from '../audit/ai-sitemap.service.js';
// Yayindaki yazinin yeniden yazimi: adres, ilk yayin tarihi, canli metnin goruntusu
import {
  EXISTING_ARTICLE_SELECT, agentOutputsWithLiveSnapshot, agentOutputsWithRejectedRewrite, isLiveArticle,
  keepLiveFrontmatter, sectionPathOf, type ExistingArticleRow, type RejectedRewrite,
} from './live-rewrite.js';
import { liveEntries } from './republish-policy.js';
import { AI_BUDGET_EXHAUSTED_CODE, QuotaService } from '../billing/quota.service.js';
// Butce doluyken baslamayan uretimin makale hakki: var olan iade kurallariyla (tek islem, tek iade)
import { failGenerationWithRefund, refundJobAllowanceCharge } from './allowance-refund.js';
import { hasAllowanceCharge } from './article-scheduler.service.js';
import { firstHandPromptNote, readFirstHand } from './first-hand.js';

export interface PipelineResult {
  articleId: string;
  slug: string;
  title: string;
  bodyMd: string;
  editorScore: number | null;
  editorVerdict: 'PASS' | 'REVIZE' | 'FAIL';
  totalCostUsd: number;
  durationMs: number;
  agentOutputs: Record<string, any>;
  /**
   * Ek alan: otomatik yeniden yazimda (icerik pivotu) editor PASS vermedi ya
   * da AI kapali (sahte metin); yayindaki kaydin metni ve durumu DEGISMEDI.
   */
  liveKept?: boolean;
  /** Ek alan: reddedilen taslagin ozeti (kayitta agentOutputs.rejectedRewrite) */
  rejectedRewrite?: RejectedRewrite;
  /**
   * Ek alanlar: hat HIC BASLAMADI (ajan cagrisi yok) — sahibin aylik AI butcesi dolu
   * (settleBudgetBlocked). Worker bu sonucu is sonucu olarak yazar; is COMPLETED biter,
   * BullMQ yeniden denemez. editorVerdict 'REVIZE' doner ki cagiran yayinlamaya kalkmasin.
   */
  skipped?: true;
  reason?: typeof AI_BUDGET_EXHAUSTED_CODE;
  /** Musteriye gosterilebilir neden (QuotaService butce metni) */
  message?: string;
  /** Hat baslamadiktan sonra yazinin durumu (SCHEDULED: takvime dondu, FAILED, ya da degismedi) */
  articleStatus?: string | null;
}

/**
 * Var olan kaydi ezen yazimda sifirlanan alanlar:
 *  - qaStatus / qaReport / qaCheckedAt: onceki metnin QA sonucu yeni metne
 *    tasinmasin. Kalirsa yayinci "QA zaten kosulmus" deyip yeni metni (async
 *    QA bitmeden onaylanirsa) eski metnin PASS'iyle yayinlardi. Takili sayfa
 *    duzenlemesiyle ayni kural (stuck-page-recovery: bodyMd degisince sifirlanir).
 *  - bodyHtml: panel onizlemesi once bodyHtml'i gosterir; yayindaki yazida bu
 *    ESKI metnin yayin parcasi. Onay bekleyen yeniden yazim panelde eski metinle
 *    gorunuyordu. Bos kalinca panel yeni bodyMd'den uretir; yayinci yayinda yazar.
 */
const OVERWRITE_RESETS = {
  qaStatus: null,
  qaReport: Prisma.DbNull,
  qaCheckedAt: null,
  bodyHtml: null,
} as const;

/**
 * Yayindaki yazinin ilan edilecek adresi yokken JSON-LD uretimine verilen yer tutucu:
 * schema-classifier buildJsonLd her semada bir adres bekler. Yer tutucu ve onu tasiyan alanlar
 * kayda yazilmadan once silinir (omitJsonLdArticleUrl); gercek bir adresle karismaz.
 */
export const NO_PUBLIC_ARTICLE_URL = 'urn:ranksup:ilan-edilen-adres-yok';

/**
 * JSON-LD'den yer tutucu adresi tasiyan alanlari siler (saf; girdi degismez): degeri yer tutucu
 * olan her alan (Article url, Speakable / Course / Product url, VideoObject contentUrl, son
 * kirintinin item'i...) ve '@id'si yer tutucu olan nesne (mainEntityOfPage). Google kirinti
 * listesinin SON ogesinde item'i zorunlu tutmaz (sayfanin kendi adresi kullanilir); sema
 * adresi olmadan da bulundugu sayfayi anlatir.
 */
export function omitJsonLdArticleUrl<T>(node: T, placeholder: string = NO_PUBLIC_ARTICLE_URL): T {
  if (Array.isArray(node)) return node.map((n) => omitJsonLdArticleUrl(n, placeholder)) as T;
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (value === placeholder) continue;
    if (value && typeof value === 'object' && !Array.isArray(value) && (value as Record<string, unknown>)['@id'] === placeholder) continue;
    out[key] = omitJsonLdArticleUrl(value, placeholder);
  }
  return out as T;
}

/**
 * 5 ajanli uretim hatti orkestratoru (yayin bir ajan degil).
 * LuviHost'taki generate-article.js'in NestJS service versiyonu.
 *
 * Akış:
 *   01-keyword → 02-outline → 03-writer → 04-editor (PASS kapısı, max 1 revize)
 *   → 05-visuals (skip varsa atlanır)
 *   → DB'ye Article kaydı
 */
@Injectable()
export class PipelineService {
  private readonly log = new Logger(PipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: AgentRunnerService,
    private readonly email: EmailService,
    private readonly schemaClassifier: SchemaClassifierService,
    private readonly settings: SettingsService,
    private readonly urlInventory: SiteUrlInventoryService,
    private readonly linkValidator: LinkValidatorService,
    private readonly qaGate: QaGateService,
    private readonly quota: QuotaService,
  ) {}

  /**
   * Mock pipeline — AI_GLOBAL_DISABLED=1 iken gerçek API yerine simulasyon çalışır.
   * Article DB'de doldurulup status READY_TO_PUBLISH yapılır. UI akışını test etmek için.
   */
  private async runMockPipeline(opts: {
    siteId: string;
    topic: string;
    articleId?: string;
    automatedRewrite?: boolean;
  }): Promise<PipelineResult> {
    this.log.warn(`[${opts.siteId}] MOCK pipeline (AI_GLOBAL_DISABLED=1) — topic: "${opts.topic}"`);

    // Yeniden yazilan kayit yayindaysa gercek hattaki kurallar burada da gecerli
    // (adres, ilk yayin tarihi, canli metnin goruntusu)
    const existing = opts.articleId ? await this.readExistingRow(opts.articleId) : null;
    const liveRewrite = !!existing && isLiveArticle(existing);
    if (liveRewrite && opts.automatedRewrite === true) {
      // Otomatik yeniden yazim (icerik pivotu) AI kapaliyken yayindaki yazinin
      // metnini sahte "MOCK ARTICLE" metniyle EZMEZ: AI_GLOBAL_DISABLED kesinti /
      // maliyet durdurma anahtari da olabilir; haftalik pivot o hafta canli
      // yazilari sahte metne cevirip onaya dusururdu.
      this.log.warn(`[${opts.siteId}] MOCK: otomatik yeniden yazım yayındaki yazıya uygulanmadı (article=${opts.articleId})`);
      return {
        articleId: opts.articleId!,
        slug: existing!.slug,
        title: existing!.title ?? opts.topic,
        bodyMd: existing!.bodyMd ?? '',
        editorScore: null,
        editorVerdict: 'REVIZE',
        totalCostUsd: 0,
        durationMs: 0,
        agentOutputs: { mock: true },
        liveKept: true,
        mock: true,
      } as PipelineResult;
    }

    // Realistik UX için kısa bir bekleme (kullanıcı "üretiliyor" UI'ında pipeline akışını görür)
    // Yayindaki yazi uretim boyunca yayindan dusmez (gercek hat da durumunu
    // degistirmez): GENERATING / EDITING yalniz yer tutucu ve takvim kaydinda.
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    if (opts.articleId && !liveRewrite) {
      await this.prisma.article.update({ where: { id: opts.articleId }, data: { status: 'GENERATING' as any } });
    }
    await sleep(8000);
    if (opts.articleId && !liveRewrite) {
      await this.prisma.article.update({ where: { id: opts.articleId }, data: { status: 'EDITING' as any } });
    }
    await sleep(6000);

    const slug = liveRewrite
      ? existing!.slug
      : opts.topic
        .toLowerCase()
        .replace(/[^a-z0-9çğıöşü]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
    const nowIso = new Date().toISOString();

    const bodyMd = [
      `# ${opts.topic}`,
      '',
      `> **MOCK ARTICLE — AI_GLOBAL_DISABLED=1 iken üretilen dummy içerik.** Gerçek pipeline çalıştırmak için admin panelden flag'i kapat.`,
      '',
      '## Giriş',
      '',
      `Bu makale "${opts.topic}" konusunda dummy bir test içeriğidir. Gerçek üretim için Anthropic, OpenAI ve Gemini API kredilerinizin aktif olması gerekir. Şu an admin panelde \`AI_GLOBAL_DISABLED=1\` ayarı aktif olduğu için gerçek AI çağrıları yapılmadı.`,
      '',
      'Aşağıdaki içerik tamamen şablon — UI akışını ve yayın hedefine yükleme mantığını test etmek için kullanılır.',
      '',
      '## Hızlı Cevap',
      '',
      `${opts.topic} hakkında kısa özet: bu konu hakkında detaylı bilgi gerçek pipeline çalıştırıldığında 1800-2500 kelimelik kapsamlı bir rehberle sağlanır. Şu an gördüğünüz mock veri sadece test amaçlıdır.`,
      '',
      '## Ne, Neden, Nasıl?',
      '',
      `### Ne?\n\nMock pipeline, gerçek AI çağrılarını atlatıp şablon içerik üreten bir test moduydur. Bu modda Anthropic Claude, OpenAI veya Google Gemini API'lerine hiç istek gitmez.\n\n### Neden?\n\nGeliştirme/test aşamasında UI akışını, schema markup'ı, sosyal medya entegrasyonunu ve yayın hedefini gerçek para harcamadan test edebilmek için.\n\n### Nasıl?\n\nAdmin panelden \`AI_GLOBAL_DISABLED\` toggle'ını **AÇIK** yaparsın → tüm paid AI servisleri otomatik mock moda düşer.`,
      '',
      '## Sıkça Sorulan Sorular',
      '',
      `### Mock makale yayınlanır mı?\n\nEvet, gerçek pipeline'la aynı yolları izler — yayın hedefine yüklenir, sosyal medya draft'ı oluşturulur, schema markup eklenir.\n\n### Gerçek içerik nasıl üretirim?\n\nAdmin panel → \`AI_GLOBAL_DISABLED\` toggle'ını **KAPALI** yap. Sonraki "Şimdi üret" çağrısı gerçek pipeline'ı tetikler.\n\n### Mock makaleler kalıcı mı?\n\nDB'de durur, kullanıcı isterse silebilir. Gerçek üretime geçtiğinde topluca silmek için admin panel batch tools eklenebilir.`,
      '',
      '## Sonuç',
      '',
      `Bu mock makale şu konuyu işliyor: **${opts.topic}**. Gerçek üretim için yukarıdaki talimatları takip et. Test amaçlı oluşturuldu, yayın için uygun değil.`,
    ].join('\n');

    const wordCount = bodyMd.split(/\s+/).filter(Boolean).length;
    const faqs = [
      { q: 'Mock makale yayınlanır mı?', a: 'Evet, pipeline yollarını izler.' },
      { q: 'Gerçek içerik nasıl üretirim?', a: 'AI_GLOBAL_DISABLED toggle\'ını KAPALI yap.' },
      { q: 'Mock makaleler kalıcı mı?', a: 'DB\'de durur, manuel silinebilir.' },
    ];
    const heroPrompt = `Mock hero image for "${opts.topic}"`;

    // Yayindaki yazi: datePublished ilk yayin tarihi, dateModified bugun (schema.org
    // datePublished "Date of first publication", dateModified "most recently modified")
    const datePublished = liveRewrite && existing!.publishedAt instanceof Date ? existing!.publishedAt.toISOString() : nowIso;
    const mockOutputs: Record<string, unknown> = { mock: true, generatedAt: nowIso, heroPrompt };
    const baseData: any = {
      slug,
      title: opts.topic,
      metaTitle: `${opts.topic} — Mock Test`,
      metaDescription: `${opts.topic} hakkında dummy test makalesi. AI_GLOBAL_DISABLED aktif.`,
      bodyMd,
      bodyHtml: `<article><h1>${opts.topic}</h1>${bodyMd.split('\n').filter(Boolean).map((p) => p.startsWith('#') ? '' : `<p>${p}</p>`).join('')}</article>`,
      wordCount,
      faqs,
      schemaMarkup: [
        { '@context': 'https://schema.org', '@type': 'Article', headline: opts.topic, datePublished, dateModified: nowIso },
      ],
      agentOutputs: liveRewrite ? agentOutputsWithLiveSnapshot(mockOutputs, existing!, nowIso) : mockOutputs,
      status: 'READY_TO_PUBLISH' as any,
    };

    let articleId: string;
    if (opts.articleId) {
      // QA sonucu eski metinden tasinmaz; govde parcasi (bodyHtml) sahte metnin kendisi
      const updated = await this.prisma.article.update({ where: { id: opts.articleId }, data: { ...OVERWRITE_RESETS, ...baseData } });
      articleId = updated.id;
    } else {
      const created = await this.prisma.article.create({
        data: { ...baseData, siteId: opts.siteId, topic: opts.topic, language: 'tr' },
      });
      articleId = created.id;
    }

    return {
      articleId,
      slug,
      title: opts.topic,
      bodyMd,
      bodyHtml: baseData.bodyHtml,
      faqs,
      heroPrompt,
      schemaMarkup: baseData.schemaMarkup,
      durationMs: Date.now() - 14000, // sleeps included
      totalCostUsd: 0,
      editorVerdict: 'PASS', // mock olsa da autoPublish path'i tetiklensin
      mock: true,
    } as any;
  }

  async runPipeline(opts: {
    siteId: string;
    topic: string;
    skipImages?: boolean;
    maxRevize?: number;
    articleId?: string;
    /** QA kapisini bekle (otomatik yayin oncesi — bkz. pipeline sonu) */
    awaitQa?: boolean;
    /**
     * PASS'te "makale hazir, onayini bekliyor" e-postasi gonderilsin mi
     * (varsayilan: evet). E-posta "Henuz yayinda degil — inceleyip yayina alman
     * gerekiyor" der; worker yaziyi uretimin hemen ardindan YAYINLAYACAKSA
     * (Tam otomatik) false verir, yoksa musteriye yayindaki yazi icin yanlis
     * bilgi gider. Yayin sonunda olmazsa worker notifyArticleReady'yi kendisi cagirir.
     */
    notifyReady?: boolean;
    /**
     * OTOMATIK yeniden yazim (yalniz icerik pivotu koyar; is verisindeki
     * automatedRewrite). Yayindaki yazida editor PASS vermezse kayit EZILMEZ:
     * metin ve durum (PUBLISHED) aynen kalir, taslagin ozeti
     * agentOutputs.rejectedRewrite'a yazilir. Kullanicinin baslattigi
     * guncelleme (kapali dongu "guncelle") bu bayragi koymaz; bugunku gibi
     * REVIZE_NEEDED ile kaydi ezer.
     */
    automatedRewrite?: boolean;
  }): Promise<PipelineResult> {
    // AI_GLOBAL_DISABLED=1 → mock pipeline (dummy article üret, gerçek API çağrısı yapma)
    if (await this.settings.getBoolean('AI_GLOBAL_DISABLED')) {
      return this.runMockPipeline({ siteId: opts.siteId, topic: opts.topic, articleId: opts.articleId, automatedRewrite: opts.automatedRewrite });
    }

    const t0 = Date.now();

    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: opts.siteId },
      include: { brain: true },
    });

    // Aylik AI butcesi (11.11.2026): SITE SAHIBININ butcesi doluysa hat baslamaz, hicbir
    // ajan cagrilmaz. Uretimin her yolu buradan gecer (kullanici, takvim, otomatik yeniden
    // yazim); kullanicinin baslattigi yollar ayrica istek aninda 403 alir
    // (QuotaService.consumeArticleAllowance). Sayac okunamazsa uretim engellenmez (aiBudgetBlock).
    const budgetMessage = await this.quota.aiBudgetBlock(site.userId);
    if (budgetMessage) {
      // Yer tutucusuz cagri = senkron run-now (HTTP): 403; cagiran hakki geri verir
      if (!opts.articleId) {
        throw new ForbiddenException({ statusCode: 403, message: budgetMessage, code: AI_BUDGET_EXHAUSTED_CODE });
      }
      return this.settleBudgetBlocked({ siteId: opts.siteId, topic: opts.topic, articleId: opts.articleId }, budgetMessage, t0);
    }

    if (!site.brain) {
      throw new Error(`Site ${opts.siteId}: brain henüz oluşturulmamış. Önce BRAIN_GENERATE çalıştırın.`);
    }

    // Gerçek sayfa envanteri — iç link beyaz listesi. Ajanlar bunun dışında
    // URL üretemez; envanter boşsa iç link tamamen yasaklanır.
    const sitePages = await this.urlInventory.getInventory(opts.siteId).catch((err) => {
      this.log.warn(`[${opts.siteId}] URL envanteri alınamadı: ${err.message}`);
      return [] as Awaited<ReturnType<SiteUrlInventoryService['getInventory']>>;
    });
    this.log.log(`[${opts.siteId}] İç link beyaz listesi: ${sitePages.length} sayfa`);

    const brainContext: AgentContext = {
      brain: {
        brandVoice: site.brain.brandVoice as any,
        personas: site.brain.personas as any,
        competitors: site.brain.competitors as any,
        seoStrategy: site.brain.seoStrategy as any,
        glossary: site.brain.glossary as any,
      },
      siteUrl: site.url,
      siteName: site.name,
      // 'web' LuviHost kalıntısı bir varsayılandı: niş boş kalınca finans sitesine
      // "web" nişi enjekte ediyordu. Nötr bir değer, yanlış nişten iyidir.
      niche: (site.niche ?? '').trim() || 'genel',
      language: (site.language as any) ?? 'tr',
      whmcsCart: undefined,
      today: new Date().toISOString().slice(0, 10),
      sitePages: sitePages.map((p) => ({ url: p.url, title: p.title })),
    };

    const dateNote = `\n\n[ZORUNLU: Bugünün tarihi ${brainContext.today}. Frontmatter'da date_published bu olacak. Geçmiş yıl YASAK. Kod-fence sarmalama yok.]`;

    // İçerik tipi (açık seçim > sıralayıcı > başlık sınıflandırıcı > rehber) ve
    // sitenin GERÇEK yazarı. İkisi de yoksa ('guide' + yazar yok) ajan girdileri
    // ve kapı bugünküyle birebir aynıdır.
    const contentPlan = await this.resolveContentPlan(opts.siteId, opts.topic, opts.articleId);
    // Sahibin ozgun bilgisi (Uret penceresinde verildiyse) — taslak ve yazar ajanina (first-hand.ts)
    const firstHand = await this.readFirstHandNotes(opts.articleId);
    const firstHandNote = firstHandPromptNote(firstHand);
    const siteAuthor = await readSiteAuthor(this.prisma, opts.siteId);
    const contentType = contentPlan.type;
    const authorNote = siteAuthor ? PipelineService.authorNote(siteAuthor) : '';
    const gateOpts: GeoGateOptions = {
      // Kaynak, engelleyici kuralin (TEMPLATE_STRUCTURE, urun tipinde yeni fiyat kalibi)
      // devreye girip girmeyecegini belirler: yalniz acik secim / siralayici
      ...(contentType !== 'guide' ? { contentType, contentTypeSource: contentPlan.source } : {}),
      ...(siteAuthor ? { authorName: siteAuthor.name } : {}),
    };
    this.log.log(`[${opts.siteId}] İçerik tipi: ${contentType} (${contentPlan.source})${siteAuthor ? `, yazar: ${siteAuthor.name}` : ''}`);

    const agentOutputs: Record<string, any> = { contentPlan, ...(firstHand ? { firstHand: { notes: firstHand } } : {}) };
    let totalCost = 0;
    // Her ajan cagrisi SITE SAHIBININ kimligiyle: maliyet sahibin aylik AI butce sayacina
    // ve site basina harcama dokumune islenir (LLMProviderService.recordUsage). Sahip,
    // istegi yapan degil: yoneticinin musteri sitesinde baslattigi uretim musterinin
    // butcesinden duser. Eskiden kimlik verilmiyordu; makale harcamasi butceye hic ugramiyor,
    // defter satirlari da sitesiz yaziliyordu.
    const usageOwner = { siteId: opts.siteId, userId: site.userId, conversationId: opts.articleId };

    // 01 — Anahtar Kelime
    this.log.log(`[${opts.siteId}] [1/6] Anahtar kelime: "${opts.topic}"`);
    const keyword = await this.runner.run({
      agentName: '01-keyword',
      agentSystemSuffix: AGENT_01_KEYWORD.systemSuffix,
      brainContext,
      ...usageOwner,
      input: `Konu: ${opts.topic}`,
    });
    agentOutputs.keyword = { output: keyword.output, usage: keyword.usage };
    totalCost += keyword.costUsd;

    // 02 — Taslak
    this.log.log(`[${opts.siteId}] [2/6] Taslak`);
    const outline = await this.runner.run({
      agentName: '02-outline',
      agentSystemSuffix: AGENT_02_OUTLINE.systemSuffix,
      brainContext,
      ...usageOwner,
      input: withContentTemplate(keyword.output + firstHandNote, contentType, 'outline'),
    });
    agentOutputs.outline = { output: outline.output, usage: outline.usage };
    totalCost += outline.costUsd;

    // 03 — Yazar
    this.log.log(`[${opts.siteId}] [3/6] Yazar`);
    const writer = await this.runner.run({
      agentName: '03-writer',
      agentSystemSuffix: AGENT_03_WRITER.systemSuffix,
      brainContext,
      ...usageOwner,
      input: withContentTemplate(outline.output + dateNote + authorNote + firstHandNote, contentType, 'writer'),
    });
    agentOutputs.writer = { output: writer.output, usage: writer.usage };
    totalCost += writer.costUsd;

    // 04 — Editör + deterministik GEO kapısı
    //
    // Prompt'lardaki GEO kuralları doğruydu ama hiç ölçülmüyordu; editör
    // tamamen biçimsel bir LLM yargısıydı. Artık her turda metin regex ile
    // ölçülüyor (görünür son güncelleme, kaynaksız sayı, açılış cevabı; tablo
    // yalnız karşılaştırma/fiyat tiplerinde engel, soru H2 oranı öneri) ve
    // kapı geçilmeden PASS kabul edilmiyor.
    let currentDraft = writer.output;
    // Başlangıç değeri FAIL değil REVIZE: hiç değerlendirme yapılmamış bir
    // taslağa "baştan yaz" hükmü vermek için elimizde kanıt yok.
    let editorVerdict: 'PASS' | 'REVIZE' | 'FAIL' = 'REVIZE';
    let editorScore: number | null = null;
    // Son editor turunun engelleyici bulgulari (reddedilen otomatik yeniden yazimin ozetine girer)
    let lastBlockingIssues: string[] = [];
    // 1 → 2: deterministik kapı bulgularının kapatılabilmesi için ek bir tur.
    const maxRevize = opts.maxRevize ?? 2;
    const MAX_PARSE_RETRIES = 1;
    let parseRetries = 0;

    let geoGate: GeoGateResult = checkGeoGate(this.cleanCodeFences(currentDraft), gateOpts);
    this.log.log(
      `[${opts.siteId}] GEO kapısı (yazar çıktısı): ${geoGate.pass ? 'GEÇTİ' : 'KALDI'} — ` +
        `soru H2 %${Math.round(geoGate.stats.questionRatio * 100)}, tablo ${geoGate.stats.tables}, ` +
        `kısa cevap ${geoGate.stats.shortAnswerCovered}/${geoGate.stats.contentH2}, ` +
        `kaynaksız sayı ${geoGate.stats.unsourcedNumericClaims}` +
        (contentType !== 'guide' ? `, şablon eksiği ${geoGate.stats.templateMissing.length}` : ''),
    );

    for (let attempt = 0; attempt <= maxRevize; attempt++) {
      this.log.log(`[${opts.siteId}] [4/6] Editör${attempt > 0 ? ` (revize ${attempt})` : ''}`);
      const editor = await this.runner.run({
        agentName: '04-editor',
        agentSystemSuffix: AGENT_04_EDITOR.systemSuffix,
        brainContext,
        ...usageOwner,
        // Kapı bulguları editöre madde madde gider — "kaliteyi artır" gibi
        // muğlak bir istek değil, kapatılacak somut liste.
        // Tip şablonu kontrolü ve yazar notu yalnız rehber dışı tipte / yazar kayıtlıysa eklenir.
        input: withContentTemplate(currentDraft + dateNote + authorNote + firstHandNote + (geoGate.pass ? '' : geoGate.feedback), contentType, 'editor'),
      });
      agentOutputs[`editor_attempt_${attempt}`] = { output: editor.output, usage: editor.usage };
      totalCost += editor.costUsd;

      const verdict = this.extractEditorVerdict(editor.output);

      // Ayrıştırılamayan çıktı bir kalite hükmü DEĞİL. Eskiden sessizce 'FAIL'
      // dönüyordu; artık ayrı bir durum ve editör bir kez daha denenir.
      if (verdict.verdict === 'PARSE_ERROR') {
        agentOutputs[`editor_attempt_${attempt}`].parseError = verdict.parseError;
        this.log.warn(`[${opts.siteId}]   → PARSE_ERROR: ${verdict.parseError}`);
        if (parseRetries < MAX_PARSE_RETRIES) {
          // Kanıtı kaybetme: bozuk çıktıyı ayrı anahtara taşı, turu tekrarla.
          agentOutputs[`editor_attempt_${attempt}_parse_error_${parseRetries}`] =
            agentOutputs[`editor_attempt_${attempt}`];
          delete agentOutputs[`editor_attempt_${attempt}`];
          parseRetries++;
          attempt--; // revizyon bütçesini yeme, aynı turu tekrarla
          continue;
        }
        editorVerdict = 'REVIZE';
        editorScore = null;
        break;
      }

      editorScore = verdict.score;
      lastBlockingIssues = verdict.blockingIssues;
      if (verdict.article && verdict.article.length > 1000 && !this.hasPlaceholder(verdict.article)) {
        currentDraft = verdict.article;
      }

      // Kapı, editörün düzeltilmiş metni üzerinde yeniden ölçülür.
      geoGate = checkGeoGate(this.cleanCodeFences(currentDraft), gateOpts);

      let effective = verdict.verdict;
      if (effective === 'PASS' && !geoGate.pass) {
        effective = 'REVIZE';
        this.log.warn(
          `[${opts.siteId}]   → GEO kapısı PASS'i bloke etti: ${geoGate.issues.filter((i) => i.severity === 'block').map((i) => i.code).join(', ')}`,
        );
      }
      editorVerdict = effective;

      this.log.log(
        `[${opts.siteId}]   → ${verdict.verdict}${effective !== verdict.verdict ? ` ⇒ ${effective}` : ''} ` +
          `(${verdict.score ?? '?'}/${verdict.maxScore}` +
          `${verdict.blockingIssues.length > 0 ? `, ${verdict.blockingIssues.length} engelleyici bulgu` : ''})`,
      );

      if (effective === 'PASS' || effective === 'FAIL') break;
      if (attempt >= maxRevize) break;
    }

    agentOutputs.geoGate = {
      pass: geoGate.pass,
      stats: geoGate.stats,
      issues: geoGate.issues.map((i) => ({ code: i.code, severity: i.severity, samples: i.samples ?? [] })),
    };

    // Ezilecek kayit YAYINDA mi? Uretimin SONUNDA okunur (hat dakikalar surer;
    // bu arada yayinlanmis / kaydi unutulmus olabilir). Yayindaysa adres (slug),
    // ilk yayin tarihi ve canli metnin goruntusu korunur (live-rewrite.ts).
    const existing = opts.articleId ? await this.readExistingRow(opts.articleId) : null;
    const liveRewrite = !!existing && isLiveArticle(existing);

    if (liveRewrite && opts.automatedRewrite === true && editorVerdict !== 'PASS') {
      return this.keepLiveRow({
        siteId: opts.siteId,
        articleId: opts.articleId!,
        topic: opts.topic,
        existing: existing!,
        draft: currentDraft,
        editorVerdict,
        editorScore,
        blockingIssues: lastBlockingIssues,
        geoGate,
        agentOutputs,
        totalCost,
        t0,
      });
    }

    // 05 — Görselleştirici
    if (!opts.skipImages && editorVerdict === 'PASS') {
      this.log.log(`[${opts.siteId}] [5/6] Görselleştirici`);
      const visuals = await this.runner.run({
        agentName: '05-visuals',
        agentSystemSuffix: AGENT_05_VISUALS.systemSuffix,
        brainContext,
        ...usageOwner,
        input: currentDraft,
        maxTokens: 4096,
      });
      agentOutputs.visuals = { output: visuals.output, usage: visuals.usage };
      totalCost += visuals.costUsd;
    } else {
      this.log.log(`[${opts.siteId}] [5/6] Görseller atlandı`);
    }

    // Frontmatter parse + DB
    let cleaned = this.cleanCodeFences(currentDraft);

    // ── Link doğrulama (deterministik güvenlik ağı) ───────────
    // Prompt kuralı tek başına yeterli değil: model yine de URL uydurabiliyor.
    // Burada her link gerçek envantere karşı kontrol edilir; eşleşmeyen linkler
    // ya en yakın gerçek sayfaya remap edilir ya da düz metne çevrilir.
    try {
      const validated = await this.linkValidator.validateArticleMarkdown(opts.siteId, cleaned, {
        checkExternal: true,
      });
      cleaned = validated.bodyMd;
      agentOutputs.linkValidation = validated.report;
      if (validated.report.remapped || validated.report.unlinked) {
        this.log.warn(
          `[${opts.siteId}] Kırık link temizlendi: ${validated.report.remapped} remap, ${validated.report.unlinked} kaldırıldı`,
        );
      }
    } catch (err: any) {
      this.log.warn(`[${opts.siteId}] Link doğrulama atlandı: ${err.message}`);
    }

    // Hero yer tutucusu kayda GİRMEZ: gerçek hero yayın anında üretiliyor.
    // Kayıtta kalırsa QA kapısı onu doldurulmamış görsel sanıyordu.
    cleaned = stripHeroPlaceholder(cleaned);

    // gray-matter sonucu onbellekli bir nesne: degistirilmez, kopyalanir
    const parsedFm = parseFrontmatter(cleaned);
    const body = parsedFm.content;
    let fm: Record<string, unknown> = parsedFm.data;

    // frontmatter.internal_links de aynı envantere göre süzülür — makale
    // gövdesi temizlenip metadata kirli kalmasın.
    const cleanInternalLinks = await this.filterInternalLinks(opts.siteId, fm.internal_links as any);

    // LLM'in yazdığı slug da normalizasyondan GEÇER. Önceden fm.slug olduğu gibi
    // kabul ediliyordu; model "kârlılık" yazınca aksanlı harfler düşüp
    // "...-krlilik-2026" gibi anahtar kelimesi kaybolmuş URL'ler sitemap'e giriyordu.
    // turkishSlug'daki TR_MAP zaten â→a eşlemesini içeriyor; sorun eşlemenin
    // atlanmasıydı.
    //
    // YAYINDAKI yazida slug HIC degismez: adres ayni kalmali. WordPress
    // guncellemesi slug gondermez (adres aynidir) ama govdedeki JSON-LD yeni,
    // var olmayan adresi gosterirdi; dosya hedefleri (FTP/SFTP/cPanel/GitHub/
    // KobiPratik) yeni slug'i yeni yol sayip slug_changed ile reddeder
    // (republish-policy.ts). Ayrica (siteId, slug) tekil: baska yazinin slug'ina
    // carpan yeni slug yazimi hata verirdi.
    const slug = liveRewrite ? existing!.slug : this.normalizeSlug((fm.slug as string) || (fm.title as string) || opts.topic);
    if (liveRewrite) {
      const kept = keepLiveFrontmatter(cleaned, fm, { slug, publishedAt: existing!.publishedAt });
      cleaned = kept.bodyMd;
      fm = kept.frontmatter;
    }
    const wordCount = body.split(/\s+/).length;

    // ── SSS teli ────────────────────────────────────────────────
    // extractFAQs bugüne kadar hiçbir yerden çağrılmıyordu; model frontmatter'a
    // faqs yazmadığında FAQPage şeması hiç üretilmiyordu. Artık frontmatter
    // birincil kaynak, görünür SSS bölümü fallback. İkisi de görünür metne
    // dayandığı için şema-içerik uyumsuzluğu üretmez.
    // 08.11.2026: frontmatter'daki sorunun metinde gerçekten göründüğü artık DENETLENİYOR (visibleFaqs);
    // eskiden yalnız talimatta isteniyordu. Görünmeyen soru şemaya girmez (Google yapısal veri politikası).
    const faqs = visibleFaqs(this.resolveFaqs(fm.faqs, body), body);

    // ── Schema Classifier — makaleyi doğru tanımlayan tipler (OTOMATIK_SEMA_TIPLERI) ──
    let schemaMarkup: any = null;
    if (editorVerdict === 'PASS') {
      try {
        const classification = await this.schemaClassifier.classify(cleaned, {
          hasFaqs: faqs.length > 0,
          persona: fm.persona as string,
          pillar: fm.pillar as string,
        });
        const siteRaw = await this.prisma.site.findUniqueOrThrow({
          where: { id: opts.siteId },
        });
        const siteAny: any = siteRaw;
        const siteName: string = String(siteAny.name ?? 'Site');
        const siteUrl: string = String(siteAny.url ?? '');
        const baseUrl = siteUrl.replace(/\/+$/, '');
        // Sabit `/blog/<slug>.html` yanlıştı: bu yol hiçbir hedefte yok.
        // (kobipratik'te rehberler /pratik-kobi-rehberi/<slug>, uzantısız.)
        // Artık gerçek publish hedefinin path kuralından türetiliyor.
        // Yayindaki yazida yazinin ILAN edilen adresi (site haritasi ve llms-full ile ayni
        // kural); ilan edilecek adres yoksa JSON-LD'ye adres yazilmaz (omitJsonLdArticleUrl).
        const { url: liveOrPlannedUrl, sectionPath }: { url: string | null; sectionPath: string | null } = liveRewrite
          ? await this.liveArticleUrl(opts.siteId, siteUrl, slug, existing!.publishedTo)
          : await this.resolveArticleUrl(opts.siteId, baseUrl, slug);
        const articleUrl = liveOrPlannedUrl ?? NO_PUBLIC_ARTICLE_URL;
        const nowIso = new Date().toISOString();
        const sameAs = Array.isArray(siteAny.socialProfiles)
          ? (siteAny.socialProfiles as string[])
          : [];

        const builtJsonLd = this.schemaClassifier.buildJsonLd({
          types: classification.primary,
          article: {
            title: (fm.title as string) ?? opts.topic,
            url: articleUrl,
            slug,
            metaDescription: (fm.meta_description as string) ?? null,
            // Yayindaki yazi: datePublished ILK yayin tarihi, dateModified bugun.
            // schema.org: datePublished "Date of first publication", dateModified
            // "most recently modified"; Google Article belgesi ayni tanimi verir
            // ("first published" / "most recently modified").
            datePublished: liveRewrite && existing!.publishedAt instanceof Date ? existing!.publishedAt.toISOString() : nowIso,
            dateModified: nowIso,
            // Yer tutucu göreli "placeholder-hero.webp" şemaya YAZILMAZ (geçersiz
            // image); gerçek mutlak URL publisher'da hero üretilince eklenir.
            heroImage: isHeroPlaceholder((fm as any).hero_image) ? null : (((fm as any).hero_image as string) ?? null),
            faqs,
            // author YALNIZ sitenin kayıtlı GERÇEK yazarından (author-profile.service
            // readSiteAuthor). fm.persona okuyucu profilidir (hedef kitle), yazar
            // değil; Person olarak basmak yanlış beyan olur. Kayıt yoksa
            // Organization fallback'i (bugünkü davranış).
            author: siteAuthor
              ? {
                  name: siteAuthor.name,
                  ...(siteAuthor.url ? { url: siteAuthor.url } : {}),
                  ...(siteAuthor.sameAs?.length ? { sameAs: siteAuthor.sameAs } : {}),
                  ...(siteAuthor.jobTitle ? { jobTitle: siteAuthor.jobTitle } : {}),
                }
              : null,
            // Kırıntı yolu gerçek URL hiyerarşisinden gelir ve ara sayfa
            // yalnızca site envanterinde GERÇEKTEN varsa eklenir.
            breadcrumbs: this.buildBreadcrumbs({
              baseUrl,
              siteName,
              sectionPath,
              sitePages,
              title: (fm.title as string) ?? opts.topic,
              articleUrl,
            }),
          },
          site: {
            name: siteName,
            url: baseUrl,
            sameAs,
          },
        });
        // Ilan edilecek adres yoksa yer tutucu ve onu tasiyan alanlar (url, mainEntityOfPage,
        // son kirintinin item'i...) JSON-LD'den silinir: sema icinde bulundugu sayfayi anlatir
        const jsonLd = liveOrPlannedUrl ? builtJsonLd : omitJsonLdArticleUrl(builtJsonLd);

        schemaMarkup = { types: classification.primary, reasoning: classification.reasoning, jsonLd };
        agentOutputs.schema = { types: classification.primary, count: jsonLd.length, reasoning: classification.reasoning };
        this.log.log(`[${opts.siteId}] Schema: ${classification.primary.length} tip (${classification.primary.join(', ')})`);
      } catch (err: any) {
        this.log.warn(`[${opts.siteId}] Schema classifier fail: ${err.message}`);
      }
    }

    const articleData = {
      siteId: opts.siteId,
      topic: opts.topic,
      slug,
      title: (fm.title as string) ?? opts.topic,
      metaTitle: (fm.meta_title as string) ?? null,
      metaDescription: (fm.meta_description as string) ?? null,
      // 'Hosting' LuviHost kalıntısı sabitti — finans sitesinde üretilen her
      // makale bu kategoriye düşüyordu. Yanlış kategori yerine sitenin kendi
      // nişi; o da yoksa null (yanlış etiket, etiketsizlikten kötüdür).
      category: (fm.category as string) ?? ((site.niche ?? '').trim() || null),
      language: brainContext.language === 'both' ? 'tr' : brainContext.language,
      persona: (fm.persona as string) ?? null,
      pillar: (fm.pillar as string) ?? null,
      bodyMd: cleaned,
      frontmatter: fm as any,
      // Yayindaki yazi eziliyorsa canli metnin goruntusu saklanir (agentOutputs.liveSnapshot):
      // yeni metin onaya dusse ya da hic yayinlanmasa da canlidaki metin DB'de kaybolmaz
      agentOutputs: (liveRewrite ? agentOutputsWithLiveSnapshot(agentOutputs, existing!, new Date().toISOString()) : agentOutputs) as any,
      schemaMarkup: schemaMarkup as any,
      faqs: faqs.length > 0 ? (faqs as any) : null,
      wordCount,
      readingTime: Math.max(1, Math.round(wordCount / 200)),
      editorScore,
      editorVerdict: editorVerdict as any,
      totalCost: totalCost,
      status: editorVerdict === 'PASS' ? 'READY_TO_PUBLISH' : 'REVIZE_NEEDED',
      internalLinks: cleanInternalLinks,
    } as const;

    // Eger queueGeneration() placeholder Article olusturmussa onu guncelle,
    // yoksa yeni kayit olustur (geriye uyumluluk).
    const article = opts.articleId
      ? await this.prisma.article.update({
          where: { id: opts.articleId },
          data: { ...articleData, ...OVERWRITE_RESETS },
        })
      : await this.prisma.article.create({
          data: articleData,
        });

    const durationMs = Date.now() - t0;
    this.log.log(`[${opts.siteId}] ✅ Pipeline tamamlandı: ${slug} (${editorVerdict}, $${totalCost.toFixed(4)}, ${(durationMs / 1000).toFixed(0)}s, ${wordCount} kelime)`);

    // QA Gate — yayin oncesi son kontrol (uydurma atif / kaynaksiz iddia /
    // placeholder). Varsayilan fire-and-forget: pipeline suresini uzatmaz;
    // publisher qaStatus'u yoksa yayin aninda kendisi kosar.
    // awaitQa: otomatik yayinda worker pipeline'in hemen ardindan publish
    // ediyordu → QA iki kez (iki LLM cagrisi) kosuyor, hangisi son biterse o
    // yaziyordu. Beklenince tek kosu, yaris yok.
    if (opts.awaitQa) await this.qaGate.checkSafe(article.id);
    else void this.qaGate.checkSafe(article.id);

    // Site sahibine "makale hazir, onayini bekliyor" maili (PASS olduysa ve
    // cagiran hemen yayinlamayacaksa — bkz. notifyReady).
    // Mail gonderimi pipeline'i blok etmez — fail olsa da makale kaydi tamam.
    if (editorVerdict === 'PASS' && opts.notifyReady !== false) {
      this.notifyArticleReady(opts.siteId, article.id).catch((err) => {
        this.log.warn(`[${opts.siteId}] Mail gonderilemedi: ${err.message}`);
      });
    }

    return {
      articleId: article.id,
      slug,
      title: article.title,
      bodyMd: cleaned,
      editorScore,
      editorVerdict,
      totalCostUsd: totalCost,
      durationMs,
      agentOutputs,
    };
  }

  /**
   * Makale PASS aldiginda site sahibine mail gonder.
   * Kullanicinin daha onceki PUBLISHED makalesi yoksa "first_article_published",
   * varsa daha basit bir bilgilendirme. Iki sablon da "onayini bekliyor" der:
   * yalniz yazi gercekten onay beklerken cagrilir. "Henüz yayında değil" yalniz
   * yazinin canli kopyasi yoksa; varsa (yayindaki yazinin yeniden yazimi)
   * article_ready "güncellenmiş hali onayını bekliyor; eski hali yayında kalır"
   * der (liveUpdate). Worker,
   * otomatik yayin planlanip yazi yayinlanamadiginda (mod degisti, QA engeli,
   * hedef yazamadi) bunu kendisi cagirir — o yuzden public.
   */
  async notifyArticleReady(siteId: string, articleId: string): Promise<void> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      include: { user: { select: { email: true, name: true, id: true } } },
    });
    if (!site?.user?.email) return;

    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
    });
    if (!article) return;

    const publicUrl = `${process.env.WEB_BASE_URL ?? 'https://ranksup.ai'}/sites/${siteId}/articles/${articleId}`;

    // Daha onceki ready/published makale var mi?
    const earlierCount = await this.prisma.article.count({
      where: {
        siteId,
        id: { not: articleId },
        status: { in: ['READY_TO_PUBLISH', 'PUBLISHED'] as any },
      },
    });

    // Daha once yayinlanmis yazinin yeniden yazimi (kapali dongu "guncelle",
    // icerik pivotu) "İlk makalen hazır" degildir; sitede baska yazi olmasa da
    // article_ready gider.
    const wasPublished = article.publishedAt != null || liveEntries(article.publishedTo).length > 0;
    const template = earlierCount === 0 && !wasPublished ? 'first_article_published' : 'article_ready';
    // Yazinin hala canli bir kopyasi var mi: varsa e-posta "Henüz yayında değil"
    // DEMEZ, "güncellenmiş hali onayını bekliyor; eski hali yayında kalır" der
    // (email.service article_ready liveUpdate). liveEntries cop kutusunda
    // bulunan kopyayi (publishedTo trashedAt, sozlesme C3) saymaz: o kopya canli degil.
    const liveUpdate = liveEntries(article.publishedTo).length > 0;
    await this.email.send({
      userId: site.user.id,
      to: site.user.email,
      template,
      data: {
        name: site.user.name ?? 'kullanici',
        title: article.title,
        publicUrl,
        wordCount: article.wordCount,
        faqs: ((article.frontmatter as any)?.faqs as any[])?.length ?? 0,
        editorScore: article.editorScore,
        articlesPublished: earlierCount + 1,
        ...(liveUpdate ? { liveUpdate: true } : {}),
      },
    });
    this.log.log(`[${siteId}] Mail gonderildi: ${site.user.email} (${template}${liveUpdate ? ', canli yazinin guncellemesi' : ''})`);
  }

  /**
   * Sahibin aylik AI butcesi dolu: hat baslamadi. Yazi onceki durumuna doner, dusulen
   * makale hakki iade edilir; sonuc TIPLI bir "atlandi" sonucudur (hata degil) — worker onu
   * is sonucu olarak yazar ve BullMQ isi uc kez yeniden denemez.
   *
   *  - Uretime alinmis yazi (GENERATING / EDITING): hak iadesi + FAILED tek islemde
   *    (allowance-refund failGenerationWithRefund: iade yalniz o denemenin hak isaretinden,
   *    tam bir kez; onboarding'in ucretsiz yazisi ve onceki donemde dusulen hak iade edilmez).
   *    TAKVIM yazisi (scheduledAt dolu) ardindan takvime geri konur (SCHEDULED): butce
   *    yenilenince saatlik tarama onu her zamanki sahiplenmeyle alir ve hakki o zaman duser.
   *    Takvim disi yazi (Uret, MCP, icerik firsati; istek anindaki butce kapisindan sonra
   *    butcenin dolmasi) FAILED kalir: kullanici "Simdi uret" ile yeniden baslatir. Ayrim
   *    takili uretim supurucusuyle ayni (generating-sweeper.ts); fark: supurucu takvime
   *    geri koydugu yazinin hakkini iade etmez, burada edilir (uretim bu ay olmayacak, sayac
   *    uretilmeyen yaziyi "kullanildi" gostermesin).
   *  - Yayindaki yazi (icerik pivotu, kapali dongu guncellemesi): durum ve metin zaten
   *    degismedi. Kapali dongu guncellemesinin hak izi is verisindedir; uretim isinin kaydi
   *    bulunup ayni iade kuraliyla geri verilir (refundJobAllowanceCharge).
   * Buradaki hicbir hata sonucu degistirmez: en kotu durumda yazi GENERATING kalir ve takili
   * uretim supurucusu onu iadesiyle birlikte kapatir.
   */
  private async settleBudgetBlocked(
    opts: { siteId: string; topic: string; articleId: string },
    message: string,
    t0: number,
  ): Promise<PipelineResult> {
    const row = await this.prisma.article
      .findUnique({ where: { id: opts.articleId }, select: { status: true, slug: true, title: true, scheduledAt: true } })
      .catch(() => null);
    let articleStatus: string | null = row ? String(row.status) : null;
    let refunded = false;
    try {
      if (row && (articleStatus === 'GENERATING' || articleStatus === 'EDITING')) {
        const r = await failGenerationWithRefund(this.prisma, {
          articleId: opts.articleId,
          where: { id: opts.articleId, status: { in: ['GENERATING', 'EDITING'] as any } },
        });
        refunded = r.refunded;
        if (r.failed) {
          articleStatus = 'FAILED';
          if (row.scheduledAt) {
            const back = await this.prisma.article.updateMany({
              where: { id: opts.articleId, status: 'FAILED' as any },
              data: { status: 'SCHEDULED' as any },
            });
            if (back.count === 1) articleStatus = 'SCHEDULED';
          }
        }
      } else if (row) {
        refunded = await this.refundLiveUpdateCharge(opts.siteId, opts.articleId);
      }
    } catch (err: any) {
      this.log.warn(`[${opts.siteId}] Bütçe engeli: yazı önceki durumuna döndürülemedi (article=${opts.articleId}): ${err?.message ?? err}`);
    }
    this.log.warn(
      `[${opts.siteId}] Üretim başlatılmadı: sahibin aylık AI bütçesi dolu (article=${opts.articleId}, durum=${articleStatus ?? 'kayıt yok'}`
        + `${refunded ? ', makale hakkı iade edildi' : ''})`,
    );
    return {
      articleId: opts.articleId,
      slug: row?.slug ?? '',
      title: row?.title ?? opts.topic,
      bodyMd: '',
      editorScore: null,
      editorVerdict: 'REVIZE',
      totalCostUsd: 0,
      durationMs: Date.now() - t0,
      agentOutputs: {},
      skipped: true,
      reason: AI_BUDGET_EXHAUSTED_CODE,
      message,
      articleStatus,
    };
  }

  /**
   * Yayindaki yazinin kullanicinin baslattigi guncellemesi (kapali dongu) hakki baslarken
   * dusurur ve izini IS VERISINE yazar (yazi GENERATING olmaz; allowance-refund.ts). Hat
   * baslamadiysa o iz uzerinden iade edilir. Is kaydi yazi kimligiyle bulunur (hat BullMQ
   * kimligini bilmez); iade is verisindeki ize kosullu oldugu icin iki kez yapilamaz.
   */
  private async refundLiveUpdateCharge(siteId: string, articleId: string): Promise<boolean> {
    const jobs = await this.prisma.job.findMany({
      where: {
        type: 'GENERATE_ARTICLE' as any,
        siteId,
        status: { in: ['QUEUED', 'PROCESSING'] as any },
        // MySQL'de JSON yolu `$` ile baslayan tek dize (generating-sweeper.ts ile ayni kalip)
        payload: { path: '$.articleId', equals: articleId },
      },
      orderBy: { queuedAt: 'desc' },
      take: 5,
      select: { bullJobId: true, payload: true },
    });
    for (const job of jobs) {
      if (!job.bullJobId || !hasAllowanceCharge(job.payload)) continue;
      const r = await refundJobAllowanceCharge(this.prisma, { bullJobId: job.bullJobId });
      if (r.refunded) return true;
    }
    return false;
  }

  /** Yeniden yazilan kaydin (opts.articleId) mevcut hali; yoksa null */
  /**
   * İçerik tipi kararı. Öncelik: kayıttaki AÇIK seçim (agentOutputs.contentPlan,
   * source 'explicit') > sıralayıcı (kayda yazılmış karar, yoksa son konu
   * kuyruğundaki ipucu) > başlık sınıflandırıcı > 'guide'. Okuma hataları
   * üretimi durdurmaz ('guide'a düşer).
   */
  /** Yer tutucu kayittaki sahip notu; kayit yoksa ya da okunamazsa null (uretim durmaz) */
  private async readFirstHandNotes(articleId?: string): Promise<string | null> {
    if (!articleId) return null;
    const row = await Promise.resolve()
      .then(() => this.prisma.article.findUnique({ where: { id: articleId }, select: { agentOutputs: true } }))
      .catch(() => null);
    return readFirstHand((row as { agentOutputs?: unknown } | null)?.agentOutputs);
  }

  private async resolveContentPlan(siteId: string, topic: string, articleId?: string): Promise<ContentTypeDecision> {
    let stored: ContentTypeDecision | null = null;
    if (articleId) {
      const row = await Promise.resolve()
        .then(() => this.prisma.article.findUnique({ where: { id: articleId }, select: { agentOutputs: true } }))
        .catch(() => null);
      stored = readStoredContentPlan((row as { agentOutputs?: unknown } | null)?.agentOutputs);
    }
    const explicit = stored?.source === 'explicit' ? stored.type : null;
    let hint: RankerTopicHint | null = null;
    if (!explicit) {
      hint = stored?.source === 'ranker'
        ? { contentType: stored.type, schemaType: null }
        : await findRankerTopicHint(this.prisma as any, siteId, topic);
    }
    return resolveContentType({
      explicit,
      rankerContentType: hint?.contentType,
      rankerSchemaType: hint?.schemaType,
      title: topic,
    });
  }

  /** Yazar/editör girdisine eklenen not: görünür yazar satırı kayıtlı gerçek adla yazılır */
  private static authorNote(author: SiteAuthor): string {
    return `\n\n[YAZAR: Sonuç bölümünden sonraki yazar imzası tam olarak "**Bu makale ${author.name} tarafından hazırlandı.**" olacak. Başka kişi adı yazma, persona adı yazma.]`;
  }

  private async readExistingRow(articleId: string): Promise<ExistingArticleRow | null> {
    const row = await this.prisma.article.findUnique({ where: { id: articleId }, select: EXISTING_ARTICLE_SELECT });
    return (row as ExistingArticleRow | null) ?? null;
  }

  /**
   * Otomatik yeniden yazim (icerik pivotu) editorden gecmedi: yayindaki kayit
   * EZILMEZ. Metin, slug, durum (PUBLISHED), editor skoru ve QA aynen kalir;
   * yalniz agentOutputs'a reddedilen taslagin ozeti eklenir (seffaflik; pivot
   * bu tarihten sonra 30 gun ayni yaziyi yeniden denemez). QA kosulmaz,
   * e-posta gitmez — degisen bir sey yok.
   * NEDEN: eskiden REVIZE / FAIL taslak canli yazinin metnini ve durumunu
   * eziyordu; yazi REVIZE_NEEDED'e dusup PUBLISHED okuyan her yerden (llms-full,
   * site haritasi, KPI'lar) cikiyor, musteri istemedigi bir duzeltme isi aliyordu.
   */
  private async keepLiveRow(args: {
    siteId: string;
    articleId: string;
    topic: string;
    existing: ExistingArticleRow;
    draft: string;
    editorVerdict: 'PASS' | 'REVIZE' | 'FAIL';
    editorScore: number | null;
    blockingIssues: string[];
    geoGate: GeoGateResult;
    agentOutputs: Record<string, any>;
    totalCost: number;
    t0: number;
  }): Promise<PipelineResult> {
    const cleaned = this.cleanCodeFences(args.draft);
    const parsed = parseFrontmatter(cleaned);
    const rejected: RejectedRewrite = {
      at: new Date().toISOString(),
      topic: args.topic,
      verdict: args.editorVerdict,
      score: args.editorScore,
      maxScore: PipelineService.EDITOR_MAX_SCORE,
      title: typeof parsed.data.title === 'string' ? parsed.data.title : null,
      wordCount: parsed.content.split(/\s+/).filter(Boolean).length,
      blockingIssues: args.blockingIssues.slice(0, 5),
      // Yalnız engelleyen bulgular (öneriler — uzun cümle, yazar satırı — red sebebi değil)
      geoGateIssues: args.geoGate.issues.filter((i) => i.severity === 'block').map((i) => i.code),
      totalCostUsd: args.totalCost,
    };
    await this.prisma.article.update({
      where: { id: args.articleId },
      data: { agentOutputs: agentOutputsWithRejectedRewrite(args.existing.agentOutputs, rejected) as any },
    });
    this.log.warn(
      `[${args.siteId}] Otomatik yeniden yazım editörden geçmedi (${args.editorVerdict}, ${args.editorScore ?? '?'}/${PipelineService.EDITOR_MAX_SCORE}) — `
        + `yayındaki metin ve durum korundu, taslak özeti agentOutputs.rejectedRewrite'a yazıldı (article=${args.articleId}, $${args.totalCost.toFixed(4)})`,
    );
    return {
      articleId: args.articleId,
      slug: args.existing.slug,
      title: args.existing.title ?? args.topic,
      bodyMd: cleaned,
      editorScore: args.editorScore,
      editorVerdict: args.editorVerdict,
      totalCostUsd: args.totalCost,
      durationMs: Date.now() - args.t0,
      agentOutputs: args.agentOutputs,
      liveKept: true,
      rejectedRewrite: rejected,
    };
  }

  /**
   * Yayindaki yazinin JSON-LD adresi: yazinin ILAN edilen adresi (ai-sitemap.service
   * advertisedArticleEntry — site haritasi, llms-full, persona sohbeti ve yayincinin
   * canonical'i ile ayni kural: canli WordPress kalici baglantisi ya da dosya hedefindeki
   * kopyanin kayitli konumundan adresi). Ilan edilecek adres yoksa null: JSON-LD'ye adres
   * yazilmaz.
   *
   * NEDEN: eskiden articlePublicUrl kullaniliyordu; hic canli gorulmemis WordPress taslaginin
   * ?p= baglantisi (anonim ziyaretciye ve tarayiciya 404) JSON-LD url'i oluyordu. Adres
   * bulunamayinca (or. baska alan adindaki Ghost) varsayilan hedefin yol kuralindan tahmini bir
   * adres yaziliyordu; o adreste sayfa olmayabilir. Adres bildirmemek, var olmayan bir adresi
   * bildirmekten iyidir: sema bulundugu sayfayi anlatir.
   */
  private async liveArticleUrl(
    siteId: string,
    siteUrl: string,
    slug: string,
    publishedTo: unknown,
  ): Promise<{ url: string | null; sectionPath: string | null }> {
    const site = parseSiteUrl(siteUrl);
    if (!site) return { url: null, sectionPath: null };
    try {
      const targets = await loadArticleTargets(this.prisma, siteId, site, [{ publishedTo }]);
      const url = advertisedArticleEntry(site, slug, publishedTo, targets)?.url ?? null;
      return { url, sectionPath: url ? sectionPathOf(url) : null };
    } catch (err: any) {
      // Ilan edilen adres dogrulanamadi: tahmini adres yerine adressiz
      this.log.warn(`[${siteId}] Canlı adres okunamadı, JSON-LD'ye adres yazılmadı: ${err.message}`);
      return { url: null, sectionPath: null };
    }
  }

  /** Editör skor tavanı — 04-editor prompt'undaki 9 kategori × 10 puan. */
  private static readonly EDITOR_MAX_SCORE = 90;

  /**
   * Editör çıktısını yapılandırılmış olarak okur.
   *
   * Eskiden serbest markdown regex'lenip, tutmazsa sessizce 'FAIL' dönülüyordu;
   * üstelik yedek yakalayıcı genel `\b(\d+)/60\b` olduğu için metindeki rastgele
   * bir sayı PASS üretebiliyordu. Artık sözleşme tek bir JSON bloğu:
   * ayrıştırılamayan çıktı bir kalite hükmü değil, 'PARSE_ERROR' — çağıran
   * tarafta yeniden denenir.
   */
  private extractEditorVerdict(output: string): {
    verdict: 'PASS' | 'REVIZE' | 'FAIL' | 'PARSE_ERROR';
    score: number | null;
    maxScore: number;
    blockingIssues: string[];
    article: string | null;
    parseError?: string;
  } {
    const maxScore = PipelineService.EDITOR_MAX_SCORE;
    const empty = { score: null, maxScore, blockingIssues: [] as string[], article: null };

    const raw = this.extractJsonBlock(output);
    if (!raw) {
      return { verdict: 'PARSE_ERROR', ...empty, parseError: 'json bloğu bulunamadı' };
    }

    let parsed: any;
    try {
      parsed = safeParseJson(raw);
    } catch (err: any) {
      return { verdict: 'PARSE_ERROR', ...empty, parseError: `json parse: ${err.message}` };
    }

    const rawVerdict = String(parsed?.verdict ?? '').toUpperCase();
    if (!['PASS', 'REVIZE', 'FAIL'].includes(rawVerdict)) {
      return { verdict: 'PARSE_ERROR', ...empty, parseError: `geçersiz verdict: "${parsed?.verdict}"` };
    }
    let verdict = rawVerdict as 'PASS' | 'REVIZE' | 'FAIL';

    // Skor: önce beyan edilen total, tutarsızsa kategori toplamı.
    const scores = parsed?.scores && typeof parsed.scores === 'object' ? parsed.scores : {};
    const summed = Object.values(scores)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      .reduce((a, b) => a + b, 0);
    const declared = typeof parsed?.total === 'number' ? parsed.total : null;
    let score: number | null =
      declared !== null && declared >= 0 && declared <= maxScore ? declared : summed > 0 ? summed : null;
    if (score !== null) score = Math.max(0, Math.min(maxScore, Math.round(score)));

    const blockingIssues = Array.isArray(parsed?.blocking_issues)
      ? parsed.blocking_issues.map((b: any) => String(b)).filter(Boolean)
      : [];

    // Skor yüksekse REVIZE'yi PASS'e çeviren eski davranış korunuyor, ancak
    // artık yalnızca engelleyici bulgu YOKKEN. Kaynaksız sayı gibi bir ihlal
    // "puanı yüksek" diye affedilemez (YMYL).
    if (verdict === 'REVIZE' && score !== null && score / maxScore >= 0.8 && blockingIssues.length === 0) {
      verdict = 'PASS';
    }
    if (verdict === 'PASS' && blockingIssues.length > 0) {
      verdict = 'REVIZE';
    }

    let articleMatch = output.match(/##\s*Düzeltilmiş tam makale\s*\n+```(?:markdown)?\s*\n([\s\S]+?)```\s*$/i);
    if (!articleMatch) articleMatch = output.match(/##\s*Düzeltilmiş tam makale\s*\n([\s\S]+?)$/i);

    return {
      verdict,
      score,
      maxScore,
      blockingIssues,
      article: articleMatch ? articleMatch[1].trim() : null,
    };
  }

  /**
   * Editör raporundaki karar JSON'unu bulur.
   * Önce ```json fence'leri, olmazsa "verdict" içeren ilk süslü blok.
   */
  private extractJsonBlock(output: string): string | null {
    const fences = [...output.matchAll(/```json\s*\n([\s\S]*?)```/gi)];
    for (const f of fences) {
      if (/"verdict"/i.test(f[1])) return f[1].trim();
    }
    if (fences.length > 0) return fences[0][1].trim();

    const braceMatch = output.match(/\{[^{}]*"verdict"[\s\S]*?\n\}/);
    return braceMatch ? braceMatch[0] : null;
  }

  /**
   * Slug'ı Türkçe-güvenli kebab-case'e indirger ve 60 karakterle sınırlar.
   * Kesme sonrası yarım kalan kelime parçası ve kuyruk tiresi temizlenir.
   */
  private normalizeSlug(input: string): string {
    const full = turkishSlug(String(input ?? ''));
    if (full.length <= 60) return full;
    const cut = full.slice(0, 60);
    const lastDash = cut.lastIndexOf('-');
    return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
  }

  /**
   * SSS listesini çözer: frontmatter birincil, görünür SSS bölümü fallback.
   * Her iki yol da { q, a } döndürür (Article.faqs ve FAQPage şeması bu şekli bekler).
   * Cevabı boş olan soru elenir — görünür karşılığı olmayan Question basmayız.
   */
  private resolveFaqs(fmFaqs: unknown, body: string): ExtractedFaq[] {
    const fromFm = Array.isArray(fmFaqs)
      ? (fmFaqs as any[])
          .map((f) => ({
            q: String(f?.q ?? f?.question ?? '').trim(),
            a: String(f?.a ?? f?.answer ?? '').trim(),
          }))
          .filter((f) => f.q && f.a)
      : [];
    if (fromFm.length > 0) return fromFm;
    return extractFAQs(body);
  }

  /**
   * Makalenin yayınlanacağı GERÇEK public URL'i, sitenin publish hedefinin
   * path kuralından türetir.
   *
   * Sabit `/blog/<slug>.html` varsayımı yanlıştı: `.html` yalnızca FTP/SFTP/cPanel
   * hedeflerinde geçerli, `/blog` ise pek çok sitede hiç yok. Yanlış URL hem
   * Article.url hem BreadcrumbList'e sızıp şemayı 404'e bağlıyordu.
   *
   * baseUrl olarak site.url kullanılır (hedefin credentials'ı şifreli ve
   * yayın domaini ile aynı olmayabilir); path ise hedefin config'inden gelir.
   *
   * Hesaplama article-url.util.ts'e taşındı: publisher.service.ts canonical'ı
   * ayrı bir kopyayla üretiyordu ve burası düzeltilince ikisi çelişti
   * (şema /pratik-kobi-rehberi/x, canonical /blog/x). Tek kaynak zorunlu.
   */
  private async resolveArticleUrl(
    siteId: string,
    baseUrl: string,
    slug: string,
  ): Promise<{ url: string | null; sectionPath: string | null }> {
    // url null: dosya hedefinin klasorunden sitedeki adres cikarilamadi (article-url.util.ts);
    // JSON-LD'ye adres yazilmaz (omitJsonLdArticleUrl), tahmin edilmez.
    let target: { type?: string | null; config?: unknown } | null = null;
    try {
      const targets = await this.prisma.publishTarget.findMany({
        where: { siteId, isActive: true },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        take: 1,
      });
      target = targets[0] ?? null;
    } catch (err: any) {
      this.log.warn(`[${siteId}] Publish hedefi okunamadı, URL varsayılana düştü: ${err.message}`);
    }

    return buildArticleUrl(baseUrl, slug, target);
  }

  /**
   * BreadcrumbList öğelerini üretir.
   * Ara kırıntı (bölüm sayfası) yalnızca site envanterinde GERÇEKTEN varsa
   * eklenir — var olmayan bir bölüm sayfası ilan etmek 404 kırıntı demektir.
   */
  private buildBreadcrumbs(args: {
    baseUrl: string;
    siteName: string;
    sectionPath: string | null;
    sitePages: Array<{ url: string; path: string; title: string }>;
    title: string;
    articleUrl: string;
  }): Array<{ name: string; url: string }> {
    const crumbs = [{ name: 'Anasayfa', url: args.baseUrl }];
    if (args.sectionPath) {
      const hit = args.sitePages.find((p) => p.path === args.sectionPath);
      if (hit) {
        crumbs.push({ name: hit.title || this.humanizePath(args.sectionPath), url: hit.url });
      }
    }
    crumbs.push({ name: args.title, url: args.articleUrl });
    return crumbs;
  }

  private humanizePath(path: string): string {
    return path
      .replace(/^\/+|\/+$/g, '')
      .split('-')
      .filter(Boolean)
      .map((w) => w.charAt(0).toLocaleUpperCase('tr') + w.slice(1))
      .join(' ');
  }

  /**
   * frontmatter.internal_links listesini gerçek sayfa envanterine göre süzer.
   * Sitede karşılığı olmayan girdiler atılır — bu liste UI'da ve iç link
   * raporlarında kullanıldığı için kirli kalmamalı.
   */
  private async filterInternalLinks(siteId: string, raw: any): Promise<any> {
    if (!Array.isArray(raw) || raw.length === 0) return raw ?? null;
    try {
      const site = await this.prisma.site.findUnique({ where: { id: siteId } });
      if (!site) return raw;
      const pages = await this.urlInventory.getInventory(siteId);
      if (pages.length === 0) return raw; // envanter yoksa hüküm verme

      const known = new Set(pages.map((p) => p.path));
      const kept = raw.filter((item: any) => {
        const url = String(item?.url ?? '');
        if (!url) return false;
        if (!this.urlInventory.isInternal(url, site.url)) return true; // harici — dokunma
        const path = this.urlInventory.normalizePath(url, site.url);
        return !!path && (path === '/' || known.has(path));
      });

      if (kept.length !== raw.length) {
        this.log.warn(`[${siteId}] internal_links: ${raw.length - kept.length} geçersiz girdi elendi`);
      }
      return kept.length > 0 ? kept : null;
    } catch {
      return raw;
    }
  }

  private hasPlaceholder(text: string): boolean {
    return /\[YAZAR\s+(EKLEYECEK|TAMAMLAYACAK)/i.test(text);
  }

  private cleanCodeFences(raw: string): string {
    let txt = raw.trim();
    if (txt.startsWith('```markdown') || txt.startsWith('```')) {
      const lines = txt.split('\n');
      lines.shift();
      if (lines[lines.length - 1].trim() === '```') lines.pop();
      txt = lines.join('\n');
    }
    const lines = txt.split('\n');
    if (lines.length > 0 && !/^---\s*$/.test(lines[0])) {
      const limit = Math.min(lines.length, 25);
      for (let i = 1; i < limit; i++) {
        if (/^---\s*$/.test(lines[i])) {
          txt = lines.slice(i).join('\n');
          break;
        }
      }
    }
    return txt;
  }
}
