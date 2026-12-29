import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { google } from 'googleapis';
import { GoogleAiSurfaceService, aiSurfaceErrorState } from './google-ai-surface.service.js';
import { GscLiveService } from './gsc-live.service.js';
import { addDays } from './gsc-aggregate.js';

/** Sahte Search Console + sahte DB (ag yok). Vitest dekorator metadata'si uretmez; servisler elle kurulur. */

type Body = Record<string, any>;
type Row = { keys: string[]; clicks?: number; impressions?: number; position?: number };

const TODAY = '2026-12-28';
const LATEST = '2026-12-26';

const overallRow = (date: string): Row => ({ keys: [date], clicks: 40, impressions: 1000, position: 7.4 });
const published = (b: Body) => {
  const out: string[] = [];
  for (let d = b.startDate as string; d <= b.endDate && d <= LATEST; d = addDays(d, 1)) out.push(d);
  return out;
};

type CsvRow = { siteId: string; surface: string; date: Date; impressions: number; clicks: number | null; meta: unknown };

function setup(opts: {
  ai?: (b: Body) => Row[];
  error?: unknown;
  connected?: boolean;
  csv?: CsvRow[];
} = {}) {
  const calls: Body[] = [];
  const query = vi.fn(async ({ requestBody }: { requestBody: Body }) => {
    calls.push(requestBody);
    if (opts.error) throw opts.error;
    const rows = requestBody.scope === 'generativeAi'
      ? (opts.ai?.(requestBody) ?? [])
      : published(requestBody).map(overallRow);
    return { data: { rows } };
  });
  // Gercek sorgu gibi: filtre, siralama ve sinir uygulanir (yoksa filtresiz kod da gecerdi)
  const findMany = vi.fn(async (q: any) => (opts.csv ?? [])
    .filter((r) => r.siteId === (q.where?.siteId ?? r.siteId) && r.surface === (q.where?.surface ?? r.surface))
    .sort((a, b) => (q.orderBy?.date === 'desc' ? -1 : 1) * (a.date.getTime() - b.date.getTime()))
    .slice(0, q.take ?? undefined)
    .map(({ date, impressions, clicks, meta }) => ({ date, impressions, clicks, meta })));
  const connected = opts.connected ?? true;
  const prisma: any = {
    site: {
      findUnique: async () => (connected
        ? { gscPropertyUrl: 'sc-domain:ornek.com', gscRefreshToken: 'sifreli' }
        : { gscPropertyUrl: null, gscRefreshToken: null }),
    },
    gscAiVisibilitySnapshot: { findMany },
  };
  const live = new GscLiveService(prisma, { getAuthenticatedClient: async () => ({}) } as any);
  live.apiFactory = () => ({ query });
  return { svc: new GoogleAiSurfaceService(prisma, live), calls, query, findMany };
}

const csvRow = (date: string, impressions: number, clicks: number | null, siteId = 's1', surface = 'gen_ai'): CsvRow => ({
  siteId, surface, date: new Date(`${date}T00:00:00Z`), impressions, clicks, meta: { importedAt: '2026-12-05T09:00:00.000Z' },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('GoogleAiSurfaceService.series — Search Console API', () => {
  it('uretken AI kapsamini ister ve gosterimsiz gunleri 0 yazar', async () => {
    const { svc, calls, findMany } = setup({
      ai: () => [
        { keys: ['2026-12-25'], impressions: 30, clicks: 2 },
        { keys: ['2026-12-20'], impressions: 12, clicks: 0 },
      ],
    });
    const r = await svc.series('s1', 90);

    const aiCall = calls.find((c) => c.scope);
    expect(aiCall).toMatchObject({ scope: 'generativeAi', type: 'web', dimensions: ['date'], startDate: '2026-09-30', endDate: TODAY });
    expect(calls).toHaveLength(2);

    expect(r).toMatchObject({ source: 'gsc_api', apiState: 'ok', lastImportAt: null });
    expect(r.series.at(-1)).toEqual({ date: '2026-12-25', impressions: 30, clicks: 2 });
    expect(r.series.find((d) => d.date === '2026-12-21')).toEqual({ date: '2026-12-21', impressions: 0, clicks: 0 });
    expect(r.totals).toMatchObject({ last28: 42, clicks28: 2 });
    // API cevap verdiyse eski dosyaya bakilmaz: iki kaynak karismaz
    expect(findMany).not.toHaveBeenCalled();
  });

  it('18 Mayis 2026 oncesi istenmez; gun sayisi bozuk gelse de istek gecerli', async () => {
    const a = setup();
    await a.svc.series('s1', 365);
    expect(a.calls.every((c) => c.startDate === '2026-05-18')).toBe(true);

    const b = setup();
    await b.svc.series('s1', Number.NaN);
    expect(b.calls[0].startDate).toBe('2026-09-30');
  });

  it('ikinci istek onbellekten doner', async () => {
    const { svc, query } = setup({ ai: () => [{ keys: ['2026-12-25'], impressions: 30, clicks: 2 }] });
    await svc.series('s1', 90);
    await svc.series('s1', 90);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('Google scope\'u yok sayarsa normal arama gosterimi "AI" diye cizilmez', async () => {
    const { svc } = setup({ ai: (b) => published(b).map(overallRow) });
    const r = await svc.series('s1', 90);
    expect(r).toMatchObject({ source: null, apiState: 'unavailable', series: [] });
  });
});

describe('GoogleAiSurfaceService.series — API satir vermezse', () => {
  it('AI gosterimi yok: durum empty, seri bos', async () => {
    const r = await setup().svc.series('s1', 90);
    expect(r).toMatchObject({ source: null, apiState: 'empty', series: [], lastImportAt: null });
  });

  it('yuklenmis CSV varsa o gosterilir ve kaynagi soylenir', async () => {
    const { svc } = setup({ error: new Error('socket hang up'), csv: [csvRow('2026-12-01', 20, null), csvRow('2026-12-02', 30, 3)] });
    const r = await svc.series('s1', 90);
    expect(r).toMatchObject({ source: 'csv', apiState: 'unavailable', lastImportAt: '2026-12-05T09:00:00.000Z' });
    expect(r.series).toEqual([
      { date: '2026-12-01', impressions: 20, clicks: null },
      { date: '2026-12-02', impressions: 30, clicks: 3 },
    ]);
    // Oran yalniz tiklamasi bilinen gunden: 3 / 30
    expect(r.totals).toMatchObject({ last28: 50, clicks28: 3, ctr28: 10 });
  });

  it('baska sitenin ya da baska yuzeyin dosya satirlari karismaz', async () => {
    const { svc } = setup({
      connected: false,
      csv: [csvRow('2026-12-01', 20, 1), csvRow('2026-12-02', 900, 90, 'baska-site'), csvRow('2026-12-03', 700, 70, 's1', 'aio')],
    });
    const r = await svc.series('s1', 90);
    expect(r.series).toEqual([{ date: '2026-12-01', impressions: 20, clicks: 1 }]);
    expect(await svc.series('s2', 90)).toMatchObject({ source: null, series: [] });
  });

  it('eski dosyanin 28 gunluk toplami gunler gectikce erimez', async () => {
    const file = Array.from({ length: 50 }, (_, i) => csvRow(addDays('2026-09-01', i), 10, 1));
    const { svc } = setup({ connected: false, csv: file });
    for (const today of ['2026-12-28', '2027-01-15', '2027-06-01']) {
      vi.setSystemTime(new Date(`${today}T12:00:00Z`));
      const r = await svc.series('s1', 90);
      expect(r.totals).toMatchObject({ last28: 280, clicks28: 28 });
      expect(r.totals.coverage).toMatchObject({ from: '2026-09-23', to: '2026-10-20', complete: true });
    }
  });

  it('uzun dosyada en yeni gunler alinir, istenen gun sayisini asmaz', async () => {
    const file = Array.from({ length: 120 }, (_, i) => csvRow(addDays('2026-08-01', i), i, null));
    const r = await setup({ connected: false, csv: file }).svc.series('s1', 90);
    expect(r.series).toHaveLength(90);
    expect(r.series[0].date).toBe(addDays('2026-08-01', 30));
    expect(r.series.at(-1)?.date).toBe(addDays('2026-08-01', 119));
  });

  it('Search Console bagli degil: Google\'a gidilmez', async () => {
    const { svc, query } = setup({ connected: false });
    expect(await svc.series('s1', 90)).toMatchObject({ source: null, apiState: 'not_connected' });
    expect(query).not.toHaveBeenCalled();
  });

  it('hata onbellege yazilmaz, sonraki istek yeniden dener', async () => {
    const { svc, query } = setup({ error: new Error('socket hang up') });
    await svc.series('s1', 90);
    const first = query.mock.calls.length;
    await svc.series('s1', 90);
    expect(query.mock.calls.length).toBeGreaterThan(first);
  });
});

describe('aiSurfaceErrorState', () => {
  const googleError = (status: number, reason: string, domain = 'global') => Object.assign(new Error('Request failed'), {
    status, response: { status, data: { error: { code: status, errors: [{ domain, reason }] } } },
  });

  it.each([
    ['baglanti dusmus', Object.assign(new Error('invalid_grant'), { status: 400 }), 'auth_error'],
    ['oturum gecersiz', googleError(401, 'authError'), 'auth_error'],
    ['mulkte yetki yok', googleError(403, 'forbidden'), 'permission'],
    // Kota da 403 doner; "yetkin yok" demek musteriyi yanlis yere gonderir
    ['kota doldu', googleError(403, 'quotaExceeded', 'usageLimits'), 'unavailable'],
    ['istek hizi', googleError(429, 'rateLimitExceeded', 'usageLimits'), 'unavailable'],
    ['API sunucu projesinde kapali', googleError(403, 'accessNotConfigured', 'usageLimits'), 'unavailable'],
    // Ayni durumun yeni hata bicimi: `usageLimits` gecmez, PERMISSION_DENIED yazar
    ['API kapali, yeni bicim', Object.assign(new Error('Request failed'), {
      status: 403,
      response: { status: 403, data: { error: { code: 403, status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED', domain: 'googleapis.com' }] } } },
    }), 'unavailable'],
    ['Google hatasi', googleError(503, 'backendError'), 'unavailable'],
    ['ag', new Error('socket hang up'), 'unavailable'],
  ])('%s', (_ad, err, state) => {
    expect(aiSurfaceErrorState(err)).toBe(state);
  });
});

describe('gercek googleapis istemcisi', () => {
  it('tiplerde olmayan `scope` alani HTTP govdesinde gider', async () => {
    const sent: Array<{ url: string; body: any }> = [];
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: 'test', expiry_date: Date.now() + 3600_000 });
    const api = google.webmasters({
      version: 'v3',
      auth: auth as any,
      adapter: async (opts: any) => {
        sent.push({ url: String(opts.url), body: typeof opts.data === 'string' ? JSON.parse(opts.data) : opts.data });
        return { config: opts, data: { rows: [] }, status: 200, statusText: 'OK', headers: {}, request: { responseURL: '' } } as any;
      },
    } as any).searchanalytics;
    const live = new GscLiveService({} as any, {} as any);
    const days = await live.generativeAiDays({ api: api as any, siteUrl: 'sc-domain:ornek.com' }, '2026-12-01', '2026-12-26');

    expect(days).toEqual([]);
    const aiRequest = sent.find((s) => s.body?.scope);
    expect(aiRequest?.body).toMatchObject({ scope: 'generativeAi', type: 'web', dimensions: ['date'], startDate: '2026-12-01', endDate: '2026-12-26' });
    expect(aiRequest?.url).toContain('/webmasters/v3/sites/sc-domain%3Aornek.com/searchAnalytics/query');
  });
});
