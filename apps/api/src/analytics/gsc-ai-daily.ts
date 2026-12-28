import {
  TRENDING_MIN_PREVIOUS_IMPRESSIONS,
  addDays,
  periodWindows,
  snapshotCoverage,
  type Coverage,
  type DayTotals,
  type GscRow,
} from './gsc-aggregate.js';

/**
 * Google uretken AI yuzeyleri (AI Overviews + AI Mode): gun serisi ve 28 gunluk
 * karsilastirma. SAF: ag ve DB yok. Istek gsc-live.service.ts generativeAiDays'te.
 *
 * KAYNAK (28.12.2026'da okundu): Search Analytics API belgesi
 * (developers.google.com/webmaster-tools/v1/searchanalytics/query) ve Search Central
 * blogu 09.12.2026 (search-console-api-ai-platforms):
 *  - `scope` istek govdesinin ust alani: 'overall' (varsayilan) ya da 'generativeAi'.
 *    Yalniz `type` web, webMultimodal ve discover ile calisir.
 *  - Tiklama, gosterim ve TO doner. Ortalama sira DONMEZ, sorgu kirilimi YOK,
 *    AI Overviews ile AI Mode ayrilmaz.
 *  - Veri 18 Mayis 2026'dan baslar. Donemde AI gosterimi yoksa hic satir gelmez.
 *  - Gun boyutunda verisi olmayan gun listeden cikarilir. Hangi gunlerin
 *    yayinlandigini ogrenmek icin Google filtresiz gun sorgusunu oneriyor: bu yuzden
 *    eksik gun ancak GENEL veride varsa "0 gosterim" sayilir.
 */

/** API'de uretken AI verisinin ilk gunu; daha eskisi istenmez */
export const GENERATIVE_AI_DATA_START = '2026-05-18';
/** Karsilastirma penceresi */
export const AI_SURFACE_WINDOW_DAYS = 28;
/**
 * AI satirlari genel veriden en fazla bu kadar gun once bitiyorsa aradaki gunler
 * "henuz yayinlanmadi" sayilir ve sifir YAZILMAZ (sondaki sahte sifir dusus gibi
 * okunur). Daha uzun bosluk gercekten gosterim olmadigini soyler.
 * Bir hafta: AI verisinin ne kadar gec geldigi Google belgelerinde yazmiyor (28.12.2026'da
 * bakildi). Fazla beklemenin bedeli kucuk (donem birkac gun once biter, tarihi kartta
 * yazar), az beklemenin bedeli olmayan bir dusus gostermek.
 */
export const AI_SURFACE_MAX_LAG_DAYS = 7;

export interface AiSurfaceDay {
  /** YYYY-MM-DD */
  date: string;
  impressions: number;
  /** null: kaynakta tiklama yok (01.12.2026 oncesi CSV dosyalari) */
  clicks: number | null;
}

export interface AiSurfaceTotals {
  last28: number;
  prev28: number;
  /** Isaretli yuzde; onceki donem eksik ya da esik altindaysa null */
  deltaPct: number | null;
  clicks28: number | null;
  /** Yuzde, bir ondalik */
  ctr28: number | null;
  /** last28'in gercekte kapsadigi gunler: "son 28 gun" etiketi eksik veriyi gizlemesin */
  coverage: Coverage | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * `scope: 'generativeAi'` satirlari → gun serisi (tarih sirali, gosterimsiz gunler 0).
 * `publishedDays`: genel verinin gunleri (gsc-live dailyTotals). Hic AI satiri yoksa bos dizi.
 */
export function aiSurfaceDays(aiRows: readonly GscRow[], publishedDays: readonly string[]): AiSurfaceDay[] {
  const byDate = new Map<string, AiSurfaceDay>();
  for (const r of aiRows) {
    const date = r?.keys?.[0] ?? '';
    if (!ISO_DAY.test(date)) continue;
    byDate.set(date, {
      date,
      impressions: Math.round(num(r.impressions)),
      clicks: typeof r.clicks === 'number' && Number.isFinite(r.clicks) ? Math.round(r.clicks) : null,
    });
  }
  if (byDate.size === 0) return [];

  const lastAi = [...byDate.keys()].sort().at(-1)!;
  const latest = [...publishedDays].sort().at(-1) ?? lastAi;
  const end = latest > addDays(lastAi, AI_SURFACE_MAX_LAG_DAYS) ? latest : lastAi;
  for (const date of publishedDays) {
    if (date <= end && !byDate.has(date)) byDate.set(date, { date, impressions: 0, clicks: 0 });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Google `scope`u yok saydi mi? O zaman GENEL veri doner ve normal arama gosterimi
 * "AI gorunurlugu" diye cizilir (CSV'deki yanlis dosya hatasinin aynisi, gsc-ai-csv.ts).
 * Belirtisi iki kosul birden: ortalama sira dolu gelir (AI kapsaminda donmez) ve gun gun
 * sayilar genel veriyle ayni.
 */
export function generativeScopeIgnored(aiRows: readonly GscRow[], overall: readonly DayTotals[]): boolean {
  if (!aiRows.some((r) => num(r.position) > 0)) return false;
  const byDate = new Map(overall.map((d) => [d.date, d]));
  return aiRows.every((r) => {
    const d = byDate.get(r?.keys?.[0] ?? '');
    return !!d && d.impressions === num(r.impressions) && d.clicks === num(r.clicks);
  });
}

/**
 * Son 28 gun ile hemen onceki 28 gun. Pencere serinin SON GUNUNE dayanir: bugunden
 * saymak Google'in ~2 gunluk gecikmesini (ve eski CSV'de haftalari) dusus gibi
 * gosterirdi. Onceki donem daha az gunle olculduyse ya da esik altindaysa yuzde yok.
 */
export function aiSurfaceTotals(days: readonly AiSurfaceDay[]): AiSurfaceTotals {
  const latest = days.length ? days[days.length - 1].date : null;
  if (!latest) return { last28: 0, prev28: 0, deltaPct: null, clicks28: null, ctr28: null, coverage: null };

  const { current, previous } = periodWindows(latest, AI_SURFACE_WINDOW_DAYS);
  const cur = days.filter((d) => d.date >= current.from && d.date <= current.to);
  const prev = days.filter((d) => d.date >= previous.from && d.date <= previous.to);
  const sum = (rows: readonly AiSurfaceDay[]) => rows.reduce((a, d) => a + d.impressions, 0);
  const last28 = sum(cur);
  const prev28 = sum(prev);
  const comparable = prev.length >= cur.length && prev28 >= TRENDING_MIN_PREVIOUS_IMPRESSIONS;

  // Tiklama yalniz dolu gunlerden: eski CSV satirlarinda null, orana karismasin
  const withClicks = cur.filter((d) => d.clicks !== null);
  const clicks28 = withClicks.length ? withClicks.reduce((a, d) => a + (d.clicks ?? 0), 0) : null;
  const impWithClicks = sum(withClicks);

  return {
    last28,
    prev28,
    deltaPct: comparable ? Math.round(((last28 - prev28) / prev28) * 100) : null,
    clicks28,
    ctr28: clicks28 !== null && impWithClicks > 0 ? Math.round((clicks28 / impWithClicks) * 1000) / 10 : null,
    coverage: snapshotCoverage(days.map((d) => d.date), current.from, current.to, AI_SURFACE_WINDOW_DAYS),
  };
}
