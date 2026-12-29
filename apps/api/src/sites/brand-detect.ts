import { asciiFold, isGenericBrandWord, MAX_BRAND_ALIAS_LEN } from '../audit/brand-in-query.js';
import { registrableDomain } from '../audit/host-match.js';
import { brandSignalsOf, publicBrand } from '../audit/public-brand.js';
import type { CrawledPage } from './site-crawler.service.js';

/**
 * MARKA ADI TESPITI — saf, I/O yok (22.11.2026).
 *
 * NEDEN: site eklenirken ad alan adindan tahmin ediliyor (kaleminc.com → "kaleminc").
 * Olcum bu adla eslesir ve oyle kalmali; ama asistanlar markayi sitede yazdigi adla anar
 * ("Kalem", "Kalem Finansal Teknolojiler"). Bu adlar sitenin kendi ana sayfasinda zaten
 * yazili: og:site_name, schema.org Organization / WebSite adi, sayfa basligi.
 *
 * KURAL (iki kaynak): bir ad ancak
 *  - en az IKI farkli kaynak turu (og:site_name, schema, baslik) ayni adi soyluyorsa, ya da
 *  - tek kaynak soyluyor ve adin bitisik yazimi alan adi kokuyle ortusuyorsa
 *    ("Mavi Liman" ↔ maviliman)
 * kabul edilir. Slogan, "Ana Sayfa" gibi baslik parcalari boylece elenir.
 * Kisa ad: kabul edilen adin ilk kelimesi alan adi kokunun basiysa ("Kalem" ↔ kaleminc).
 *
 * Cikti diger adlara (Site.brandAliases) sitede yazildigi bicimiyle girer: buyuk harfle
 * yazilan ad cevapta da buyuk harf ister (brand-in-query.ts), gundelik "kalem" sayilmaz.
 * Gundelik kelimeden ibaret ad (isGenericBrandWord) eklenmez.
 * Urun markalari (bayi sitesinde satilan marka gibi) BILEREK tespit edilmez: yonetici ekler.
 */

export interface BrandDetectInput {
  title?: string | null;
  ogTags?: Record<string, string> | null;
  jsonLdBlocks?: unknown[] | null;
}

export interface DetectedBrand {
  /** Panel ve raporda gosterilecek ad (kisa ad varsa o) */
  display: string;
  /** Diger adlara eklenecekler (sitede yazildigi bicimiyle, tekil) */
  aliases: string[];
}

type Kaynak = 'og' | 'schema' | 'title';

const ORG_TYPES = new Set([
  'organization', 'corporation', 'localbusiness', 'store', 'onlinestore', 'onlinebusiness', 'brand', 'website',
]);

/** Sondaki sirket ekleri: "Kalem INC." → "Kalem", "Ornek A.Ş." → "Ornek" */
const LEGAL_SUFFIX = /[\s,]+(?:a\.?\s?ş\.?|a\.?\s?s\.?|ltd\.?(?:\s+şti\.?)?|şti\.?|inc\.?|llc|gmbh|corp\.?|co\.?|san\.?(?:\s+ve)?(?:\s+tic\.?)?(?:\s+a\.?ş\.?)?|tic\.?(?:\s+a\.?ş\.?)?)\s*$/i;

const BASLIK_AYRAC = /\s+[|–—\-·:»•]\s+|\s*[|–—·»•]\s*/;

const compact = (s: string) => asciiFold(s).replace(/[^a-z0-9]/g, '');

function temizle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.replace(/\s+/g, ' ').trim();
  // "Ornek Etkinlikleri.com" → "Ornek Etkinlikleri": bitisik alan adi uzantisi ad degildir
  s = s.replace(/\.(?:com|net|org|co|io|ai|app|com\.tr|net\.tr|org\.tr|tr)$/i, '').trim();
  for (let i = 0; i < 3 && LEGAL_SUFFIX.test(s); i++) s = s.replace(LEGAL_SUFFIX, '').trim();
  if (s.length < 2 || s.length > MAX_BRAND_ALIAS_LEN) return null;
  if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(s)) return null;
  return s;
}

/** JSON-LD bloklarindan kurum / site adlari (@graph ve diziler dahil) */
function schemaAdlari(blocks: unknown[]): string[] {
  const out: string[] = [];
  const gez = (n: unknown, derinlik: number) => {
    if (!n || derinlik > 4) return;
    if (Array.isArray(n)) { for (const x of n) gez(x, derinlik + 1); return; }
    if (typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    const tipler = (Array.isArray(o['@type']) ? o['@type'] : [o['@type']]).map((t) => String(t ?? '').toLowerCase());
    if (tipler.some((t) => ORG_TYPES.has(t))) {
      for (const ad of [o.name, ...(Array.isArray(o.alternateName) ? o.alternateName : [o.alternateName])]) {
        const t = temizle(ad);
        if (t) out.push(t);
      }
    }
    if (o['@graph']) gez(o['@graph'], derinlik + 1);
  };
  gez(blocks, 0);
  return out;
}

/**
 * Kisa ad: tam adin ilk kelimesi, alan adi koku o kelimeyle basliyorsa ("Kalem Finansal
 * Teknolojiler" ↔ kaleminc). Kok sonraki kelimeleri de tasiyorsa kisa ad YOK: ad tam haliyle
 * markadir ("Ayşe Demir" ↔ aysedemir, "Güvenli Kasa" ↔ guvenlikasa — "Ayşe",
 * "Güvenli" tek basina baska seyler de demektir).
 */
export function kisaAd(tamAd: string, kok: string): string | null {
  const kelimeler = tamAd.split(' ');
  if (kelimeler.length < 2 || !kok) return null;
  const ilk = kelimeler[0];
  const ilkK = compact(ilk);
  if (ilkK.length < 3 || !kok.startsWith(ilkK)) return null;
  const kokKalan = kok.slice(ilkK.length);
  const adKalan = compact(kelimeler.slice(1).join(' '));
  if (kokKalan && adKalan.startsWith(kokKalan.slice(0, 3))) return null;
  return ilk;
}

/**
 * Alan adinin ad tasiyan etiketi. Alt alan adinda calisan site (urun.anasirket.com): ana sayfa
 * meta'si cogu zaman ana sirketin adini tasir; kok alt alan adidir. Adres bozuksa kok bos.
 */
function alanKoku(siteUrl: string): { host: string; kok: string; altAlan: boolean } {
  try {
    const host = new URL(siteUrl).hostname.toLowerCase().replace(/^www\./, '');
    const reg = registrableDomain(host);
    const altAlan = host !== reg && host.endsWith(`.${reg}`);
    return { host, altAlan, kok: compact((altAlan ? host.slice(0, -reg.length - 1).split('.').pop() : reg.split('.')[0]) ?? '') };
  } catch {
    return { host: '', kok: '', altAlan: false };
  }
}

/** Kisadan uzuna; bastaki kelimeleri zaten listede olan uzun ad eklenmez ("Paramix Ödeme Kuruluşu" gecen her cevapta "Paramix" de gecer) */
function kisadanUzuna(adlar: string[]): string[] {
  const kelimeler = (ad: string) => ad.split(' ').map(compact);
  const out: string[] = [];
  for (const ad of [...adlar].sort((a, b) => a.length - b.length)) {
    if (!out.some((a) => kelimeler(a).every((w, i) => w === kelimeler(ad)[i]))) out.push(ad);
  }
  return out;
}

/** Ana sayfadan marka adi; guvenilir bir ad yoksa null */
export function detectBrandName(page: BrandDetectInput | null | undefined, siteUrl: string): DetectedBrand | null {
  if (!page) return null;
  // Alt alan adindaki sitede yalniz alt alan adiyla ortusen ad kabul edilir
  const { kok, altAlan } = alanKoku(siteUrl);

  const adaylar: Array<{ ad: string; kaynak: Kaynak }> = [];
  const og = temizle(page.ogTags?.['og:site_name']);
  if (og) adaylar.push({ ad: og, kaynak: 'og' });
  for (const ad of schemaAdlari(page.jsonLdBlocks ?? [])) adaylar.push({ ad, kaynak: 'schema' });
  for (const baslik of [page.title, page.ogTags?.['og:title']]) {
    for (const parca of String(baslik ?? '').split(BASLIK_AYRAC)) {
      const t = temizle(parca);
      if (t) adaylar.push({ ad: t, kaynak: 'title' });
    }
  }

  // Bitisik yazima gore grupla; kaynak turlerini say
  const gruplar = new Map<string, { ad: string; kaynaklar: Set<Kaynak>; sira: number }>();
  adaylar.forEach(({ ad, kaynak }, sira) => {
    const k = compact(ad);
    if (k.length < 2) return;
    const g = gruplar.get(k);
    if (g) g.kaynaklar.add(kaynak);
    else gruplar.set(k, { ad, kaynaklar: new Set([kaynak]), sira });
  });

  const kokOrtusur = (k: string) => !!kok && (k === kok || (kok.length >= 4 && k.startsWith(kok)) || (k.length >= 4 && kok.startsWith(k)));
  const kabul = [...gruplar.entries()]
    .filter(([k, g]) => (altAlan ? false : g.kaynaklar.size >= 2) || kokOrtusur(k))
    .sort((a, b) => b[1].kaynaklar.size - a[1].kaynaklar.size || a[1].sira - b[1].sira);
  if (kabul.length === 0) return null;

  const [, en] = kabul[0];
  const tamAd = en.ad;
  const adlar = [kisaAd(tamAd, kok), ...kabul.slice(0, 3).map(([, g]) => g.ad)]
    .filter((ad): ad is string => !!ad && !isGenericBrandWord(ad));
  // Gorunen ad gundelik kelimeden ibaret olsa da yazilir ("Güvenli Kasa"): yalniz gosterim,
  // eslesmeye girmez
  return { display: kisaAd(tamAd, kok) ?? tamAd, aliases: kisadanUzuna(adlar) };
}

/** Okunan en fazla karakter (baslik / aciklama ve govde): dusmanca uzun metin arka plan surecini bekletmesin */
const BASLIK_SINIRI = 300;
const METIN_SINIRI = 1_500;

/**
 * HIC AI OLCUMU ALINMAMIS sitede marka adi: detectBrandName + alan adinin sitedeki yazimi.
 *
 * NEDEN (27.12.2026): bakilan 177 firma sitesinin 24'unde bulunan ad cevaptaki adla eslesmiyordu;
 * suratkargo.com.tr'de "Sürat Kargo" hic bulunmuyor, ustadonerci.com'da "Usta Dönerci®" araniyordu.
 * Yazim kurali ucretsiz testle ayni (public-brand.ts): ancak ozel ad oldugu gorulurse eklenir,
 * "Halı Yıkama" gibi siradan soz eklenmez.
 *
 * Olculmus sitede KULLANILMAZ: ad degisirse yeni olcum eskisiyle kiyaslanamaz (sahip karari 27.12.2026).
 */
export function detectNewSiteBrand(pages: CrawledPage[], siteUrl: string): DetectedBrand | null {
  const home = pickHomePage(pages, siteUrl);
  const found = detectBrandName(home, siteUrl);
  const { host, kok, altAlan } = alanKoku(siteUrl);
  if (!home || altAlan) return found;

  const kes = (t: string | undefined, sinir: number): string => (t ?? '').slice(0, sinir).replace(/\s+/g, ' ');
  const baslik = (t: string | undefined): string => kes(t, BASLIK_SINIRI);
  const metin = (t: string | undefined): string => kes(t, METIN_SINIRI);
  const marka = publicBrand(brandSignalsOf({
    title: baslik(home.title),
    siteName: baslik(home.ogTags['og:site_name']),
    appName: '',
    ogTitle: baslik(home.ogTags['og:title']),
    description: metin(home.metaDescription || home.ogTags['og:description']),
    texts: pages.flatMap((p) => [...[p.title, p.h1, ...p.h2s].map(baslik), metin(p.metaDescription), metin(p.textSample)]),
  }, host), host);
  const yazim = marka.anySpacing ? marka.name : null;

  // Cevapta isaret ve kurulus yili yazilmaz: "Usta Dönerci®", "HAFIZ MUSTAFA 1864"
  const sade = (ad: string): string => {
    const isaretsiz = ad.replace(/[®™©]/g, '').trim();
    const yilsiz = isaretsiz.replace(/ 1[5-9]\d\d$/, '');
    return compact(yilsiz) === kok ? yilsiz : isaretsiz;
  };
  const gorunen = found ? sade(found.display) : null;
  const display = yazim && (!gorunen || compact(gorunen) === kok) ? yazim : gorunen;
  if (!display) return null;
  const adlar = [yazim, ...(found?.aliases ?? []).map(sade)].filter((ad): ad is string => !!ad && !isGenericBrandWord(ad));
  return { display, aliases: kisadanUzuna(adlar) };
}

/** Taranan sayfalardan ana sayfa: yolu "/" olan (yonlendirme sonrasi dahil), yoksa ilk sayfa */
export function pickHomePage<T extends { url: string; finalUrl?: string }>(pages: T[], siteUrl: string): T | null {
  const kok = (u: string | undefined) => {
    try {
      const x = new URL(u ?? '');
      return x.pathname === '/' || x.pathname === '' ? x.hostname.replace(/^www\./, '') : null;
    } catch { return null; }
  };
  let host = '';
  try { host = new URL(siteUrl).hostname.replace(/^www\./, ''); } catch { /* yok */ }
  return pages.find((p) => kok(p.url) === host || kok(p.finalUrl) === host) ?? pages[0] ?? null;
}
