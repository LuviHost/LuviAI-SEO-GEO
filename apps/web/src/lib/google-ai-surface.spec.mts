/**
 * "Google üretken AI görünümleri" kartı — durum metinleri sunucunun durumlarıyla aynı,
 * kart artık "Google API vermiyor" demiyor, API verisi varken dosya istemiyor.
 * Calistirma: cd apps/web && ../api/node_modules/.bin/vitest run --root . src/lib
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GOOGLE_AI_FILE_ONLY_TEXT, GOOGLE_AI_STATE_TEXT, googleAiPeriodLabel, googleAiView, type GoogleAiApiState, type GoogleAiSeriesResponse } from './google-ai-surface';

const oku = (yol: string) => readFileSync(new URL(yol, import.meta.url), 'utf8');

describe('durumlar sunucuyla aynı', () => {
  const api = oku('../../../api/src/analytics/google-ai-surface.service.ts');

  it('api AiSurfaceApiState birleşimindeki ok dışı her durumun metni var', () => {
    const m = api.match(/export type AiSurfaceApiState = ([^;]+);/);
    expect(m).toBeTruthy();
    const states = [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).filter((s) => s !== 'ok').sort();
    expect(states).toContain('empty');
    expect(Object.keys(GOOGLE_AI_STATE_TEXT).sort()).toEqual(states);
  });

  it('Bağlantılar düğmesi yalnız müşterinin düzeltebileceği durumda', () => {
    const cta = Object.entries(GOOGLE_AI_STATE_TEXT).filter(([, t]) => t.cta).map(([k]) => k).sort();
    expect(cta).toEqual(['auth_error', 'not_connected', 'permission']);
  });

  it('boş dönem "bozuk" gibi anlatılmaz: nedeni gösterim azlığı', () => {
    expect(GOOGLE_AI_STATE_TEXT.empty.body).toMatch(/yeterince görünmemesi/);
  });
});

const yanit = (source: GoogleAiSeriesResponse['source'], apiState: GoogleAiApiState, clicks: number | null = null, covered = 28): GoogleAiSeriesResponse => ({
  source,
  apiState,
  series: source === null ? [] : [{ date: '2026-12-01', impressions: 10, clicks: null }, { date: '2026-12-02', impressions: 12, clicks }],
  totals: {
    last28: 22, prev28: 0, deltaPct: null, clicks28: clicks, ctr28: null,
    coverage: source === null ? null : { requestedDays: 28, coveredDays: covered, from: '2026-12-01', to: '2026-12-02', windowFrom: '2026-11-05', windowTo: '2026-12-02', complete: covered >= 28 },
  },
  lastImportAt: null,
});
const NEDENLI = Object.keys(GOOGLE_AI_STATE_TEXT) as Array<keyof typeof GOOGLE_AI_STATE_TEXT>;

describe('kartta ne görünür', () => {
  it('Google verisi varken: sayılar var, neden kutusu ve dosya yükleme yok', () => {
    expect(googleAiView(yanit('gsc_api', 'ok', 3))).toEqual({ reason: null, retry: false, numbers: true, clicks: true, upload: false });
  });

  it('veri yokken her durum kendi nedenini söyler ve dosya yolu açıktır', () => {
    for (const s of NEDENLI) {
      const v = googleAiView(yanit(null, s));
      expect(v.reason, s).toBe(GOOGLE_AI_STATE_TEXT[s]);
      expect(v, s).toMatchObject({ numbers: false, clicks: false, upload: true });
    }
  });

  it('dosyadan sayı gösterilirken de neden gizlenmez', () => {
    for (const s of NEDENLI) {
      const v = googleAiView(yanit('csv', s));
      expect(v.reason, s).not.toBeNull();
      expect(v, s).toMatchObject({ numbers: true, upload: true });
    }
  });

  it('Google boş, dosya dolu: "yeterince görünmüyorsun" denmez, altındaki sayılarla çelişir', () => {
    const v = googleAiView(yanit('csv', 'empty'));
    expect(v.reason).toBe(GOOGLE_AI_FILE_ONLY_TEXT);
    expect(v.reason!.body).not.toMatch(/yeterince görünmemesi/);
    expect(v.reason!.cta).toBe(true);
  });

  it('"Tekrar dene" yalnız geçici hatada; o durumda Bağlantılar düğmesi yok', () => {
    expect(NEDENLI.filter((s) => googleAiView(yanit(null, s)).retry)).toEqual(['unavailable']);
    expect(GOOGLE_AI_STATE_TEXT.unavailable.cta).toBe(false);
  });

  it('tıklama çizgisi yalnız tıklama verisi varsa; sıfır tıklama da veridir', () => {
    expect(googleAiView(yanit('csv', 'not_connected', null)).clicks).toBe(false);
    expect(googleAiView(yanit('gsc_api', 'ok', 0)).clicks).toBe(true);
  });
});

describe('dönem etiketi', () => {
  it('API verisi: tam pencere "son 28 gün", kısa seri gerçek gün sayısı', () => {
    expect(googleAiPeriodLabel(yanit('gsc_api', 'ok'))).toMatch(/^Son 28 gün/);
    expect(googleAiPeriodLabel(yanit('gsc_api', 'ok', 1, 9))).toMatch(/9/);
  });

  it('dosya: pencere bugünden değil dosyanın son gününden sayılır, etiket bunu söyler', () => {
    expect(googleAiPeriodLabel(yanit('csv', 'not_connected'))).toBe('Yüklediğin dosyadaki son 28 gün');
    expect(googleAiPeriodLabel(yanit('csv', 'not_connected', null, 12))).toBe('Yüklediğin dosyadaki 12 gün');
  });
});

describe('kart', () => {
  const kart = oku('../components/google-ai-surface-card.tsx');

  it('"Google bu veriyi API ile vermiyor" cümlesi kalmadı (9 Aralık 2026’dan beri yanlış)', () => {
    expect(kart).not.toMatch(/API ile vermiyor/);
    expect(kart).toMatch(/kendiliğinden gelir/);
  });

  it('API verisi varken dosya yükleme alanı çıkmaz', () => {
    const kosul = kart.indexOf('{view.upload && (');
    expect(kosul).toBeGreaterThan(0);
    expect(kart.indexOf('CSV yükle')).toBeGreaterThan(kosul);
    expect(kart.match(/type="file"/g)).toHaveLength(1);
  });

  it('dönem etiketi verinin gerçek kapsamından gelir', () => {
    expect(kart).toMatch(/googleAiPeriodLabel\(data\)/);
    expect(kart).not.toMatch(/son 28 gün AI/);
  });

  it('kart gösterim kararını googleAiView’den alır, kendi koşulunu yazmaz', () => {
    for (const alan of ['view.reason && (', 'view.retry && (', 'view.numbers && (', 'view.clicks && (']) expect(kart, alan).toContain(alan);
    expect(kart).not.toMatch(/apiState/);
  });

  it('verinin yalnız yazılı aramaları kapsadığı yazar (API type=web)', () => {
    expect(kart).toMatch(/Yazılı aramalarda/);
    expect(kart).toMatch(/görselle arama ve Keşfet dahil değil/);
  });
});
