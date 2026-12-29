import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { gaErrorReason, gaErrorText } from './ai-traffic.service.js';
import { addDays, isoDay } from './gsc-aggregate.js';
import { parseGscAiCsv, GscAiCsvError } from './gsc-ai-csv.js';
import { GENERATIVE_AI_DATA_START, aiSurfaceTotals, type AiSurfaceDay, type AiSurfaceTotals } from './gsc-ai-daily.js';
import { GscLiveService } from './gsc-live.service.js';
import { assessAiModeQuery, summarizeAiMode, type AiModeAssessment } from './ai-mode-pattern.js';

/**
 * Google AI yuzeyi — AI Overviews / AI Mode.
 *
 * 09.12.2026'dan beri Google bu veriyi Search Console API'sinde de veriyor
 * (`scope: 'generativeAi'`, ayrinti gsc-ai-daily.ts). Bu servis:
 *   1) gosterim + tiklama serisi — once CANLI API; API'den satir gelmezse kullanicinin
 *      daha once yukledigi CSV (gsc_ai_visibility_snapshots). API sonucu DB'ye
 *      yazilmaz: gecmisi Google tutuyor, sonuc 6 saat onbellekte
 *   2) CSV import — yedek yol: onizleme + yanlis-dosya korumasi + idempotent upsert
 *   3) AI-Mode-suphesi sorgular — mevcut GSC snapshot'larindan sezgisel liste
 */

const SURFACE = 'gen_ai';

/**
 * Canli API okumasinin sonucu; panel metnini bundan secer
 * (apps/web/src/lib/google-ai-surface.ts ayni listeyi tutar).
 *  - empty: Google cevap verdi, donemde AI gosterimi yok
 */
export type AiSurfaceApiState = 'ok' | 'empty' | 'not_connected' | 'auth_error' | 'permission' | 'unavailable';

export interface AiSurfaceSeriesResponse {
  /** Cizilen serinin kaynagi; null = gosterilecek veri yok */
  source: 'gsc_api' | 'csv' | null;
  apiState: AiSurfaceApiState;
  series: AiSurfaceDay[];
  totals: AiSurfaceTotals;
  /** Yalniz source 'csv' iken: son dosyanin yuklenme ani */
  lastImportAt: string | null;
}

/**
 * Google hatasi → panel durumu. Search Console kota asiminda da 403 doner
 * (domain: usageLimits): "yetkin yok" demek yanlis olur, gecicidir.
 */
export function aiSurfaceErrorState(err: any): Exclude<AiSurfaceApiState, 'ok' | 'empty' | 'not_connected'> {
  if (/usageLimits|quotaExceeded|rateLimitExceeded|RESOURCE_EXHAUSTED/i.test(gaErrorText(err))) return 'unavailable';
  const reason = gaErrorReason(err);
  // "API etkin degil" sunucu projesinin sorunu: musterinin yapabilecegi bir sey yok
  return reason === 'api_disabled' ? 'unavailable' : reason;
}

function sumClicks(rows: Array<{ clicks: number | null }>): number | null {
  const filled = rows.filter((r) => r.clicks !== null);
  return filled.length ? filled.reduce((a, r) => a + (r.clicks ?? 0), 0) : null;
}
/** Ayni gunun normal arama gosteriminin bu orani asiliyorsa "yanlis dosya?" uyarisi */
const SUSPICIOUS_RATIO = 0.5;

@Injectable()
export class GoogleAiSurfaceService {
  private readonly log = new Logger(GoogleAiSurfaceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly live: GscLiveService,
  ) {}

  private parseOrThrow(csv: string) {
    try {
      return parseGscAiCsv(csv ?? '');
    } catch (err: any) {
      if (err instanceof GscAiCsvError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  /** Gunluk normal-arama gosterimleriyle kiyas: AI gosterimi > %50 ise suphe */
  private async suspiciousDays(siteId: string, rows: Array<{ date: string; impressions: number }>) {
    const dates = rows.map((r) => new Date(`${r.date}T00:00:00Z`));
    const snaps = await this.prisma.analyticsSnapshot.findMany({
      where: { siteId, date: { in: dates } },
      select: { date: true, totalImpressions: true },
    });
    const byDate = new Map(snaps.map((s) => [s.date.toISOString().slice(0, 10), s.totalImpressions]));
    return rows.filter((r) => {
      const total = byDate.get(r.date);
      return typeof total === 'number' && total > 0 && r.impressions > total * SUSPICIOUS_RATIO;
    }).map((r) => r.date);
  }

  async preview(siteId: string, csv: string) {
    const parsed = this.parseOrThrow(csv);
    const suspicious = await this.suspiciousDays(siteId, parsed.rows);
    return {
      rows: parsed.rows.length,
      from: parsed.rows[0].date,
      to: parsed.rows[parsed.rows.length - 1].date,
      totalImpressions: parsed.rows.reduce((a, r) => a + r.impressions, 0),
      totalClicks: sumClicks(parsed.rows),
      mapping: parsed.mapping,
      delimiter: parsed.delimiter === '\t' ? 'tab' : parsed.delimiter,
      warnings: parsed.warnings.slice(0, 10),
      suspiciousDays: suspicious,
      suspiciousNote: suspicious.length
        ? `${suspicious.length} günde AI gösterimi, aynı günün toplam arama gösteriminin yarısından fazla — dosyanın Üretken AI raporu olduğundan emin olun.`
        : null,
    };
  }

  async import(siteId: string, csv: string, opts: { fileName?: string } = {}) {
    const parsed = this.parseOrThrow(csv);
    const suspicious = await this.suspiciousDays(siteId, parsed.rows);
    const importedAt = new Date().toISOString();
    let saved = 0;
    for (const r of parsed.rows) {
      const date = new Date(`${r.date}T00:00:00Z`);
      await this.prisma.gscAiVisibilitySnapshot.upsert({
        where: { siteId_date_surface: { siteId, date, surface: SURFACE } },
        update: { impressions: r.impressions, clicks: r.clicks, position: r.position, meta: { fileName: opts.fileName ?? null, mapping: parsed.mapping, importedAt } },
        create: {
          siteId, date, surface: SURFACE,
          impressions: r.impressions, clicks: r.clicks, position: r.position,
          source: 'csv_upload',
          meta: { fileName: opts.fileName ?? null, mapping: parsed.mapping, importedAt },
        },
      });
      saved++;
    }
    this.log.log(`[${siteId}] GSC GenAI import: ${saved} gun (${parsed.rows[0].date}..${parsed.rows[parsed.rows.length - 1].date})`);
    return {
      saved,
      from: parsed.rows[0].date,
      to: parsed.rows[parsed.rows.length - 1].date,
      totalImpressions: parsed.rows.reduce((a, r) => a + r.impressions, 0),
      totalClicks: sumClicks(parsed.rows),
      suspiciousDays: suspicious,
      warnings: parsed.warnings.slice(0, 10),
    };
  }

  /**
   * Panel serisi + son 28 gun vs onceki 28 gun. API satirlari varsa yalniz onlar;
   * iki kaynak ayni grafikte karistirilmaz (CSV baska mulkten de yuklenmis olabilir).
   */
  async series(siteId: string, days = 90): Promise<AiSurfaceSeriesResponse> {
    const n = Math.min(Math.max(Math.floor(days) || 90, 7), 365);
    const to = isoDay(new Date());
    const from = addDays(to, -(n - 1));

    const api = await this.fromApi(siteId, from < GENERATIVE_AI_DATA_START ? GENERATIVE_AI_DATA_START : from, to);
    if (api.days.length) {
      return { source: 'gsc_api', apiState: api.state, series: api.days, totals: aiSurfaceTotals(api.days), lastImportAt: null };
    }

    // Yedek: dosyanin EN YENI gunleri. Bugunden geriye saymak eski dosyanin 28 gunluk
    // toplamini her gun biraz daha kirpar, sayi kendiliginden eriyor gibi gorunurdu.
    const rows = (await this.prisma.gscAiVisibilitySnapshot.findMany({
      where: { siteId, surface: SURFACE },
      orderBy: { date: 'desc' },
      take: n,
      select: { date: true, impressions: true, clicks: true, meta: true },
    })).reverse();
    const series = rows.map((r) => ({ date: isoDay(r.date), impressions: r.impressions, clicks: r.clicks }));
    return {
      source: series.length ? 'csv' : null,
      apiState: api.state,
      series,
      totals: aiSurfaceTotals(series),
      lastImportAt: rows.length ? ((rows[rows.length - 1].meta as any)?.importedAt ?? null) : null,
    };
  }

  /** Canli API okumasi: hata FIRLATMAZ, duruma cevirir (kart CSV yedegine ve metne duser) */
  private async fromApi(siteId: string, from: string, to: string): Promise<{ state: AiSurfaceApiState; days: AiSurfaceDay[] }> {
    try {
      const h = await this.live.handle(siteId);
      if (!h) return { state: 'not_connected', days: [] };
      const days = await this.live.cache.get(this.live.key(h, siteId, 'genai', from, to), () => this.live.generativeAiDays(h, from, to));
      return { state: days.length ? 'ok' : 'empty', days };
    } catch (err: any) {
      const state = aiSurfaceErrorState(err);
      this.log.warn(`[${siteId}] GSC uretken AI verisi alinamadi (${state}): ${String(err?.message ?? err).slice(0, 200)}`);
      return { state, days: [] };
    }
  }

  /**
   * Mevcut GSC snapshot'larindan AI-Mode-suphesi sorgular. Sorgu bazinda
   * toplanir (gosterim/tiklama toplami, gosterim-agirlikli pozisyon).
   */
  async aiModeQueries(siteId: string, days = 28) {
    const since = new Date(Date.now() - Math.min(Math.max(days, 7), 90) * 86_400_000);
    const snaps = await this.prisma.analyticsSnapshot.findMany({
      where: { siteId, date: { gte: since } },
      select: { queryDetails: true },
    });
    const agg = new Map<string, { impressions: number; clicks: number; posW: number }>();
    for (const s of snaps) {
      const rows = Array.isArray(s.queryDetails) ? (s.queryDetails as any[]) : [];
      for (const r of rows) {
        const q = typeof r?.query === 'string' ? r.query.trim() : '';
        if (!q) continue;
        const cur = agg.get(q) ?? { impressions: 0, clicks: 0, posW: 0 };
        const imp = Number(r.impressions ?? 0);
        cur.impressions += imp;
        cur.clicks += Number(r.clicks ?? 0);
        cur.posW += Number(r.position ?? 0) * imp;
        agg.set(q, cur);
      }
    }
    const assessed: AiModeAssessment[] = [...agg.entries()].map(([query, v]) => assessAiModeQuery({
      query,
      impressions: v.impressions,
      clicks: v.clicks,
      position: v.impressions > 0 ? Math.round((v.posW / v.impressions) * 10) / 10 : null,
    }));
    const likely = assessed.filter((a) => a.aiModeLikely).sort((a, b) => b.impressions - a.impressions).slice(0, 50);
    return {
      days,
      summary: summarizeAiMode(assessed),
      queries: likely,
      note: 'Sezgisel tahmin — GSC hangi sorgunun AI Mode\'dan geldiğini söylemez. Snapshot tıklama sıralı ilk 100 satırı tuttuğu için tıklamasız sorgular büyük sitelerde eksik görünebilir.',
    };
  }
}
