/**
 * "Alıntılanan dış kaynaklar" raporu — panel tarafı saf yardımcılar
 * (test: cited-sources.spec.mts). Toplama ve tür etiketi SUNUCUDA
 * (api audit/cited-sources.ts, audit/source-domain-types.ts); panel yalnız
 * gösterir. Tür adları burada çünkü yalnız Türkçe görünen metin.
 */

import { bicimDili } from './ceviri/durum';

export type SourceType =
  | 'own' | 'competitor' | 'forum' | 'review' | 'social' | 'video' | 'encyclopedia' | 'news' | 'marketplace' | 'docs' | 'other';

export interface CitedDomainRow {
  domain: string;
  type: SourceType;
  answers: number;
  providers: string[];
  topQueries: string[];
  exampleUrls: Array<{ url: string; title?: string; originOnly?: true }>;
  firstSeen: string;
  lastSeen: string;
}

export interface CitedSourcesCoverage {
  /** Markasız ölçülen cevaplar */
  answers: number;
  /** Soruda marka geçtiği için dışarıda bırakılan cevaplar */
  brandedAnswers: number;
  /** Bunlardan kaynak kaydı olanlar */
  brandedWithSourcesVersion: number;
  answersWithSources: number;
  answersSearchedNoCitation: number;
  answersWithoutSearch: number;
  legacyAnswers: number;
  snapshots: { total: number; withSourcesVersion: number; legacy: number };
  promptRuns: { total: number; withSourcesVersion: number; legacy: number };
  firstRecordedAt: string | null;
}

export interface CitedSourcesResponse {
  days: number;
  coverage: CitedSourcesCoverage;
  totals: {
    domains: number;
    citations: number;
    answersCitingOwn: number;
    answersCitingOthersOnly: number;
    ownShare: number | null;
    byType: Record<SourceType, { domains: number; answers: number }>;
  };
  domains: CitedDomainRow[];
  truncated: boolean;
  placements: Array<{ domain: string; type: SourceType; answers: number; providers: string[]; topQueries: string[]; action: string }>;
  placementMinAnswers: number;
  legacyMentionedDomains: null | { note: string; answers: number; domains: Array<{ domain: string; answers: number }> };
  promptRunsTruncated?: boolean;
}

/** Filtre çipi ve rozet sırası — sunucudaki SOURCE_TYPES ile aynı */
export const SOURCE_TYPE_ORDER: readonly SourceType[] = [
  'own', 'competitor', 'forum', 'review', 'social', 'video', 'encyclopedia', 'news', 'marketplace', 'docs', 'other',
];

export const SOURCE_TYPE_LABELS: Readonly<Record<SourceType, string>> = {
  own: 'Kendi siten',
  competitor: 'Rakip',
  forum: 'Forum',
  review: 'İnceleme sitesi',
  social: 'Sosyal ağ',
  video: 'Video',
  encyclopedia: 'Ansiklopedi',
  news: 'Haber',
  marketplace: 'Mağaza',
  docs: 'Dokümantasyon',
  other: 'Diğer',
};

/** Rozet tonu — yalnız kendi site ve rakip vurgulu, gerisi nötr */
export const SOURCE_TYPE_BADGE: Readonly<Record<SourceType, 'success' | 'warning' | 'secondary'>> = {
  own: 'success',
  competitor: 'warning',
  forum: 'secondary',
  review: 'secondary',
  social: 'secondary',
  video: 'secondary',
  encyclopedia: 'secondary',
  news: 'secondary',
  marketplace: 'secondary',
  docs: 'secondary',
  other: 'secondary',
};

export const HEURISTIC_NOTE =
  'Tür etiketi sezgiseldir: bilinen sitelerin listesine göre atanır. Listede olmayan siteler “Diğer” görünür; bir haber sitesi ya da forum da olabilir.';

export const ALL_BRANDED_TEXT =
  'Bu dönemde kaynak kaydı olan cevapların tamamı markalı sorulardan. Rapor, alıntı skoru gibi yalnız markasız sorularla hesaplanır; Prompt Lab’e markanı içermeyen sorular ekle.';

/** Markalı soru notu — boş durumlarda da görünür kalsın diye ayrı */
export function brandedNote(c: CitedSourcesCoverage | null | undefined): string | null {
  const n = c?.brandedAnswers ?? 0;
  return n > 0 ? `Sorusunda marka adın geçen ${n} cevap sayılmadı (alıntı skoruyla aynı kural).` : null;
}

export const PLACEMENT_NOTE =
  'Markanın bu sitelerde zaten yer alıp almadığını bilmiyoruz; her öneri bir kontrol adımıyla başlar.';

const dayFmt = () => new Intl.DateTimeFormat(bicimDili(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "2026-10-24" → "24 Ekim 2026" */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) ? dayFmt().format(new Date(t)) : iso;
}

/** Filtre: 'all' ya da tek tür */
export function filterDomains(rows: readonly CitedDomainRow[], type: SourceType | 'all'): CitedDomainRow[] {
  return type === 'all' ? [...rows] : rows.filter((r) => r.type === type);
}

/** Çip listesi: en az bir alanı olan türler, sabit sırada */
export function typeChips(byType: CitedSourcesResponse['totals']['byType'] | null | undefined): Array<{ type: SourceType; label: string; count: number }> {
  if (!byType) return [];
  return SOURCE_TYPE_ORDER.filter((t) => (byType[t]?.domains ?? 0) > 0).map((t) => ({ type: t, label: SOURCE_TYPE_LABELS[t], count: byType[t].domains }));
}

export type CitedSourcesState = 'no_measurement' | 'all_branded' | 'no_records' | 'no_citations' | 'ok';

/**
 * Boş durum ayrımı (rapor yalnız MARKASIZ sorulardan kurulur):
 *  - no_measurement: pencerede hiç ölçülmüş cevap yok
 *  - all_branded: ölçüm var ama markasız cevap yok, ya da kaynak kaydı olan
 *    cevapların tamamı markalı sorulardan (markasızlar kayıttan önce)
 *  - no_records: markasız ölçüm var ama hepsi kaynak kaydından önce
 *  - no_citations: kaynak kaydı var ama hiçbir cevap kaynak göstermedi
 */
export function citedSourcesState(r: CitedSourcesResponse | null | undefined): CitedSourcesState {
  if (!r) return 'no_measurement';
  const c = r.coverage;
  const branded = c.brandedAnswers ?? 0;
  if (c.answers === 0) return branded > 0 ? 'all_branded' : 'no_measurement';
  if (!c.firstRecordedAt) return (c.brandedWithSourcesVersion ?? 0) > 0 ? 'all_branded' : 'no_records';
  if (r.domains.length === 0) return 'no_citations';
  return 'ok';
}

/**
 * Kapsam notu. firstRecordedAt sunucuda PENCEREDEKİ ilk kaynak kayıtlı ölçümün
 * günüdür (kaydın sitede ilk başladığı gün değil) — metin buna göre yazılır.
 */
export function coverageNote(
  c: CitedSourcesCoverage | null | undefined,
  opts: { promptRunsTruncated?: boolean } = {},
): string | null {
  if (!c || !c.firstRecordedAt) return null;
  const parts = [`Bu dönemde kaynak kaydı olan ilk ölçüm ${formatDay(c.firstRecordedAt)} tarihli.`];
  if (c.legacyAnswers > 0) parts.push(`${c.legacyAnswers} cevap kaynak kaydı tutulmaya başlamadan önce ölçüldü; onların kaynak listesi yok.`);
  if (c.answersWithoutSearch > 0) parts.push(`${c.answersWithoutSearch} cevap web araması yapmayan asistanlardan geldi; bu asistanlar kaynak listesi döndürmez.`);
  if (c.answersSearchedNoCitation > 0) parts.push(`${c.answersSearchedNoCitation} cevapta arama yapıldı ama kaynak gösterilmedi.`);
  const b = brandedNote(c);
  if (b) parts.push(b);
  if (opts.promptRunsTruncated) parts.push('Soru laboratuvarı ölçümleri çok fazla; en yeni 10.000 ölçüm sayıldı.');
  return parts.join(' ');
}

/** Örnek adresin kısa gösterimi: "reddit.com/r/SEO/…" */
export function shortUrl(url: string, max = 60): string {
  let s = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  try {
    s = decodeURI(s);
  } catch {
    /* bozuk yüzde kodlaması — olduğu gibi */
  }
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// ────────────────────────────────────────────────────────────
//  CSV dışa aktarma — tablo + "nerede yer almalısın" önerisi tek dosyada
// ────────────────────────────────────────────────────────────

const PROVIDER_CSV_NAMES: Readonly<Record<string, string>> = {
  anthropic: 'Claude', gemini: 'Gemini', openai: 'ChatGPT', perplexity: 'Perplexity',
  xai: 'Grok', grok: 'Grok', deepseek: 'DeepSeek', meta: 'Meta AI',
};

/**
 * Tek hücre: noktalı virgül/tırnak/satır sonu varsa tırnakla; = + - @ ile
 * başlayan hücreler Excel'de formül olarak çalışmasın diye başına ' eklenir
 * (alan adları ve sorular dış kaynaklı).
 */
export function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Türkçe Excel ayırıcısı noktalı virgül; UTF-8 BOM ile ş/ğ/ı doğru açılır.
 * Satır sırası tablodaki gibi (cevap sayısı azalan).
 */
export function citedSourcesCsv(r: Pick<CitedSourcesResponse, 'domains' | 'placements'>): string {
  const placement = new Map(r.placements.map((p) => [p.domain, p.action]));
  const header = ['alan_adi', 'tur', 'cevap_sayisi', 'asistanlar', 'sorular', 'ornek_adresler', 'ilk_gorulme', 'son_gorulme', 'yer_almalisin', 'oneri'];
  const lines = r.domains.map((d) => [
    d.domain,
    SOURCE_TYPE_LABELS[d.type] ?? d.type,
    d.answers,
    d.providers.map((p) => PROVIDER_CSV_NAMES[p] ?? p).join(', '),
    d.topQueries.join(' | '),
    d.exampleUrls.map((u) => u.url).join(' | '),
    d.firstSeen.slice(0, 10),
    d.lastSeen.slice(0, 10),
    placement.has(d.domain) ? 'evet' : '',
    placement.get(d.domain) ?? '',
  ].map(csvCell).join(';'));
  return `\uFEFF${[header.join(';'), ...lines].join('\r\n')}\r\n`;
}
