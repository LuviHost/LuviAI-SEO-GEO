/**
 * Herkese acik sayfalarin "son anlamli icerik degisikligi" tarihleri — TEK KAYNAK.
 *
 * Kullananlar: app/sitemap.ts (lastModified), sayfalardaki "Son güncelleme" satiri
 * (components/page-updated-line.tsx) ve sayfa JSON-LD'sindeki dateModified.
 *
 * NEDEN: sitemap eskiden her URL'e `new Date()` basiyordu; her istekte "bugun
 * degisti" diyen bir sitemap arama motorlari ve AI tarayicilari icin sinyal
 * tasimaz (Google lastmod'u tutarli dogru olmadiginda yok sayar). Sayfalarda da
 * gorunur tarih yoktu (yalniz yasal sayfalarda vardi).
 *
 * NASIL GUNCELLENIR: sayfanin METNI ya da sundugu bilgi (fiyat, plan maddesi,
 * yonerge) degistiginde o sayfanin tarihini ayni committe degistir. Stil,
 * yeniden duzenleme, yorum ya da bu satiri eklemek gibi icerigi degistirmeyen
 * isler tarihi DEGISTIRMEZ. Ilk degerler origin/main'den alindi (24.10.2026):
 *   git log -1 --format=%cs origin/main -- <sayfa dizini> [icerigini besleyen dosyalar]
 * Icerigi besleyen dosyalar: "/" icin components/landing + lib/i18n.ts'teki
 * land.* metinleri + apps/api/src/billing/plans.ts; /pricing icin plans.ts;
 * /help/glossary icin lib/glossary.ts. Yasal sayfalarin tarihi metindeki
 * "Son güncelleme" ile ayni olmak zorunda (page-updated.spec.mts denetler).
 *
 * Next importu yok — spec'ler bu dosyayi dogrudan calistirir.
 */

export const SITE_URL = 'https://ranksup.ai';

/**
 * Gorunur yazar satiri. Sahip ileride adli bir kurucuya gecebilir — degisecek tek yer burasi.
 * EN karsiligi ayni kisiyi/ekibi anlatmali.
 */
export const CONTENT_AUTHOR = { tr: 'RanksUp Ekibi', en: 'RanksUp Team' } as const;

type ChangeFrequency = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';

export interface PublicPage {
  /** Kok-goreli yol, ornek '/help/aso' */
  path: string;
  /** Son anlamli icerik degisikligi, YYYY-MM-DD */
  updated: string;
  /**
   * Ilk yayin tarihi, YYYY-MM-DD — JSON-LD datePublished. Yalniz Article/TechArticle
   * schema'si basan sayfalarda dolu. Deger sayfa dosyasinin ilk committen alindi:
   *   git log --diff-filter=A --follow --format=%cs -- <page.tsx> | tail -1
   */
  published?: string;
  changeFrequency: ChangeFrequency;
  priority: number;
}

/**
 * Sitemap'teki sayfalar (sira = sitemap sirasi). Yalniz VAR OLAN rotalar: /help/studio ve
 * /help/social (modulleri kalkti) 404 veriyordu; /status uydurma uptime gosteriyordu ve
 * kaldirildi (saglik ucu yok).
 */
export const PUBLIC_PAGES: readonly PublicPage[] = [
  { path: '/',                      updated: '2026-12-24', changeFrequency: 'weekly',  priority: 1.0 },
  // 11.11.2026 paket yapisi (uc paket; api billing/plans.ts): metni degisen sayfalarin tarihi
  // ayni gun guncellendi — /pricing, /faq, /use-cases, /compare, uc rehber (botlar, mobil,
  // araclar) ve bes yardim sayfasi (getting-started, auto-pilot, billing, video, glossary).
  // 24.12.2026: plan fiyatlari sabit TL (api plans.ts monthly_try) — fiyat yazan sayfalar ve rehberler
  { path: '/pricing',               updated: '2026-12-24', changeFrequency: 'weekly',  priority: 0.9 },
  { path: '/faq',                   updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/use-cases',             updated: '2026-11-11', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/compare',               updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/about',                 updated: '2026-12-26', changeFrequency: 'monthly', priority: 0.7 },
  // 25.11.2026: ucretsiz SEO analizi (Keyword Planner TR: "seo analiz" kumesi ~3.700/ay; api public-seo-analysis.ts)
  { path: '/seo-analizi',           updated: '2026-11-25', changeFrequency: 'monthly', priority: 0.8 },
  // Rehber (GEO icerik merkezi) — icerik content/rehber/*.ts; kaynaklar yeniden kontrol
  // edilince ya da metin degisince ilgili satirin tarihi ayni committe guncellenir.
  // 14.11.2026: ChatGPT isletme profili rehberi eklendi (dizin listesi de degisti).
  // 25.11.2026: Google AI Modu rehberi eklendi; GEO ve llms.txt basliklari aranan kaliba cekildi.
  { path: '/rehber',                                  updated: '2026-11-25', changeFrequency: 'weekly',  priority: 0.8 },
  { path: '/rehber/yapay-zeka-gorunurlugu',           updated: '2026-11-11', changeFrequency: 'monthly', priority: 0.8 },
  // 28.12.2026: OpenAI'nin siralama yardim sayfasi (alaka, guncellik, niyet) eklendi.
  { path: '/rehber/chatgpt-markam-gorunuyor-mu',      updated: '2026-12-28', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/chatgpt-isletme-profili',          updated: '2026-11-14', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/geo-nedir',                        updated: '2026-11-25', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/yapay-zeka-botlari-robots-txt',    updated: '2026-11-11', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/llms-txt-nedir',                   updated: '2026-11-25', changeFrequency: 'monthly', priority: 0.7 },
  // 28.12.2026: Search Console'un AI verisi artik API'den kendiliginden geliyor (CSV yukleme cumlesi kalkti).
  { path: '/rehber/ai-bakisi-gorunurluk',             updated: '2026-12-28', changeFrequency: 'monthly', priority: 0.7 },
  // 25.11.2026: Keyword Planner "google ai mode" 4.400/ay (TR); sitede karsiligi yoktu.
  { path: '/rehber/google-ai-modu',                   updated: '2026-12-02', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/rehber/mobil-uygulama-geo',               updated: '2026-11-11', changeFrequency: 'monthly', priority: 0.7 },
  // 14.11.2026: karsilastirmaya Turkiye listesi, KOBI, e-ticaret ve ajans rehberlerine baglantilar eklendi.
  { path: '/rehber/yapay-zeka-gorunurluk-araclari',   updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  // 14.11.2026: "hangi urun" sorulari icin dort rehber (Turkiye'de satilan urunler, KOBI, e-ticaret, ajans).
  { path: '/rehber/turkiyede-yapay-zeka-gorunurluk-urunleri',   updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/rehber/kobi-seo-ve-yapay-zeka-gorunurlugu',         updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/e-ticaret-yapay-zeka-gorunurlugu',           updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/ajanslar-icin-yapay-zeka-gorunurluk-raporu', updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  // 29.11.2026: GEO Lab'da 0 alinan sorular icin (Profound/Otterly, Semrush/Ahrefs alternatifi; WordPress'e yayin)
  { path: '/rehber/profound-otterly-alternatifi',               updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/semrush-ahrefs-yapay-zeka-gorunurlugu',      updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/rehber/yapay-zeka-makale-wordpress',                updated: '2026-12-24', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/help',                  updated: '2026-10-30', changeFrequency: 'monthly', priority: 0.5 },
  // Help center alt sayfalari — SEO + AI alintisi icin kritik (her biri modul rehberi)
  { path: '/help/getting-started',  updated: '2026-11-30', published: '2026-05-27', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/ai-visibility',    updated: '2026-11-11', published: '2026-05-27', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/aso',              updated: '2026-10-18', published: '2026-05-27', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/asa-asc',          updated: '2026-10-18', published: '2026-05-27', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/auto-pilot',       updated: '2026-11-30', published: '2026-05-27', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/api-keys',         updated: '2026-10-18', published: '2026-05-27', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/billing',          updated: '2026-12-24', published: '2026-05-27', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/video',            updated: '2026-11-11', published: '2026-10-21', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help/glossary',         updated: '2026-11-11', published: '2026-06-09', changeFrequency: 'monthly', priority: 0.6 },
  // 11.11.2026: uc sayfanin gorunur tarihi PR #69'da (Meta/Muse aktarimi) 11 Kasim oldu ama bu
  // satirlar guncellenmemisti; page-updated.spec main'de kirmiziydi, sitemap eski tarihi veriyordu.
  { path: '/privacy',               updated: '2026-12-26', changeFrequency: 'yearly',  priority: 0.3 },
  { path: '/terms',                 updated: '2026-12-24', changeFrequency: 'yearly',  priority: 0.3 },
  { path: '/kvkk',                  updated: '2026-12-26', changeFrequency: 'yearly',  priority: 0.3 },
  // 24.12.2026: yasal satis sayfalari (satici bilgileri lib/satici.ts)
  { path: '/iletisim',      updated: '2026-12-24', published: '2026-12-24', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/mesafeli-satis-sozlesmesi', updated: '2026-12-24', published: '2026-12-24', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/on-bilgilendirme-formu', updated: '2026-12-24', published: '2026-12-24', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/iptal-iade',            updated: '2026-12-24', published: '2026-12-24', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/islem-rehberi',         updated: '2026-12-24', published: '2026-12-24', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/bot',                   updated: '2026-11-25', changeFrequency: 'yearly',  priority: 0.3 },
];

/** Sayfanin son guncelleme tarihi (YYYY-MM-DD). Listede olmayan yol programci hatasidir. */
export function pageUpdated(path: string): string {
  const page = PUBLIC_PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`PUBLIC_PAGES'te yok: ${path}`);
  return page.updated;
}

/** Sayfanin ilk yayin tarihi; listede yoksa ya da alan bossa undefined. */
export function pagePublished(path: string): string | undefined {
  return PUBLIC_PAGES.find((p) => p.path === path)?.published;
}

const AYLAR_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AYLAR_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * '2026-10-22' → '22 Ekim 2026' / 'October 22, 2026'. Intl yerine sabit ay adlari:
 * sunucu ve tarayicinin ICU verisi farkli olsa da hidrasyon ayni metni uretir,
 * saat dilimi kaymasi da olmaz (tarih metinden parcalanir).
 */
export function formatPageDate(iso: string, locale: 'tr' | 'en'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Gecersiz tarih: ${iso}`);
  const [, y, mo, d] = m;
  const gun = Number(d);
  const ay = Number(mo) - 1;
  return locale === 'en' ? `${AYLAR_EN[ay]} ${gun}, ${y}` : `${gun} ${AYLAR_TR[ay]} ${y}`;
}

/** Gorunur satir metni: "Son güncelleme: 22 Ekim 2026 · RanksUp Ekibi" */
export function pageUpdatedText(iso: string, locale: 'tr' | 'en'): string {
  const label = locale === 'en' ? 'Last updated' : 'Son güncelleme';
  return `${label}: ${formatPageDate(iso, locale)} · ${CONTENT_AUTHOR[locale]}`;
}
