import { normalizeText } from '../common/text-normalize.js';
import { compactAscii, type BrandFamily } from './brand-in-query.js';
import { registrableDomain } from './host-match.js';
import { pageParts } from './page-parts.js';

/**
 * UCRETSIZ TESTTE SITENIN ADI — kullanici yazmaz; sayfadan, alan adindan ve nis tespitinden cikar.
 *
 * NEDEN (27.12.2026): eski kural og:site_name'i oldugu gibi aliyor, yoksa baslikta alan adini TEK PARCA
 * ariyor, bulamazsa alan adini yaziyordu. Bakilan 177 Turk firma sitesinin 78'inde cikan ad, cevapta
 * firmanin gercek adi gecse bile eslesmiyordu; test haksiz yere "anilmadi" / 0 gosteriyordu:
 *   hafizmustafa.com    → "Hafizmustafa"                   (cevapta "Hafız Mustafa")
 *   gratis.com          → "Gratis | Türkiye&#x27;nin…"     (slogan, cozulmemis HTML kodu)
 *   koctas.com.tr       → "Koctas.com.tr"                  (adres)
 *   ugurokullari.k12.tr → "K12"                            (iki parcali uzanti)
 *
 * KURAL: alan adinin koku ("hafizmustafa") sitenin kendi metninde nasil yaziliyorsa ad odur.
 *
 * SKORU SISIRMEME: "kahvemakinesi.com", "halıyıkama.com" gibi alan adlarinda ayni kural "### Kahve Makinesi
 * Seçerken" basligini marka anilmasi sayardi (51 boyle sitenin 39'unda). Ayri yazilan ad bu yuzden ancak
 * OZEL AD oldugu gorulurse kullanilir:
 *   lehine : sayfada kesme isaretiyle ek aliyor ("Simit Sarayı'nda") ya da nis tespiti onu sitenin kendi adi saydi
 *   aleyhine: sayfada ya da markasiz sorularda kucuk harfle geciyor ("çelik kapı", "çelik kapılar")
 * Son emniyet cevabin kendisidir: soz ayni cevapta daha cok kucuk harfle geciyorsa sayilmaz (brand-in-query.ts).
 * Ayni sekilde "Marmara Teknoloji" kendiliginden "Marmara"ya kisaltilmaz ("Marmara Denizi" de sayilirdi).
 */

const MAX_NAME = 80;
/** Cekim ekinin en uzunu: "kapı" + "larının" */
const MAX_SUFFIX = 7;
/** Bir adin en cok sozcugu; tek harfli sozcuklerle doldurulmus sayfada aramayi sinirlar */
const MAX_WORDS = 8;

export interface BrandSignals {
  /** Sitenin beyan ettigi ad; adres, slogan ve sirket turu ayiklanmis */
  declared: string | null;
  /** Beyan og:site_name / application-name'den mi; false: baslikta alan adini tasiyan bolum */
  declaredBySite: boolean;
  /** Alan adinin sitedeki yazimi: hafizmustafa.com → "Hafız Mustafa" */
  own: string | null;
  /** `own` bu yazimiyla ozel ad gibi ek aliyor: "Simit Sarayı'nda", "Migros'ta" */
  proper: boolean;
  /** Adin ayri yazimi sayfada siradan soz gibi geciyor: "çelik kapı", "çelik kapılar" */
  ordinary: boolean;
  title: string;
  description: string;
}

/** Nis tespitinin ayni model cagrisindan gelenler (niche-detector.service.ts) */
export interface BrandHints {
  /** Modelin sitenin kendi adlari saydigi adlar */
  ownNames?: readonly string[];
  /** MARKASIZ kategorilerdeki sorular (BRAND haric): marka adi yasak oldugu icin burada gecen soz siradandir */
  questions?: readonly string[];
}

/** Alan adinin ad tasiyan etiketi: "www.ugurokullari.k12.tr" → "ugurokullari" */
const labelOf = (host: string): string => registrableDomain(host).split('.')[0] ?? '';

const clean = (s: string | undefined): string => normalizeText(s ?? '').replace(/\s+/g, ' ').trim();

interface Run {
  text: string;
  words: number;
  /** Her sozcuk buyuk harf ya da rakamla basliyor */
  upper: boolean;
  /** Kesme isaretiyle ek almis: "Simit Sarayı'nda" */
  suffixed: boolean;
  /** Kesmesiz cekim: "çelik kapılar" (yalniz ayri yazimda bakilir) */
  inflected: boolean;
}

/** Birlesince alan adi kokune esit olan sozcuk dizileri: "Hafız Mustafa 1864" → "Hafız Mustafa". Adres parcalari haric. */
function runsOf(text: string, root: string): Run[] {
  const w = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ s: m.index, e: m.index + m[0].length, c: compactAscii(m[0]) }));
  const out: Run[] = [];
  for (let i = 0; i < w.length; i++) {
    let acc = '';
    for (let j = i; j < Math.min(w.length, i + MAX_WORDS); j++) {
      if (j > i && !/^[ \-&.]{1,3}$/.test(text.slice(w[j - 1].e, w[j].s))) break;
      const next = acc + w[j].c;
      const inflected = j > i && next.length > root.length && next.length <= root.length + MAX_SUFFIX && next.startsWith(root);
      if (next === root || inflected) {
        const after = text.slice(w[j].e, w[j].e + 6);
        if (/[@/._#]/.test(text.charAt(w[i].s - 1)) || /^(?:\.[a-z]{2}|[/@_])/i.test(after)) break;
        out.push({
          text: text.slice(w[i].s, w[j].e),
          words: j - i + 1,
          upper: w.slice(i, j + 1).every((x) => /[\p{Lu}\p{N}]/u.test(text.charAt(x.s))),
          suffixed: !inflected && /^['’ʼ`´]\p{Ll}/u.test(after),
          inflected,
        });
        break;
      }
      if (!next || !root.startsWith(next)) break;
      acc = next;
    }
  }
  return out;
}

/** Ayri yazilmis ve siradan soz gibi kullanilmis: "çelik kapı", "çelik kapılar". Buyuk harfli cekim ("Uğur Okullarında") sayilmaz */
const isOrdinary = (r: Run): boolean => r.words > 1 && !r.upper;

const SEPARATOR = /\s*[|»·:•–—]\s*|\s+-+\s+|,\s+/;
/** Ad olmayan beyanlar (sablon varsayilani, ulke) */
const NOT_A_NAME = /^(?:türkiye|turkey|türkçe|home|home ?page|ana ?sayfa|web ?sitesi|website|my (?:site|website|blog)|wordpress|blog|index|untitled)$/i;
/** Soylenen adin parcasi olmayan sonek: sirket turu */
const LEGAL = /[\s,]+(?:(?:t\.?\s?)?a\.?\s?ş\.?|anonim şirketi|ltd\.?(?:\s?şti\.?)?|limited şirketi|san\.? ve tic\.?.*|sanayi ve ticaret.*|inc\.?|llc|gmbh)$/i;
const CONNECTOR = /^(?:ve|and|&|of|the|by|de|la|ile)$/i;

/** Ad gibi mi: en cok 5 sozcuk ve hepsi buyuk harfle basliyor. "Dentakay ile gülüşünüzü yenileyin" degil */
const nameLike = (s: string): boolean => {
  const w = s.split(' ');
  return w.length <= 5 && w.every((x) => CONNECTOR.test(x) || /^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(x));
};

/** Beyan metninden adi ayirir: slogan bolumleri ve sitenin kendi adresi atilir; once alan adini tasiyan bolum */
function declaredIn(raw: string, root: string, host: string, fromTitle = false): string | null {
  const domain = registrableDomain(host);
  const parts = raw.replace(/https?:\/\/\S+/gi, ' ').split(SEPARATOR)
    .map((x) => clean(x).replace(/[®™©]/g, '').trim())
    .filter((x) => x.length >= 2 && x.length <= 60 && !NOT_A_NAME.test(x) && !x.toLowerCase().includes(domain));
  const own = parts.filter((x) => compactAscii(x).includes(root) && (!fromTitle || nameLike(x)))
    .sort((a, b) => Number(compactAscii(b).startsWith(root)) - Number(compactAscii(a).startsWith(root)) || a.length - b.length);
  const pick = own[0] ?? (fromTitle ? undefined : parts[0]);
  const ad = pick?.replace(LEGAL, '').trim();
  return ad && ad.length >= 3 ? ad : null;
}

/** Adin arandigi metinler */
export interface BrandTexts {
  title: string;
  siteName: string;
  appName: string;
  ogTitle: string;
  description: string;
  /** Govde metni; ayri ogeler ayri parca */
  texts: string[];
}

/** Sayfanin adla ilgili isaretleri. html bossa (okunamadi) butun alanlar bos doner. */
export function brandSignals(html: string, host: string): BrandSignals {
  const { title, meta, texts } = pageParts(html || '');
  return brandSignalsOf({
    title,
    siteName: meta('og:site_name'),
    appName: meta('application-name'),
    ogTitle: meta('og:title'),
    description: meta('description') || meta('og:description'),
    texts,
  }, host);
}

export function brandSignalsOf({ title, siteName, appName, ogTitle, description, texts }: BrandTexts, host: string): BrandSignals {
  const root = compactAscii(labelOf(host));
  const bySite = declaredIn(siteName, root, host) ?? declaredIn(appName, root, host);
  const declared = bySite ?? declaredIn(ogTitle, root, host, true) ?? declaredIn(title, root, host, true);

  // Kaynak sirasi: beyan ve baslik, aciklama, govde
  const runs = root.length < 3 ? [] : [[siteName, appName, ogTitle, title], [description], texts]
    .flatMap((group, rank) => group.flatMap((t) => runsOf(t, root).map((r) => ({ ...r, rank }))));
  const names = runs.filter((r) => !r.inflected);
  // Site adini kucuk harfle yaziyorsa ("iyzico'yla") ad oyle kalir: basliktaki ve ek almis yazimlara bakilir.
  // "Örnek Mobilya'nın" da yaziyorsa bitisik "ornekmobilya" ad degil, adrestir
  const telling = names.filter((r) => r.words === 1 && (r.rank === 0 || r.suffixed));
  const lowerName = telling.length > 0 && telling.filter((r) => !r.upper).length > telling.length / 2
    && !names.some((r) => r.words > 1 && r.upper && r.suffixed);
  const caps = (s: string): number => Number(s.length > 3 && s === s.toLocaleUpperCase('tr'));
  const best = [...names].sort((a, b) =>
    Number(b.upper !== lowerName) - Number(a.upper !== lowerName) || a.rank - b.rank || caps(a.text) - caps(b.text) || b.words - a.words)[0];
  const suffixed = (spaced: boolean): boolean => names.some((r) => r.suffixed && r.words > 1 === spaced && r.upper !== lowerName);

  return {
    declared,
    declaredBySite: bySite !== null,
    own: best?.text ?? null,
    proper: !!best && suffixed(best.words > 1),
    ordinary: !suffixed(true) && runs.some(isOrdinary),
    title: title.slice(0, 200),
    description: description.slice(0, 300),
  };
}

/** Olcumde aranacak ad ve arama kurali (BrandFamily.strictCase / anySpacing). `hints` yoksa yalniz sayfaya bakilir. */
export function publicBrand(sig: BrandSignals, host: string, hints: BrandHints = {}): BrandFamily {
  const label = labelOf(host);
  const root = compactAscii(label);
  const runs = (texts: readonly string[] | undefined): Run[] => (texts ?? []).flatMap((t) => runsOf(clean(t), root));
  const listed = runs(hints.ownNames).filter((r) => !r.inflected);
  const asked = runs(hints.questions);

  const { declared } = sig;
  const own = sig.own ?? listed[0]?.text ?? null;
  const plain = label.charAt(0).toUpperCase() + label.slice(1);
  const isSpaced = (s: string | null): boolean => !!s && /[\s-]/.test(s);
  // Bosluklu yazim ozel ad mi (dosya basindaki lehine / aleyhine isaretler). Site kendini bitisik yaziyorsa bosluklu
  // bicim ancak model oyle listelediyse sayilir: "Enuygun" icin "En Uygun Otobüs Bileti" anilma degildir
  const ordinary = sig.ordinary || asked.some(isOrdinary);
  const spacedIsName = !ordinary && ((isSpaced(own) && sig.proper) || listed.some((r) => r.words > 1));
  // Siradan sozu ad diye beyan eden site ("İşitme Cihazı"): nis tespiti de onu ad saymadiysa beyan yetmez
  const declaredIsName = sig.declaredBySite && !(ordinary && hints.ownNames && listed.length === 0);

  const pick = (): string => {
    // Site alan adindan bambaska bir ad beyan ediyor (flypgs.com → "Pegasus Hava Yolları"): iki kaynak birden aksini demedikce o
    if (declared && !compactAscii(declared).includes(root)) return own && sig.proper && listed.length > 0 ? own : declared;
    if (isSpaced(own)) return spacedIsName ? own! : (declaredIsName && declared) || plain;
    const shortName = !declared || compactAscii(declared) === root || !nameLike(declared)
      || ((sig.proper || (hints.ownNames ?? []).some((a) => compactAscii(a) === root)) && asked.length === 0);
    return own && shortName ? own : declared ?? plain;
  };
  const name = pick().slice(0, MAX_NAME);
  return { name, aliases: [], strictCase: true, anySpacing: spacedIsName && compactAscii(name) === root };
}
