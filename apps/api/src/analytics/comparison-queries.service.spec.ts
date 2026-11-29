import { describe, it, expect, vi } from 'vitest';
import { ComparisonQueriesService } from './comparison-queries.service.js';
import { TtlCache, GscLiveService } from './gsc-live.service.js';
import { COMPARISON_QUERY_RE2, OPERATOR_QUERY_RE2 } from './comparison-queries.js';

function make(opts: { connected: boolean; rows?: any[]; fail?: boolean }) {
  const query = vi.fn(async () => {
    if (opts.fail) throw new Error('invalid_grant');
    return { data: { rows: opts.rows ?? [] } };
  });
  const gscLive = {
    cache: new TtlCache(GscLiveService.CACHE_TTL_MS),
    handle: vi.fn(async () => (opts.connected ? { api: { query }, siteUrl: 'sc-domain:ornek.com' } : null)),
    latestDate: vi.fn(async () => '2026-11-27'),
    key: (_h: any, siteId: string, ...parts: any[]) => `${siteId}|${parts.join('|')}`,
  } as unknown as GscLiveService;
  const promptLab = {
    trackingInfo: vi.fn(async () => ({ cap: 5, active: 3, texts: ['kredi karşılaştırma'], tags: [] })),
  } as any;
  return { svc: new ComparisonQueriesService(gscLive, promptLab), query };
}

describe('ComparisonQueriesService', () => {
  it('Search Console bagli degil: connected false, soru hakki yine doner, GSC cagrilmaz', async () => {
    const { svc, query } = make({ connected: false });
    const r = await svc.list('s1');
    expect(r.connected).toBe(false);
    expect(r.quota).toEqual({ active: 3, cap: 5 });
    expect(query).not.toHaveBeenCalled();
  });

  it('GSC\'ye regex filtresiyle 90 gunluk sorgu atar, takipteki soruyu isaretler', async () => {
    const { svc, query } = make({
      connected: true,
      rows: [
        { keys: ['kredi karşılaştırma'], clicks: 0, impressions: 234, position: 16.6 },
        { keys: ['en uygun pos'], clicks: 0, impressions: 118, position: 35 },
      ],
    });
    const r = await svc.list('s1');
    const body = (query.mock.calls[0] as any)[0].requestBody;
    expect(body.startDate).toBe('2026-08-30');
    expect(body.endDate).toBe('2026-11-27');
    expect(body.dimensionFilterGroups[0].filters).toEqual([
      { dimension: 'query', operator: 'includingRegex', expression: COMPARISON_QUERY_RE2 },
      { dimension: 'query', operator: 'excludingRegex', expression: OPERATOR_QUERY_RE2 },
    ]);
    expect(r.queries.map((q) => [q.query, q.tracked])).toEqual([['kredi karşılaştırma', true], ['en uygun pos', false]]);
    expect(r.totals.impressions).toBe(352);
  });

  it('GSC hatasi: liste bos, musteriye cumle, istek patlamaz', async () => {
    const { svc } = make({ connected: true, fail: true });
    const r = await svc.list('s1');
    expect(r.connected).toBe(true);
    expect(r.queries).toEqual([]);
    expect(r.error).toMatch(/alınamadı/);
  });
});
