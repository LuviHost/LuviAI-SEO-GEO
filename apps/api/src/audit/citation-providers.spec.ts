import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  COST_PER_PROBE_USD, COST_PER_PROBE_USD_STANDARD, DAILY_BUDGET_DEFAULT_USD, PER_USER_BUDGET_SHARE, POOL_ENV_KEY,
  costPerProbe, isUnconfiguredProvider,
} from './citation-providers.js';
import { CITATION_TEKRAR_VARSAYILAN } from './citation-repeat.js';
import { FANOUT_DEFAULT_PROVIDERS, MAX_RUN_ALL } from './prompt-lab.service.js';
import { PURCHASABLE_PLAN_IDS, findPlan, planEngines, planModelTier, type PlanId } from '../billing/plans.js';
import { MEASUREMENT_WINDOW_MS, MONTHLY_MEASUREMENTS_PER_SITE } from '../billing/measurement-allowance.js';
import { QuotaService } from '../billing/quota.service.js';
import type { Provider } from './ai-citation.service.js';

/**
 * Saglayici kurallari tek yerde: runPublicProbes (olcum oncesi), App Prompt Lab
 * (olcum sonrasi) ve karne CLI'i ayni fonksiyonu kullanir. Meta AI Kasim
 * 2026'dan beri Muse (Meta Model API); Llama/Groq'taki ek model kosulu yok —
 * tek kosul havuz anahtari.
 */

/**
 * 11.11.2026 canli denemeler (kobipratik.com; ~/Desktop/model-denemesi-sonuc.txt ve -3-sonuc.txt):
 * soru basina olculen EN YUKSEK maliyet (USD). Iki kural bu tablodan okur: probe tavanlari
 * olculenin altinda olamaz; planin en pahali ayi gelirin icinde kalir. Model ya da fiyat
 * degisince yeniden olc ve BURAYI guncelle.
 */
const OLCULEN_EN_YUKSEK: Array<[Provider, 'standard' | 'mid' | 'premium', number, string]> = [
  ['openai', 'premium', 0.1875, 'gpt-6-astra (15 cagri)'],
  // 'mid' (Buyume) — 30.11.2026 ilk gercek Buyume olcumu (test hesabi, 10 soru, ai-gercek sayaclari):
  // soru basina ORTALAMA terra 0.0337, Sonnet 5.5 0.0784, DeepSeek 0.043, Muse 0.047, Perplexity 0.0048.
  // Cagri basina en yuksek kaydedilmedi (sayac gunluk toplam); tavan ortalamanin ~1.5 kati alindi
  // (ust modellerde en yuksek / ortalama ~1.24). Daha cok olcum birikince gercek en yuksekle degistir.
  ['openai', 'mid', 0.05, 'gpt-6.1-terra (ort. 0.034 x 1.5)'],
  ['openai', 'standard', 0.0321, 'gpt-6-luna'],
  ['anthropic', 'premium', 0.1690, 'claude-opus-5-5'],
  ['anthropic', 'mid', 0.12, 'claude-sonnet-5-5 (ort. 0.078 x 1.5)'],
  ['anthropic', 'standard', 0.0236, 'claude-haiku-5-5'],
  ['gemini', 'premium', 0.0293, 'gemini-3.5-flash-lite'],
  ['perplexity', 'premium', 0.0052, 'sonar'],
  ['xai', 'premium', 0.3177, 'grok-4.7 (132K girdi, 8 arama)'],
  ['deepseek', 'premium', 0.0844, 'deepseek-v4-pro'],
  ['meta', 'premium', 0.1412, 'muse-spark-1.3 (13 arama)'],
  // DataForSEO canli uclari, 16.11.2026 denemesi (20 Turkce soru): istek basina sabit ucret
  ['google_ai_mode', 'premium', 0.004, 'DataForSEO AI Modu (canli)'],
  ['google_ai_overview', 'premium', 0.004, 'DataForSEO organik + async AI Bakisi (canli)'],
];

describe('isUnconfiguredProvider — olcum oncesi (saglayici adi)', () => {
  it('anahtar yoksa yapilandirilmamis; anahtar varsa yapilandirilmis', () => {
    expect(isUnconfiguredProvider('openai', {})).toBe(true);
    expect(isUnconfiguredProvider('openai', { OPENAI_API_KEY: '' })).toBe(true);
    expect(isUnconfiguredProvider('openai', { OPENAI_API_KEY: 'sk-x' })).toBe(false);
  });

  it('Meta yalniz META_MODEL_API_KEY ile yapilandirilmis; eski Groq degiskenleri ise yaramaz', () => {
    expect(isUnconfiguredProvider('meta', {})).toBe(true);
    expect(isUnconfiguredProvider('meta', { GROQ_API_KEY: 'gsk-x', GROQ_LLAMA_MODEL: 'yeni-llama' })).toBe(true);
    // Reklam entegrasyonunun META_APP_* degiskenleri olcum anahtari degildir
    expect(isUnconfiguredProvider('meta', { META_APP_ID: '1', META_APP_SECRET: 's' })).toBe(true);
    expect(isUnconfiguredProvider('meta', { META_MODEL_API_KEY: 'mm-x' })).toBe(false);
  });

  it('bilinmeyen saglayici adi yapilandirilmamis sayilir', () => {
    expect(isUnconfiguredProvider('mistral', { OPENAI_API_KEY: 'sk-x' })).toBe(true);
  });
});

describe('isUnconfiguredProvider — olcum sonrasi (sonuc satiri)', () => {
  it("'NO_KEY' listeden duser; HATA veren (cagrilmis) saglayici kalir", () => {
    expect(isUnconfiguredProvider({ provider: 'perplexity', available: false, reason: 'NO_KEY' }, {})).toBe(true);
    expect(isUnconfiguredProvider({ provider: 'meta', available: false, reason: 'NO_KEY' }, {})).toBe(true);
    // Cagrilmis (HATA) saglayici: anahtari vardi — ortam bugun anahtarsiz gorunse de listede kalir
    expect(isUnconfiguredProvider({ provider: 'openai', available: false, reason: 'HATA: timeout' }, {})).toBe(false);
    expect(isUnconfiguredProvider({ provider: 'meta', available: false, reason: 'HATA: rate_limited' }, {})).toBe(false);
    expect(isUnconfiguredProvider({ provider: 'meta', available: true }, {})).toBe(false);
  });
});

describe('tablolar', () => {
  it('her saglayicinin anahtar adi ve sifirdan buyuk maliyet tavani var', () => {
    for (const p of Object.keys(POOL_ENV_KEY)) {
      expect(COST_PER_PROBE_USD[p as keyof typeof COST_PER_PROBE_USD], p).toBeGreaterThan(0);
    }
    expect(POOL_ENV_KEY.meta).toBe('META_MODEL_API_KEY');
  });

  it('Meta Muse tavani web aramali fiyattan dusuk degil (muse-spark-1.3, 3000 cikti tokeni)', () => {
    // 25K girdi x $1.25/1M + 3000 cikti x $4.25/1M + 4 arama x $0.0025
    const alt = 25_000 * 1.25e-6 + 3000 * 4.25e-6 + 4 * 0.0025;
    expect(COST_PER_PROBE_USD.meta).toBeGreaterThanOrEqual(alt);
  });
});

/**
 * Model kademesi (11.11.2026, uc paket): Baslangic ve deneme Claude'u hizli modelle
 * (claude-haiku-5-5) olcer; butce guard'i ve maliyet defteri kademenin tavanini
 * kullanir (ai-citation.service isOverBudget / addCost → costPerProbe). Modeli
 * DEGISMEYEN saglayici iki kademede de ayni tavani alir.
 */
describe('costPerProbe — kademeye gore probe tavani', () => {
  const SAGLAYICILAR = Object.keys(POOL_ENV_KEY) as Array<keyof typeof COST_PER_PROBE_USD>;

  it('standard kademede Claude 0.13; gelismis tavanin (0.3) ustunde degil', () => {
    expect(costPerProbe('anthropic', 'standard')).toBe(0.13);
    expect(costPerProbe('anthropic', 'premium')).toBe(0.3);
    expect(costPerProbe('anthropic', 'premium')).toBe(COST_PER_PROBE_USD.anthropic);
    expect(costPerProbe('anthropic', 'standard')).toBeLessThanOrEqual(costPerProbe('anthropic', 'premium'));
    expect(costPerProbe('anthropic', 'standard')).toBeGreaterThan(0);
  });

  // Haiku 5.5'in iki fiyat karti var: istem 100K token ya da azsa $0.10 / $0.50, daha uzunsa
  // $0.50 / $2.50 per 1M. Tavan ortalama degil UST SINIR: pahali kartla 200K girdiye kadar tutmali.
  // (Ilk surum 0.05 idi; istem 100K'yi gecince gercek fatura tavani asiyordu — bagimsiz inceleme.)
  it('Claude standard tavani UST SINIR: beklenen kullanimi, ucuz kartin tamamini ve pahali karti 200K girdiye kadar kapsar', () => {
    const tavan = costPerProbe('anthropic', 'standard');
    const ARAMA = 2 * 0.01;
    const beklenen = 45_000 * 0.10e-6 + 3000 * 0.50e-6 + ARAMA;
    const ucuzKartSonu = 100_000 * 0.10e-6 + 3000 * 0.50e-6 + ARAMA;
    const pahaliKart = (girdi: number) => girdi * 0.50e-6 + 3000 * 2.50e-6 + ARAMA;
    expect(tavan).toBeGreaterThanOrEqual(beklenen);
    expect(tavan).toBeGreaterThanOrEqual(ucuzKartSonu);
    expect(tavan).toBeGreaterThanOrEqual(pahaliKart(100_001));
    expect(tavan).toBeGreaterThanOrEqual(pahaliKart(200_000));
  });

  it('modeli kademeye gore DEGISMEYEN her saglayici iki kademede de ayni tavani alir', () => {
    for (const p of SAGLAYICILAR) {
      if (p === 'anthropic' || p === 'openai') continue;
      expect(costPerProbe(p, 'standard'), p).toBe(COST_PER_PROBE_USD[p]);
      expect(costPerProbe(p, 'premium'), p).toBe(COST_PER_PROBE_USD[p]);
      expect(costPerProbe(p, 'standard'), p).toBeGreaterThan(0);
    }
    // Standard tablosunda yalniz modeli degisen saglayicilar var: Claude (Haiku) ve ChatGPT (gpt-6-luna)
    expect(Object.keys(COST_PER_PROBE_USD_STANDARD).sort()).toEqual(['anthropic', 'openai']);
  });

  // Tavan olculenin (OLCULEN_EN_YUKSEK) ALTINDA olamaz — eski Grok (0.10), DeepSeek (0.05),
  // Muse (0.08) ve Perplexity (0.0006) tavanlari olculen ORTALAMANIN bile altindaydi.
  it('tavanlar canli denemede olculen en yuksek maliyetin en az 1.25 kati (her asistan, iki kademe)', () => {
    for (const [p, kademe, olculen, model] of OLCULEN_EN_YUKSEK) {
      expect(costPerProbe(p, kademe), `${model}: tavan ${costPerProbe(p, kademe)} / olculen ${olculen}`).toBeGreaterThanOrEqual(olculen * 1.25);
    }
    // ChatGPT amiral: 3 arama ve 40K girdi (10 / 50 USD per 1M, max_output_tokens 1500, arama 0.01)
    expect(costPerProbe('openai', 'premium')).toBeGreaterThanOrEqual(40_000 * 10e-6 + 1500 * 50e-6 + 3 * 0.01 - 0.01);
    // ChatGPT hizli: 3 arama ve tam 128K arama baglami (0.10 / 0.50 per 1M)
    expect(costPerProbe('openai', 'standard')).toBeGreaterThanOrEqual(128_000 * 0.10e-6 + 1500 * 0.50e-6 + 3 * 0.01);
    // Gemini 3 ve ustu: arama SORGUSU basina 0.014 USD — 5 sorguya kadar
    expect(costPerProbe('gemini')).toBeGreaterThanOrEqual(5 * 0.014);
    // Hizli kademe hicbir saglayicida gelismis kademeden pahali degil
    for (const p of SAGLAYICILAR) expect(costPerProbe(p, 'standard'), p).toBeLessThanOrEqual(costPerProbe(p, 'premium'));
  });

  it('kademe verilmezse gelismis (anonim test, karne, App Prompt Lab); hicbir kademe gelismis tavani asmaz; bilinmeyen saglayici 0', () => {
    for (const p of SAGLAYICILAR) {
      expect(costPerProbe(p), p).toBe(COST_PER_PROBE_USD[p]);
      expect(costPerProbe(p, 'standard'), p).toBeLessThanOrEqual(costPerProbe(p, 'premium'));
    }
    expect(costPerProbe('mistral' as never, 'standard')).toBe(0);
    expect(costPerProbe('mistral' as never)).toBe(0);
  });
});

// 11.11.2026 (bagimsiz inceleme): model atamasinda probe tavanlari buyudu (ChatGPT 0.03 → 0.50)
// ama gunluk havuz tavani yalniz TEK bir site olcumunu tasiyacak kadar buyutulmustu. Profesyonel
// musterinin hakki olan 50 soruluk "Tümünü çalıştır" yari yolda asistan kaybediyordu (Claude 25,
// ChatGPT ve Grok 30 soruda), kesilen sorular yine calistirma hakkindan dusuyordu. Kural artik
// sabit: SATISTAKI her planin bir gunde hakki olan en buyuk is kiraci payina sigar.
describe('gunluk havuz tavani — kiraci payi satistaki planin bir gunluk hakkini tasir', () => {
  const servis = readFileSync(new URL('./ai-citation.service.ts', import.meta.url), 'utf8');
  /** Site / kurulum olcumu: varsayilan soru sayisi x tekrar (runForSite maxProbes, citation-repeat) */
  const SITE_SORU = 5;
  const siteOlcumu = SITE_SORU * CITATION_TEKRAR_VARSAYILAN;

  it('varsayimlar koddan: site olcumu 5 soru x 1 tekrar (18.11.2026: 3 → 1), pay 0.5, servis tavanlari bu tablodan okur', () => {
    expect(servis).toContain('maxProbes = 5,');
    expect(CITATION_TEKRAR_VARSAYILAN).toBe(1);
    expect(siteOlcumu).toBe(5);
    // 0.25 → 0.5 (sahip, 11.11.2026): tavan iki Profesyonel hesabin en agir gununu tasir; pay 0.25
    // olsaydi ayni hak icin global tavanin dort kati gerekirdi (ChatGPT 180 USD)
    expect(PER_USER_BUDGET_SHARE).toBe(0.5);
    expect(servis).toContain('private readonly PER_USER_BUDGET_SHARE = PER_USER_BUDGET_SHARE;');
    for (const [saglayici, env] of [['anthropic', 'ANTHROPIC'], ['gemini', 'GEMINI'], ['openai', 'OPENAI'], ['perplexity', 'PERPLEXITY'], ['xai', 'GROK'], ['deepseek', 'DEEPSEEK'], ['meta', 'META']] as const) {
      expect(servis, saglayici).toMatch(new RegExp(`${saglayici}:\\s+parseFloat\\(process\\.env\\.AI_BUDGET_${env}_USD\\s+\\?\\? String\\(DAILY_BUDGET_DEFAULT_USD\\.${saglayici}\\)\\)`));
    }
  });

  /**
   * Bir hesabin BIR GUNDE bir asistana sordurabilecegi en cok soru: kurulum / site olcumu
   * + Prompt Lab. Prompt Lab'de her soru ve her dal 1 calistirma; haftada tek istek oldugu
   * icin en kotu gun aylik hakkin tamaminin tek istekte kullanilmasidir. Dallar yalniz
   * FANOUT_DEFAULT_PROVIDERS'a sorulur; diger asistanlar en cok MAX_RUN_ALL ana soru gorur.
   */
  // 18.11.2026: hak SITE basina, "Tümünü çalıştır" dalsiz. Bir gunde her site bir kez olculur; bir
  // olcumde bir asistana en cok max(site olcumu 5, Prompt Lab tavani, tek soru + 12 dal) soru gider.
  // En agir gun = kayit olcumu (hesap anahtari) + site sayisi x olcum basina en cok soru; aylik hak
  // bunu ayrica sinirlar. FANOUT_DEFAULT_PROVIDERS artik ayri bir yuk tasimaz (dal yalniz tek soruda).
  const olcumBasina = (planId: PlanId): number =>
    Math.max(siteOlcumu, Math.min(MAX_RUN_ALL, findPlan(planId)!.promptsPerSite), 1 + 12);
  const gunlukSoru = (planId: PlanId, _saglayici: Provider): number => {
    const plan = findPlan(planId)!;
    return Math.min(siteOlcumu + plan.sites * olcumBasina(planId), siteOlcumu + plan.aiRunsPerMonth);
  };

  it('satistaki her plan (ve deneme): en agir gun her asistanda kiraci payina sigar', () => {
    for (const planId of ['trial', ...PURCHASABLE_PLAN_IDS] as PlanId[]) {
      const kademe = planModelTier(planId);
      for (const saglayici of planEngines(planId) as Provider[]) {
        const ihtiyac = gunlukSoru(planId, saglayici) * costPerProbe(saglayici, kademe);
        const pay = DAILY_BUDGET_DEFAULT_USD[saglayici] * PER_USER_BUDGET_SHARE;
        expect(pay, `${planId} / ${saglayici}: ${gunlukSoru(planId, saglayici)} soru x ${costPerProbe(saglayici, kademe)} = ${ihtiyac.toFixed(2)} USD, pay ${pay.toFixed(2)}`)
          .toBeGreaterThanOrEqual(ihtiyac);
      }
    }
  });

  it('Profesyonel: her asistanda 31 soru (kayit olcumu 5 + 2 site x 13: tek soru + 12 dal); kiraci payi bu gunun ustunde ama dort katindan az', () => {
    expect(FANOUT_DEFAULT_PROVIDERS.length).toBeGreaterThan(0);
    expect(olcumBasina('pro')).toBe(13);
    for (const saglayici of planEngines('pro') as Provider[]) expect(gunlukSoru('pro', saglayici), saglayici).toBe(31);
    // Kacak / dongu emniyeti: bir kiracinin gunluk payi Profesyonel'in en agir gununun 4 katini gecmez
    // (18.11.2026 oncesi kural "tavan < ihtiyac x 1.5" idi; Profesyonel 5 → 2 site inince en agir gun
    // 90 → 31 soruya dustu ve tavanlar global kapasite olarak birakildi — daha cok hesabi ayni gun tasir).
    // Perplexity haric — probe tavani 0.008, 5 USD'lik taban zaten kucuk.
    for (const saglayici of (planEngines('pro') as Provider[]).filter((p) => p !== 'perplexity')) {
      const ihtiyac = gunlukSoru('pro', saglayici) * costPerProbe(saglayici, 'premium');
      expect(DAILY_BUDGET_DEFAULT_USD[saglayici] * PER_USER_BUDGET_SHARE, saglayici).toBeLessThanOrEqual(ihtiyac * 4);
    }
    expect(DAILY_BUDGET_DEFAULT_USD).toEqual({ anthropic: 60, gemini: 16, openai: 100, perplexity: 5, xai: 70, deepseek: 25, meta: 40, google_ai_mode: 2, google_ai_overview: 2 });
    // Global tavan iki Profesyonel hesabin en agir gununu tasir (pay 0.5): ucuncusu icin env buyutulur
    for (const saglayici of planEngines('pro') as Provider[]) {
      expect(DAILY_BUDGET_DEFAULT_USD[saglayici], saglayici).toBeGreaterThanOrEqual(2 * gunlukSoru('pro', saglayici) * costPerProbe(saglayici, 'premium'));
    }
  });

  it('butce asimi metni tutar ve "BYOK" yazmaz (asilan cogu zaman kiraci payi; BYOK yalniz Kurumsal)', () => {
    const metin = servis.slice(servis.indexOf('poolBudgetReason(_provider: Provider): string {'));
    expect(metin.slice(0, 200)).toContain("return 'Bu asistan için bugünkü ölçüm sınırına ulaşıldı; yarın yeniden ölçülebilir.';");
    expect(servis).not.toMatch(/BYOK ekleyebilir/);
  });
});

// 13.11.2026 (sahip: "kullanici 100 soru ekleyip her hafta olcerse zarar yazar, bunun onune
// gecmeliyiz"). Soru EKLEMEK maliyet dogurmaz (site basina 200'e kadar); maliyeti OLCMEK dogurur
// ve kullanicinin olcumu iki kapidan gecer:
//   1) haftalik olcum hakki — 18.11.2026'dan beri SITE basina 7 gunde 1 eylem, ayda en cok
//      MONTHLY_MEASUREMENTS_PER_SITE (4) (billing/measurement-allowance.ts). Bir eylem ya site
//      olcumudur (5 soru x 1 tekrar, 1 calistirma) ya da "Tümünü çalıştır"dir (dalsiz; en cok
//      min(MAX_RUN_ALL, plan soru tavani) soru, her soru 1 calistirma).
//   2) aylik calistirma hakki — plans.ts aiRunsPerMonth (QuotaService citationTests).
// Yani Profesyonel hesap ayda en cok 5 site x 4 x 10 = 200 soru olcebilir; "100 soru, her hafta" sigmaz.
// Bu kural o iki kapiyi GELIRE baglar: calistirma hakki, MAX_RUN_ALL, tekrar sayisi ya da asistan
// kapsami buyutulurse, olculen maliyet artarsa ya da fiyat dusurulurse test kirilir — degisikligi
// yapan, fiyat / limit kararini sahiple birlikte yeniden verir.
// (5 site x 20 soru x her hafta ≈ 443 soru / ay, olculen maliyetle ≈ 414 USD; Profesyonel'in aylik
// net geliri ≈ 282 USD. Cok markali haftalik olcum bu fiyata SIGMAZ; teklifle ayri fiyatlanir.)
describe('aylik en kotu maliyet — satistaki planin geliri en pahali ayi tasir', () => {
  const GUN_MS = 86_400_000;
  const AY_GUN = 31;
  /** KDV fiyata dahil (%20); odeme komisyonu %3 VARSAYIM (maliyet modeli, 11.11.2026) */
  const KDV = 0.2;
  const ODEME_KOMISYONU = 0.03;
  /**
   * 24.12.2026: fiyat sabit TL (plans.ts monthly_try), maliyet USD. Gelir bu kurla USD'ye cevrilir:
   * TCMB USD/TRY, 24.12.2026 (sahibin fiyat kararinda kullanilan kur). Kur yukseldikce USD geliri
   * DUSER — bu test o zaman kirilir ve fiyat sahiple yeniden konusulur (kur artik fiyati kendiliginden
   * guncellemiyor).
   */
  const KUR_USD_TRY = 51.51;
  /** Site olcumu: runForSite maxProbes (yukaridaki describe servis metninden dogrular) */
  const SITE_SORU = 5;
  const kota = new QuotaService({} as any);

  /** Kayan 7 gunluk pencere 31 gunde 5 eyleme izin verirdi (0, 7, 14, 21, 28. gun); aylik sayac 4'te keser */
  const eylem = Math.ceil(AY_GUN / (MEASUREMENT_WINDOW_MS / GUN_MS));

  /** Bir sorunun planin butun asistanlarina sorulmasinin OLCULEN en yuksek maliyeti (USD) */
  const soruMaliyeti = (planId: PlanId): number => {
    const kademe = planModelTier(planId);
    let toplam = 0;
    for (const saglayici of planEngines(planId) as Provider[]) {
      const satir = OLCULEN_EN_YUKSEK.find(([p, k]) => p === saglayici && k === kademe)
        ?? OLCULEN_EN_YUKSEK.find(([p, k]) => p === saglayici && k === 'premium');
      if (!satir) throw new Error(`${planId} / ${saglayici}: olculmus maliyet yok — OLCULEN_EN_YUKSEK'e ekle`);
      toplam += satir[2];
    }
    return toplam;
  };

  /**
   * Bir ayin en pahali olcum karisimi, sorulan soru adedi olarak: x eylem "Tümünü çalıştır",
   * kalan eylemler site olcumu. Site olcumu 1 calistirmayla 15 soru sordurdugu icin calistirma
   * hakki once ona ayrilir. Dal (fan-out) calistirmasi yalniz uc asistana gider, ana sorudan ucuzdur.
   */
  const enKotuSoru = (planId: PlanId): number => {
    const plan = findPlan(planId)!;
    const hak = plan.aiRunsPerMonth;
    // 18.11.2026: hak site basina — ayda site x 4 olcum; "Tümünü çalıştır" en cok plan tavani kadar soru
    const eylemSayisi = plan.sites * MONTHLY_MEASUREMENTS_PER_SITE;
    const tumu = Math.min(MAX_RUN_ALL, plan.promptsPerSite);
    const siteOlcumu = SITE_SORU * CITATION_TEKRAR_VARSAYILAN;
    let enCok = 0;
    for (let x = 0; x <= eylemSayisi; x++) {
      const site = Math.min(eylemSayisi - x, hak);
      const soru = Math.min(tumu * x, hak - site);
      enCok = Math.max(enCok, soru + siteOlcumu * site);
    }
    return enCok;
  };

  /** Yillik odeyen hesabin bir aylik net geliri (USD, KUR_USD_TRY ile) — en dusuk gelir */
  const netGelir = (planId: PlanId): number =>
    ((findPlan(planId)!.annual_try / 12 / (1 + KDV)) * (1 - ODEME_KOMISYONU)) / KUR_USD_TRY;

  it('varsayimlar koddan: site basina 7 gunde 1 eylem, ayda en cok 4; Profesyonel 200, Baslangic 20 calistirma; istek basina 50 soru, plan tavani 10 / 5', () => {
    expect(MEASUREMENT_WINDOW_MS).toBe(7 * GUN_MS);
    expect(eylem).toBe(5);
    expect(MONTHLY_MEASUREMENTS_PER_SITE).toBe(4);
    expect(MONTHLY_MEASUREMENTS_PER_SITE).toBeLessThan(eylem);
    expect(CITATION_TEKRAR_VARSAYILAN).toBe(1);
    expect(findPlan('pro')!.aiRunsPerMonth).toBe(80);
    expect(findPlan('starter')!.aiRunsPerMonth).toBe(20);
    expect(findPlan('pro')!.sites).toBe(2);
    expect(findPlan('starter')!.sites).toBe(1);
    expect(MAX_RUN_ALL).toBe(50);
    expect(findPlan('pro')!.promptsPerSite).toBe(10);
    expect(findPlan('starter')!.promptsPerSite).toBe(5);
    // 30.11.2026 Buyume: 1 site, 10 soru, 40 calistirma
    expect(findPlan('growth')!.aiRunsPerMonth).toBe(40);
    expect(findPlan('growth')!.sites).toBe(1);
    expect(findPlan('growth')!.promptsPerSite).toBe(10);
    expect(PURCHASABLE_PLAN_IDS).toEqual(['starter', 'growth', 'pro']);
  });

  it('Profesyonel ayda en cok 80 Prompt Lab sorusu olcer (2 site x 4 x 10): "100 soru, her hafta" hakka sigmaz', () => {
    // 18.11.2026: site olcumu 5 soru (1 tekrar), "Tümünü çalıştır" 10 / 5 soru — en pahali ay her
    // sitenin her haftasi "Tümünü çalıştır" (site x 4 x plan soru tavani); calistirma hakki tam bunu tasir
    expect(enKotuSoru('pro')).toBe(2 * MONTHLY_MEASUREMENTS_PER_SITE * 10);
    expect(enKotuSoru('pro')).toBe(findPlan('pro')!.aiRunsPerMonth);
    expect(enKotuSoru('starter')).toBe(1 * MONTHLY_MEASUREMENTS_PER_SITE * 5);
    expect(enKotuSoru('starter')).toBe(findPlan('starter')!.aiRunsPerMonth);
    expect(enKotuSoru('growth')).toBe(1 * MONTHLY_MEASUREMENTS_PER_SITE * 10);
    expect(enKotuSoru('growth')).toBe(findPlan('growth')!.aiRunsPerMonth);
    // 100 soruluk site her hafta olculemez: istek basina en cok plan tavani, ayda en cok 4 istek
    expect(enKotuSoru('pro')).toBeLessThan(findPlan('pro')!.sites * MONTHLY_MEASUREMENTS_PER_SITE * 100);
  });

  it('satistaki her plan: en pahali olcum ayi + aylik AI butce tavani, yillik planin aylik net gelirinin icinde', () => {
    for (const planId of PURCHASABLE_PLAN_IDS) {
      const olcum = enKotuSoru(planId) * soruMaliyeti(planId);
      // makale + ceviri + sohbetin aylik tavani (QuotaService.SPEND_CAP_USD; olcum bu sayaca yazilmaz)
      const aiTavan = (kota as any).SPEND_CAP_USD[planId.toUpperCase()] as number;
      expect(aiTavan, planId).toBeGreaterThan(0);
      const gelir = netGelir(planId);
      // 18.11.2026: Profesyonel 2 site — en kotu ay (olcum + AI butce tavaninin tamami) yine net gelirin icinde
      expect(gelir, `${planId}: olcum ${olcum.toFixed(2)} + AI butcesi ${aiTavan} = ${(olcum + aiTavan).toFixed(2)} USD, net gelir ${gelir.toFixed(2)} USD`)
        .toBeGreaterThanOrEqual(olcum + aiTavan);
    }
  });

  // 16.11.2026: Google AI Modu + AI Bakisi soru basina 0.008 USD ekler (iki pakette de)
  it('sayilar: Profesyonel soru basina ~0.94 USD ve en pahali olcum ayi ~75 USD (80 soru); Baslangic ~0.10 ve ~2.0 USD (20 soru)', () => {
    expect(soruMaliyeti('pro')).toBeCloseTo(0.9423, 3);
    expect(enKotuSoru('pro') * soruMaliyeti('pro')).toBeCloseTo(75.4, 0);
    expect(soruMaliyeti('starter')).toBeCloseTo(0.0982, 3);
    expect(enKotuSoru('starter') * soruMaliyeti('starter')).toBeCloseTo(1.96, 1);
    // Yillik Profesyonel net gelir ≈ 235 USD (179.990 TL / 12, KDV ve komisyon dusulmus, 51,51 kurla);
    // en kotu ay olcum (~75) + AI butce tavani (120) ≈ 195 USD → ≈ 40 USD pay. (5 siteyken ≈ 308 USD,
    // ≈ 73 USD acikti.) Sayi degisirse karar sahiple yeniden verilir.
    expect(netGelir('pro')).toBeCloseTo(235.4, 0);
    expect(netGelir('pro') - (enKotuSoru('pro') * soruMaliyeti('pro') + 120)).toBeCloseTo(40.0, 0);
    // Buyume (30.11.2026 ilk gercek olcumle): soru basina tavanla ~0.44 USD (olculen ortalama ~0.21, Gemini
    // haric), en pahali olcum ayi ~17.5 USD (40 soru); yillik net gelir ~131 USD (99.990 TL, 51,51 kurla;
    // USD fiyatta ~134 idi), olcum + AI butcesi (60) ~77.5 → ~53 USD pay
    expect(soruMaliyeti('growth')).toBeCloseTo(0.4381, 3);
    expect(enKotuSoru('growth') * soruMaliyeti('growth')).toBeCloseTo(17.5, 0);
    expect(netGelir('growth')).toBeCloseTo(130.8, 0);
  });
});
