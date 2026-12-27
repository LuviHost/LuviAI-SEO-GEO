import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { PrismaService } from '../prisma/prisma.service.js';
import { SiteCrawlerService } from './site-crawler.service.js';
import { BRAIN_ADVANCES_FROM } from './site-status.js';
import type { CrawlResult, CrawledPage } from './site-crawler.service.js';
import { detectBrandName, detectNewSiteBrand, pickHomePage } from './brand-detect.js';
import { cleanBrandAliases, resolveSiteBrand } from '../audit/brand-in-query.js';
import { clearCrawlAccess, CrawlAccessError, recordCrawlAccess } from './crawl-access.js';

/**
 * Brain Generator: kullanıcı sitesinin AI bağlamını otomatik üretir.
 *
 * Akış:
 *  1. Site crawl (~30 sayfa)
 *  2. Claude'a "bu site hakkında" özet sor → marka tonu, niş, persona, rakip, SEO strateji
 *  3. Brain DB'ye kaydet
 *
 * Kullanıcı dashboard'da bu Brain'i manuel düzenleyebilir.
 */
@Injectable()
export class BrainGeneratorService {
  private readonly log = new Logger(BrainGeneratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crawler: SiteCrawlerService,
  ) {}

  /** Site oluşturulduğunda çağrılır — job kuyruğuna ekler */
  async queueGeneration(siteId: string, opts: { forceRegenerate?: boolean } = {}) {
    const site = await this.prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    return this.prisma.job.create({
      data: {
        userId: site.userId,
        siteId,
        type: 'BRAIN_GENERATE',
        payload: { forceRegenerate: opts.forceRegenerate ?? false },
      },
    });
  }

  /** Site icin AI olcumu alinmis mi (gunluk sonuc ya da tek soru testi) */
  private async olculdu(siteId: string): Promise<boolean> {
    const kayitlar = await Promise.all([
      this.prisma.aiCitationSnapshot.findFirst({ where: { siteId }, select: { id: true } }),
      this.prisma.geoPromptRun.findFirst({ where: { siteId }, select: { id: true } }),
    ]);
    return kayitlar.some(Boolean);
  }

  /** Taranan sayfalardan marka adini bulup gorunen ada ve diger adlara yazar (sites/brand-detect.ts) */
  private async applyDetectedBrand(
    site: { id: string; name: string; url: string; brandAliases: unknown },
    pages: CrawledPage[],
  ): Promise<void> {
    const found = (await this.olculdu(site.id))
      ? detectBrandName(pickHomePage(pages, site.url), site.url)
      : detectNewSiteBrand(pages, site.url);
    if (!found) return;
    const ana = resolveSiteBrand(site.name, site.url);
    const mevcut = cleanBrandAliases(site.brandAliases, ana);
    const aliases = cleanBrandAliases([...mevcut, ...found.aliases], ana);
    await this.prisma.site.update({
      where: { id: site.id },
      data: { brandDisplay: found.display.slice(0, 80), brandAliases: aliases },
    });
    this.log.log(`${site.id}: marka adi tespit edildi → "${found.display}" (diger adlar: ${aliases.join(', ') || '—'})`);
  }

  /** Worker'dan çağrılan asıl iş */
  async runGeneration(siteId: string, opts: { forceRegenerate?: boolean } = {}): Promise<void> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      include: { brain: true },
    });

    if (!opts.forceRegenerate && site.brain && !this.shouldRegenerate(site.brain.updatedAt)) {
      this.log.log(`${siteId}: Brain mevcut ve fresh, atlanıyor (forceRegenerate=false)`);
      return;
    }

    this.log.log(`${siteId}: Site crawl başlıyor (${site.url})`);
    const crawlResult = await this.crawler.crawl(site.url, 30);

    // Anasayfa okunamadi ve elde hic sayfa yok: "Site erisilemedi" yerine
    // NEDENI (WAF, robots.txt, DNS...) ve cozumu kaydet — panel ve kurulum
    // ekrani bunu gosterir. Sitemap'ten sayfa okunabildiyse beyin onlarla uretilir.
    if (crawlResult.pages.length === 0 && crawlResult.homeAccess) {
      await recordCrawlAccess(this.prisma, siteId, crawlResult.homeAccess, 'brain').catch((err) =>
        this.log.warn(`${siteId}: Erisim durumu yazilamadi: ${err.message}`),
      );
      this.log.error(`${siteId}: Site okunamadı — ${crawlResult.homeAccess.reason}`);
      throw new CrawlAccessError(crawlResult.homeAccess);
    }
    if (crawlResult.pages.length === 0) {
      this.log.error(`${siteId}: Hiç sayfa crawl edilemedi`);
      throw new Error('Site erişilemedi');
    }
    if (!crawlResult.homeAccess) {
      await clearCrawlAccess(this.prisma, siteId).catch((err) =>
        this.log.warn(`${siteId}: Erisim durumu temizlenemedi: ${err.message}`),
      );
    }

    this.log.log(`${siteId}: ${crawlResult.pages.length} sayfa crawl edildi, AI analizi başlıyor`);
    const brain = await this.analyzeWithAI(site, crawlResult);

    // ── Gerçek sayfa envanteri ────────────────────────────────
    // Crawl sonucu bugüne kadar sadece prompt kurmak için kullanılıp atılıyordu.
    // Artık kalıcı: yazar ajanı iç link verirken SADECE bu listeyi kullanabilir.
    const sitePages = crawlResult.pages.map((p) => ({
      url: p.url,
      title: (p.title || p.h1 || '').slice(0, 160),
      h1: (p.h1 || '').slice(0, 160),
    }));

    // AI'ın ürettiği pillar URL'lerini gerçek envantere karşı doğrula.
    // Uydurulmuş olanlar (404) sessizce elenir — yoksa yazara yanlış hedef gider.
    brain.seoStrategy = this.validatePillars(brain.seoStrategy, sitePages, site.url, siteId);

    // DB'ye yaz
    await this.prisma.brain.upsert({
      where: { siteId },
      create: {
        siteId,
        ...brain,
        sitePages,
        sitePagesAt: new Date(),
      } as any,
      update: {
        ...brain,
        sitePages,
        sitePagesAt: new Date(),
        version: { increment: 1 },
      } as any,
    });

    // ── Marka adi (gorunen ad + diger adlar) ──────────────────
    // Ad alan adindan tahmin ediliyor ("kaleminc"); sitenin kendi yazdigi ad ("Kalem") ana
    // sayfada. Yalniz HIC tespit yapilmamissa (brandDisplay bos) yazilir: yoneticinin sonradan
    // sildigi ad beyin yenilenince geri gelmez. Hata kurulumu durdurmaz.
    if (!site.brandDisplay) {
      await this.applyDetectedBrand(site, crawlResult.pages).catch((err) =>
        this.log.warn(`${siteId}: Marka adi tespiti yazilamadi: ${err.message}`),
      );
    }

    // ── Spesifik kategori etiketi (customNiche) ───────────────
    // `niche` 20 secenekli kaba liste; cogu siteyi yanlis kovaya koyuyor
    // (futbol canli skor platformu → "haber/medya"). Brain siteyi CRAWL edip
    // anladigi icin cok daha guvenilir: rakip listesinden spesifik kategoriyi
    // turetip kaydediyoruz. Rakip/sorgu ureten servisler ONCE bunu kullanir.
    // Kullanici elle yazdiysa (mevcut deger) dokunmayiz.
    if (!site.customNiche) {
      const derived = await this.deriveCustomNiche(site, brain);
      if (derived) {
        await this.prisma.site.update({ where: { id: siteId }, data: { customNiche: derived } });
        this.log.log(`${siteId}: customNiche türetildi → "${derived}" (niche: ${site.niche ?? '—'})`);
      }
    }

    // Site durumu — YALNIZ ILERI (sites/site-status.ts). Kosulsuz AUDIT_PENDING
    // yazmak, beyni yeniden uretilen ACTIVE siteyi yalniz ACTIVE secen islerden
    // dusuruyordu; zincirde tarama once bittiyse AUDIT_COMPLETE'i de geri cekiyordu.
    const moved = await this.prisma.site.updateMany({
      where: { id: siteId, status: { in: [...BRAIN_ADVANCES_FROM] as any } },
      data: { status: 'AUDIT_PENDING' }, // brain bitti, sıra audit'te
    });

    this.log.log(`${siteId}: Brain oluşturuldu${moved.count > 0 ? ', AUDIT_PENDING durumuna geçildi' : ' (site durumu korundu)'}`);
  }

  private shouldRegenerate(updatedAt: Date): boolean {
    // 30 günden eski ise yeniden üret
    return Date.now() - updatedAt.getTime() > 30 * 24 * 60 * 60 * 1000;
  }

  /**
   * AI'ın ürettiği seoStrategy.pillars[].url alanlarını gerçek crawl envanterine
   * karşı doğrular. Eşleşmeyen (uydurulmuş) pillar'lar elenir.
   *
   * Neden: Claude prompt'ta "/sayfa-yolu" formatı istendiği için var olmayan ama
   * makul görünen yollar üretebiliyor. Bu URL'ler brainContext üzerinden yazar
   * ajanına geçip makaleye 404 iç link olarak giriyordu.
   */
  private validatePillars(
    seoStrategy: any,
    sitePages: Array<{ url: string; title: string }>,
    siteUrl: string,
    siteId: string,
  ): any {
    const strategy = seoStrategy ?? {};
    const pillars: any[] = Array.isArray(strategy.pillars) ? strategy.pillars : [];
    if (pillars.length === 0 || sitePages.length === 0) return strategy;

    // Gerçek path kümesi — trailing slash ve case normalize
    const norm = (u: string): string => {
      try {
        const parsed = u.startsWith('http') ? new URL(u) : new URL(u, siteUrl);
        let p = parsed.pathname.toLowerCase();
        if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
        return p;
      } catch {
        return '';
      }
    };
    const realPaths = new Set(sitePages.map((p) => norm(p.url)).filter(Boolean));

    const kept: any[] = [];
    const dropped: string[] = [];
    for (const pillar of pillars) {
      const path = norm(String(pillar?.url ?? ''));
      if (path && realPaths.has(path)) {
        kept.push({ ...pillar, url: path });
      } else {
        dropped.push(String(pillar?.url ?? '(bos)'));
      }
    }

    if (dropped.length > 0) {
      this.log.warn(
        `${siteId}: ${dropped.length} uydurma pillar URL elendi → ${dropped.join(', ')}`,
      );
    }
    return { ...strategy, pillars: kept };
  }

  /**
   * Brain ciktisindan 2-4 kelimelik spesifik kategori etiketi turet.
   * Rakip listesi en guclu sinyaldir: rakipler Flashscore/Mackolik ise site
   * "haber/medya" degil "futbol canli skor platformu"dur. Hata durumunda
   * null doner — yanlis etiket yazmaktansa bos birakmak yeglenir.
   */
  private async deriveCustomNiche(site: any, brain: any): Promise<string | null> {
    if (!process.env.ANTHROPIC_API_KEY) return null;
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const competitors: string[] = Array.isArray(brain?.competitors)
      ? brain.competitors.map((c: any) => c?.name).filter(Boolean).slice(0, 6)
      : [];
    const pillars: string[] = Array.isArray(brain?.seoStrategy?.pillars)
      ? brain.seoStrategy.pillars.map((p: any) => p?.name ?? p?.pillar).filter(Boolean).slice(0, 5)
      : [];
    if (competitors.length === 0 && pillars.length === 0) return null;

    try {
      const resp = await client.messages.create({
        model: 'claude-opus-5',
        max_tokens: 4000,
        system: 'Sadece etiketi dondur. Aciklama, tirnak, noktalama yok.',
        messages: [{
          role: 'user',
          content: [
            'Bu siteyi en iyi anlatan 2-4 kelimelik Turkce kategori etiketini yaz.',
            'Rakip listesi en guclu ipucudur — kategoriyi onlar tarif eder.',
            `Site: ${site.name} (${site.url})`,
            competitors.length ? `Rakipler: ${competitors.join(', ')}` : '',
            pillars.length ? `Icerik pillar'lari: ${pillars.join(', ')}` : '',
            'Ornek ciktilar: "futbol canli skor platformu", "B2B SaaS analitik", "tuplu dalis okulu"',
          ].filter(Boolean).join('\n'),
        }],
      });
      const label = resp.content
        .filter((b: any) => b.type === 'text')
        .map((b: any) => b.text)
        .join('')
        .trim()
        .replace(/^["'«]|["'».]$/g, '')
        .split('\n')[0]
        ?.slice(0, 60);
      // 2-4 kelime bekleniyor; cumle donduyse guvenme
      if (!label || label.length < 4 || label.split(/\s+/).length > 6) return null;
      return label;
    } catch (err: any) {
      this.log.warn(`${site.id}: customNiche türetilemedi: ${err.message}`);
      return null;
    }
  }

  private async analyzeWithAI(site: any, crawl: CrawlResult): Promise<any> {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    // İlk 10 sayfanın özetini Claude'a ver
    const pageSummaries = crawl.pages.slice(0, 10).map(p =>
      `## ${p.title}\nURL: ${p.url}\nMeta: ${p.metaDescription}\nH1: ${p.h1}\nH2: ${p.h2s.slice(0, 3).join(' | ')}\nText: ${p.textSample.slice(0, 300)}`
    ).join('\n\n---\n\n');

    const prompt = `Aşağıda bir web sitesinin ${crawl.pages.length} sayfasının özeti var. Bu siteyi analiz edip JSON formatında "brain" çıktısı ver.

KRİTİK voice-builder prensipleri (Charlie Hills social-media-skills'ten adapte):
- Marka sesi sadece "tone" değil; aynı zamanda **ne YAPMADIĞI** ile tanımlanır.
- pointOfView: markanın sektörde herkesten farklı düşündüğü şey. Boş geçme.
- offLimits + absencePatterns: markanın asla kullanmadığı yapılar. Site içeriğinde
  hangi ifade/yapı 0 kez geçiyorsa onu listele (örn: em-dash 0/10 sayfada → absence).
- signaturePhrases: site içeriğinde tekrar eden kelimeler/ifadeler. Boş bırakma.

Yukarıdaki prensiplere göre brandVoice'u doldur. Mock değer yazma:

\`\`\`json
{
  "brandVoice": {
    "tone": "samimi-uzman | profesyonel-resmi | eğlenceli | akademik",
    "bannedWords": ["...","..."],
    "examples": ["1-2 örnek paragraf marka sesini gösteren"],
    "pointOfView": "Sektörde herkesin yanlış bildiği şey — bu marka neye karşı, ne savunuyor (1 cümle, kontrarian/distinctive)",
    "brandPromise": "Bu markayı gördüklerinde okurun aklına gelmesi gereken TEK düşünce (1 cümle)",
    "offLimits": ["Asla yazmadığımız konular — örn: politika, rakip kötüleme, kişisel hayat"],
    "signaturePhrases": ["Markanın tekrar tekrar kullandığı 2-4 ifade/kelime"],
    "absencePatterns": ["Asla kullanmadığımız yapılar — örn: 'günümüz dünyasında', 'unutmayalım', em-dash, hashtag, generic başlangıçlar"],
    "hookStyle": "Marka açılışta nasıl hook atar? (kontrarian | data | hikaye | itiraf | gözlem | merak boşluğu)",
    "closingStyle": "Yazıyı nasıl kapatır? (motivasyonel | soru | CTA | gözlem)"
  },
  "personas": [
    {
      "name": "Persona ismi (Türkçe)",
      "age": "yaş aralığı",
      "expertise": "bilgi seviyesi",
      "searchIntent": ["aradığı 3-5 sorgu örneği"],
      "ctaTarget": "?gid=N veya URL"
    }
  ],
  "competitors": [
    {
      "name": "YALIN rakip marka adı, AI cevaplarında geçtiği gibi (örn. 'Ingenico'). Ülke eki, parantez, açıklama YOK ('Ingenico Turkey', 'Hugin (Olivetti)' YANLIŞ)",
      "url": "https://...",
      "strengths": ["..."],
      "weaknesses": ["..."]
    }
  ],
  "seoStrategy": {
    "primaryKeywords": ["3-5 ana anahtar kelime"],
    "topQuestions": ["Google'da aranabilecek 5-8 doğal soru cümlesi (örn: 'X nasıl yapılır?', 'X nedir?')"],
    "aeoQueries": ["ChatGPT/Claude/Gemini gibi AI asistanlara sorulduğunda bu sitenin tavsiye edilmesi beklenen 4-6 spesifik sorgu (markaya değil, çözüme yönelik)"],
    "geoQueries": ["Perplexity/SearchGPT gibi AI aramada kullanıcının yazacağı 4-6 sorgu — 'en iyi X araçları', 'X için alternatif', 'X vs Y' tarzı kıyaslama/liste sorguları"],
    "pillars": [
      {
        "url": "AŞAĞIDAKİ 'Gerçek sayfa URL listesi'nden BİREBİR kopyalanmış yol — uydurma YASAK",
        "name": "pillar adı",
        "clusters": ["cluster makale slug 1", "cluster makale slug 2"]
      }
    ]
  },
  "glossary": [
    { "term": "İngilizce/teknik terim", "translation": "Türkçe karşılığı", "note": "ne zaman kullan" }
  ]
}
\`\`\`

Sadece JSON döndür. Açıklama, kod-fence dışı text yazma.

3-4 persona, 4-6 rakip, 2-4 pillar üret. Site içerik tonunu mevcut kopyaya bakarak belirle.

# Site Adı: ${site.name}
# Site URL: ${site.url}
# Niche (kullanıcı söyledi): ${site.niche ?? 'belirtilmemiş'}${site.customNiche ? `\n# Spesifik kategori: ${site.customNiche}` : ''}
# NOT: Niche 20 secenekli kaba bir listedir ve YANLIS olabilir. Crawl ettigin
# gercek icerik niche ile celisiyorsa ICERIGE guven, niche'i gormezden gel.
# Dil: ${site.language}

# Gerçek sayfa URL listesi (pillars[].url SADECE buradan seçilir, uydurma YASAK):
${crawl.pages.map((p) => `- ${new URL(p.url).pathname}  →  ${p.title || p.h1 || ''}`.trim()).join('\n')}

# Sayfa örnekleri:
${pageSummaries}`;

    const response = await client.messages.create({
      model: process.env.ROUTING_MODEL ?? 'claude-sonnet-5',
      max_tokens: 16000,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content
      .filter(b => b.type === 'text')
      .map((b: any) => b.text)
      .join('\n');

    // JSON parse — code-fence varsa soy
    let json = text.trim();
    const fenceMatch = json.match(/```(?:json)?\s*\n?([\s\S]*?)(?:\n?```|$)/);
    if (fenceMatch) json = fenceMatch[1].trim();
    const firstBrace = json.indexOf('{');
    if (firstBrace > 0) json = json.slice(firstBrace);

    try {
      return JSON.parse(json);
    } catch (err: any) {
      this.log.error(`JSON parse hatası: ${err.message}`);
      // Boş brain ile devam et — kullanıcı manual doldurabilir
      return {
        brandVoice: { tone: 'samimi-uzman', bannedWords: [], examples: [], pointOfView: '', brandPromise: '', offLimits: [], signaturePhrases: [], absencePatterns: [], hookStyle: '', closingStyle: '' },
        personas: [],
        competitors: [],
        seoStrategy: {
          primaryKeywords: [],
          topQuestions: [],
          aeoQueries: [],
          geoQueries: [],
          pillars: [],
        },
        glossary: [],
      };
    }
  }
}
