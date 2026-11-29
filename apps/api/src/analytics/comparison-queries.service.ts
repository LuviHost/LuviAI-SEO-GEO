import { Injectable, Logger } from '@nestjs/common';
import { GscLiveService } from './gsc-live.service.js';
import { PromptLabService } from '../audit/prompt-lab.service.js';
import { addDays, fetchAllRows } from './gsc-aggregate.js';
import {
  COMPARISON_QUERY_RE2,
  COMPARISON_TERMS,
  OPERATOR_QUERY_RE2,
  summarizeComparisonRows,
  type ComparisonRowIn,
} from './comparison-queries.js';

/** Son kac gun (GSC'nin yayinladigi son gunden geriye) */
export const COMPARISON_WINDOW_DAYS = 90;
/** Panelde gosterilen en fazla satir */
export const COMPARISON_LIST_LIMIT = 25;
/** GSC'den cekilen en fazla satir — buyuk sitede bellek/kota emniyeti */
const COMPARISON_MAX_ROWS = 5_000;

export interface ComparisonQueriesResponse {
  /** Site Search Console'a bagli mi */
  connected: boolean;
  from: string | null;
  to: string | null;
  totals: { queries: number; clicks: number; impressions: number };
  queries: Array<{ query: string; clicks: number; impressions: number; position: number | null; tracked: boolean; tag: string }>;
  /** GEO Lab soru hakki (aktif soru / tavan) */
  quota: { active: number; cap: number };
  terms: readonly string[];
  /** GSC'den veri alinamadiysa musteriye gosterilecek cumle */
  error: string | null;
}

/**
 * Search Console'dan karsilastirma aramalari (bkz. comparison-queries.ts neden notu).
 * GSC sonucu GscLiveService onbelleginde 6 saat tutulur; soru hakki ve "takipte"
 * isareti her istekte tazedir (soru eklenince liste hemen guncellenir).
 */
@Injectable()
export class ComparisonQueriesService {
  private readonly log = new Logger(ComparisonQueriesService.name);

  constructor(
    private readonly gscLive: GscLiveService,
    private readonly promptLab: PromptLabService,
  ) {}

  async list(siteId: string): Promise<ComparisonQueriesResponse> {
    const tracking = await this.promptLab.trackingInfo(siteId);
    const base: ComparisonQueriesResponse = {
      connected: false, from: null, to: null,
      totals: { queries: 0, clicks: 0, impressions: 0 },
      queries: [],
      quota: { active: tracking.active, cap: tracking.cap },
      terms: COMPARISON_TERMS,
      error: null,
    };

    const h = await this.gscLive.handle(siteId);
    if (!h) return base;
    base.connected = true;

    let rows: ComparisonRowIn[];
    try {
      const latest = await this.gscLive.latestDate(siteId, h);
      if (!latest) return base;
      base.from = addDays(latest, -(COMPARISON_WINDOW_DAYS - 1));
      base.to = latest;
      rows = await this.gscLive.cache.get(this.gscLive.key(h, siteId, 'comparison', base.from, base.to), async () => {
        const res = await fetchAllRows(
          h.api,
          h.siteUrl,
          {
            startDate: base.from,
            endDate: base.to,
            dimensions: ['query'],
            // Ayni grup icindeki filtreler VE ile baglanir
            dimensionFilterGroups: [{
              filters: [
                { dimension: 'query', operator: 'includingRegex', expression: COMPARISON_QUERY_RE2 },
                { dimension: 'query', operator: 'excludingRegex', expression: OPERATOR_QUERY_RE2 },
              ],
            }],
          },
          { maxRows: COMPARISON_MAX_ROWS, timeoutMs: GscLiveService.REQUEST_TIMEOUT_MS },
        );
        if (res.truncated) this.log.warn(`[${siteId}] karsilastirma sorgulari ${COMPARISON_MAX_ROWS} satirda kesildi`);
        return res.rows as ComparisonRowIn[];
      });
    } catch (err: any) {
      this.log.warn(`[${siteId}] karsilastirma sorgulari alinamadi: ${String(err?.message ?? err).slice(0, 200)}`);
      return { ...base, error: 'Search Console verisi şu an alınamadı. Bağlantıyı kontrol edip birazdan tekrar dene.' };
    }

    const summary = summarizeComparisonRows(rows, { texts: tracking.texts, tags: tracking.tags }, COMPARISON_LIST_LIMIT);
    return { ...base, totals: summary.totals, queries: summary.queries };
  }
}
