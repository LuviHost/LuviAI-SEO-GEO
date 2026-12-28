import { describe, expect, it } from 'vitest';
import {
  AI_SURFACE_MAX_LAG_DAYS,
  GENERATIVE_AI_DATA_START,
  aiSurfaceDays,
  aiSurfaceTotals,
  generativeScopeIgnored,
  type AiSurfaceDay,
} from './gsc-ai-daily.js';
import { addDays, type DayTotals, type GscRow } from './gsc-aggregate.js';

const ai = (date: string, impressions: number, clicks: number | undefined = 0): GscRow => ({
  keys: [date], impressions, clicks, ctr: impressions ? (clicks ?? 0) / impressions : 0,
});
const total = (date: string, impressions: number, clicks: number, position = 7.2): DayTotals => ({
  date, impressions, clicks, ctr: clicks / impressions, position,
});
/** `to` dahil geriye n gun, eskiden yeniye */
const range = (to: string, n: number) => Array.from({ length: n }, (_, i) => addDays(to, i - (n - 1)));

describe('aiSurfaceDays — Google bos gunu hic gondermez', () => {
  it('genel veride olan ama AI satiri gelmeyen gun 0 gosterim sayilir', () => {
    const days = aiSurfaceDays(
      [ai('2026-12-23', 40, 2), ai('2026-12-20', 12, 0)],
      ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'],
    );
    expect(days).toEqual([
      { date: '2026-12-20', impressions: 12, clicks: 0 },
      { date: '2026-12-21', impressions: 0, clicks: 0 },
      { date: '2026-12-22', impressions: 0, clicks: 0 },
      { date: '2026-12-23', impressions: 40, clicks: 2 },
    ]);
  });

  it('AI satirlari genel veriden birkac gun once bitiyorsa sondaki gunlere sahte sifir YAZILMAZ', () => {
    const published = range('2026-12-26', 10);
    const lastAi = addDays('2026-12-26', -AI_SURFACE_MAX_LAG_DAYS);
    const days = aiSurfaceDays([ai('2026-12-18', 5), ai(lastAi, 9)], published);
    expect(days.at(-1)).toEqual({ date: lastAi, impressions: 9, clicks: 0 });
  });

  it('gecikme payindan uzun bosluk gercek sifirdir', () => {
    const published = range('2026-12-26', 10);
    const lastAi = addDays('2026-12-26', -(AI_SURFACE_MAX_LAG_DAYS + 1));
    const days = aiSurfaceDays([ai(lastAi, 9)], published);
    expect(days.at(-1)).toEqual({ date: '2026-12-26', impressions: 0, clicks: 0 });
    expect(days.filter((d) => d.date > lastAi)).toHaveLength(AI_SURFACE_MAX_LAG_DAYS + 1);
  });

  it('gecikme payi bir hafta: 7 gunluk bosluk bekler, 8. gun sifir yazilir', () => {
    const published = range('2026-12-26', 20);
    expect(aiSurfaceDays([ai('2026-12-19', 9)], published).at(-1)?.date).toBe('2026-12-19');
    expect(aiSurfaceDays([ai('2026-12-18', 9)], published).at(-1)).toEqual({ date: '2026-12-26', impressions: 0, clicks: 0 });
  });

  it('hic AI satiri yoksa bos dizi: sifirlarla dolu grafik cizilmez', () => {
    expect(aiSurfaceDays([], range('2026-12-26', 30))).toEqual([]);
  });

  it('tiklama alani gelmeyen satir "0 tiklama" degil, bilinmiyor (null) olur', () => {
    const days = aiSurfaceDays([{ keys: ['2026-12-20'], impressions: 7 }], ['2026-12-20']);
    expect(days).toEqual([{ date: '2026-12-20', impressions: 7, clicks: null }]);
  });

  it('bozuk tarihli satir atlanir', () => {
    expect(aiSurfaceDays([{ keys: ['toplam'], impressions: 99 }, { impressions: 5 }], [])).toEqual([]);
  });
});

describe('generativeScopeIgnored — normal arama gosterimi "AI" diye cizilmesin', () => {
  const overall = [total('2026-12-20', 1000, 40), total('2026-12-21', 900, 31)];

  it('satirlar genel veriyle ayni ve ortalama sira dolu: Google scope\'u yok saymis', () => {
    const rows = overall.map((d) => ({ keys: [d.date], impressions: d.impressions, clicks: d.clicks, position: d.position }));
    expect(generativeScopeIgnored(rows, overall)).toBe(true);
  });

  it('gercek AI satirinda ortalama sira yok: gecerli', () => {
    expect(generativeScopeIgnored([ai('2026-12-20', 30, 1), ai('2026-12-21', 25, 0)], overall)).toBe(false);
  });

  it('sayilar farkliysa sira dolu gelse bile veri atilmaz (Google ileride sira ekleyebilir)', () => {
    const rows = [{ ...ai('2026-12-20', 30, 1), position: 2 }, { ...ai('2026-12-21', 25, 0), position: 3 }];
    expect(generativeScopeIgnored(rows, overall)).toBe(false);
  });

  it('bos cevap yok sayma degildir', () => {
    expect(generativeScopeIgnored([], overall)).toBe(false);
  });
});

describe('aiSurfaceTotals', () => {
  const series = (to: string, n: number, perDay: (i: number) => { impressions: number; clicks: number | null }): AiSurfaceDay[] =>
    range(to, n).map((date, i) => ({ date, ...perDay(i) }));

  it('pencere bugunden degil serinin son gununden sayilir (Google gecikmesi dusus gibi gorunmez)', () => {
    // 56 gun, her gun 10 gosterim: eski hesap "bugun"den saydigi icin son donemi eksik topluyordu
    const t = aiSurfaceTotals(series('2026-12-24', 56, () => ({ impressions: 10, clicks: 1 })));
    expect(t).toMatchObject({ last28: 280, prev28: 280, deltaPct: 0, clicks28: 28, ctr28: 10 });
    expect(t.coverage).toMatchObject({ windowFrom: '2026-11-27', windowTo: '2026-12-24', coveredDays: 28, complete: true });
  });

  it('artis yuzdesi iki esit donemden', () => {
    const t = aiSurfaceTotals(series('2026-12-24', 56, (i) => ({ impressions: i < 28 ? 10 : 15, clicks: 0 })));
    expect(t.deltaPct).toBe(50);
  });

  it('onceki donem daha az gunle olculduyse yuzde yok', () => {
    const t = aiSurfaceTotals(series('2026-12-24', 40, () => ({ impressions: 10, clicks: 0 })));
    expect(t.prev28).toBe(120);
    expect(t.deltaPct).toBeNull();
  });

  it('onceki donem birkac gosterimse yuzde yok ("+900%" gurultusu)', () => {
    const t = aiSurfaceTotals(series('2026-12-24', 56, (i) => ({ impressions: i === 0 ? 2 : i < 28 ? 0 : 1, clicks: 0 })));
    expect(t.prev28).toBe(2);
    expect(t.deltaPct).toBeNull();
  });

  it('kisa seri: kac gun oldugunu soyler', () => {
    const t = aiSurfaceTotals(series('2026-12-24', 9, () => ({ impressions: 3, clicks: 0 })));
    expect(t.last28).toBe(27);
    expect(t.coverage).toMatchObject({ requestedDays: 28, coveredDays: 9, from: '2026-12-16', to: '2026-12-24', complete: false });
  });

  it('tiklamasi bilinmeyen gun tiklama oranina karismaz', () => {
    const t = aiSurfaceTotals([
      { date: '2026-12-22', impressions: 1000, clicks: null },
      { date: '2026-12-23', impressions: 50, clicks: 4 },
      { date: '2026-12-24', impressions: 50, clicks: 1 },
    ]);
    expect(t.clicks28).toBe(5);
    expect(t.ctr28).toBe(5);
  });

  it('hicbir gunde tiklama bilgisi yoksa tiklama ve oran null', () => {
    const t = aiSurfaceTotals([{ date: '2026-11-20', impressions: 80, clicks: null }]);
    expect(t.clicks28).toBeNull();
    expect(t.ctr28).toBeNull();
  });

  it('bos seri', () => {
    expect(aiSurfaceTotals([])).toEqual({ last28: 0, prev28: 0, deltaPct: null, clicks28: null, ctr28: null, coverage: null });
  });
});

it('veri baslangici Google\'in duyurdugu gun', () => {
  expect(GENERATIVE_AI_DATA_START).toBe('2026-05-18');
});
