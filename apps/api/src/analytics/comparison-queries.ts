/**
 * Search Console'dan KARSILASTIRMA aramalari — GEO Lab'de "soru olarak ekle" onerisi.
 *
 * NEDEN (30.11.2026, Sektor Istihbarati defteri):
 *  - AI cevaplarinda marka anilmasi en cok karsilastirma asamasinda oluyor (Moz 50 bin fan-out,
 *    Profound B2B, Growth Memo — uc bagimsiz kaynak, her biri EMERGING).
 *  - Bu aramalar Google'da cogunlukla TIKLANMIYOR (bir musteri sitesi, 3 ay: 310 sorgu / 18 tik;
 *    defter: gsc-comparison-queries-mostly-zero-click). Gunluk snapshot tiklama sirali ilk 100
 *    satiri tuttugu icin (ai-mode-pattern.ts) bunlar panele hic ulasmiyordu; burada GSC'nin
 *    kendi regex filtresiyle (resmi: Search Analytics API includingRegex, RE2) ayrica cekilir.
 *
 * KALIP: Search Console arayuzunde gercek bir musteri sitesinin verisiyle sinandi. "farkı" BILEREK YOK:
 * "vade farkı hesaplama", "dekar dönüm farkı" gibi kiyas olmayan hesaplama aramalarini
 * getiriyor (defter: turkish-comparison-regex-farki-false-positive). Kalibi genisletirken
 * once gercek veride sina.
 *
 * YAPILMAYAN: "site:" iceren sorgular "ChatGPT'nin markan hakkindaki aramalari" diye
 * GOSTERILMEZ — kimin attigi veriden anlasilmiyor (defter:
 * gsc-site-operator-queries-reveal-chatgpt-brand-searches, refutes). Bu listede de disarida.
 */

/** Panelde aciklama satirinda gosterilen kelimeler (kalipla ayni sira) */
export const COMPARISON_TERMS = [
  'en uygun', 'en iyi', 'hangisi', 'karşılaştır', 'alternatif', 'rakip', 'yerine', 'yoksa', 'vs',
] as const;

/**
 * GSC `includingRegex` ifadesi (RE2, kismi eslesme). GSC sorgulari kucuk harfle tutar.
 * "karsilastir": Turkce karakter yazmadan arayanlar.
 */
export const COMPARISON_QUERY_RE2 =
  '(alternatif|rakip|karşılaştır|karsilastir|hangisi|\\bvs\\b|yerine|yoksa|versus|compare|en iyi|en uygun)';

/** Arama operatoru sorgulari (site:, izleme araclarinin OR zincirleri) listeye girmez */
export const OPERATOR_QUERY_RE2 = 'site:';

const COMPARISON_JS = new RegExp(COMPARISON_QUERY_RE2);
const OPERATOR_JS = new RegExp(OPERATOR_QUERY_RE2);

/** GSC'nin yaptigi suzmenin aynisi — sahte istemcili testte ve emniyet icin sunucuda tekrar */
export function isComparisonQuery(query: string): boolean {
  // Turkce kucultme: "İ".toLowerCase() noktali iki karakter verir, "en iyi" eslesmezdi
  const q = query.toLocaleLowerCase('tr');
  return COMPARISON_JS.test(q) && !OPERATOR_JS.test(q);
}

/** prompt-lab.service normalize() ile AYNI: "takipte" isareti ayni soruyu tanisin */
export function normalizeQueryText(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/**
 * GEO Lab sorusuna eklenen kaynak etiketi: musteri arama kelimesini soru cumlesine
 * cevirse de satir "takipte" gorunsun. Etiket en fazla 40 karakter (audit.dto
 * PromptTagsField) — normalize sorgunun ilk 36 karakteri.
 */
export const GSC_TAG_PREFIX = 'gsc:';
const GSC_TAG_MAX = 40;

export function gscTagFor(query: string): string {
  return GSC_TAG_PREFIX + normalizeQueryText(query).slice(0, GSC_TAG_MAX - GSC_TAG_PREFIX.length).trim();
}

export interface TrackedPrompts {
  /** Aktif soru metinleri */
  texts: Iterable<string>;
  /** Aktif sorularin etiketleri (yalniz gsc: olanlar kullanilir) */
  tags?: Iterable<string>;
}

export interface ComparisonRowIn {
  keys?: string[] | null;
  clicks?: number | null;
  impressions?: number | null;
  position?: number | null;
}

export interface ComparisonQuery {
  query: string;
  clicks: number;
  impressions: number;
  /** Gosterim agirlikli ortalama sira, bir ondalik */
  position: number | null;
  /** Ayni metin ya da bu satirdan eklenmis soru GEO Lab'de aktif olarak takipte */
  tracked: boolean;
  /** "Soru olarak ekle" bu etiketi gonderir (gscTagFor) */
  tag: string;
}

export interface ComparisonSummary {
  totals: { queries: number; clicks: number; impressions: number };
  queries: ComparisonQuery[];
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * GSC satirlari → gosterime gore sirali liste. Tiklama sarti YOK: asil deger tiklanmayan
 * satirlarda. Toplamlar kesilmeden ONCEKI tum eslesen satirlardan.
 */
export function summarizeComparisonRows(
  rows: ComparisonRowIn[],
  trackedPrompts: TrackedPrompts,
  limit = 25,
): ComparisonSummary {
  const texts = new Set([...trackedPrompts.texts].map(normalizeQueryText));
  const tags = new Set([...(trackedPrompts.tags ?? [])].filter((t) => t.startsWith(GSC_TAG_PREFIX)));
  const list: ComparisonQuery[] = [];
  for (const r of rows) {
    const query = typeof r?.keys?.[0] === 'string' ? r.keys[0].trim() : '';
    if (!query || !isComparisonQuery(query)) continue;
    const impressions = num(r.impressions);
    const tag = gscTagFor(query);
    list.push({
      query,
      clicks: num(r.clicks),
      impressions,
      position: impressions > 0 && num(r.position) > 0 ? Math.round(num(r.position) * 10) / 10 : null,
      tracked: texts.has(normalizeQueryText(query)) || tags.has(tag),
      tag,
    });
  }
  list.sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.query.localeCompare(b.query, 'tr'));
  return {
    totals: {
      queries: list.length,
      clicks: list.reduce((a, q) => a + q.clicks, 0),
      impressions: list.reduce((a, q) => a + q.impressions, 0),
    },
    queries: list.slice(0, Math.max(0, limit)),
  };
}
