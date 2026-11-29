/**
 * Haftalik AI gorunurluk ozeti (29.11.2026) — Pazartesi 09:00 Slack / Discord webhook'u ve
 * haftalik rapor e-postasi ayni ozeti kullanir.
 *
 * KAYNAK: sitenin SON AI olcumu (AiCitationRun) ve bir onceki olcumu. Yeni olcum KOSULMAZ
 * (sahip karari 29.11.2026: "son olcumu goster"; gunluk otomatik olcum 27.08'den beri kapali,
 * olcum musterinin haftalik hakkiyla yapilir). Son 7 gunde olcum yoksa ozet bunu acikca yazar
 * ve en son olcumun sayilarini tarihiyle gosterir.
 *
 * TANIMLAR (paneldeki sayilarla ayni kurallar):
 *  - Skor: kosumun headlineScore'u; fark compareCitationRuns.headlineDelta (yalniz iki olcumde
 *    de olculen asistanlardan, yontem degistiyse yok).
 *  - Gorundugu cevap: kosumun citedCount + mentionedCount / poolSize (citation-score.ts
 *    citationCounts: markasiz ve olculebilen cevaplar).
 *  - Ton: markasiz, olculebilen ve markanin anildigi cevaplarin sentiment etiketi.
 *  - Ses payi: kosumun gunluk snapshot probe'larindan (rakip adlari yalniz orada), formul
 *    share-of-voice.ts brandSharePct; gozlem kurali ai-citation.service aggregateProbes ile ayni.
 *  - Sorular: markasiz her soru; en az bir asistanda anildi ya da kaynak gosterildiyse
 *    "gorunuyor". Hicbir asistanda olculemeyen soru sayilmaz.
 *  - Degisim: compareCitationRuns soru ozeti (yalniz ortak asistanlarla, comparable).
 */
import { isErrorProbe, measuredOnly } from './citation-score.js';
import { unbrandedOnly } from './brand-in-query.js';
import { compareCitationRuns, type RunProvider, type RunSummary } from './citation-run-compare.js';
import { brandSharePct, rivalsFromCompetitors, type SovObservation } from './share-of-voice.js';
import { lastContentChangeAt } from '../articles/republish-policy.js';

const DAY_MS = 86_400_000;
/** Bu kadar gunden eski son olcum "bu hafta olcum yapilmadi" notuyla gosterilir */
export const WEEKLY_SUMMARY_STALE_DAYS = 7;
/** Listede gosterilen gorunmeyen soru sayisi */
const LOST_SAMPLE = 3;

export interface WeeklyRunRow {
  id: string;
  runAt: Date;
  trigger: string;
  headlineScore: number | null;
  citedCount: number;
  mentionedCount: number;
  poolSize: number;
  providers: unknown;
  matchVersion: number | null;
}

export interface WeeklyAiSummary {
  siteId: string;
  siteName: string;
  runAt: string;
  /** Son olcumden bu yana tam gun */
  daysSinceRun: number;
  /** Son olcum WEEKLY_SUMMARY_STALE_DAYS gunden eski */
  stale: boolean;
  score: number | null;
  /** Onceki olcume gore fark; onceki yok / kiyaslanamaz ise null */
  scoreDelta: number | null;
  /** Iki olcumun yontemi farkli: farklar verilmez */
  methodChanged: boolean;
  appearance: { visible: number; total: number; pct: number | null };
  sentiment: { positive: number; neutral: number; negative: number } | null;
  /** Markanin ses payi (%), olculemiyorsa null */
  sovPct: number | null;
  questions: { won: number; lost: number; lostSample: string[] };
  /** Onceki olcume gore soru bazli degisim; onceki yok ya da yontem degisti ise null */
  changes: { improved: number; declined: number } | null;
  articles: { published: number; updated: number };
}

type LooseProbe = {
  query?: unknown;
  cited?: unknown;
  brandMentioned?: unknown;
  brandInQuery?: unknown;
  sentiment?: unknown;
  excerpt?: unknown;
  competitors?: unknown;
  mentionedDomains?: unknown;
};

function providersOf(raw: unknown): RunProvider[] {
  return Array.isArray(raw) ? (raw as RunProvider[]).filter((p) => p && typeof p === 'object') : [];
}

function toRunSummary(r: WeeklyRunRow): RunSummary {
  return {
    id: r.id,
    runAt: r.runAt.toISOString(),
    trigger: r.trigger,
    headlineScore: r.headlineScore,
    providers: providersOf(r.providers),
    matchVersion: r.matchVersion ?? 1,
  };
}

/** Markasiz ve olculebilen probe'lar (tum asistanlar) */
function poolProbes(providers: RunProvider[]): LooseProbe[] {
  const all = providers.flatMap((p) => (Array.isArray(p.probes) ? p.probes : [])) as LooseProbe[];
  return unbrandedOnly(measuredOnly(all as Array<LooseProbe & { excerpt?: unknown; brandInQuery?: boolean }>));
}

function soruDurumlari(providers: RunProvider[]): { won: number; lost: number; lostSample: string[] } {
  // Soru sirasi korunur (ilk gorulen yazim); anahtar kucuk harf + kirpma
  const durum = new Map<string, { text: string; visible: boolean }>();
  for (const p of poolProbes(providers)) {
    const text = String(p.query ?? '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    const visible = p.cited === true || p.brandMentioned === true;
    const prev = durum.get(key);
    durum.set(key, { text: prev?.text ?? text, visible: (prev?.visible ?? false) || visible });
  }
  const list = [...durum.values()];
  const lost = list.filter((d) => !d.visible);
  return { won: list.length - lost.length, lost: lost.length, lostSample: lost.slice(0, LOST_SAMPLE).map((d) => d.text) };
}

function tonDagilimi(providers: RunProvider[]): WeeklyAiSummary['sentiment'] {
  const mix = { positive: 0, neutral: 0, negative: 0 };
  let n = 0;
  for (const p of poolProbes(providers)) {
    if (p.brandMentioned !== true) continue;
    if (p.sentiment === 'positive' || p.sentiment === 'neutral' || p.sentiment === 'negative') {
      mix[p.sentiment]++;
      n++;
    }
  }
  return n > 0 ? mix : null;
}

/** Gunluk snapshot probe'larindan ses payi (aggregateProbes ile ayni gozlem kurali) */
export function sovFromSnapshotProbes(probes: unknown[]): number | null {
  const measured = (probes as LooseProbe[]).filter((p) => p && typeof p === 'object' && !isErrorProbe(p as { excerpt?: unknown }));
  if (measured.length === 0) return null;
  const observations: SovObservation[] = measured.map((p) => ({
    brandPresent: p.brandInQuery !== true && p.brandMentioned === true,
    rivals: [
      ...rivalsFromCompetitors(Array.isArray(p.competitors) ? (p.competitors as Array<{ name?: unknown; mentions?: unknown }>) : []),
      ...(Array.isArray(p.mentionedDomains) ? (p.mentionedDomains as unknown[]).map((d) => String(d ?? '')) : []),
    ],
  }));
  return brandSharePct(observations);
}

/** Bu hafta ilk kez yayinlanan ve metni degisen (yeniden yazilan) yazilar */
export function articleActivity(
  rows: Array<{ publishedAt: Date | null; publishedTo: unknown }>,
  now: Date,
): { published: number; updated: number } {
  const since = now.getTime() - 7 * DAY_MS;
  let published = 0;
  let updated = 0;
  for (const a of rows) {
    const first = a.publishedAt instanceof Date ? a.publishedAt.getTime() : null;
    if (first !== null && first >= since) {
      published++;
      continue;
    }
    const changed = lastContentChangeAt(a.publishedTo);
    if (changed && changed.getTime() >= since) updated++;
  }
  return { published, updated };
}

export function buildWeeklyAiSummary(input: {
  site: { id: string; name: string };
  latest: WeeklyRunRow;
  previous: WeeklyRunRow | null;
  /** Son olcumun gunluk snapshot probe'lari (ses payi); yoksa null */
  sovProbes: unknown[] | null;
  articles: { published: number; updated: number };
  now: Date;
}): WeeklyAiSummary {
  const latest = toRunSummary(input.latest);
  const cmp = input.previous ? compareCitationRuns(toRunSummary(input.previous), latest) : null;
  const methodChanged = cmp?.methodChanged ?? false;
  const daysSinceRun = Math.max(0, Math.floor((input.now.getTime() - input.latest.runAt.getTime()) / DAY_MS));
  const visible = (input.latest.citedCount ?? 0) + (input.latest.mentionedCount ?? 0);
  const total = input.latest.poolSize ?? 0;

  let changes: WeeklyAiSummary['changes'] = null;
  if (cmp && !methodChanged) {
    const kiyas = cmp.queries.filter((q) => q.comparable !== false && q.beforeMeasured && q.afterMeasured);
    changes = { improved: kiyas.filter((q) => q.delta > 0).length, declined: kiyas.filter((q) => q.delta < 0).length };
  }

  return {
    siteId: input.site.id,
    siteName: input.site.name,
    runAt: latest.runAt,
    daysSinceRun,
    stale: daysSinceRun >= WEEKLY_SUMMARY_STALE_DAYS,
    score: input.latest.headlineScore,
    scoreDelta: cmp && !methodChanged ? cmp.headlineDelta : null,
    methodChanged,
    appearance: { visible, total, pct: total > 0 ? Math.round((visible / total) * 100) : null },
    sentiment: tonDagilimi(latest.providers),
    sovPct: input.sovProbes ? sovFromSnapshotProbes(input.sovProbes) : null,
    questions: soruDurumlari(latest.providers),
    changes,
    articles: input.articles,
  };
}

/** Prisma'nin ozetin okudugu uclari — testte sahtelenebilir */
export interface WeeklySummaryReader {
  aiCitationRun: { findMany(args: any): Promise<any[]> };
  aiCitationSnapshot: { findMany(args: any): Promise<any[]> };
  article: { findMany(args: any): Promise<any[]> };
}

/** Sitenin ozeti; hic olcumu yoksa null. Yeni olcum kosmaz. */
export async function loadWeeklyAiSummary(
  prisma: WeeklySummaryReader,
  site: { id: string; name: string; brandDisplay?: string | null },
  now: Date = new Date(),
): Promise<WeeklyAiSummary | null> {
  const runs: WeeklyRunRow[] = await prisma.aiCitationRun.findMany({
    where: { siteId: site.id },
    orderBy: { runAt: 'desc' },
    take: 2,
    select: {
      id: true, runAt: true, trigger: true, headlineScore: true, citedCount: true,
      mentionedCount: true, poolSize: true, providers: true, matchVersion: true,
    },
  });
  const latest = runs[0];
  if (!latest) return null;

  // Gunluk snapshot gunun SON olcumunu tutar; son olcum en yeni kosum oldugu icin o gunun
  // snapshot'i bu olcumdur. Yontem surumu farkli satir (eski kayit) ses payina girmez.
  const r = latest.runAt;
  const day = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), r.getUTCDate()));
  const snaps = await prisma.aiCitationSnapshot.findMany({
    where: { siteId: site.id, date: day },
    select: { probes: true, matchVersion: true },
  });
  const ayniSurum = snaps.filter((s) => (s.matchVersion ?? 1) === (latest.matchVersion ?? 1));
  const sovProbes = ayniSurum.length > 0 ? ayniSurum.flatMap((s) => (Array.isArray(s.probes) ? s.probes : [])) : null;

  const articles = await prisma.article.findMany({
    where: { siteId: site.id, status: 'PUBLISHED' },
    select: { publishedAt: true, publishedTo: true },
  });

  return buildWeeklyAiSummary({
    site: { id: site.id, name: site.brandDisplay?.trim() || site.name },
    latest,
    previous: runs[1] ?? null,
    sovProbes,
    articles: articleActivity(articles, now),
    now,
  });
}

/** Panelde sitenin AI gorunurluk sayfasi ("Yeniden Test" orada) */
export function weeklySummaryPanelUrl(siteId: string): string {
  const base = (process.env.WEB_BASE_URL ?? 'https://ranksup.ai').replace(/\/+$/, '');
  return `${base}/sites/${siteId}/visibility`;
}

// ── Metin ─────────────────────────────────────────────────────────

const TARIH = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });

export function weeklySummaryDate(iso: string): string {
  return TARIH.format(new Date(iso));
}

function isaretli(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/** "dün", "bugün", "5 gün önce" */
export function gunOnce(days: number): string {
  if (days <= 0) return 'bugün';
  if (days === 1) return 'dün';
  return `${days} gün önce`;
}

/**
 * Ozetin satirlari — kalin yazi `*metin*` (Slack mrkdwn). Discord icin weeklySummaryDiscord
 * `**metin**`e cevirir. Panel baglantisi gonderici tarafinda eklenir.
 */
export function weeklySummaryLines(s: WeeklyAiSummary): string[] {
  const lines: string[] = [];
  const skor = s.score === null
    ? '• Görünürlük skoru: ölçülemedi'
    : `• Görünürlük skoru: *${s.score}*/100${s.scoreDelta !== null ? ` (önceki ölçüme göre ${isaretli(s.scoreDelta)})` : ''}`;
  lines.push(skor);
  if (s.appearance.total > 0) {
    lines.push(`• Göründüğü cevap: *${s.appearance.visible} / ${s.appearance.total}* (%${s.appearance.pct})`);
  }
  if (s.sovPct !== null) lines.push(`• Ses payı: *%${String(s.sovPct).replace('.', ',')}*`);
  if (s.sentiment) {
    lines.push(`• Ton: ${s.sentiment.positive} olumlu, ${s.sentiment.neutral} nötr, ${s.sentiment.negative} olumsuz`);
  }
  const soruToplam = s.questions.won + s.questions.lost;
  if (soruToplam > 0) {
    lines.push('');
    lines.push(`*Sorular:* ${s.questions.won} soruda görünüyor, ${s.questions.lost} soruda görünmüyor`);
    for (const q of s.questions.lostSample) lines.push(`• Görünmüyor: ${q}`);
  }
  if (s.changes && (s.changes.improved > 0 || s.changes.declined > 0)) {
    lines.push(`Önceki ölçümden bu yana: ${s.changes.improved} soruda iyileşme, ${s.changes.declined} soruda düşüş`);
  }
  if (s.methodChanged) lines.push('Ölçüm yöntemi güncellendiği için önceki ölçümle fark verilmedi.');
  if (s.articles.published > 0 || s.articles.updated > 0) {
    lines.push('');
    lines.push(`*Bu hafta:* ${s.articles.published} yazı yayınlandı, ${s.articles.updated} yazı güncellendi`);
  }
  lines.push('');
  lines.push(`Son ölçüm: ${weeklySummaryDate(s.runAt)} (${gunOnce(s.daysSinceRun)})`);
  if (s.stale) lines.push('Son 7 günde yeni ölçüm yapılmadı. Panelde "Yeniden Test" ile güncelleyebilirsin.');
  return lines;
}

export function weeklySummaryTitle(s: WeeklyAiSummary): string {
  return `${s.siteName}: haftalık AI görünürlük özeti`;
}

export function weeklySummarySlack(s: WeeklyAiSummary, panelUrl: string): string {
  return [`*${weeklySummaryTitle(s)}*`, ...weeklySummaryLines(s), `<${panelUrl}|Panelde aç>`].join('\n');
}

export function weeklySummaryDiscord(s: WeeklyAiSummary): string {
  return weeklySummaryLines(s).join('\n').replace(/\*([^*\n]+)\*/g, '**$1**');
}
