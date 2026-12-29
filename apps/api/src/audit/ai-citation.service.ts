import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { decrypt } from '@luviai/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuotaService } from '../billing/quota.service.js';
import { withUpgradePath } from '../billing/plan-limit.js';
import { ownerHasPlanFeature } from '../billing/plan-site-filter.js';
import { FREE_TEST_ENGINES, ownerEngines, ownerModelTier } from '../billing/plan-engines.js';
import type { ModelTier } from '../billing/plans.js';
import { promptsPerSiteFor } from '../billing/plans.js';
import { organicRows, promptRunRows, promptRunSummary } from './prompt-run-rows.js';

/** Bir olcumde en cok takip sorusu — prompt-lab.service MAX_RUN_ALL ile ayni (dongusel import olmasin diye kopya) */
const TAKIP_SORU_UST_SINIR = 50;
import { SettingsService } from '../settings/settings.service.js';
import { modelForAudience, type Audience } from '../llm/model-tier.js';
import { normalizeText, foldForMatch, sameLength } from '../common/text-normalize.js';
import { competitorTerms, competitorHitInFolded } from './competitor-match.js';
import { brandAliasesOf, brandMatcher, brandNameOf, resolveSiteBrand, resolveSiteBrandFamily, unbrandedOnly, type BrandFamily, type BrandRef } from './brand-in-query.js';
import { hostMentioned, urlHostMatches, citedPathsFor, registrableDomain, extractAppStoreRefs } from './host-match.js';
import { shareOfVoiceList, rivalsFromCompetitors, type SovObservation } from './share-of-voice.js';
import { citationScore, isErrorProbe, measuredOnly, providerOutcome } from './citation-score.js';
import { ALL_PROVIDERS, COST_PER_PROBE_USD, DAILY_BUDGET_DEFAULT_USD, PER_USER_BUDGET_SHARE, POOL_ENV_KEY, costPerProbe, isGoogleSurface, isUnconfiguredProvider } from './citation-providers.js';
import {
  withProbeRetry, ProviderConfigError, isFatalProviderError,
  PROBE_EXCERPT_CHARS, probeErrorCode, probeErrorExcerpt, safeErrorText, safeReasonToken,
} from './probe-retry.js';
import {
  DATAFORSEO_BASE, GOOGLE_SURFACE_PATH, SURFACE_ABSENT_TEXT, parseOrganicSignal, parseSurfaceResponse, surfaceRequestBody,
  type GoogleOrganicSignal, type GoogleSurface, type SurfaceParse,
} from './google-ai-surfaces.js';
import { MeasurementAllowanceService } from '../billing/measurement-allowance.service.js';
import { noteMeasured } from '../billing/measurement-allowance.js';
import { tekrarSayisiFor } from './citation-repeat.js';
import { saglayiciBasariKaydet, saglayiciKrediHatasiKaydet } from './saglayici-durum.js';
import {
  anthropicKullanim, dataforseoKullanim, geminiKullanim, gercekMaliyetAnahtari, gercekMaliyetUsd, gercekToplamAnahtari, perplexityKullanim,
  responsesKullanim, type KullanimOzeti,
} from './olcum-gercek-maliyet.js';
import { gorunmeAraligi, type GorunmeAraligi } from './visibility-interval.js';
import { answerNapSignal, type AnswerNapSignal } from './local-nap.js';
import {
  SOURCES_VERSION, normalizeSources, anthropicSources, anthropicSearchFailure, geminiSources, openaiSources, perplexitySources,
  type CitationSource, type RawSource,
} from './citation-sources.js';

export type Provider = 'anthropic' | 'gemini' | 'openai' | 'perplexity' | 'xai' | 'deepseek' | 'meta' | 'google_ai_mode' | 'google_ai_overview';

export interface CitationProbe {
  query: string;
  cited: boolean;
  brandMentioned: boolean;
  /** Tam cevap metnindeki magaza referanslari (host-match.extractAppStoreRefs) */
  appStoreRefs?: string[];
  /**
   * SORGUNUN kendisinde marka adi geciyor mu (cevapta degil).
   *
   * Markali sorguda asistanin markayi anmasi neredeyse totolojik; bu yuzden
   * skor, SoV, roadmap, per-page kirilimi ve snapshot sayaclari yalnizca
   * markasiz probe'lardan hesaplanir (unbrandedOnly). Alan buildProbe'da
   * damgalanir — snapshot probes JSON'una da aynen serilestigi icin gecmis
   * kayitlarin hangi yontemle olculdugu buradan anlasilir (alan yoksa kayit
   * eski karisik yontemden kalmadir).
   */
  brandInQuery?: boolean;
  /**
   * Cevapta markanin HANGI adla gectigi: ana ad ya da Site.brandAliases'tan biri (marka
   * ailesi, 22.11.2026; brand-in-query.ts). Anilmadiysa yok. Eski kayitlarda yok.
   */
  brandMatch?: string;
  excerpt?: string;
  /** Marka response'ta hangi paragraf sırasında ilk geçti. 1 = en üstte, daha yüksek = aşağıda, null = hiç geçmedi */
  position?: number | null;
  /** Marka mention'ının tonu (heuristic — anahtar kelime context'ine bakar) */
  sentiment?: 'positive' | 'neutral' | 'negative' | null;
  /**
   * Aynı response'ta hangi rakipler kaç defa anıldı. `beforeBrand` yalniz marka da
   * anildiysa yazilir: rakip metinde markadan once mi gecti ("ilk anilan" sutunu,
   * competitor-visibility.ts). 14.11.2026 oncesi kayitlarda bu alan yok.
   */
  competitors?: Array<{ name: string; mentions: number; positionFirst: number | null; beforeBrand?: boolean }>;
  /** Per-page citation: AI cevabında hangi spesifik sayfa URL'leri alıntılandı (host'umuza ait) */
  citedPages?: string[];
  /**
   * Google yuzeyi (AI Bakisi / AI Modu) bu aramada cevap GOSTERMEDI (google-ai-surfaces.ts).
   * Olcum degildir: "anilmadi" sayilmaz, skora ve sayaclara girmez (citation-score.ts).
   */
  surfaceAbsent?: true;
  /**
   * Yalniz Google AI Bakisi satirinda: ayni aramada sitenin organik sirasi ve
   * bilgi paneli (google-ai-surfaces.ts parseOrganicSignal). Ek istek yok.
   */
  googleOrganic?: GoogleOrganicSignal;
  /**
   * Cevapta gecen BASKA alan adlari — kendi host'umuz ve genel/noise siteler haric.
   * Onceden rakip tespiti YALNIZCA disaridan verilen listeye bakiyordu; public
   * kontrolde o liste bos oldugu icin hicbir zaman rakip bulunamiyordu.
   * Bu alan cevabin kendisinden kesfedilen adaylari tasir.
   */
  mentionedDomains?: string[];
  /**
   * Cevapta markanin gectigi madde/paragrafta yazan telefon/adres (yerel
   * olcum — local-nap.ts). null = cevap incelendi, bulunmadi; alan YOKSA
   * cevap NAP icin incelenmedi (HATA satiri, eski kayit ya da ayristirma hatasi).
   */
  nap?: AnswerNapSignal | null;
  /**
   * Arama yapan saglayicinin cevapta ALINTILADIGI kaynaklar (normalize,
   * tekil, en fazla 20 — citation-sources.ts). Gurultu filtresi yok.
   * Alan YOKSA saglayici kaynak listesi dondurmez (aramasiz) ya da kayit
   * eskidir — ayrim sourcesVersion ile yapilir.
   */
  sources?: CitationSource[];
  /** Kaynak kaydi surumu (citation-sources SOURCES_VERSION); yoksa eski kayit */
  sourcesVersion?: number;
  /**
   * Site olcumunde bu cevabin kacinci tekrardan geldigi (1..N, citation-repeat.ts).
   * Alan YOKSA soru tek kez soruldu (tek turlu olcum ya da SITE_MEASUREMENT_VERSION
   * 6 oncesi kayit).
   */
  tekrar?: number;
}

export interface CitationResult {
  provider: string;
  label: string;
  available: boolean;
  score: number | null;
  probes: CitationProbe[];
  reason?: string;
  source?: 'pool' | 'byok'; // anahtarin nereden geldigi
  /** Aggregate: ortalama position (response içinde ilk mention sırası) */
  avgPosition?: number | null;
  /** Aggregate: sentiment dağılımı */
  sentimentMix?: { positive: number; neutral: number; negative: number; absent: number };
  /** Aggregate: share of voice — marka vs rakip toplam mention'lar */
  shareOfVoice?: Array<{ name: string; mentions: number; pct: number; isBrand?: boolean }>;
  /**
   * Site olcumu (runForSite): bu asistana her soru kac kez soruldu. Kiraci
   * payi yetmezse istenen N'den az olabilir (runProvider). Prompt Lab /
   * runQueries sonuclarinda alan yok.
   */
  tekrar?: number;
  /** Site olcumu: tum tekrarlar uzerinden gorunme sikliginin %95 Wilson araligi (visibility-interval.ts); sayilacak cevap yoksa null */
  gorunme?: GorunmeAraligi | null;
  /**
   * Olcumun yapildigi model kademesi (sahibin planindan — billing/plan-engines.ts); runForSite
   * ve runQueries doldurur. Kaydi yazanlar yontem surumunu bundan damgalar: site olcumu
   * (ai-citation-tracker, audit.service) siteMeasurementVersion, Prompt Lab citationMatchVersion
   * (host-match.ts); alan yoksa 'premium'.
   */
  modelTier?: ModelTier;
}

interface KeyResolution {
  key: string | null;
  source: 'pool' | 'byok' | 'none';
  reason?: string; // 'BYOK_REQUIRED' | 'NO_KEY'
}

export const PROVIDER_LABELS: Record<Provider, string> = {
  anthropic:  'Anthropic Claude',
  gemini:     'Google Gemini',
  openai:     'OpenAI ChatGPT',
  perplexity: 'Perplexity',
  xai:        'xAI Grok',
  deepseek:   'DeepSeek',
  meta:       'Meta AI (Muse)',
  google_ai_mode:     'Google AI Modu',
  google_ai_overview: 'Google AI Bakışı',
};

// Havuz anahtari env adlari (POOL_ENV_KEY) ve probe maliyet tavanlari
// (COST_PER_PROBE_USD) citation-providers.ts'te: kurum karnesi CLI'i ayni
// tablolari servisi yuklemeden okur.

/**
 * Gunluk maliyet sayaci satirinin (ai-cost:<saglayici>:<gun>[:u:<kullanici>])
 * kv_store omru. Sayac yalniz kendi gununde okunur; 3 gun, UTC gun sinirina
 * ve sunucu saat farkina yeterli pay birakir (bkz. addCost).
 */
export const AI_COST_KV_TTL_DAYS = 3;
/** Gercek maliyet sayaclari aylik / yillik karsilastirma icin uzun tutulur */
export const GERCEK_MALIYET_KV_GUN = 400;

/**
 * resolveKey nedenleri — musteriye aynen gosterilir, teknik env adi icermez.
 * "Anahtar" RanksUp'in kendi saglayici anahtari (havuz, POOL_ENV_KEY); BYOK
 * onerilmez: yalniz Kurumsal planda var ve olcum motoru once BYOK'a bakar,
 * yani bu noktaya gelindiyse musterinin anahtari da yok.
 */
/**
 * Bu kurulumda sorulabilir mi. Google yuzeyleri yalniz DataForSEO anahtari (DATAFORSEO_AUTH)
 * tanimliyken listeye girer: anahtar yokken sonucta "Google AI Modu — ölçülmüyor" satiri
 * gostermek, satmadigimiz bir seyi eksik gibi gosterirdi (BYOK da yok). Diger saglayicilar
 * eskisi gibi listede kalir; anahtari yoksa nedenini resolveKey yazar.
 */
export const kurulumdaVar = (provider: Provider, env: NodeJS.ProcessEnv = process.env): boolean =>
  !isGoogleSurface(provider) || !isUnconfiguredProvider(provider, env);

export const noPoolKeyReason = (provider: Provider): string =>
  `${PROVIDER_LABELS[provider]} şu an ölçülmüyor: RanksUp anahtarı tanımlı değil.`;

/**
 * AI Citation Test — site brain icindeki AEO/GEO sorularini gercek LLM lara
 * sorup cevapta site URL veya marka adinin gecip gecmedigini olcer.
 *
 * Score formulu:
 *   citation (URL hostname match) = tam puan (100/probe)
 *   brand mention (yalniz isim)  = yarim puan (50/probe)
 *
 * Sprint BYOK — Hibrit anahtar cozumlemesi:
 *   1. Site BYOK varsa VE sahibin planinda 'byok' varsa onu kullan (kota dusurmez —
 *      kullanicinin kendi parasi); plan dusunce kayitli anahtar kullanilmaz
 *   2. Plan havuzundaysa ortak ENV key'i kullan (kotaya tabi)
 *   3. Yoksa saglayici olculmez; neden "<Saglayici> şu an ölçülmüyor: ..." olur
 *      (resolveKey — noPoolKeyReason)
 */
@Injectable()
export class AiCitationService {
  private readonly log = new Logger(AiCitationService.name);

  // Cost guard — gunluk per-provider hard cap (USD).
  // Sadece havuz (pool) kullanimina uygulanir; BYOK kullanicinin kendi parasi oldugu icin saymaz.
  // Varsayilanlar ve gerekcesi (kiraci payi Profesyonel'in bir gunluk hakkini tasimali):
  // citation-providers.ts DAILY_BUDGET_DEFAULT_USD. Env ile degisir.
  private readonly DAILY_BUDGET_USD: Record<Provider, number> = {
    anthropic:  parseFloat(process.env.AI_BUDGET_ANTHROPIC_USD  ?? String(DAILY_BUDGET_DEFAULT_USD.anthropic)),
    gemini:     parseFloat(process.env.AI_BUDGET_GEMINI_USD     ?? String(DAILY_BUDGET_DEFAULT_USD.gemini)),
    openai:     parseFloat(process.env.AI_BUDGET_OPENAI_USD     ?? String(DAILY_BUDGET_DEFAULT_USD.openai)),
    perplexity: parseFloat(process.env.AI_BUDGET_PERPLEXITY_USD ?? String(DAILY_BUDGET_DEFAULT_USD.perplexity)),
    xai:        parseFloat(process.env.AI_BUDGET_GROK_USD       ?? String(DAILY_BUDGET_DEFAULT_USD.xai)),
    deepseek:   parseFloat(process.env.AI_BUDGET_DEEPSEEK_USD   ?? String(DAILY_BUDGET_DEFAULT_USD.deepseek)),
    meta:       parseFloat(process.env.AI_BUDGET_META_USD       ?? String(DAILY_BUDGET_DEFAULT_USD.meta)),
    google_ai_mode:     parseFloat(process.env.AI_BUDGET_GOOGLE_USD ?? String(DAILY_BUDGET_DEFAULT_USD.google_ai_mode)),
    google_ai_overview: parseFloat(process.env.AI_BUDGET_GOOGLE_USD ?? String(DAILY_BUDGET_DEFAULT_USD.google_ai_overview)),
  };

  // Probe basina maliyet TAVANI — tablo ve gerekceleri citation-providers.ts'te
  // (MATEMATIKSEL UST SINIR olmak zorunda; model, max_tokens ya da max_uses
  // degisince ORADA guncellenir). Kurum karnesi CLI'i on tahminini ayni
  // tablodan yapar; kopya tutulmaz.
  private readonly COST_PER_PROBE_USD: Readonly<Record<Provider, number>> = COST_PER_PROBE_USD;

  // Saglayici modelleri env ile degistirilebilir — saglayicilar model
  // kaldirdiginda (Groq llama-3.3-70b-versatile, Agustos 2026) kod
  // degisikligi gerekmesin.
  private readonly MODELS = {
    anthropic: process.env.ANTHROPIC_CITATION_MODEL ?? 'claude-opus-5-5',
    // 11.11.2026 (canli deneme, kobipratik.com — ~/Desktop/model-denemesi-sonuc.txt):
    //  - Gemini: gemini-2.5-flash 01.12.2026'da gemini-3.5-flash-lite'a yonlendiriliyor; yeni model
    //    daha ucuz (soru basina 0.019 USD; eskisi 0.039), daha hizli ve eskisindeki "dusunme butun
    //    cikti hakkini yedi, cevap bos" (MAX_TOKENS) sorununu gostermedi. Iki kademede de ayni:
    //    ust modeller olcume uygun cikmadi (3.8-flash arama yapmadi, 4-carbon soru basina ~51 sn).
    //  - ChatGPT: gpt-4o-mini 14.01.2027'de kapaniyor. Profesyonel ve ustu amiral modelle
    //    (gpt-6-astra, soru basina ~0.16 USD); Baslangic ve deneme MODELS_STANDARD'daki hizli modelle.
    gemini:    process.env.GEMINI_CITATION_MODEL    ?? 'gemini-3.5-flash-lite',
    openai:    process.env.OPENAI_CITATION_MODEL    ?? 'gpt-6-astra',
    // Web aramali olcum (Kasim 2026): saglayicilarin resmi arama orneklerindeki modeller
    xai:       process.env.XAI_CITATION_MODEL       ?? 'grok-4.7',
    deepseek:  process.env.DEEPSEEK_CITATION_MODEL  ?? 'deepseek-v4-pro',
    // dev.meta.ai/docs/search-grounding ornek modeli (11.11.2026)
    meta:      process.env.META_CITATION_MODEL      ?? 'muse-spark-1.3',
  };

  /**
   * 'standard' kademe (Baslangic paketi, deneme ve ana sayfadaki ucretsiz test —
   * billing/plan-engines.ts): saglayicinin hizli/ucuz modeli. Sahip yonergesi (11.11.2026):
   * "Baslangic hesapli is, premium kalite isi; zarar etmeyelim". Burada olmayan saglayici iki
   * kademede de MODELS'teki modelle olculur (Gemini ve Perplexity'de olcume uygun bir ust model
   * yok; Grok, DeepSeek ve Muse yalniz Profesyonel ve ustunde). Model degisince probe tavani da
   * degisir: citation-providers.ts COST_PER_PROBE_USD_STANDARD.
   */
  private readonly MODELS_STANDARD: Partial<Record<keyof AiCitationService['MODELS'], string>> = {
    anthropic: process.env.ANTHROPIC_CITATION_MODEL_STANDARD ?? 'claude-haiku-5-5',
    // gpt-6-luna: soru basina ~0.011 USD (canli deneme 11.11.2026)
    openai:    process.env.OPENAI_CITATION_MODEL_STANDARD ?? 'gpt-6-luna',
  };

  /**
   * 'mid' kademe (Buyume paketi, 30.11.2026, sahip: "Opus 5.5 değil daha alt bir model; ChatGPT'de
   * Astra değil daha alt"): saglayicinin orta modeli. Fiyatlar (satici sayfalari, 30.11.2026):
   * Claude Sonnet 5.5 $2 / $10 per 1M (Opus 5.5'in yarisi); GPT-6.1 Terra $1 / $5 per 1M (Astra
   * $10 / $50). Terra canli denemede (11.11.2026, 3 soru) soru basina ~0.025 USD. Burada olmayan
   * saglayici MODELS'teki modelle olculur (Gemini, Perplexity, DeepSeek, Muse uc kademede ayni).
   * Probe tavani: citation-providers.ts COST_PER_PROBE_USD_MID.
   */
  private readonly MODELS_MID: Partial<Record<keyof AiCitationService['MODELS'], string>> = {
    anthropic: process.env.ANTHROPIC_CITATION_MODEL_MID ?? 'claude-sonnet-5-5',
    openai:    process.env.OPENAI_CITATION_MODEL_MID ?? 'gpt-6.1-terra',
  };

  private modelFor(provider: keyof AiCitationService['MODELS'], tier: ModelTier): string {
    const kademe = tier === 'standard' ? this.MODELS_STANDARD[provider] : tier === 'mid' ? this.MODELS_MID[provider] : undefined;
    return kademe ?? this.MODELS[provider];
  }

  /**
   * buildProbe'un inceledigi cevap metninin TAMAMI — yalniz bellekte.
   *
   * NEDEN: probe.excerpt ilk 220 karakter; Product Radar onerilen urunleri bu
   * kirpintidan cikariyordu ve listenin alt siralarindaki markalar hic
   * gorunmuyordu (rakipler sistematik olarak eksik raporlaniyordu).
   *
   * NEDEN WeakMap (probe'a alan degil): probe nesneleri snapshot, audit JSON'u,
   * GeoPromptRun ve API cevaplarina oldugu gibi serilestiriliyor. Metin probe'un
   * bir alani olsaydi tek bir unutulan yerde kalici kayda ya da anonim cevaba
   * sizardi. Burada nesne kimligine bagli: JSON.stringify / spread / Prisma
   * goremez, probe birakilinca metin de cop toplanir.
   */
  private readonly answerTexts = new WeakMap<CitationProbe, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly quota: QuotaService,
    private readonly settings: SettingsService,
    private readonly allowance: MeasurementAllowanceService,
  ) {}

  // ────────────────────────────────────────────────────────────
  //  KEY RESOLUTION (BYOK > Pool > None)
  // ────────────────────────────────────────────────────────────
  /**
   * Bu site icin bu provider'a hangi key kullanilacak?
   * 1) BYOK varsa VE site sahibinin planinda 'byok' varsa onu (verified olmasa
   *    bile dener; ilk kayitta zaten test edilmis olur)
   * 2) Plan havuzundaysa ENV key'i
   * 3) Yoksa null + reason
   *
   * @param role Site sahibinin rolu — ADMIN rota kapilarinda oldugu gibi muaf.
   */
  private async resolveKey(siteId: string, provider: Provider, plan: string, role?: string): Promise<KeyResolution> {
    // 1) BYOK — yalniz plan izin veriyorsa. NEDEN: kapi yalniz anahtar KAYDINDA
    // (site-ai-keys upsertKey) idi; Kurumsal'da anahtar baglayip sonra plani
    // dusen kullanicinin kayitli anahtarlari kullanilmaya devam ediyordu. Aylik
    // kota dolunca olcum BYOK saglayicilariyla surdugu icin bu, calistirma
    // tavanini tamamen asmak demekti. Anahtar silinmez; plan yukselince yine
    // kullanilir. Plan yoksa havuz yoluna (kotaya tabi) duser.
    if (this.byokAllowed(plan, role)) {
      try {
        const byok = await this.prisma.siteAiProviderKey.findUnique({
          where: { siteId_provider: { siteId, provider } },
        });
        if (byok) {
          const key = decrypt(byok.enc);
          if (key) return { key, source: 'byok' };
        }
      } catch (err: any) {
        this.log.warn(`BYOK lookup fail (${siteId}/${provider}): ${err.message}`);
      }
    }

    // 2) ENV key varsa pool olarak kullan (operatör ENV'e koyduysa bu provider'ı havuza dahil etmiş demektir).
    // Plan pool kontrolü hâlâ getProviderStatus'ta inPool sinyali olarak kullanılır,
    // ama runtime'da bir ENV key varsa kotaya tabi şekilde çalıştırılır.
    const envKey = process.env[POOL_ENV_KEY[provider]];
    if (envKey) return { key: envKey, source: 'pool' };

    // Buradan sonrasi musteriye neden olarak gider (panel ve olcum gecmisi):
    // teknik env adi yazilmaz. Eski metinler "<ENV> env yok" ve "kendi API
    // anahtarini bagla (BYOK)" idi; BYOK yalniz Kurumsal planda ve Meta icin
    // hic yok (site-ai-keys.service VALID_PROVIDERS).
    // Plan listesinde olsun olmasin (Meta AI PLAN_POOL_PROVIDERS'ta yok) eksik
    // olan RanksUp anahtaridir; neden metni ayni.
    return { key: null, source: 'none', reason: noPoolKeyReason(provider) };
  }

  /** Site sahibinin planinda BYOK var mi (ADMIN muaf) — resolveKey ve getProviderStatus ayni kurali kullanir */
  private byokAllowed(plan: string, role?: string): boolean {
    return ownerHasPlanFeature({ plan, role }, 'byok');
  }

  /**
   * UI icin: bu site/plan kombinasyonunda hangi provider havuzda, hangisi BYOK gerektiriyor?
   */
  async getProviderStatus(siteId: string, plan: string, role?: string, disabledEngines?: unknown): Promise<Array<{
    provider: Provider;
    label: string;
    inPool: boolean;
    hasByok: boolean;
    byokVerified: boolean;
    byokPrefix?: string;
    byokError?: string;
    effectiveSource: 'pool' | 'byok' | 'none';
  }>> {
    const byokRows = await this.prisma.siteAiProviderKey.findMany({ where: { siteId } });
    const byokMap = new Map(byokRows.map(r => [r.provider, r]));
    const pool = this.quota.getPlanPool(plan);
    // Kayitli anahtar plan izin vermiyorsa ETKIN kaynak degildir (resolveKey
    // ile ayni kural); yoksa kota karari "BYOK var, devam" deyip havuzsuz
    // calistirmaya izin verir ya da olculemeyecek saglayiciyi bekler.
    const byokOn = this.byokAllowed(plan, role);
    const kapsam = new Set<Provider>(ownerEngines({ plan, role, disabledEngines }));

    const providers: Provider[] = ALL_PROVIDERS.filter((p) => kurulumdaVar(p));
    return providers.map(provider => {
      const byok = byokMap.get(provider);
      const hasEnvKey = !!process.env[POOL_ENV_KEY[provider]];
      // inPool plan listesini bilgi olarak tasir; ETKIN kaynak olcum motorunun
      // resolveKey kuraliyla ayni olmali: BYOK > RanksUp env anahtari > yok.
      // Plan listesinde olup env anahtari olmayan saglayici 'pool' sayilirsa
      // kota karari olculemeyen bir saglayiciyi olculuyor sanir.
      // Plan kapsami (11.11.2026): Baslangic ve denemede olculmeyen asistan ne havuzda
      // ne de etkin kaynak sayilir — yoksa kota karari ve panel rozeti olculmeyecek bir
      // asistani olculuyor gosterir. Kural olcum motoruyla ayni (ownerEngines).
      const inPlan = kapsam.has(provider);
      const inPool = inPlan && (pool.includes(provider) || hasEnvKey);
      const effective: 'pool' | 'byok' | 'none' = !inPlan ? 'none' : (byok && byokOn ? 'byok' : (hasEnvKey ? 'pool' : 'none'));
      return {
        provider,
        label: PROVIDER_LABELS[provider],
        inPool,
        hasByok: !!byok,
        byokVerified: byok?.verified ?? false,
        byokPrefix: byok?.prefix,
        byokError: byok?.lastError ?? undefined,
        effectiveSource: effective,
      };
    });
  }

  // ────────────────────────────────────────────────────────────
  //  BUDGET GUARD (havuz icin gunluk USD cap)
  // ────────────────────────────────────────────────────────────
  /** Tek bir kiracinin gunluk havuzdan alabilecegi azami pay — citation-providers.ts */
  private readonly PER_USER_BUDGET_SHARE = PER_USER_BUDGET_SHARE;

  private costKey(provider: Provider, day: string, userId?: string): string {
    return userId ? `ai-cost:${provider}:${day}:u:${userId}` : `ai-cost:${provider}:${day}`;
  }

  /**
   * ANONIM landing/rehber testinin gunluk harcama defteri — havuz tavanlarindan
   * AYRI (sahip karari 25.10.2026: gunde 10 USD, PUBLIC_CITATION_DAILY_BUDGET_USD).
   * runPublicProbes uyelerin yollarinda da (ASO Prompt Lab, tam rapor kilidi)
   * kullanildigi icin defteri runPublicProbes degil, anonim cagiran
   * (public-citation.service.ts check, source 'manual') yazar.
   */
  publicAnonCostKey(day = new Date().toISOString().slice(0, 10)): string {
    return `ai-cost:public-anon:${day}`;
  }

  /** Bugun anonim testlere yazilan toplam (USD) */
  async readPublicAnonSpent(): Promise<number> {
    return this.readSpent(this.publicAnonCostKey());
  }

  /** Anonim test harcamasini deftere ekler (hata olcumu bozmaz, loglanir) */
  async addPublicAnonSpend(cost: number): Promise<void> {
    if (!(cost > 0)) return;
    await this.bumpCostKey(this.publicAnonCostKey(), cost);
  }

  /**
   * Bir anonim testin TAVAN maliyeti: testin sordugu (yapilandirilmis) asistanlar x soru sayisi.
   * Anonim test dort asistana 'standard' kademeyle sorar (billing/plan-engines FREE_TEST_ENGINES;
   * public-citation.service check) — tavan da o kapsamin.
   */
  plannedPublicCost(queryCount: number): number {
    const providers: Provider[] = [...FREE_TEST_ENGINES];
    let usd = 0;
    for (const p of providers) {
      if (!process.env[POOL_ENV_KEY[p]] || isUnconfiguredProvider(p)) continue;
      usd += costPerProbe(p, 'standard') * queryCount;
    }
    return usd;
  }

  private async readSpent(key: string): Promise<number> {
    const row = await this.prisma.kvStore.findUnique({ where: { key } }).catch(() => null);
    const n = parseFloat(((row as any)?.value as string) ?? '0');
    return Number.isFinite(n) ? n : 0;
  }

  /**
   * Hem global havuz hem de kiracinin adil payi kontrol edilir.
   * Ikisinden biri asilirsa bu saglayici o gun icin kapanir.
   */
  private async isOverBudget(provider: Provider, plannedProbes: number, userId?: string, tier: ModelTier = 'premium'): Promise<boolean> {
    const cap = this.DAILY_BUDGET_USD[provider];
    if (!cap) return false;
    const today = new Date().toISOString().slice(0, 10);
    const unit = costPerProbe(provider, tier);
    const planned = unit * plannedProbes;

    const globalSpent = await this.readSpent(this.costKey(provider, today));
    if (globalSpent + planned > cap) return true;

    if (userId) {
      const userCap = cap * this.PER_USER_BUDGET_SHARE;
      const userSpent = await this.readSpent(this.costKey(provider, today, userId));
      if (userSpent + planned > userCap) {
        this.log.log(`[${userId}] ${provider} gunluk adil pay siniri asildi (${userCap.toFixed(2)} USD)`);
        return true;
      }
    }
    return false;
  }

  /**
   * Maliyeti hem global hem kullanici defterine ATOMIK yazar.
   * Onceden oku-degistir-yaz yapiliyordu; es zamanli istekler birbirinin
   * yazimini eziyor ve harcama oldugundan dusuk gorunuyordu.
   *
   * SURE (expiresAt): sayac anahtari gunu tasir ve yalniz O GUN okunur
   * (isOverBudget, getTodayCosts). Eskiden expiresAt yazilmiyordu; her
   * saglayici x gun (x kullanici) icin bir satir kv_store'da sonsuza dek
   * kaliyordu. Artik AI_COST_KV_TTL_DAYS sonra KvSweepCron (common/kv-sweep.cron.ts)
   * siler. Sure gunun bitiminden en az 2 gun sonra doldugu icin bugunun
   * sayaci okunurken asla silinmez — sayac anlami degismez.
   */
  private async addCost(provider: Provider, probeCount: number, userId?: string, tier: ModelTier = 'premium'): Promise<number> {
    if (probeCount === 0) return 0;
    const today = new Date().toISOString().slice(0, 10);
    const cost = costPerProbe(provider, tier) * probeCount;
    if (cost === 0) return 0;

    const keys = [this.costKey(provider, today)];
    if (userId) keys.push(this.costKey(provider, today, userId));

    for (const key of keys) await this.bumpCostKey(key, cost, provider);
    return cost;
  }

  /**
   * Gercek maliyet kaydi (olcum-gercek-maliyet.ts). Yalniz HAVUZ anahtari (BYOK'u musteri oder);
   * olcum yolunu bekletmez, hata yutulur. Tabloda olmayan model bir kez loglanir.
   */
  private gercekKaydet(provider: Provider, model: string, key: string, k: KullanimOzeti): void {
    if (!key || key !== process.env[POOL_ENV_KEY[provider]]) return;
    const usd = gercekMaliyetUsd(model, k);
    if (usd === null) {
      if (!this.fiyatsizModeller.has(model)) {
        this.fiyatsizModeller.add(model);
        this.log.warn(`Gercek maliyet: ${model} fiyat tablosunda yok (olcum-gercek-maliyet.ts) — kayit atlandi`);
      }
      return;
    }
    if (usd <= 0) return;
    void this.bumpCostKey(gercekMaliyetAnahtari(provider, new Date().toISOString().slice(0, 10)), usd, 'gercek', GERCEK_MALIYET_KV_GUN);
    // Kumulatif toplam: admin "tahmini bakiye" girisinden bu yana harcamayi gun bolunmeden verir
    void this.bumpCostKey(gercekToplamAnahtari(provider), usd, 'gercek-toplam', 3650);
  }

  private readonly fiyatsizModeller = new Set<string>();

  /** kv_store sayacina atomik ekleme (addCost ve anonim defter ortak) */
  private async bumpCostKey(key: string, cost: number, label = 'public-anon', ttlGun: number = AI_COST_KV_TTL_DAYS): Promise<void> {
    try {
      // MySQL ON DUPLICATE KEY UPDATE — tek ifadede oku+topla+yaz. Zamanlar
      // UTC_TIMESTAMP ile: Prisma DateTime'i UTC saklar ve sweep UTC "simdi"
      // ile karsilastirir; NOW() oturum saat dilimine baglidir.
      await this.prisma.$executeRawUnsafe(
        'INSERT INTO `kv_store` (`key`, `value`, `expiresAt`, `updatedAt`) ' +
        `VALUES (?, ?, UTC_TIMESTAMP(3) + INTERVAL ${Math.round(ttlGun)} DAY, UTC_TIMESTAMP(3)) ` +
        'ON DUPLICATE KEY UPDATE `value` = CAST(CAST(`value` AS DECIMAL(18,8)) + ? AS CHAR), ' +
        `\`expiresAt\` = UTC_TIMESTAMP(3) + INTERVAL ${Math.round(ttlGun)} DAY, \`updatedAt\` = UTC_TIMESTAMP(3)`,
        key, String(cost), cost,
      );
    } catch (err: any) {
      this.log.warn(`addCost(${label}) fail: ${err.message}`);
    }
  }

  // ────────────────────────────────────────────────────────────
  //  DIS OLCUM YOLLARI ICIN ORTAK KAPI (GEO heatmap, App Prompt Lab)
  // ────────────────────────────────────────────────────────────
  // NEDEN: bu iki yol saglayicilara RanksUp havuz anahtariyla soruyor ama
  // runForSite/runQueries'den gecmiyordu; ne aylik calistirma tavani (kota)
  // ne de gunluk havuz butcesi (isOverBudget/addCost) uygulanıyordu. Tek
  // istekte 20 soru x 4 saglayici kota dusmeden kosabiliyordu. Kural tek
  // yerde kalsin diye ayni ozel yardimcilar disari acilir; yeni bir kural
  // yazilmaz.

  /**
   * Havuz butce kapisi (global + kiraci payi) — runProvider'daki kontrolun aynisi.
   * `tier`: deftere yazilacak probe tavaninin kademesi (varsayilan 'premium'). Web aramasiz
   * soran yollar (GEO heatmap) 'standard' verir: ust model + web aramasi tavaniyla
   * (ChatGPT 0.50 USD / soru) sayilirsa 20 soruluk izgara deftere 10 USD yazar ve ayni gunun
   * olcumunu kiraci payindan dusurur.
   */
  async poolBudgetExceeded(provider: Provider, plannedProbes: number, userId?: string, tier: ModelTier = 'premium'): Promise<boolean> {
    return this.isOverBudget(provider, plannedProbes, userId, tier);
  }

  /** Havuz maliyetini gunluk deftere yazar (global + kiraci) — runProvider ile ayni; `tier` kapidakiyle ayni olmali */
  async recordPoolCost(provider: Provider, probeCount: number, userId?: string, tier: ModelTier = 'premium'): Promise<number> {
    return this.addCost(provider, probeCount, userId, tier);
  }

  /**
   * Butce asiminda musteriye gosterilen neden (runProvider ile ayni metin).
   * Tutar ve kendi anahtar (BYOK) onerisi YAZILMAZ (11.11.2026): eski metin global tavani basiyordu
   * (asilan cogu zaman kiracinin payi) ve kendi anahtarini her plana oneriyordu (BYOK yalniz
   * Kurumsal'da). Musterinin yapabilecegi tek sey ertesi gun yeniden denemek.
   */
  poolBudgetReason(_provider: Provider): string {
    return 'Bu asistan için bugünkü ölçüm sınırına ulaşıldı; yarın yeniden ölçülebilir.';
  }

  /**
   * Calistirma ONCESI aylik hak kontrolu: `needed` calistirma kalmadiysa 403.
   *
   * Sayim kurali fiyat kartindaki gibi: "AI testi 1 çalıştırma, Prompt Lab'de
   * her soru ve her dal 1" — GEO heatmap'te soru basina 1, App Prompt Lab'de
   * sorulan soru basina 1. Kismi calistirma yapilmaz: kullanici kac hak
   * gerektigini ve kac hakki kaldigini gorur, soru sayisini kendisi azaltir.
   * Hak yeni ayda sifirlanir (QuotaService.maybeResetCitationQuota).
   */
  async assertCitationRuns(userId: string, needed: number, label: string): Promise<void> {
    if (!(needed > 0)) return;
    const q = await this.quota.checkCitationQuota(userId);
    if (q.remaining >= needed) return;
    // Hak tamamen bittiyse AI testiyle AYNI duvar (QuotaService.citationQuotaError): plan
    // siniri 403'u (kod + yukseltme yolu), panel plan penceresini acar. Eskiden buradaki duz
    // 403 kirmizi bildirim olarak kaliyor ve her hesaba "planını yükseltebilirsin" diyordu.
    // byokNote false: isi haritasi ve uygulama soru laboratuvari kendi anahtari kullanmaz.
    if (q.remaining <= 0) throw await this.quota.citationQuotaError(userId, q, { byokNote: false });
    // Hak var ama bu calistirmaya yetmiyor: musterinin kendi cozumu var (soru sayisini
    // azaltmak), pencere acilmaz; ust plan yola gore ayrica soylenir (en ust planda soylenmez).
    throw new ForbiddenException(
      withUpgradePath(
        `${label} bu çalıştırmada ${needed} AI görünürlük çalıştırması kullanır; bu ay ${q.remaining} hakkın kaldı (${q.used}/${q.limit}). ` +
        'Soru sayısını azaltarak devam edebilirsin.',
        // Onerilen plan bu calistirmayi KALDIRMALI: aylik hakki kullanilan + gereken kadar olmali
        await this.quota.citationUpgradeFor(userId, q.limit, q.used + needed - 1),
      ),
    );
  }

  /** Olculen calistirma sayisi kadar hak dus (QuotaService yalniz +1 artirir) */
  async consumeCitationRuns(userId: string, count: number): Promise<void> {
    for (let i = 0; i < count; i++) {
      try { await this.quota.incrementCitationUsage(userId); } catch { /* noop — runForSite ile ayni */ }
    }
  }

  async getTodayCosts(): Promise<Record<string, { spent: number; cap: number }>> {
    const today = new Date().toISOString().slice(0, 10);
    const out: Record<string, { spent: number; cap: number }> = {};
    for (const provider of Object.keys(this.DAILY_BUDGET_USD) as Provider[]) {
      const row = await this.prisma.kvStore.findUnique({ where: { key: `ai-cost:${provider}:${today}` } }).catch(() => null);
      const spent = parseFloat(((row as any)?.value as string) ?? '0');
      out[provider] = { spent, cap: this.DAILY_BUDGET_USD[provider] };
    }
    return out;
  }

  // ────────────────────────────────────────────────────────────
  //  ORTAK BAGLAM COZUMLEME (runForSite + runQueries paylasir)
  // ────────────────────────────────────────────────────────────
  /**
   * Brand resolution — site.name cok kisa (orn "ai") veya genericse hostname'in
   * ana parcasini kullan. "ai" gibi 2 harfli string'i AI kelimesinden ayirt edemeyiz.
   */
  private resolveBrand(name: string | null, url: string): string {
    // Kural brand-in-query.ts'te — olcum, satir yazimi ve geri doldurma
    // script'i ayni fonksiyonu kullanmali.
    return resolveSiteBrand(name, url);
  }

  /**
   * Olcumde aranan marka ailesi: ana ad (resolveBrand ile ayni kural) + Site.brandAliases.
   * Diger ad yoksa sonuc eski tek adli olcumle birebir ayni (brand-in-query.ts MARKA AILESI).
   */
  private resolveBrandFamily(site: { name: string | null; url: string; brandAliases?: unknown }): BrandFamily {
    return resolveSiteBrandFamily(site);
  }

  /**
   * Sitenin marka adi — olcumde kullanilanin AYNISI.
   *
   * PromptLabService satir yazarken "soruda marka gecti mi" sorusunu
   * cevaplamak icin bunu cagirir. Ayni cozumleme kuralindan gecmesi sart:
   * cevapta aranan marka ile soruda aranan marka farkli olursa markasiz
   * gorunurluk metrigi kendi icinde tutarsiz olur.
   */
  async brandForSite(siteId: string): Promise<string> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { name: true, url: true },
    });
    if (!site) return '';
    return this.resolveBrand(site.name, site.url);
  }

  /** Rakip listesi — brain'den + ASO modulunden (aso_competitors tablosu varsa) */
  private async resolveCompetitors(siteId: string, brain: any, brand: BrandRef): Promise<string[]> {
    const competitors: string[] = [];
    const brainComps: any = brain?.competitors;
    if (Array.isArray(brainComps)) {
      for (const c of brainComps) {
        const name = typeof c === 'string' ? c : (c && typeof c === 'object' ? c.name : null);
        if (name && typeof name === 'string') competitors.push(name);
      }
    }
    try {
      const asoComps = await this.prisma.$queryRawUnsafe<Array<{ name: string }>>(
        `SELECT DISTINCT name FROM aso_competitors WHERE siteId = ? AND isActive = 1 LIMIT 20`,
        siteId,
      ).catch(() => []);
      for (const c of asoComps ?? []) if (c.name) competitors.push(c.name);
    } catch { /* table yoksa sessiz geç */ }
    // Marka ailesinden bir adi tasiyan "rakip" (Token icin "Beko (Arcelik)") rakip degildir:
    // hem ses payinda markaya karsi sayilir hem cevapta markanin kendisi rakip diye isaretlenirdi.
    const aile = brandAliasesOf(brand).length > 0 ? brandMatcher({ name: brandNameOf(brand), aliases: brandAliasesOf(brand) }) : null;
    const ad = brandNameOf(brand).toLowerCase();
    return Array.from(new Set(
      competitors.map((c) => c.trim()).filter((c) => c.length >= 3 && c.toLowerCase() !== ad && !(aile && aile.inText(c))),
    ));
  }

  // ────────────────────────────────────────────────────────────
  //  PROMPT LAB GIRISI — acikca verilen sorgulari calistir
  // ────────────────────────────────────────────────────────────
  /**
   * Brain'den turetilen sorgular yerine KULLANICININ verdigi sorgu setini
   * calistirir. Prompt Lab ve fan-out olcumleri bunu kullanir; key cozumleme,
   * butce guard'i ve kota mantigi runForSite ile ayni yoldan gecer.
   *
   * @param providers Bos birakilirsa 7 saglayicinin hepsi denenir. Fan-out
   *                  olcumu bunu daraltir — dal sayisi carpani maliyeti patlatir.
   */
  async runQueries(
    siteId: string,
    queries: string[],
    opts: { providers?: Provider[]; trigger?: 'user' | 'system' } = {},
  ): Promise<CitationResult[]> {
    if (queries.length === 0) return [];
    // runForSite ile AYNI iki mod: 'system' = platformun kendi otomasyonu
    // (remeasure takip kosumlari) — kota ne kontrol edilir ne tuketilir.
    const trigger = opts.trigger ?? 'user';

    try {
      const flag = await this.prisma.appSetting.findUnique({ where: { key: 'AI_GLOBAL_DISABLED' } });
      if (flag && (flag.value === '1' || flag.value === 'true')) {
        this.log.warn(`[${siteId}] Prompt Lab probe atlandi: AI_GLOBAL_DISABLED=1`);
        return [];
      }
    } catch { /* tablo yoksa devam et */ }

    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      include: { brain: true, user: { select: { id: true, plan: true, role: true, disabledEngines: true } } },
    });
    if (!site) return [];

    const plan = site.user.plan;
    const brand = this.resolveBrandFamily(site);
    const competitors = await this.resolveCompetitors(siteId, site.brain, brand);

    // Plan kapsami (11.11.2026): Baslangic ve deneme dort asistanla olculur; cagiranin
    // istedigi liste de (Prompt Lab dallari, fan-out) kapsamla kesisir.
    const kapsam = new Set<Provider>(ownerEngines({ plan, role: site.user.role, disabledEngines: site.user.disabledEngines }));
    const istenen: Provider[] = opts.providers?.length
      ? opts.providers
      : [...ALL_PROVIDERS];
    const providers: Provider[] = istenen.filter((p) => kapsam.has(p) && kurulumdaVar(p));

    // KOTA ZORLAMASI — havuz anahtari kullanacak bir provider varsa kotayi
    // GERCEKTEN uygula. Ilk surumde burada yalnizca incrementCitationUsage
    // vardi; yani sayac artiyordu ama limit hicbir zaman bloklamiyordu ve
    // kotasi dolmus kullanici Prompt Lab uzerinden sinirsiz LLM cagrisi
    // yapabiliyordu (operatorun havuz butcesinden).
    const status = await this.getProviderStatus(siteId, plan, site.user.role, site.user.disabledEngines).catch(() => []);
    const poolProviders = new Set(
      status.filter((s: any) => s.effectiveSource === 'pool').map((s: any) => s.provider),
    );
    const usesPool = providers.some((p) => poolProviders.size === 0 || poolProviders.has(p));

    let poolAllowed = true;
    if (usesPool && trigger === 'user') {
      try {
        await this.quota.enforceCitationQuota(site.userId);
      } catch (err: any) {
        // Kota dolu — havuzu kullanma. BYOK anahtari olan provider'lar
        // kullanicinin kendi parasi oldugu icin calismaya devam eder.
        this.log.log(`[${siteId}] Citation kotasi dolu, sadece BYOK provider'lar calisacak: ${err.message}`);
        poolAllowed = false;
      }
    }

    const effectiveProviders = poolAllowed
      ? providers
      : providers.filter((p) => !poolProviders.has(p));

    if (effectiveProviders.length === 0) {
      return providers.map((provider) => ({
        provider,
        label: PROVIDER_LABELS[provider],
        available: false,
        score: null,
        probes: [],
        reason: 'Aylik citation kotasi doldu — plani yukseltin veya kendi API anahtarinizi (BYOK) ekleyin',
        source: 'pool' as const,
      }));
    }

    const results = await this.measured(trigger, site.user, () => Promise.all(
      effectiveProviders.map(p => this.runProvider(p, siteId, plan, brand, site.url, queries, competitors, site.userId, site.user.role)),
    ), siteId);

    // Havuz kullanan basarili test varsa kota +1 (runForSite ile ayni davranis; sistem kosumu saymaz)
    if (trigger === 'user' && results.some(r => r.source === 'pool' && this.hasRealProbes(r))) {
      try { await this.quota.incrementCitationUsage(site.userId); } catch { /* noop */ }
    }
    // Kademe damgasi (runForSite ile ayni): satiri yazan (Prompt Lab persistRuns) yontem
    // surumunu bundan damgalar — host-match citationMatchVersion
    const modelTier = ownerModelTier({ plan, role: site.user.role });
    return results.map((r) => ({ ...r, modelTier }));
  }

  // ────────────────────────────────────────────────────────────
  //  ANA GIRIS NOKTASI
  // ────────────────────────────────────────────────────────────
  /**
   * Brain'den turetilen sorgularla site gorunurlugunu olcer.
   *
   * @param opts.trigger Cagriyi kim baslatti — kota davranisini bu belirler.
   *   'user'   (VARSAYILAN) kullanici bir dugmeye basti; aylik citation kotasi
   *            gercekten dayatilir ve basarili calistirma sayaci +1 artar.
   *   'system' platformun kendi otomasyonu (gunluk cron / otomatik izleme);
   *            kota ne kontrol edilir ne de tuketilir.
   * @param opts.tekrar Her soru her asistana kac kez sorulur. Verilmezse
   *   site sahibinin planina gore citation-repeat.ts (CITATION_TEKRAR,
   *   varsayilan 3; deneme planinda 1 — gerekce orada). Tekrar sayisi kota ve
   *   haftalik hakki DEGISTIRMEZ (olcum basina 1); havuz butcesi tur basina sayilir.
   */
  /**
   * GEO Lab'deki aktif takip sorulari (uygulama sorulari haric), planin / hesabin soru tavani kadar.
   * Okunamazsa bos liste: olcum marka beynine duser, kesilmez.
   */
  private async trackedQueries(
    siteId: string,
    user: { plan?: string | null; role?: string | null; promptsPerSiteOverride?: number | null },
  ): Promise<Array<{ id: string; text: string }>> {
    try {
      const ozel = user?.promptsPerSiteOverride;
      const tavan = user?.role === 'ADMIN'
        ? TAKIP_SORU_UST_SINIR
        : Math.min(TAKIP_SORU_UST_SINIR, typeof ozel === 'number' && ozel > 0 ? ozel : promptsPerSiteFor(user?.plan));
      const rows = await (this.prisma as any).geoPrompt.findMany({
        where: { siteId, isActive: true, trackedAppId: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, text: true },
        take: tavan,
      });
      const gorulen = new Set<string>();
      const out: Array<{ id: string; text: string }> = [];
      for (const r of (rows ?? []) as Array<{ id: string; text: string }>) {
        const text = String(r.text ?? '').trim();
        if (!text || gorulen.has(text)) continue;
        gorulen.add(text);
        out.push({ id: r.id, text });
      }
      return out;
    } catch {
      return [];
    }
  }

  async runForSite(
    siteId: string,
    maxProbes = 5,
    opts: { trigger?: 'user' | 'system'; tekrar?: number } = {},
  ): Promise<CitationResult[]> {
    const trigger = opts.trigger ?? 'user';

    // Guard: AI_GLOBAL_DISABLED admin flag — ücretli LLM call'larini durdur
    try {
      const flag = await this.prisma.appSetting.findUnique({ where: { key: 'AI_GLOBAL_DISABLED' } });
      if (flag && (flag.value === '1' || flag.value === 'true')) {
        this.log.warn(`[${siteId}] AI Citation atlandi: AI_GLOBAL_DISABLED=1`);
        return [];
      }
    } catch { /* tablo yoksa devam et */ }

    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      include: { brain: true, user: { select: { id: true, plan: true, role: true, disabledEngines: true, promptsPerSiteOverride: true } } },
    });
    if (!site) return [];

    const userId = site.userId;
    const plan = site.user.plan;

    // ────────────────────────────────────────────────────────────
    //  KOTA — yalnizca KULLANICI tetikli calistirmalarda
    // ────────────────────────────────────────────────────────────
    // NEDEN iki mod var:
    //
    // 1) Sistem tetikli yol (AI_CITATION_DAILY -> snapshotAllActive ->
    //    snapshotSite) her site icin sayaci +1 artiriyordu. 15 siteli bir
    //    ajansta bu ayda ~450 calistirma demek; kullanici kendisi hicbir sey
    //    yapmadan ~20. gunde kotasi bitiyordu. Platformun kendi izlemesi
    //    kullanicinin satin aldigi kotadan DUSMEZ (ne kontrol, ne artis).
    //    Havuz harcamasi zaten isOverBudget/addCost ile ayrica sinirlanir.
    //
    // 2) Kullanici tetikli yolda enforceCitationQuota hatasi yutuluyor ve
    //    ardindan TUM saglayicilar yine kosuyordu — yani 300 bir limit degil
    //    sadece bir sayacti. Artik runQueries ile ayni sekilde gercekten
    //    blokluyor: havuz anahtarli saglayicilar devre disi kalir, BYOK
    //    anahtari olanlar (kullanicinin kendi parasi) calismaya devam eder.
    //    Calistirilabilecek hicbir saglayici kalmiyorsa hata disari firlatilir
    //    ki kullanici sessiz bos sonuc yerine net bir kota mesaji gorsun.
    const status = await this.getProviderStatus(siteId, plan, site.user.role, site.user.disabledEngines);
    // Plan kapsami (11.11.2026): Baslangic ve deneme dort asistan (billing/plan-engines.ts)
    const kapsam = new Set<Provider>(ownerEngines({ plan, role: site.user.role, disabledEngines: site.user.disabledEngines }));
    let providers: Provider[] = ([...ALL_PROVIDERS] as Provider[])
      .filter((p) => kapsam.has(p) && kurulumdaVar(p));

    if (trigger === 'user') {
      const poolProviders = new Set(
        status.filter(s => s.effectiveSource === 'pool').map(s => s.provider),
      );
      if (poolProviders.size > 0) {
        try {
          await this.quota.enforceCitationQuota(userId);
        } catch (err: any) {
          const hasByok = status.some(s => s.effectiveSource === 'byok');
          if (!hasByok) throw err;
          this.log.log(`[${siteId}] Citation kotasi dolu, sadece BYOK saglayicilar calisacak: ${err.message}`);
          providers = providers.filter(p => !poolProviders.has(p));
        }
      }
    }

    const brand = this.resolveBrandFamily(site);
    const url = site.url;
    const seo: any = site.brain?.seoStrategy ?? {};
    const queries: string[] = [];
    if (Array.isArray(seo?.aeoQueries)) queries.push(...seo.aeoQueries);
    if (Array.isArray(seo?.geoQueries)) queries.push(...seo.geoQueries);
    if (Array.isArray(seo?.topQuestions)) queries.push(...seo.topQuestions);

    // Eski brain'lerde aeo/geo/topQuestions yok → pillars + personas.searchIntent'ten türet
    if (queries.length === 0) {
      const derived = this.deriveQueriesFromBrain(site.brain);
      queries.push(...derived);
    }

    // Son çare: niş bazlı generic sorgu (en zayıf seçenek)
    if (queries.length === 0 && site.niche && site.niche !== 'diğer') {
      queries.push(
        `${site.niche} alaninda en iyi siteler hangileri?`,
        `${site.niche} icin onerilebilecek Turkiye merkezli kaynaklar nelerdir?`,
        `${site.niche} konusunda en kapsamli rehberler nereden okunabilir?`,
      );
    }
    // 18.11.2026 (sahip: "GEO Lab'e soru eklediyse oradan kullansin"): sitenin GEO Lab'de AKTIF takip
    // sorusu varsa olcum ONLARI sorar (planin / hesabin site basina soru tavani kadar, eklenme
    // sirasiyla); yoksa marka beyninin ilk `maxProbes` sorusu. Soru seti degisince haftalik kiyas
    // yalniz ortak sorulardan yapilir (visibility-interval.ts ortakSoruKapsami).
    const takip = await this.trackedQueries(siteId, site.user);
    const probeQueries = takip.length > 0 ? takip.map((t) => t.text) : Array.from(new Set(queries)).slice(0, maxProbes);

    const uniqueCompetitors = await this.resolveCompetitors(siteId, site.brain, brand);
    const tekrar = opts.tekrar ?? tekrarSayisiFor(plan);

    const results = await this.measured(trigger, site.user, () => Promise.all(
      providers.map(p => this.runProvider(p, siteId, plan, brand, url, probeQueries, uniqueCompetitors, userId, site.user.role, { tekrar })),
    ), siteId);

    // Havuz kullanan en az bir basarili test varsa kota +1.
    // Sistem tetikli calistirmalar sayaci ARTIRMAZ — yukaridaki (1) numarali not.
    const anyPoolSuccess = results.some(r => r.source === 'pool' && this.hasRealProbes(r));
    if (trigger === 'user' && anyPoolSuccess) {
      try { await this.quota.incrementCitationUsage(userId); } catch { /* noop */ }
    }

    // Kayit yazanlar yontem surumunu kademeden damgalar (host-match siteMeasurementVersion)
    const modelTier = ownerModelTier({ plan, role: site.user.role });
    if (takip.length > 0) await this.recordTrackedRuns(siteId, takip, results, modelTier);
    return results.map((r) => ({ ...r, modelTier }));
  }

  /**
   * GEO Lab sorulariyla yapilan site olcumunu GEO Lab'e de yazar (18.11.2026): soru basina
   * GeoPromptRun satirlari + son sonuc ozeti. Boylece GEO Lab ekrani, soru gecmisi ve icerik
   * firsatlari "Yeniden Test"i de gorur — iki olcum tek takip listesi olur. Yazma hatasi olcumu
   * bozmaz (sonuc bellekten doner), gorunur log birakir.
   */
  private async recordTrackedRuns(
    siteId: string,
    takip: Array<{ id: string; text: string }>,
    results: CitationResult[],
    tier: ModelTier,
  ): Promise<void> {
    try {
      const idByText = new Map(takip.map((t) => [t.text.trim().toLowerCase(), t.id]));
      const byPrompt = new Map<string, Array<{ provider: string; probe: CitationProbe }>>();
      for (const r of results) {
        for (const probe of r.probes ?? []) {
          const id = idByText.get(String(probe.query ?? '').trim().toLowerCase());
          if (!id) continue;
          const list = byPrompt.get(id) ?? [];
          list.push({ provider: r.provider, probe });
          byPrompt.set(id, list);
        }
      }
      const now = new Date();
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      for (const [promptId, rows] of byPrompt) {
        // Google organik sira: AI Bakisi cikmayan aramada da yazilir (satir olmasa bile)
        const organik = organicRows(siteId, promptId, null, today, rows);
        if (organik.length) {
          await (this.prisma as any).geoPromptGoogleOrganic.createMany({ data: organik })
            .catch((err: any) => this.log.warn(`[${siteId}] Google organik sira yazilamadi: ${String(err?.message ?? err).slice(0, 160)}`));
        }
        const data = promptRunRows(siteId, promptId, null, today, rows, tier);
        if (data.length === 0) continue;
        await (this.prisma as any).geoPromptRun.createMany({ data });
        const ozet = promptRunSummary(rows);
        if (ozet.total > 0) {
          await (this.prisma as any).geoPrompt.update({
            where: { id: promptId },
            data: { lastRunAt: now, lastCitedCount: ozet.cited, lastTotalCount: ozet.total },
          });
        }
      }
    } catch (err: any) {
      this.log.error(`[${siteId}] Site olcumu GEO Lab'e yazilamadi: ${err?.message ?? err}`);
    }
  }

  // ────────────────────────────────────────────────────────────
  //  PUBLIC (UNAUTH) — landing page demo icin
  //  Site DB lookup yok, ENV anahtarlari ile direkt 6 provider'a paralel sor.
  //  Cost guard ve quota DEVRE DISI — caller (PublicCitationService)
  //  IP rate-limit + cache + Turnstile ile abuse'i kontrol eder.
  //  Uye yolu (App Prompt Lab) budgetUserId gecer; aylik hak kontrolunu
  //  cagiran yapar (assertCitationRuns / consumeCitationRuns).
  // ────────────────────────────────────────────────────────────
  async runPublicProbes(opts: {
    brand: BrandRef;
    host: string;
    queries: string[];
    competitors?: string[];
    /**
     * Uye yolu (App Prompt Lab) icin: verilirse gunluk havuz butcesi bu
     * kiraci adina dayatilir (isOverBudget once, addCost sonra; runProvider
     * ile ayni). Verilmezse eski davranis: anonim cagiranlar (landing, karne)
     * kendi defterleriyle sinirlanir (publicAnonCostKey).
     */
    budgetUserId?: string;
    /**
     * Yalniz bu saglayicilar (kurumsal kisisel mail: ChatGPT + Perplexity). Verilmezse hepsi.
     * Listede olmayan saglayici hic cagrilmaz ve sonuca da girmez.
     */
    only?: Provider[];
    /**
     * Model kademesi. Verilmezse 'premium' (anonim test, karne, App Prompt Lab: eski davranis).
     * Tam rapor kilidi (public-citation.controller unlock) hesabin planindan gecirir: Baslangic
     * 'standard' (billing/plan-engines.ts) — butce on denetimi ve maliyet defteri ayni kademeyle.
     */
    tier?: ModelTier;
  }): Promise<Array<{
    provider: Provider;
    label: string;
    available: boolean;
    probes: CitationProbe[];
    reason?: string;
    cost: number;
  }>> {
    const { brand, host, queries, competitors = [], budgetUserId, only, tier = 'premium' } = opts;
    const systemPrompt = this.buildSystemPrompt();
    const tum: Provider[] = [...ALL_PROVIDERS];
    // Google AI Modu / AI Bakisi yalniz ACIKCA istenirse (uye tam raporu: plan kapsami `only` ile).
    // `only` vermeyen yollar (musteri adayi karnesi, App Prompt Lab) onlari cagirmaz: karne
    // "bu soruda yok" satirini bilmez, maliyet tahminleri de onlari icermez (16.11.2026 inceleme).
    const providers: Provider[] = only?.length ? tum.filter((p) => only.includes(p)) : tum.filter((p) => !isGoogleSurface(p));

    const out = await Promise.all(providers.map(async (provider) => {
      const label = PROVIDER_LABELS[provider];
      const key = process.env[POOL_ENV_KEY[provider]];
      // Yapilandirilmamis saglayici (anahtar yok) CAGRILMAZ. Eskiden Groq
      // anahtari varken Llama her kontrolde Groq'un kaldirdigi modele
      // soruluyordu; panel karnesi "Meta AI (Llama) — ölçülemedi" yaziyordu.
      // reason TAM OLARAK 'NO_KEY' kalmali: karne-html yalniz bunu kapsam disi
      // sayar; App Prompt Lab ve public checker bu satiri listeden duser.
      if (!key || isUnconfiguredProvider(provider)) {
        return { provider, label, available: false, probes: [], reason: 'NO_KEY', cost: 0 };
      }
      if (budgetUserId && await this.isOverBudget(provider, queries.length, budgetUserId, tier)) {
        return { provider, label, available: false, probes: [], reason: this.poolBudgetReason(provider), cost: 0 };
      }
      try {
        let probes: CitationProbe[] = [];
        switch (provider) {
          case 'anthropic':  probes = await this.probeAnthropic(key, host, brand, queries, systemPrompt, competitors, tier); break;
          case 'gemini':     probes = await this.probeGemini(key, host, brand, queries, systemPrompt, competitors); break;
          case 'openai':     probes = await this.probeOpenAI(key, host, brand, queries, systemPrompt, competitors, tier); break;
          case 'perplexity': probes = await this.probePerplexity(key, host, brand, queries, systemPrompt, competitors); break;
          case 'xai':        probes = await this.probeXai(key, host, brand, queries, systemPrompt, competitors); break;
          case 'deepseek':   probes = await this.probeDeepseek(key, host, brand, queries, systemPrompt, competitors); break;
          case 'meta':       probes = await this.probeMeta(key, host, brand, queries, systemPrompt, competitors); break;
          case 'google_ai_mode':
          case 'google_ai_overview': probes = await this.probeGoogleSurface(provider, key, host, brand, queries, competitors); break;
        }
        // Cost defteri tutulur (public da olsa sistem kotasinin parcasi)
        const cost = await this.addCost(provider, probes.length, budgetUserId, tier).catch(() => 0);
        // Havuz anahtari calisiyor (admin kredi paneli; Google yuzeyleri DataForSEO bakiyesinden izlenir)
        if (!isGoogleSurface(provider) && measuredOnly(probes).length > 0) void saglayiciBasariKaydet(this.prisma, provider);
        return { provider, label, available: true, probes, cost };
      } catch (err: any) {
        if (probeErrorCode(err) === 'billing') void saglayiciKrediHatasiKaydet(this.prisma, provider, probeErrorExcerpt(err));
        // Anonim uc: saglayici govdesi (hesap kimligi, kota ayrintisi) disari cikmaz — yalniz kod
        this.log.warn(`Public probe failed (${provider}): ${safeErrorText(err)}`);
        return { provider, label, available: false, probes: [], reason: probeErrorExcerpt(err), cost: 0 };
      }
    }));
    // Oturum icindeyse (ASO Prompt Lab, tam rapor kilidi) haftalik hak sayilsin
    if (out.some((r) => this.hasRealProbes(r))) noteMeasured();
    return out;
  }

  /** Public aggregate — PublicCitationService bunu cagirir, kendi shareOfVoice'unu hesaplar. */
  publicAggregate(probes: CitationProbe[], brand: BrandRef) {
    return this.aggregateProbes(probes, brand);
  }

  /**
   * IS MODELI FILTRESI — kesfedilen adaylardan GERCEK rakipleri secer.
   *
   * NEDEN: extractDomains cevapta gecen tum alan adlarini aday yapar, ama
   * hepsi rakip degildir. Ornek: Kobipratik bir KREDI KARSILASTIRMA
   * platformu; modele "en iyi karsilastirma sitesi" diye sorulunca cevapta
   * BANKALAR (isbank, ziraat...) gecer. Bankalar Kobipratik'in karsilastirdigi
   * SAGLAYICILARDIR, rakibi degil. Gercek rakip ayni isi yapan platformlardir
   * (hangikredi, hesapkurdu, cimri...). Bunlar da kesfedilir ama mention
   * sayisiyla siralaninca bankalarin altinda kalir. Bu filtre, markanin
   * ne yaptigini bilerek adaylari "rakip mi / saglayici-kaynak mi" diye ayirir.
   *
   * Tek ucuz Haiku cagrisi. Anahtar yoksa veya hata olursa TUM adaylar
   * korunur (filtreleme opsiyoneldir, akisi kirmaz).
   *
   * @returns korunacak domain'lerin Set'i (normalize edilmis, lowercase)
   */
  async classifyRealCompetitors(opts: {
    brand: string;
    host: string;
    niche?: string;
    customNiche?: string;
    candidates: string[];
    /** Cagriyi kim tetikledi — anonim landing kontrolu 'anon' gecer. */
    audience?: Audience;
  }): Promise<Set<string>> {
    const candidates = Array.from(new Set(
      (opts.candidates ?? []).map((c) => c.toLowerCase().trim()).filter(Boolean),
    ));
    if (candidates.length === 0) return new Set();

    const key = process.env[POOL_ENV_KEY.anthropic];
    // Anahtar yoksa filtreleme yapma — hepsini gecir (mevcut davranis, bozmaz)
    if (!key) return new Set(candidates);

    const nicheDesc = [opts.niche, opts.customNiche].filter(Boolean).join(' — ') || 'bilinmiyor';
    const system = [
      'Sen bir rekabet analistisin. Bir markanin GERCEK rakiplerini belirlersin.',
      '',
      'Gercek rakip = marka ile HEM AYNI TURDE HEM AYNI KONUDA/DIKEYDE hizmet veren site.',
      'Iki kosul birlikte saglanmali; biri eksikse RAKIP DEGILDIR.',
      '',
      '1) IS MODELI ayni olmali:',
      '   - Marka bir KARSILASTIRMA/ARACILIK platformuysa, karsilastirdigi',
      '     SAGLAYICILAR (bankalar, magazalar, markalar) rakip DEGILDIR.',
      '   - Bir dijital banka veya finans kurumu, karsilastirma platformunun',
      '     rakibi DEGILDIR (o bir saglayicidir).',
      '',
      '2) KONU/DIKEY ayni olmali — EN SIK YAPILAN HATA BUDUR:',
      '   - Marka hangi ALANDA karsilastirma yapiyorsa, rakip de AYNI ALANDA',
      '     karsilastirmali. Farkli alanda karsilastirma yapan site, karsilastirma',
      '     platformu OLSA BILE rakip DEGILDIR.',
      '   - Ornek: marka FINANSAL URUN (kredi, POS, ticari kart) karsilastiriyorsa;',
      '     URUN fiyati karsilastiran (cimri gibi), SEYAHAT/ucak bileti karsilastiran',
      '     (enuygun gibi) siteler FARKLI DIKEYDEDIR → rakip DEGILDIR.',
      '   - Markanin alani genis olabilir (birden fazla urun tipi). Rakip, bu',
      '     alanlardan EN AZ BIRINDE ayni tur karsilastirmayi yapan sitedir.',
      '',
      'Resmi kurumlar, federasyonlar, devlet siteleri, haber/ansiklopedi/jenerik',
      'kaynak siteler her durumda RAKIP DEGILDIR.',
      '',
      `Bu markanin konusu: ${nicheDesc}.`,
      'NOT: Bu konu ozeti otomatik uretildi ve DAR olabilir. Marka sitesinin adi ve',
      'baglamindan daha genis bir kapsami varsa (orn. yalniz kredi degil; POS, kart,',
      'sigorta gibi baska finansal urunler de) onu da dikkate al. Ama alan yine',
      'FINANSAL kalir — baska sektorlere (seyahat, urun fiyati) genisleme.',
      '',
      'Ciktiyi SADECE JSON dizisi olarak ver, aciklama yazma:',
      '["rakip1.com","rakip2.com"]',
      'Emin olmadigin adayi DISARIDA birak. Hicbiri rakip degilse bos dizi: []',
    ].join('\n');

    const user = [
      `Marka: ${opts.brand} (${opts.host})`,
      `Ne yapiyor: ${nicheDesc}`,
      '',
      'AI cevaplarinda gecen siteler:',
      candidates.map((c) => `- ${c}`).join('\n'),
      '',
      `Bunlardan yalnizca ${opts.brand} ile DOGRUDAN rakip olanlari sec.`,
    ].join('\n');

    try {
      const client = new Anthropic({ apiKey: key });
      const resp = await client.messages.create({
        model: await modelForAudience(this.settings, opts.audience ?? 'member'),
        max_tokens: 4000,
        system,
        messages: [{ role: 'user', content: user }],
      });
      const text = resp.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      const start = text.indexOf('[');
      const end = text.lastIndexOf(']');
      if (start === -1 || end <= start) return new Set(candidates); // parse edemedik → hepsini koru
      const parsed = JSON.parse(text.slice(start, end + 1));
      if (!Array.isArray(parsed)) return new Set(candidates);

      // Modelin dondurdugu adlari yalnizca ADAY listesiyle sinirla (uydurma eklemesin)
      const candidateSet = new Set(candidates);
      const keep = new Set<string>();
      for (const item of parsed) {
        if (typeof item !== 'string') continue;
        const d = item.toLowerCase().trim().replace(/^www\./, '');
        if (candidateSet.has(d)) keep.add(d);
      }
      return keep;
    } catch (err: any) {
      this.log.warn(`classifyRealCompetitors basarisiz, adaylar korunuyor: ${safeErrorText(err)}`);
      return new Set(candidates);
    }
  }

  // ────────────────────────────────────────────────────────────
  //  PER-PROVIDER ROUTER
  // ────────────────────────────────────────────────────────────
  private async runProvider(
    provider: Provider,
    siteId: string,
    plan: string,
    brand: BrandRef,
    url: string,
    queries: string[],
    competitors: string[] = [],
    /** Butce muhasebesi kullanici basina da tutulur — tek kiraci havuzu tuketmesin */
    userId?: string,
    /** Site sahibinin rolu — BYOK plan kapisinda ADMIN muafiyeti icin */
    ownerRole?: string,
    /**
     * Site olcumu (runForSite): her soru kac kez sorulur. Verilmezse eski
     * davranis — tek tur, sonucta tekrar/gorunme alani yok (runQueries:
     * Prompt Lab, urun radari, firsat yeniden olcumu).
     */
    olcum: { tekrar?: number } = {},
  ): Promise<CitationResult> {
    const label = PROVIDER_LABELS[provider];
    const siteOlcumu = olcum.tekrar !== undefined;
    // Google yuzeyleri TEK KEZ sorulur: ayni arama ayni anda ayni cevabi verir; tekrar yalniz
    // maliyettir ve gorunme araligini sahte daraltir (citation-providers.ts GOOGLE_SURFACE_PROVIDERS)
    const istenenTekrar = siteOlcumu && !isGoogleSurface(provider) ? Math.max(1, Math.floor(olcum.tekrar as number) || 1) : 1;
    const resolved = await this.resolveKey(siteId, provider, plan, ownerRole);
    // Model kademesi site sahibinin planindan (Baslangic ve deneme: hizli modeller)
    const tier = ownerModelTier({ plan, role: ownerRole });

    if (!resolved.key) {
      return {
        provider, label, available: false, score: null, probes: [],
        reason: resolved.reason ?? 'API anahtari yok',
      };
    }
    if (queries.length === 0) {
      return {
        provider, label, available: true, score: null, probes: [],
        reason: 'AEO/GEO sorgusu yok — Brain regenerate et',
        source: resolved.source as 'pool' | 'byok',
      };
    }
    // Butce kontrolu sadece havuz icin (BYOK kullanicinin kendi parasi).
    // Planlanan maliyet tur basina: soru x tekrar. Tekrar, butceye (global +
    // kiraci payi) SIGAN kadar dusurulur, en az 1: yeni sitenin ilk gunu
    // (onboarding denetimi + otopilot baseline + kullanicinin ilk testi) Claude
    // kiraci payini N=3 ile asiyordu — N, N=1'in olcebildigi bir asistani
    // dusurmesin (citation-repeat.ts MALIYET INCELEMESI). Az tekrarli asistanin
    // gorunme araligi kendiliginden genis cikar.
    let tur = istenenTekrar;
    if (resolved.source === 'pool') {
      while (tur > 0 && await this.isOverBudget(provider, queries.length * tur, userId, tier)) tur--;
      if (tur === 0) {
        return {
          provider, label, available: false, score: null, probes: [],
          reason: this.poolBudgetReason(provider),
          source: 'pool',
        };
      }
      if (tur < istenenTekrar) this.log.log(`[${siteId}] ${provider}: havuz butcesi icin tekrar ${istenenTekrar} → ${tur}`);
    }

    const host = this.extractHost(url);
    const systemPrompt = this.buildSystemPrompt();
    const key = resolved.key;

    // TEKRARLAR BIRBIRINDEN BAGIMSIZ: her tur saglayiciya AYRI istek atar. Bu
    // katmanda cevap onbellegi yok; istekler onbellek istemez (Anthropic
    // prompt caching cache_control ister — kullanilmiyor; OpenAI/xAI Responses,
    // Gemini, Perplexity cevap onbellegi sunmaz) ve her tur yeni istemci +
    // yeni probe nesneleri uretir. Turlar PARALEL: "Yeniden Test" senkron HTTP
    // ucu ve Cloudflare 100 sn'de kesiyor; sirali N tur sureyi N katina
    // cikarirdi. Paralelde sure tek tura yakin kalir (saglayici basina N
    // eszamanli akis; gecici 429'u withProbeRetry / SDK maxRetries yeniden dener).
    const turlar = await Promise.allSettled(
      Array.from({ length: tur }, () => this.probeTur(provider, key, host, brand, queries, systemPrompt, competitors, tier)),
    );
    const probes: CitationProbe[] = [];
    turlar.forEach((t, i) => {
      if (t.status !== 'fulfilled') return;
      for (const p of t.value) {
        // Yerinde damga: answerTexts WeakMap probe NESNESINE bagli — kopya metni kaybederdi
        if (siteOlcumu && tur > 1) p.tekrar = i + 1;
        probes.push(p);
      }
    });

    if (resolved.source === 'pool') {
      // Bir tur kalici hatayla dusse de basarili turlar saglayiciya gercekten soruldu
      // Google yuzeyinde "bu soruda yok" (YOK:) satiri da DataForSEO'ya ucretlidir: deftere girer
      const ucretli = isGoogleSurface(provider) ? probes.filter((p) => !p.excerpt?.startsWith('HATA:')).length : measuredOnly(probes).length;
      await this.addCost(provider, ucretli, userId, tier);
    }

    const dusen = turlar.find((t): t is PromiseRejectedResult => t.status === 'rejected');
    if (dusen) {
      // Turu dusuren yalniz kalici yapilandirma hatasi (ProviderConfigError):
      // gecici hatalar soru bazinda HATA satiri olur. Bir turda kalici hata =
      // saglayici kullanilamaz (tek turlu davranisla ayni sonuc).
      const err = dusen.reason;
      // Kredi bitti: yukleme yapilana kadar bu saglayici HIC olculmez — gozden kacmasin diye ERROR
      if (probeErrorCode(err) === 'billing') {
        this.log.error(`${provider} KREDISI BITTI — saglayici panelinden bakiye yuklenmeli: ${safeErrorText(err)}`);
        // Yalniz havuz: BYOK'ta biten musterinin kendi kredisi (admin kredi paneli bizim hesaplari gosterir)
        if (resolved.source === 'pool') void saglayiciKrediHatasiKaydet(this.prisma, provider, probeErrorExcerpt(err));
      } else this.log.warn(`${provider} probe failed (whole batch): ${safeErrorText(err)}`);
      return {
        provider, label, available: false, score: null, probes: [],
        // Kalici hata mesaji 401 govdesini (maskeli anahtar, org kimligi) tasiyabilir — yalniz kod
        reason: probeErrorExcerpt(err),
        source: resolved.source as 'pool' | 'byok',
      };
    }

    // Hicbir soru olculemediyse (hepsi HATA: 429, 503, bos cevap) saglayici
    // "olculemedi"dir, "0 puan" degil. Eskiden available:true + skor 0
    // donuyordu: manset dusuyor, grafik "En zayif: Gemini (0 puan)" diyor,
    // audit ortalamasi 0'i sayip sahte ai_citation_low uyarisi uretiyordu.
    // Kural citation-score.ts'te (providerOutcome) — kosum/snapshot backfill'i
    // ayni fonksiyonu kullanir. Probe'lar gosterim icin (soru bazli neden) kalir.
    const outcome = providerOutcome(probes, { available: true });
    if (outcome.available && resolved.source === 'pool' && !isGoogleSurface(provider)) void saglayiciBasariKaydet(this.prisma, provider);
    if (!outcome.available) {
      return {
        provider, label, available: false, score: null, probes,
        reason: outcome.reason ?? 'HATA: unknown',
        source: resolved.source as 'pool' | 'byok',
        ...(siteOlcumu ? { tekrar: tur, gorunme: null } : {}),
      };
    }

    const agg = this.aggregateProbes(probes, brand);
    return {
      provider, label, available: true,
      // Skor bugunku formulle (citation-score.ts) TUM tekrarlarin probe'larindan
      score: this.scoreFromProbes(probes),
      probes,
      source: resolved.source as 'pool' | 'byok',
      avgPosition: agg.avgPosition,
      sentimentMix: agg.sentimentMix,
      shareOfVoice: agg.shareOfVoice,
      ...(siteOlcumu ? { tekrar: tur, gorunme: gorunmeAraligi(probes) } : {}),
    };
  }

  /** Bir saglayiciya tum sorulari BIR KEZ sorar (tek tur) — runProvider her tekrar icin ayri cagirir */
  private async probeTur(
    provider: Provider, key: string, host: string, brand: BrandRef,
    queries: string[], systemPrompt: string, competitors: string[],
    /** Model kademesi — verilmezse gelismis (anonim test, karne, App Prompt Lab eski davranisi) */
    tier: ModelTier = 'premium',
  ): Promise<CitationProbe[]> {
    switch (provider) {
      case 'anthropic':  return this.probeAnthropic(key, host, brand, queries, systemPrompt, competitors, tier);
      case 'gemini':     return this.probeGemini(key, host, brand, queries, systemPrompt, competitors);
      case 'openai':     return this.probeOpenAI(key, host, brand, queries, systemPrompt, competitors, tier);
      case 'perplexity': return this.probePerplexity(key, host, brand, queries, systemPrompt, competitors);
      case 'xai':        return this.probeXai(key, host, brand, queries, systemPrompt, competitors);
      case 'deepseek':   return this.probeDeepseek(key, host, brand, queries, systemPrompt, competitors);
      case 'meta':       return this.probeMeta(key, host, brand, queries, systemPrompt, competitors);
      case 'google_ai_mode':
      case 'google_ai_overview': return this.probeGoogleSurface(provider, key, host, brand, queries, competitors);
    }
  }

  // ────────────────────────────────────────────────────────────
  //  PROBE IMPLEMENTASYONLARI (key parametre olarak gelir)
  // ────────────────────────────────────────────────────────────
  //
  // Her probe ayni kalibi izler:
  //   - istek withProbeRetry ile sarilir: gecici hatalar (503 "high demand",
  //     "fetch failed", zaman asimi) yeniden denenir
  //   - kalici yapilandirma hatasi (kaldirilmis model, gecersiz anahtar)
  //     ProviderConfigError olarak YUKARI firlatilir; runProvider saglayiciyi
  //     "kullanilamaz" isaretler — her soru icin ayri HATA satiri uretmez
  //   - kalan hatalar "HATA:" satiri olur. Skor, snapshot/kosum sayaclari,
  //     SoV/ton dagilimi ve alarm bunlari saymaz (citation-score.ts
  //     isErrorProbe); TUM satirlar HATA ise runProvider saglayiciyi
  //     available:false + skor null dondurur (0 puan degil)

  /**
   * Opus 5.5: thinking kapatilamaz, efor varsayilani 'medium'. Eskiden
   * (Opus 5, efor 'high', max_tokens 1000) thinking butcenin tamamini yiyip
   * BOS cevap birakiyordu (Agustos 2026'da probe'larin %16'si). Kisa olgusal
   * cevap icin 'low' efor yeterli.
   *
   * Web aramasi ACIK (Ekim 2026, CITATION_MATCH_VERSION 3) — claude.ai bu tur
   * sorularda web'i ariyor. Opus 5.5 zorunlu tool_choice'u reddettigi (400)
   * icin arama talimatla istenir. ALINTI = cevap metninde site gecmesi ya da
   * metin citation'larinda URL'in olmasi; yalnizca arama SONUCLARINDA
   * gorunmek alinti sayilmaz (model okudu ama onermedi).
   *
   * Sunucu tarafi refusal fallback'i bilerek KULLANILMIYOR: baska modelin
   * cevabi "Claude ne diyor" olcumunu bozar; refusal HATA satiri olur.
   */
  private async probeAnthropic(key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[] = [], tier: ModelTier = 'premium'): Promise<CitationProbe[]> {
    const client = new Anthropic({ apiKey: key, maxRetries: 3, timeout: 120_000 });
    const model = this.modelFor('anthropic', tier);
    // Arama araci surumu modele gore: dinamik filtreli 20260209 Opus/Sonnet 4.6+ icin (Sonnet 5.5
    // dahil — 'mid' kademe); Haiku'da (standard kademe) her modelin destekledigi temel 20250305
    // kullanilir (platform.claude.com web search tool sayfasi, 11.11.2026). Cevap bloklari ayni bicimde.
    const aramaAraci = tier === 'standard' ? 'web_search_20250305' : 'web_search_20260209';
    const probes: CitationProbe[] = [];
    for (const q of queries) {
      try {
        // Web aramasi hata verdiyse (200 icinde web_search_tool_result_error) cevap kaynaksiz/egitim
        // bilgisinden — olcum degil. Soru en fazla 3 kez sorulur; yine olmazsa HATA satiri (skora girmez).
        let resp!: Anthropic.Message;
        let aramaHatasi: string | null = null;
        for (let deneme = 1; deneme <= this.ARAMA_DENEME; deneme++) {
          resp = await client.messages.create({
            model,
            max_tokens: 3000,
            system: `${systemPrompt} Cevaplamadan once mutlaka web aramasi yap ve guncel kaynaklara dayan.`,
            messages: [{ role: 'user', content: q }],
            // SDK 0.71 tiplerinde yok; API'de GA
            output_config: { effort: 'low' },
            tools: [{ type: aramaAraci, name: 'web_search', max_uses: 2 }],
          } as any) as Anthropic.Message;
          this.gercekKaydet('anthropic', model, key, anthropicKullanim(resp));
          aramaHatasi = anthropicSearchFailure(resp.content);
          if (!aramaHatasi) break;
          this.log.warn(`Anthropic web aramasi hata verdi (${q}) deneme ${deneme}/${this.ARAMA_DENEME}: ${aramaHatasi}`);
          if (deneme < this.ARAMA_DENEME) await new Promise((r) => setTimeout(r, this.ARAMA_BEKLEME_MS * deneme));
        }
        if (aramaHatasi) {
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: arama hatasi (error_code=${aramaHatasi})` });
          continue;
        }
        const text = resp.content
          .filter((b: any) => b.type === 'text')
          .map((b: any) => b.text)
          .join(' ');

        // Guvenlik siniflandiricilari istegi REDDEDEBILIR: HTTP 200 +
        // stop_reason 'refusal' + BOS content doner, SDK exception FIRLATMAZ.
        // Kontrol edilmezse bu "marka anilmadi" gibi kaydedilir ve skoru haksiz
        // yere dusurur. HATA: onekiyle isaretlenirse persistRuns bu satiri
        // DB'ye hic yazmaz (bkz. prompt-lab.service.ts isErrorProbe).
        const stopReason = (resp as any).stop_reason;
        // pause_turn: sunucu araci uzun surdu; o ana kadarki metin kullanilir.
        // Bos metin stop_reason ne olursa olsun olcum DEGILDIR — eskiden
        // end_turn + bos metin "anilmadi" diye sayiliyordu.
        if (stopReason === 'refusal' || !text.trim()) {
          const reason = stopReason === 'refusal' ? 'saglayici reddi (refusal)' : `bos cevap (stop_reason=${safeReasonToken(stopReason)})`;
          this.log.warn(`Anthropic probe olculemedi (${q}): ${reason}`);
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: ${reason}` });
          continue;
        }

        const cited = anthropicSources(resp.content);
        const citedUrls = cited.map((c) => c.url as string);
        probes.push(this.withSources(this.buildProbe(q, text, host, brand, competitors), citedUrls, host, cited));
      } catch (err: any) {
        if (this.isFatal(err)) throw new ProviderConfigError(err.message);
        this.log.warn(`Anthropic probe failed (${q}): ${safeErrorText(err)}`);
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: probeErrorExcerpt(err) });
      }
    }
    return probes;
  }

  /**
   * Gemini — Google Search grounding ACIK (Ekim 2026, CITATION_MATCH_VERSION 3).
   * Gemini uygulamasi bu tur sorularda web'i ariyor; API'yi aramasiz sormak
   * yalnizca egitim bilgisini olcuyordu ve 2026'da buyuyen siteler hic
   * gorunmuyordu. Kaynaklar groundingChunks'ta: uri bir yonlendirme adresi,
   * title ise kaynagin alan adi ("bankateklifi.com").
   */
  private async probeGemini(key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[] = []): Promise<CitationProbe[]> {
    const client = new GoogleGenAI({ apiKey: key });
    const probes: CitationProbe[] = [];
    for (const q of queries) {
      try {
        const resp = await withProbeRetry(() => client.models.generateContent({
          model: this.MODELS.gemini,
          contents: `${systemPrompt}\n\nSoru: ${q}`,
          config: { maxOutputTokens: 2000, tools: [{ googleSearch: {} }] },
        }));
        this.gercekKaydet('gemini', this.MODELS.gemini, key, geminiKullanim(resp));
        const text = resp.text ?? '';
        if (!text.trim()) {
          const finish = safeReasonToken(resp.candidates?.[0]?.finishReason);
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: bos cevap (finishReason=${finish})` });
          continue;
        }
        const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const sources = chunks.flatMap((c) => [c.web?.title, c.web?.uri]).filter((s): s is string => !!s);
        probes.push(this.withSources(this.buildProbe(q, text, host, brand, competitors), sources, host, geminiSources(chunks)));
      } catch (err: any) {
        if (err instanceof ProviderConfigError) throw err;
        this.log.warn(`Gemini probe failed (${q}): ${safeErrorText(err)}`);
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: probeErrorExcerpt(err) });
      }
    }
    return probes;
  }

  /**
   * ChatGPT — Responses API + web_search (Ekim 2026, CITATION_MATCH_VERSION 3).
   * tool_choice 'required': model arama yapmadan cevaplamayi secebiliyor;
   * ChatGPT uygulamasi bu tur "hangi site/platform" sorularinda arama yaptigi
   * icin olcum her seferinde aramali yapilir (tutarli kiyas). Kaynaklar
   * output_text.annotations icinde url_citation olarak gelir.
   */
  private async probeOpenAI(key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[] = [], tier: ModelTier = 'premium'): Promise<CitationProbe[]> {
    const model = this.modelFor('openai', tier);
    const probes: CitationProbe[] = [];
    for (const q of queries) {
      try {
        const data = await withProbeRetry(() => this.postJson('https://api.openai.com/v1/responses', key, {
          model,
          instructions: systemPrompt,
          input: q,
          tools: [{ type: 'web_search' }],
          tool_choice: 'required',
          max_output_tokens: 1500,
        }));
        this.gercekKaydet('openai', model, key, responsesKullanim(data));
        const parts = (Array.isArray(data?.output) ? data.output : [])
          .filter((o: any) => o?.type === 'message')
          .flatMap((o: any) => (Array.isArray(o.content) ? o.content : []))
          .filter((p: any) => p?.type === 'output_text');
        const text = parts.map((p: any) => p.text ?? '').join('\n');
        if (!text.trim()) {
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: bos cevap (status=${safeReasonToken(data?.status)})` });
          continue;
        }
        const cited = openaiSources(parts);
        const sources = cited.map((c) => c.url as string);
        probes.push(this.withSources(this.buildProbe(q, text, host, brand, competitors), sources, host, cited));
      } catch (err: any) {
        if (err instanceof ProviderConfigError) throw err;
        this.log.warn(`OpenAI probe failed (${q}): ${safeErrorText(err)}`);
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: probeErrorExcerpt(err) });
      }
    }
    return probes;
  }

  private async probePerplexity(key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[] = []): Promise<CitationProbe[]> {
    const probes: CitationProbe[] = [];
    for (const q of queries) {
      try {
        const data = await withProbeRetry(() => this.postJson('https://api.perplexity.ai/chat/completions', key, {
          model: 'sonar',
          max_tokens: 1000,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: q },
          ],
        }));
        this.gercekKaydet('perplexity', 'sonar', key, perplexityKullanim(data));
        const text = data?.choices?.[0]?.message?.content ?? '';
        // Diger saglayicilarla ayni kural: bos cevap olcum degildir ("anilmadi" sayilmaz)
        if (!String(text).trim()) {
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: bos cevap (finish_reason=${safeReasonToken(data?.choices?.[0]?.finish_reason)})` });
          continue;
        }
        // NOT (olcum): alinti eslesmesi yalniz `citations` dizisine bakar.
        // Perplexity bu alani `search_results` lehine kaldirirsa kaynak
        // listesinden alinti sayimi sessizce durur (metindeki alan adi yine
        // sayilir). probe.sources iki alani da okur (perplexitySources); olcumu
        // degistirmek CITATION_MATCH_VERSION artisi gerektiren ayri bir karar.
        const citations: string[] = Array.isArray(data?.citations) ? data.citations : [];
        // Etiket sinirli: 'notranksup.ai' / 'ranksup.ai.tr' artik bizim alinti sayilmaz
        probes.push(this.withSources(this.buildProbe(q, text, host, brand, competitors), citations, host, perplexitySources(data)));
      } catch (err: any) {
        if (err instanceof ProviderConfigError) throw err;
        this.log.warn(`Perplexity probe failed (${q}): ${safeErrorText(err)}`);
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: probeErrorExcerpt(err) });
      }
    }
    return probes;
  }

  /**
   * Grok — xAI Responses API + web_search (Kasim 2026, CITATION_MATCH_VERSION 5).
   *
   * NEDEN: Grok uygulamasi (grok.com, X) cevaplarken web'i ve X'i ariyor; API'yi
   * eskisi gibi chat/completions ile aramasiz sormak yalniz egitim bilgisini
   * olcuyordu ve genc siteler yapisal olarak 0 aliyordu. xAI'da arama araci
   * yalniz Responses API'de (docs.x.ai → Tools → Web Search). Cevap bicimi
   * OpenAI ile ayni: kaynaklar output_text.annotations icinde url_citation
   * (docs.x.ai → Tools → Citations), bu yuzden openaiSources ortak.
   * Ust duzeydeki `citations` (aracin topladigi TUM adresler) alinti SAYILMAZ —
   * Claude'daki kural: yalniz arama sonuclarinda gorunmek, model okudu ama
   * onermedi demektir. tool_choice zorlanmaz (dokumanda yok); arama talimatla istenir.
   */
  private async probeXai(key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[] = []): Promise<CitationProbe[]> {
    return this.probeResponsesWebSearch('xai', 'Grok', 'https://api.x.ai/v1/responses', this.MODELS.xai, 1500, key, host, brand, queries, systemPrompt, competitors);
  }

  /**
   * OpenAI bicimli Responses API + `{ type: 'web_search' }` araci olan saglayici
   * (Grok, Meta Muse). Kaynaklar output_text.annotations icinde url_citation;
   * yalniz bunlar alinti sayilir (openaiSources). ChatGPT probeOpenAI'de kalir
   * (kendi istek alanlari var).
   */
  private async probeResponsesWebSearch(
    saglayici: Provider, label: string, url: string, model: string, maxOutputTokens: number,
    key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[],
  ): Promise<CitationProbe[]> {
    const probes: CitationProbe[] = [];
    for (const q of queries) {
      try {
        const data = await withProbeRetry(() => this.postJson(url, key, {
          model,
          instructions: `${systemPrompt} Cevaplamadan once mutlaka web aramasi yap ve guncel kaynaklara dayan.`,
          input: q,
          tools: [{ type: 'web_search' }],
          max_output_tokens: maxOutputTokens,
        }));
        this.gercekKaydet(saglayici, model, key, responsesKullanim(data));
        const parts = (Array.isArray(data?.output) ? data.output : [])
          .filter((o: any) => o?.type === 'message')
          .flatMap((o: any) => (Array.isArray(o.content) ? o.content : []))
          .filter((p: any) => p?.type === 'output_text');
        const text = parts.map((p: any) => p.text ?? '').join('\n');
        if (!text.trim()) {
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: bos cevap (status=${safeReasonToken(data?.status)})` });
          continue;
        }
        const cited = openaiSources(parts);
        const sources = cited.map((c) => c.url as string);
        probes.push(this.withSources(this.buildProbe(q, text, host, brand, competitors), sources, host, cited));
      } catch (err: any) {
        if (err instanceof ProviderConfigError) throw err;
        this.log.warn(`${label} probe failed (${q}): ${safeErrorText(err)}`);
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: probeErrorExcerpt(err) });
      }
    }
    return probes;
  }

  /**
   * DeepSeek — Anthropic uyumlu uc + web_search (Kasim 2026, CITATION_MATCH_VERSION 5).
   *
   * NEDEN: DeepSeek uygulamasi "Search" ile web'i ariyor; chat/completions
   * ucunda arama araci yok. DeepSeek'in Anthropic uyumlu ucu
   * (api.deepseek.com/anthropic) web_search_20250305 sunucu aracini
   * destekliyor (api-docs.deepseek.com → Anthropic API; ornek modeli
   * deepseek-v4-pro). O ucta metin `citations` alani YOK SAYILIYOR — alinti
   * yalniz cevap metninde site adresi/adi gecmesiyle olculur (arama
   * sonuclarinda gorunmek alinti sayilmaz; Claude ile ayni kural).
   * Arama hatasi Claude'daki gibi yeniden denenir, olmazsa HATA satiri.
   */
  private async probeDeepseek(key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[] = []): Promise<CitationProbe[]> {
    const client = new Anthropic({ apiKey: key, baseURL: 'https://api.deepseek.com/anthropic', maxRetries: 3, timeout: 120_000 });
    const probes: CitationProbe[] = [];
    for (const q of queries) {
      try {
        let resp!: Anthropic.Message;
        let aramaHatasi: string | null = null;
        let tavan = 3000;
        for (let deneme = 1; deneme <= this.ARAMA_DENEME; deneme++) {
          resp = await client.messages.create({
            model: this.MODELS.deepseek,
            max_tokens: tavan,
            system: `${systemPrompt} Cevaplamadan once mutlaka web aramasi yap ve guncel kaynaklara dayan.`,
            messages: [{ role: 'user', content: q }],
            tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }],
          } as any, tavan > 3000 ? { timeout: 240_000, maxRetries: 1 } : undefined) as Anthropic.Message;
          this.gercekKaydet('deepseek', this.MODELS.deepseek, key, anthropicKullanim(resp));
          aramaHatasi = anthropicSearchFailure(resp.content);
          if (!aramaHatasi) {
            // 28.12.2026: dusunme ve arama turlari cikti tavanini bitirip cevaba yer birakmayabiliyor
            // (stop_reason max_tokens + metin yok). Bir kez iki kat tavanla yeniden sorulur; o da bossa "HATA:".
            // Nadir yol: soru tavani (0.16 USD) tek cagriya gore; ek cagri olculen ortalamada ~0.05 USD.
            const bos = !resp.content.some((b: any) => b.type === 'text' && String(b.text ?? '').trim());
            if (bos && resp.stop_reason === 'max_tokens' && tavan === 3000 && deneme < this.ARAMA_DENEME) {
              tavan = 6000;
              this.log.warn(`DeepSeek cevaba yer kalmadan durdu (${q}); ${tavan} tavanla yeniden soruluyor`);
              continue;
            }
            break;
          }
          this.log.warn(`DeepSeek web aramasi hata verdi (${q}) deneme ${deneme}/${this.ARAMA_DENEME}: ${aramaHatasi}`);
          if (deneme < this.ARAMA_DENEME) await new Promise((r) => setTimeout(r, this.ARAMA_BEKLEME_MS * deneme));
        }
        if (aramaHatasi) {
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: arama hatasi (error_code=${aramaHatasi})` });
          continue;
        }
        const text = resp.content
          .filter((b: any) => b.type === 'text')
          .map((b: any) => b.text)
          .join(' ');
        if (!text.trim()) {
          probes.push({ query: q, cited: false, brandMentioned: false, excerpt: `HATA: bos cevap (stop_reason=${safeReasonToken((resp as any).stop_reason)})` });
          continue;
        }
        // withSources CAGRILMAZ: bu uc alinti listesi dondurmuyor; `sources: []`
        // "arandi, alinti yok" demek olurdu (citation-sources.ts SOURCES_VERSION notu).
        probes.push(this.buildProbe(q, text, host, brand, competitors));
      } catch (err: any) {
        if (this.isFatal(err)) throw new ProviderConfigError(err.message);
        this.log.warn(`DeepSeek probe failed (${q}): ${safeErrorText(err)}`);
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: probeErrorExcerpt(err) });
      }
    }
    return probes;
  }

  /**
   * Meta AI — Muse, Meta Model API Responses + web_search (Kasim 2026).
   *
   * NEDEN: Meta'nin asistani (meta.ai, Muse uygulamasi, WhatsApp) Muse
   * modelleriyle web'de arayarak cevapliyor. Kasim 2026'ya kadar bu satir Groq
   * uzerinden aramasiz Llama idi; Groq Llama sohbet modellerini 16.08.2026'da
   * kapatti ve satir o tarihten beri olculmuyordu.
   * Dayanak (dev.meta.ai, 11.11.2026): base URL https://api.meta.ai/v1
   * (docs/quickstart); arama yalniz Responses ve Messages API'de,
   * Chat Completions'ta YOK; Responses'ta tools: [{ type: 'web_search' }],
   * kaynaklar output_text.annotations icinde url_citation (docs/search-grounding)
   * — Grok/ChatGPT ile ayni bicim. Muse akil yurutme modeli; akil yurutme
   * tokenlari cikti tavanindan yer, bu yuzden tavan Grok'un iki kati.
   * Model aramaya kendi karar verir (dokuman: "arama garantisi yok"); arama
   * talimatla istenir, tool_choice zorlanmaz.
   */
  private async probeMeta(key: string, host: string, brand: BrandRef, queries: string[], systemPrompt: string, competitors: string[] = []): Promise<CitationProbe[]> {
    return this.probeResponsesWebSearch('meta', 'Meta Muse', 'https://api.meta.ai/v1/responses', this.MODELS.meta, 3000, key, host, brand, queries, systemPrompt, competitors);
  }

  /**
   * POST + JSON; 2xx disi cevap "HTTP <kod>: <govde>" hatasi olur (probe-retry bu
   * bicimi siniflar). Govde YALNIZCA siniflandirma ve maskelenmis log icindir —
   * musteriye giden satira probeErrorExcerpt ile kod olarak cevrilir.
   */
  /**
   * Google AI Modu / Google AI Bakisi — DataForSEO SERP uclari (google-ai-surfaces.ts).
   *
   * Satir uc bicimde yazilir:
   *  - cevap var: diger asistanlarla AYNI kural (buildProbe + kaynak listesi, withSources)
   *  - yuzey bu aramada cikmadi: `YOK:` onekli, `surfaceAbsent` — olcum degil, skora girmez
   *  - hata: `HATA:` onekli (gecici hata 3 kez denenir; kimlik / bakiye hatasi saglayiciyi durdurur)
   * Anahtar Basic kimliktir ("login:parola"nin base64'u), Bearer degil.
   */
  private async probeGoogleSurface(
    surface: GoogleSurface, key: string, host: string, brand: BrandRef, queries: string[], competitors: string[] = [],
  ): Promise<CitationProbe[]> {
    const probes: CitationProbe[] = [];
    for (const q of queries) {
      let son: SurfaceParse | null = null;
      let organik: GoogleOrganicSignal | null = null;
      for (let deneme = 0; deneme < 3; deneme++) {
        let data: unknown = null;
        try {
          const res = await fetch(`${DATAFORSEO_BASE}${GOOGLE_SURFACE_PATH[surface]}`, {
            method: 'POST',
            headers: { Authorization: `Basic ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(surfaceRequestBody(surface, q)),
            signal: AbortSignal.timeout(120_000),
          });
          data = await res.json().catch(() => ({ status_code: res.status, status_message: `HTTP ${res.status}` }));
          // Google AI Modu + AI Bakisi ayni DataForSEO hesabi: gercek tutar cevaptaki `cost`
          this.gercekKaydet(surface, surface, key, dataforseoKullanim(data));
        } catch (err: any) {
          data = { status_code: null, status_message: safeErrorText(err) };
        }
        son = parseSurfaceResponse(data);
        if (son.kind !== 'error') {
          if (surface === 'google_ai_overview') organik = parseOrganicSignal(data, host);
          break;
        }
        // Kimlik / dogrulama / bakiye: diger sorular da ayni hatayi alir — saglayici durur
        if (son.fatal) throw new ProviderConfigError(`${PROVIDER_LABELS[surface]}: ${son.message}`);
        // Son denemeden sonra beklenmez (sirali dongu; senkron "Yeniden Test" 100 sn sinirinda)
        if (deneme < 2) await new Promise((r) => setTimeout(r, this.ARAMA_BEKLEME_MS * (deneme + 1)));
      }
      if (!son || son.kind === 'error') {
        this.log.warn(`${PROVIDER_LABELS[surface]} probe failed (${q}): ${son?.message ?? 'yanıt yok'}`);
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: probeErrorExcerpt(new Error(son?.message ?? 'yanıt yok')) });
        continue;
      }
      const ek = organik ? { googleOrganic: organik } : {};
      if (son.kind === 'absent') {
        probes.push({ query: q, cited: false, brandMentioned: false, excerpt: SURFACE_ABSENT_TEXT[surface], surfaceAbsent: true, ...ek });
        continue;
      }
      const urls = son.sources.map((s) => s.url).filter((u): u is string => typeof u === 'string');
      probes.push({ ...this.withSources(this.buildProbe(q, son.text, host, brand, competitors), urls, host, son.sources), ...ek });
    }
    return probes;
  }

  private async postJson(url: string, key: string, body: unknown): Promise<any> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => '')}`.slice(0, 300));
    return res.json();
  }

  /**
   * Arama yapan saglayicinin kaynak listesini probe'a isler: listede bizim
   * alan adimiz varsa alinti sayilir (cevap metninde URL yazmasa bile).
   *
   * `sources` (ham dizgeler) alinti OLCUMUNDE eskisi gibi kullanilir — olcum
   * yontemi degismedi (CITATION_MATCH_VERSION ayni). `captured` ise rapor icin
   * normalize edilip probe.sources'a yazilir (GEO Faz 2, citation-sources.ts);
   * aramali saglayicida liste bos olsa da alan yazilir ([] = alinti yok).
   */
  private withSources(probe: CitationProbe, sources: string[], host: string, captured: readonly RawSource[] = []): CitationProbe {
    if (sources.some((u) => urlHostMatches(u, host))) probe.cited = true;
    probe.sources = normalizeSources(captured);
    return probe;
  }

  /** Claude web aramasi hata verince ayni soru kac kez sorulur / denemeler arasi taban bekleme */
  ARAMA_DENEME = 3;
  ARAMA_BEKLEME_MS = 3000;

  private isFatal(err: unknown): boolean {
    // Anthropic SDK hata mesajinda model adi sona gelir ("404 ... not_found_error ... model: x"); durum koduna bak
    const status = (err as any)?.status;
    return err instanceof ProviderConfigError || status === 401 || status === 402 || status === 403 || status === 404 || isFatalProviderError(err);
  }

  // ────────────────────────────────────────────────────────────
  //  YARDIMCI
  // ────────────────────────────────────────────────────────────
  private buildSystemPrompt(): string {
    return 'Kullanicinin sorusuna kisa ve dogrudan cevap ver. Tanidigin Turkiye kaynaklarini, web sitelerini ve markalari ismiyle ve URL siyle birlikte belirt. Bilmiyorsan acikca soyle.';
  }

  /**
   * Haftalik olcum hakki (measurement-allowance.ts). Kullanici tetikli olcum
   * bir olcum oturumu (rota interceptor'u) icinde degilse — worker'daki site
   * denetimi gibi — hak burada ayrilir; hak yoksa 429 firlatir. Gercek olcum
   * olmazsa (tum saglayicilar hata) hak iade edilir.
   */
  private async measured<T extends Array<{ available: boolean; probes: CitationProbe[] }>>(
    trigger: 'user' | 'system',
    user: { id: string; role?: string | null },
    fn: () => Promise<T>,
    siteId?: string,
  ): Promise<T> {
    const reservation = trigger === 'user' ? await this.allowance.reserveOutsideSession(user, siteId) : null;
    let results: T;
    try {
      results = await fn();
    } catch (err) {
      if (reservation) await this.allowance.release(reservation);
      throw err;
    }
    if (results.some((r) => this.hasRealProbes(r))) noteMeasured();
    else if (reservation) await this.allowance.release(reservation);
    return results;
  }

  /**
   * Bu sonucta GERCEKTEN olcum yapildi mi — kota sayaci icin.
   *
   * Eskiden `score !== null` vekil olarak kullaniliyordu; skor artik tamamen
   * markali havuzda da null dondugu icin o vekil "7 saglayici calisti, para
   * harcandi ama kota artmadi" acigina donusuyordu (sinirsiz havuz harcamasi).
   * Olcut probe'un varligi: HATA'li satirlar olcum sayilmaz.
   */
  private hasRealProbes(r: { available: boolean; probes: CitationProbe[] }): boolean {
    return r.available && r.probes.some((p) => !isErrorProbe(p));
  }

  private extractHost(url: string): string {
    try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); }
    catch { return url.toLowerCase(); }
  }

  private scoreFromProbes(probes: CitationProbe[]): number | null {
    // Formul citation-score.ts'te tek yerde — gecmis snapshot'lari yeniden
    // hesaplayan backfill script'i de AYNI fonksiyonu kullanir; ayrisirlarsa
    // tarihsel grafik guvenilmez olur. Kural: yalnizca markasiz ve HATA
    // olmayan sorgular, havuz bossa null.
    return citationScore(probes);
  }

  private buildProbe(query: string, text: string, host: string, brand: BrandRef, competitors: string[] = []): CitationProbe {
    // Eslesmeler HAM metin uzerinde degil normalize edilmis metin uzerinde
    // yapilir. Ham metinde `"İddaa".toLowerCase()` = `i` + U+0307 ureterek
    // regex'i sessizce kirmisti: İ ile baslayan her Turkce marka, cevapta
    // acikca anilsa bile "anilmadi" olarak olculuyordu. bkz. text-normalize.ts
    const baseText = normalizeText(text);        // gorunum korunur (sentiment/excerpt icin)
    const folded = foldForMatch(baseText);       // eslesme icin katlanmis
    // Indeks tabanli slice yalnizca uzunluklar esitken guvenli.
    const ctxSource = sameLength(baseText, folded) ? baseText : folded;

    const brandFolded = foldForMatch(brandNameOf(brand)).trim();
    // Marka mention'a sahte match yok — word boundary + minimum 4 karakter zorunlu.
    //
    // Kural artik brand-in-query.ts'te TEK yerde duruyor. Sebebi: ayni olcut
    // "soruda marka gecti mi" sorusunu da cevapliyor (GeoPromptRun.brandInQuery)
    // ve iki taraf ayrisirsa markasiz gorunurluk metrigi kendi icinde
    // tutarsiz olur — soruyu markasiz sayip cevapta markayi bulan satir
    // olcumu sessizce sisirir.
    // Katlanmis metin zaten elimizde — brandMatchIndex'in ic katlamasini
    // tekrarlamamak icin folded varyanti kullanilir (cevap 2-8 KB, probe
    // basina ikinci tam-metin NFKC+regex gecisi saf israfti).
    //
    // Jenerik marka korumasi (CITATION_MATCH_VERSION 4): alan adindan
    // turetilmis "emlak"/"sigorta" gibi bir markada yalin kelime sayilmaz,
    // yalniz alan adi gecisi sayilir — cevap ve soru AYNI matcher'dan gecer.
    //
    // Marka ailesi (22.11.2026): ana ad ya da Site.brandAliases'tan biri; hangi adin
    // gectigi brandMatch'e yazilir. Buyuk harf kurali icin katlanmamis metin, ayni
    // uzunluktaysa verilir (brand-in-query.ts MARKA AILESI).
    const matcher = brandMatcher(brand, host);
    const hit = matcher.matchInFolded(folded, sameLength(baseText, folded) ? baseText : null);
    const brandFirstIdx = hit ? hit.index : null;
    const brandMentioned = brandFirstIdx !== null;
    // Sorgu kimligi — tum saglayicilar buradan gectigi icin tek damga noktasi.
    const brandInQuery = matcher.inText(query);

    // ── Position: response'u paragraflara böl, brand ilk hangi paragrafta?
    let position: number | null = null;
    if (brandMentioned && brandFirstIdx !== null) {
      // Paragraf yerine "satır" — daha tutarlı (markdown lists bile çalışsın)
      const lines = folded.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      let cumIdx = 0;
      for (let i = 0; i < lines.length; i++) {
        cumIdx += lines[i].length + 1; // +1 newline
        if (cumIdx > brandFirstIdx) { position = i + 1; break; }
      }
      if (position === null) position = lines.length;
    }

    // ── Sentiment: brand mention çevresindeki ±80 karakter context'inde pozitif/negatif kelime ara
    let sentiment: 'positive' | 'neutral' | 'negative' | null = null;
    if (brandMentioned && brandFirstIdx !== null) {
      const ctxStart = Math.max(0, brandFirstIdx - 80);
      const ctxEnd = Math.min(ctxSource.length, brandFirstIdx + (hit?.length ?? matcher.matchLength) + 80);
      // Sentiment kaliplari Turkce harf iceriyor ('sıkıntı', 'kullanışlı') —
      // bu yuzden I-katlamasi YAPILMAMIS metin uzerinde arama yapilir.
      const ctx = ctxSource.slice(ctxStart, ctxEnd).toLowerCase();
      // TR + EN kalıplar
      const positive = /(en iyi|önerilir|tavsiye|kaliteli|güçlü|harika|popüler|lider|en sevilen|kazanc|kullanışlı|effective|recommended|best|leading|popular|top|excellent|trusted|reliable|favored)/i;
      const negative = /(kötü|sorunlu|yavaş|pahalı|tavsiye etmem|hayal kırıklığı|zayıf|eksik|berbat|sıkıntı|problem|avoid|bad|poor|weak|disappointing|expensive|outdated|complaints)/i;
      if (positive.test(ctx)) sentiment = 'positive';
      else if (negative.test(ctx)) sentiment = 'negative';
      else sentiment = 'neutral';
    }

    // ── Rakip KESFI: cevapta gecen alan adlari
    // Sadece disaridan verilen listeye bakmak yetmiyordu — public kontrolde o
    // liste bos geldigi icin "rakip bulunamadi" cikiyordu. Model bir soruya
    // cevap verirken zaten rakipleri sayiyor ("mackolik.com, nesine.com...");
    // o adlari cevabin kendisinden topluyoruz.
    const mentionedDomains = this.extractDomains(baseText, host);

    // ── Competitor mentions: ASO modülünden gelen rakip listesini text'te ara
    const competitorStats: NonNullable<CitationProbe['competitors']> = [];
    // "Ilk anilan" icin adlarin GERCEK baslangici (marka: BrandHit.start, rakip: CompetitorHit.start)
    // — eslesme indeksi kelime kuralinda sol sinir karakterini icerir; ikisi ayni cetvelle kiyaslanir.
    const brandStart = hit ? hit.start : null;
    for (const compRaw of competitors) {
      // Rakip adlarinda da ayni İ hatasi vardi — orn. "İddaa.com" hicbir zaman
      // sayilmiyordu (ofsayt.com rakip listesinde gercek ornek).
      // Aciklamali ad ("Ingenico Turkey", "Hugin (Olivetti)") tam haliyle cevapta gecmez:
      // terimler addan turetilir (competitor-match.ts, 22.11.2026).
      const comp = foldForMatch(compRaw || '').trim();
      if (comp.length < 3 || comp === brandFolded) continue;
      const terms = competitorTerms(compRaw).filter((t) => t !== brandFolded);
      const chit = competitorHitInFolded(folded, terms);
      if (chit) {
        // "Ilk anilan" (competitor-visibility.ts): marka da anildiysa rakip ondan once mi.
        // Iki ad AYNI yerde basliyorsa metinde yazan UZUN olandir: marka "Lavanta", rakip
        // "Lavanta Kuaför", metin "Lavanta Kuaför" → anilan rakiptir (kisa ad onun icinde
        // eslesmistir). Tersinde (rakip markanin on eki) rakip once sayilmaz.
        // Marka anilmadiysa alan yazilmaz: o cevapta sira rakiplerin kendi konumundan cikar.
        competitorStats.push({
          name: compRaw,
          mentions: chit.mentions,
          positionFirst: chit.index,
          ...(brandStart !== null
            ? { beforeBrand: chit.start < brandStart || (chit.start === brandStart && chit.length > (hit?.length ?? 0)) }
            : {}),
        });
      }
    }

    // ── Per-page citation: response'ta host'umuza ait URL'leri çıkar
    // Örnek: "luvihost.com/blog/x" → ['/blog/x']. Path buyuk/kucuk harfi
    // korunmali → katlanmis degil normalize metin. Sol sinir: "notluvihost.com/x"
    // bizim sayfamiz degil (host-match.ts).
    const citedPages: string[] = host ? citedPathsFor(baseText, host) : [];

    const probe: CitationProbe = {
      query,
      // Etiket sinirli eslesme (host-match.ts) — eski includes() benzer alan
      // adlarini da 'alintilandi' sayiyordu. Olcum surumu: CITATION_MATCH_VERSION.
      cited: hostMentioned(folded, host),
      brandMentioned,
      ...(hit ? { brandMatch: hit.name } : {}),
      brandInQuery,
      excerpt: baseText.slice(0, PROBE_EXCERPT_CHARS),
      position,
      sentiment,
      competitors: competitorStats,
      citedPages,
      mentionedDomains,
      appStoreRefs: extractAppStoreRefs(baseText),
      // Kaynak listesi withSources'ta eklenir; damga tum saglayicilarda —
      // aramasiz saglayicida sources alani olmaz (bkz. citation-sources.ts)
      sourcesVersion: SOURCES_VERSION,
    };
    // Yerel olcum: cevabin TAMAMI yalniz burada elde — excerpt 220 karakterle sinirli.
    // NAP ayristirmasi yan urun: hata verirse alan YAZILMAZ (= "incelenmedi",
    // yerel ozet "olculmedi" der); asil olcum HATA satirina donmez.
    try {
      probe.nap = answerNapSignal(baseText, folded, matcher);
    } catch (err) {
      this.log.warn(`Cevap NAP'i ayristirilamadi (${query.slice(0, 80)}): ${safeErrorText(err)}`);
    }
    // Tam metin probe'a YAZILMAZ — bkz. answerTexts notu
    this.answerTexts.set(probe, baseText);
    return probe;
  }

  /**
   * Probe'un uretildigi cevabin tam metni (normalizeText'ten gecmis). Yalniz
   * bu servisin buildProbe'undan cikan, hala bellekte duran probe icin dolu;
   * HATA satiri, kayittan okunan ya da kopyalanan probe icin undefined —
   * cagiran excerpt'e dusmeli.
   *
   * Metni SAKLAMAYIN ve istemciye DONMEYIN: amac cevabin tamamindan turetilen
   * sonucu (orn. Product Radar urun listesi) uretmek, ham metni tasimak degil.
   */
  answerTextOf(probe: CitationProbe): string | undefined {
    return this.answerTexts.get(probe);
  }

  /**
   * Cevap metninde gecen alan adlarini cikarir (kendi host'umuz haric).
   *
   * NEDEN: Rakip tespiti onceden yalnizca disaridan verilen listeye bakiyordu.
   * Public kontrolde (landing'deki ucretsiz test) Brain olmadigi icin o liste
   * bos geliyor ve panel her zaman "rakip bulunamadi" diyordu — oysa modelin
   * cevabi zaten rakipleri sayiyor.
   *
   * Yaklasim: LLM'e ikinci bir cagri YAPMIYORUZ (ucretsiz aracin maliyetini
   * ikiye katlardi). Metinden alan adi cikarmak hem bedava hem yuksek isabetli;
   * modeller "nerede takip edebilirim" turu sorulara site adiyla cevap veriyor.
   *
   * SINIR: Yalnizca TLD'li adlar yakalanir. Model markayi "Mackolik" gibi
   * alan adi olmadan yazarsa gormeyiz — bunun icin ya kurumsal bir marka
   * sozlugu ya da ek bir LLM gecisi gerekir; ikisi de ayri bir is.
   */
  private extractDomains(text: string, ownHost: string): string[] {
    if (!text) return [];

    // Sayilari ve dosya uzantilarini elemek icin TLD'yi harf zorunlu tutuyoruz.
    // "3.5", "v1.2", "index.html" gibi seyler rakip sanilmasin.
    const re = /\b((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|ai|co|app|dev|tv|gg|me|info|biz|news|shop|store|site|online|xyz|tr|de|uk|fr|es|it|nl|ru|az|com\.tr|net\.tr|org\.tr|gov\.tr|edu\.tr|co\.uk))\b/gi;

    const own = (ownHost || '').toLowerCase().replace(/^www\./, '');
    // Kayit edilebilir alan (".com.tr" iki etiketli sonek). Eskiden son iki
    // etiket aliniyordu: ofsayt.com.tr icin kok "com.tr" cikiyor ve TUM .com.tr
    // rakipleri listeden dusuyordu.
    const ownRoot = own ? registrableDomain(own) : '';

    const counts = new Map<string, number>();
    for (const m of text.matchAll(re)) {
      const d = m[1].toLowerCase().replace(/^www\./, '');
      if (d.length < 4 || d.length > 80) continue;
      if (own && (d === own || d.endsWith('.' + own))) continue;      // kendi sitemiz
      if (ownRoot && registrableDomain(d) === ownRoot) continue;
      if (this.NOISE_DOMAINS.has(d) || this.NOISE_DOMAINS.has(registrableDomain(d))) continue;
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }

    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([d]) => d);
  }

  /**
   * Rakip SAYILMAYACAK alan adlari — arama motorlari, sosyal aglar, uygulama
   * magazalari, ansiklopediler ve AI saglayicilarinin kendisi. Bunlar her
   * cevapta gectigi icin filtrelenmezse rakip listesini bogar.
   */
  private readonly NOISE_DOMAINS = new Set<string>([
    'google.com', 'google.com.tr', 'bing.com', 'yahoo.com', 'duckduckgo.com', 'yandex.com',
    'wikipedia.org', 'tr.wikipedia.org', 'en.wikipedia.org', 'wikimedia.org',
    'youtube.com', 'youtu.be', 'facebook.com', 'instagram.com', 'twitter.com', 'x.com',
    'linkedin.com', 'reddit.com', 'tiktok.com', 'pinterest.com', 'whatsapp.com', 'telegram.org',
    'apple.com', 'apps.apple.com', 'play.google.com', 'microsoft.com', 'amazon.com',
    'github.com', 'gitlab.com', 'medium.com', 'quora.com', 'stackoverflow.com',
    'openai.com', 'chatgpt.com', 'anthropic.com', 'claude.ai', 'perplexity.ai', 'gemini.google.com',
    'example.com', 'example.org', 'gov.tr', 'edu.tr',
  ]);

  /**
   * Probe array'inden aggregate metrikleri çıkar:
   *  - avgPosition  : Brand'in ortalama mention sırası (1=en üstte)
   *  - sentimentMix : Pozitif/nötr/negatif/yok dağılımı
   *  - shareOfVoice : Brand vs rakip gorunurluk orani. `mentions` alani
   *                   "kac cevapta gecti" demektir (probe basina en fazla 1),
   *                   ham anilma adedi degil — bkz. hesap yerindeki not.
   */
  private aggregateProbes(probes: CitationProbe[], brand: BrandRef): {
    avgPosition: number | null;
    sentimentMix: { positive: number; neutral: number; negative: number; absent: number };
    shareOfVoice: Array<{ name: string; mentions: number; pct: number; isBrand?: boolean }>;
  } {
    // HATA satirlari (saglayici hatasi / bos cevap) hicbir toplama girmez:
    // eskiden ton dagiliminda "absent" (marka yok) sayiliyordu — olculemeyen
    // soru "markan anilmadi" gibi okunuyordu (citation-score.ts isErrorProbe).
    const measured = measuredOnly(probes);
    // avgPosition ve sentiment YALNIZCA markasiz probe'lardan: markali sorguda
    // marka dogal olarak 1. paragrafta gecer ve ton olcumu totolojik anilmayla
    // kirlenir. SoV icin kural asagida farkli — bkz. observations notu.
    const unbranded = unbrandedOnly(measured);

    // avgPosition
    const positions = unbranded.map((p) => p.position).filter((x): x is number => typeof x === 'number');
    const avgPosition = positions.length > 0
      ? Math.round((positions.reduce((a, b) => a + b, 0) / positions.length) * 10) / 10
      : null;

    // sentiment mix
    const mix = { positive: 0, neutral: 0, negative: 0, absent: 0 };
    for (const p of unbranded) {
      if (!p.brandMentioned || !p.sentiment) mix.absent++;
      else mix[p.sentiment]++;
    }

    // ── Share of voice ──
    // Hesap share-of-voice.ts'te tek yerde. Buradaki is yalnizca probe'lari
    // ortak gozlem sekline cevirmek: her cevapta kim gorundu.
    //
    // Yapilandirilmis rakip listesine EK olarak cevaptan kesfedilenler de
    // katilir — public kontrolde yapilandirilmis liste bos oldugu icin
    // share-of-voice tamamen bos cikiyordu.
    // SoV gozlemleri TUM probe'lardan, ama marka kredisi yalnizca MARKASIZ
    // cevaplardan:
    //  - Rakipler her cevaptan toplanir. "X alternatifleri" gibi markali
    //    sorularin cevabi rakip kesfinin EN zengin kaynagi; onlari atmak
    //    landing'de tek olculen soru markali oldugunda rakip siralamasini
    //    tamamen bosaltiyordu (7 LLM cagrisi yapilmis testte "rakip yok").
    //  - Markanin "gorundu" kredisi markali cevapta sayilmaz — soruda adi
    //    gecen markanin cevapta gecmesi pay degil, totolojidir.
    const observations: SovObservation[] = measured.map((p) => ({
      brandPresent: !p.brandInQuery && !!p.brandMentioned,
      rivals: [
        ...rivalsFromCompetitors(p.competitors),
        ...(p.mentionedDomains ?? []),
      ],
    }));
    const shareOfVoice = shareOfVoiceList(observations, brandNameOf(brand));

    return { avgPosition, sentimentMix: mix, shareOfVoice };
  }

  /**
   * Per-page citation breakdown — Clarity tarzı.
   * "Hangi MY URL kaç kere AI cevabında alıntılandı + hangi sorgu için".
   *
   * Output:
   *   pages: [{ url, cites, queries: [{query, provider, cites}] }]
   *   topPages: en çok cite alan 10 sayfa
   *   groundingQueries: en çok cite tetikleyen sorgular
   */
  aggregatePerPageCitations(results: CitationResult[]): {
    pages: Array<{ url: string; cites: number; queries: Array<{ query: string; provider: string; cites: number }> }>;
    topPages: Array<{ url: string; cites: number }>;
    groundingQueries: Array<{ query: string; cites: number; pages: string[] }>;
    totalCites: number;
  } {
    // (url) → (query+provider) → count
    const pageMap = new Map<string, Map<string, number>>();
    const queryMap = new Map<string, { cites: number; pages: Set<string> }>();
    let totalCites = 0;

    for (const r of results) {
      if (!r.available) continue;
      // Markali sorgu kendi host'unu neredeyse totolojik alintilatir; "hangi
      // sorgu cite tetikliyor" siralamasi markasiz sorgulardan hesaplanir.
      for (const p of unbrandedOnly(r.probes ?? [])) {
        for (const url of p.citedPages ?? []) {
          totalCites++;
          // Page → query+provider
          if (!pageMap.has(url)) pageMap.set(url, new Map());
          const key = `${p.query}|||${r.provider}`;
          pageMap.get(url)!.set(key, (pageMap.get(url)!.get(key) ?? 0) + 1);
          // Query → cites + pages
          if (!queryMap.has(p.query)) queryMap.set(p.query, { cites: 0, pages: new Set() });
          const q = queryMap.get(p.query)!;
          q.cites++;
          q.pages.add(url);
        }
      }
    }

    const pages = [...pageMap.entries()].map(([url, queries]) => {
      const queryList = [...queries.entries()].map(([key, cites]) => {
        const [query, provider] = key.split('|||');
        return { query, provider, cites };
      }).sort((a, b) => b.cites - a.cites);
      return {
        url,
        cites: queryList.reduce((s, q) => s + q.cites, 0),
        queries: queryList,
      };
    }).sort((a, b) => b.cites - a.cites);

    const groundingQueries = [...queryMap.entries()]
      .map(([query, data]) => ({ query, cites: data.cites, pages: [...data.pages] }))
      .sort((a, b) => b.cites - a.cites);

    return {
      pages,
      topPages: pages.slice(0, 10).map((p) => ({ url: p.url, cites: p.cites })),
      groundingQueries: groundingQueries.slice(0, 15),
      totalCites,
    };
  }

  /**
   * GEO Roadmap — sonuçlardan yola çıkarak "neden bu skordasın + ne yapmalısın".
   * Maya'nın "GEO Roadmap & Actions" özelliğinin RanksUp versiyonu.
   * OpenAI gpt-4o-mini ile 1 call; yoksa heuristic fallback.
   */
  async generateRoadmap(
    siteId: string,
    results: CitationResult[],
  ): Promise<{ summary: string; actions: Array<{ title: string; why: string; effort: 'low' | 'medium' | 'high' }> } | null> {
    const successfulResults = results.filter((r) => r.available && r.probes.length > 0);
    if (successfulResults.length === 0) return null;

    // Roadmap LLM'ine giden "%X anilma" ve hitRate<0.2 sezgisel kapisi
    // markasiz havuzdan beslenmeli — markali sorgular hitRate'i esik ustune
    // itip temel onerileri (marka H1, Wikipedia varligi vb.) atlatiyordu.
    // HATA satirlari paydaya girmez: olculemeyen soru "anilmadi" degildir.
    const allProbes = unbrandedOnly(measuredOnly(successfulResults.flatMap((r) => r.probes)));
    const totalProbes = allProbes.length;
    // Havuzda hic markasiz sorgu kalmadiysa roadmap uretme — "0 probe ile
    // %0 anilma" verisinden LLM'e yorum yaptirmak uydurma oneri uretir.
    if (totalProbes === 0) return null;
    const brandHits = allProbes.filter((p) => p.brandMentioned || p.cited).length;
    const hitRate = totalProbes > 0 ? brandHits / totalProbes : 0;
    // Skoru hesaplanabilmis (markasiz sorgusu olan) saglayicilarin ortalamasi.
    // null'u 0 sayarak bolmek "olculemedi"yi "cokmus" gosteriyordu.
    const scoredResults = successfulResults.filter((r) => r.score !== null);
    const avgScore = scoredResults.length > 0
      ? scoredResults.reduce((s, r) => s + (r.score as number), 0) / scoredResults.length
      : 0;

    const compTally = new Map<string, number>();
    for (const p of allProbes) {
      for (const c of p.competitors ?? []) compTally.set(c.name, (compTally.get(c.name) ?? 0) + c.mentions);
    }
    const topCompetitors = [...compTally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

    const sentiment = { positive: 0, neutral: 0, negative: 0 };
    for (const p of allProbes) {
      if (p.brandMentioned && p.sentiment && p.sentiment !== null) {
        sentiment[p.sentiment as 'positive' | 'neutral' | 'negative']++;
      }
    }

    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { name: true, url: true, niche: true },
    });
    if (!site) return null;

    const openaiKey = process.env.OPENAI_API_KEY;
    if (openaiKey) {
      try {
        const prompt = `RanksUp bir markanın AI asistanlarda (ChatGPT, Claude, Gemini, Perplexity) görünürlüğünü ölçtü.

Marka: ${site.name} (${site.url})
Niş: ${site.niche ?? 'bilinmiyor'}
Probe sayısı: ${totalProbes}
Markanın mention edildiği probe sayısı: ${brandHits} (%${Math.round(hitRate * 100)})
Ortalama score: ${Math.round(avgScore)}/100
En çok anılan rakipler: ${topCompetitors.map(([n, c]) => `${n} (${c}x)`).join(', ') || 'yok'}
Sentiment: ${sentiment.positive} pozitif, ${sentiment.neutral} nötr, ${sentiment.negative} negatif

Bu veriye göre 5 madde ACTIONABLE öneri ver. Her öneri için: başlık (max 8 kelime), neden önemli (1 cümle), tahmini efor (low/medium/high).
Format: JSON {"summary":"1 cümle genel özet","actions":[{"title":"...","why":"...","effort":"low"},...]}.
Sadece JSON dön, başka şey yazma.`;

        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3,
            response_format: { type: 'json_object' },
          }),
        });
        if (res.ok) {
          const data: any = await res.json();
          const raw = data.choices?.[0]?.message?.content;
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.summary && Array.isArray(parsed.actions)) return parsed;
          }
        }
      } catch (err: any) {
        this.log.warn(`generateRoadmap LLM failed: ${safeErrorText(err)} — heuristic fallback`);
      }
    }

    // Heuristic fallback
    const actions: Array<{ title: string; why: string; effort: 'low' | 'medium' | 'high' }> = [];
    if (hitRate < 0.2) {
      actions.push({ title: 'Marka adını her ana sayfa H1\'ine ekle', why: 'AI modelleri markayı bulamıyor; H1 ve meta-title net olmalı.', effort: 'low' });
      actions.push({ title: 'Wikipedia + Türkçe forum kaynaklarına eklen', why: 'LLM\'ler bu kaynakları çok besler.', effort: 'medium' });
    }
    if (topCompetitors.length > 0) {
      actions.push({
        title: `${topCompetitors[0][0]} ile karşılaştırma sayfası ekle`,
        why: `Bu rakip ${topCompetitors[0][1]} kez anıldı; karşılaştırma içerikleri AI'da sık çekiliyor.`,
        effort: 'medium',
      });
    }
    if (sentiment.negative > sentiment.positive) {
      actions.push({ title: 'Olumlu müşteri yorumlarını sayfada öne çıkar', why: 'AI context\'inde negatif sinyal baskın.', effort: 'low' });
    }
    actions.push({ title: 'FAQ Schema markup ekle', why: 'AEO için kritik; AI direkt soru-cevap çekiyor.', effort: 'low' });
    actions.push({ title: 'Aylık 4 long-form "ultimate guide" yayını', why: 'AI assistant\'lar uzun otoriter içerikleri tercih ediyor.', effort: 'high' });

    return {
      summary: `Görünürlük skorun ${Math.round(avgScore)}/100. ${brandHits === 0 ? 'AI\'lar markanı henüz tanımıyor — temel çalışmalar gerek.' : `${brandHits} probe'ta anıldın, %${Math.round(hitRate * 100)} oranı.`}`,
      actions: actions.slice(0, 5),
    };
  }

  /**
   * Eski/eksik brain'lerde aeo/geo/topQuestions yoksa pillars + personas.searchIntent'ten
   * AI'a sorulabilir anlamlı query türetir. Niş fallback'inden çok daha hedefli.
   */
  private deriveQueriesFromBrain(brain: any): string[] {
    if (!brain) return [];
    const out: string[] = [];

    const pillars: any[] = Array.isArray(brain.seoStrategy?.pillars) ? brain.seoStrategy.pillars : [];
    for (const p of pillars.slice(0, 3)) {
      if (typeof p?.name === 'string' && p.name.trim()) {
        out.push(`${p.name.trim()} icin en iyi cozumler nelerdir?`);
      }
      const clusters: any[] = Array.isArray(p?.clusters) ? p.clusters : [];
      for (const c of clusters.slice(0, 2)) {
        const phrase = String(c).replace(/[-_]+/g, ' ').trim();
        if (phrase.length > 4) out.push(`${phrase}?`);
      }
    }

    const personas: any[] = Array.isArray(brain.personas) ? brain.personas : [];
    for (const persona of personas.slice(0, 2)) {
      const intents: any[] = Array.isArray(persona?.searchIntent) ? persona.searchIntent : [];
      for (const intent of intents.slice(0, 2)) {
        const s = String(intent).trim();
        if (s.length > 5) out.push(s);
      }
    }

    return Array.from(new Set(out));
  }
}
