import { describe, it, expect } from 'vitest';
import {
  articleActivity,
  buildWeeklyAiSummary,
  gunOnce,
  loadWeeklyAiSummary,
  sovFromSnapshotProbes,
  weeklySummaryDiscord,
  weeklySummaryLines,
  weeklySummarySlack,
  type WeeklyRunRow,
} from './weekly-ai-summary.js';

const NOW = new Date('2026-11-30T06:00:00.000Z'); // Pazartesi 09:00 Istanbul
const gunOnceTarih = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const probe = (query: string, o: { cited?: boolean; mentioned?: boolean; branded?: boolean; sentiment?: string; hata?: boolean } = {}) => ({
  query,
  cited: !!o.cited,
  brandMentioned: !!o.mentioned,
  brandInQuery: !!o.branded,
  sentiment: o.sentiment ?? null,
  excerpt: o.hata ? 'HATA: 429' : 'cevap',
});

function run(id: string, daysAgo: number, providers: Array<{ provider: string; score: number | null; probes: any[] }>, extra: Partial<WeeklyRunRow> = {}): WeeklyRunRow {
  return {
    id,
    runAt: gunOnceTarih(daysAgo),
    trigger: 'user',
    headlineScore: null,
    citedCount: 0,
    mentionedCount: 0,
    poolSize: 0,
    providers: providers.map((p) => ({ ...p, available: true, label: p.provider })),
    matchVersion: 6,
    ...extra,
  };
}

const SITE = { id: 's1', name: 'Örnek' };
const bos = { published: 0, updated: 0 };

describe('buildWeeklyAiSummary', () => {
  const latest = run('r2', 2, [
    { provider: 'openai', score: 60, probes: [
      probe('muhasebe programı', { mentioned: true, sentiment: 'positive' }),
      probe('e-fatura yazılımı'),
      probe('Örnek fiyatları', { mentioned: true, branded: true, sentiment: 'positive' }),
      probe('ön muhasebe', { hata: true }),
    ] },
    { provider: 'gemini', score: 20, probes: [
      probe('muhasebe programı'),
      probe('e-fatura yazılımı', { cited: true }),
      probe('stok takibi', { mentioned: true, sentiment: 'neutral' }),
      probe('bordro programı'),
    ] },
  ], { headlineScore: 40, citedCount: 1, mentionedCount: 2, poolSize: 7 });

  it('skor, gorundugu cevap ve onceki yok: fark yok', () => {
    const s = buildWeeklyAiSummary({ site: SITE, latest, previous: null, sovProbes: null, articles: bos, now: NOW });
    expect(s.score).toBe(40);
    expect(s.scoreDelta).toBeNull();
    expect(s.changes).toBeNull();
    expect(s.appearance).toEqual({ visible: 3, total: 7, pct: 43 });
    expect(s.daysSinceRun).toBe(2);
    expect(s.stale).toBe(false);
  });

  it('sorular: markali ve hatali satirlar sayilmaz; bir asistanda gorunmek yeter', () => {
    const s = buildWeeklyAiSummary({ site: SITE, latest, previous: null, sovProbes: null, articles: bos, now: NOW });
    // gorunuyor: muhasebe programı (openai), e-fatura (gemini atif), stok takibi; gorunmuyor: bordro
    // "ön muhasebe" yalniz HATA ile olculdu → sayilmaz; "Örnek fiyatları" markali → sayilmaz
    expect(s.questions).toEqual({ won: 3, lost: 1, lostSample: ['bordro programı'] });
  });

  it('ton yalniz markasiz ve markanin anildigi cevaplardan', () => {
    const s = buildWeeklyAiSummary({ site: SITE, latest, previous: null, sovProbes: null, articles: bos, now: NOW });
    expect(s.sentiment).toEqual({ positive: 1, neutral: 1, negative: 0 });
  });

  it('onceki olcumle: skor farki ortak asistanlardan, soru degisimi sayilir', () => {
    const previous = run('r1', 9, [
      { provider: 'openai', score: 40, probes: [probe('muhasebe programı'), probe('e-fatura yazılımı')] },
      { provider: 'gemini', score: 30, probes: [probe('muhasebe programı'), probe('e-fatura yazılımı', { cited: true }), probe('stok takibi'), probe('bordro programı', { mentioned: true })] },
    ], { headlineScore: 35 });
    const s = buildWeeklyAiSummary({ site: SITE, latest, previous, sovProbes: null, articles: bos, now: NOW });
    expect(s.scoreDelta).toBe(5); // (60+20)/2 - (40+30)/2
    expect(s.methodChanged).toBe(false);
    expect(s.changes!.improved).toBeGreaterThan(0);
    expect(s.changes!.declined).toBeGreaterThan(0);
  });

  it('yontem degistiyse fark ve degisim verilmez', () => {
    const previous = run('r1', 9, [{ provider: 'openai', score: 10, probes: [probe('muhasebe programı')] }], { matchVersion: 5, headlineScore: 10 });
    const s = buildWeeklyAiSummary({ site: SITE, latest, previous, sovProbes: null, articles: bos, now: NOW });
    expect(s.methodChanged).toBe(true);
    expect(s.scoreDelta).toBeNull();
    expect(s.changes).toBeNull();
  });

  it('7 gun ve daha eski olcum "stale"', () => {
    const eski = { ...latest, runAt: gunOnceTarih(8) };
    expect(buildWeeklyAiSummary({ site: SITE, latest: eski, previous: null, sovProbes: null, articles: bos, now: NOW }).stale).toBe(true);
  });
});

describe('sovFromSnapshotProbes', () => {
  it('marka yalniz markasiz cevapta, rakipler her cevaptan; HATA satiri disarida', () => {
    const pct = sovFromSnapshotProbes([
      { ...probe('a', { mentioned: true }), competitors: [{ name: 'Rakip', mentions: 1 }] },
      { ...probe('b', { mentioned: true, branded: true }), competitors: [{ name: 'Rakip', mentions: 2 }] },
      { ...probe('c', { hata: true }), competitors: [{ name: 'Rakip', mentions: 1 }] },
    ]);
    // marka 1 cevap, Rakip 2 cevap → %33,3
    expect(pct).toBe(33.3);
  });

  it('olculecek sey yoksa null', () => {
    expect(sovFromSnapshotProbes([])).toBeNull();
    expect(sovFromSnapshotProbes([probe('a')])).toBeNull();
  });
});

describe('articleActivity', () => {
  it('bu hafta ilk yayin ve bu hafta metni degisen eski yazi ayri sayilir', () => {
    const r = articleActivity([
      { publishedAt: gunOnceTarih(3), publishedTo: [] },
      { publishedAt: gunOnceTarih(60), publishedTo: [{ targetId: 't', ok: true, externalUrl: 'https://s.example/a/', contentChangedAt: gunOnceTarih(2).toISOString() }] },
      // ayni metin yeniden yayinlandi: updatedAt yeni ama contentChangedAt eski → guncellenmis sayilmaz
      { publishedAt: gunOnceTarih(60), publishedTo: [{ targetId: 't', ok: true, externalUrl: 'https://s.example/b/', updatedAt: gunOnceTarih(1).toISOString(), contentChangedAt: gunOnceTarih(40).toISOString() }] },
    ], NOW);
    expect(r).toEqual({ published: 1, updated: 1 });
  });
});

describe('metin', () => {
  const s = buildWeeklyAiSummary({
    site: SITE,
    latest: run('r', 8, [{ provider: 'openai', score: 50, probes: [probe('bordro programı')] }], { headlineScore: 50, citedCount: 0, mentionedCount: 0, poolSize: 1 }),
    previous: null,
    sovProbes: [{ ...probe('x', { mentioned: true }), competitors: [{ name: 'R', mentions: 1 }] }],
    articles: { published: 2, updated: 0 },
    now: NOW,
  });

  it('Slack: baslik, kalin sayilar, gorunmeyen soru, stale notu ve panel baglantisi', () => {
    const t = weeklySummarySlack(s, 'https://ranksup.ai/sites/s1/visibility');
    expect(t).toContain('*Örnek: haftalık AI görünürlük özeti*');
    expect(t).toContain('Görünürlük skoru: *50*/100');
    expect(t).toContain('Ses payı: *%50*');
    expect(t).toContain('Görünmüyor: bordro programı');
    expect(t).toContain('2 yazı yayınlandı');
    expect(t).toContain('Son 7 günde yeni ölçüm yapılmadı');
    expect(t).toContain('<https://ranksup.ai/sites/s1/visibility|Panelde aç>');
  });

  it('Discord kalin yaziyi ** ile yazar', () => {
    const d = weeklySummaryDiscord(s);
    expect(d).toContain('Görünürlük skoru: **50**/100');
    expect(d).not.toMatch(/(^|[^*])\*[^*\s]/);
  });

  it('olculemeyen skor 0 yazilmaz', () => {
    const lines = weeklySummaryLines({ ...s, score: null });
    expect(lines[0]).toBe('• Görünürlük skoru: ölçülemedi');
  });

  it('gunOnce', () => {
    expect(gunOnce(0)).toBe('bugün');
    expect(gunOnce(1)).toBe('dün');
    expect(gunOnce(5)).toBe('5 gün önce');
  });
});

describe('loadWeeklyAiSummary', () => {
  it('olcum yoksa null; varsa son iki kosum + ayni surumlu gunluk snapshot okunur', async () => {
    const calls: any[] = [];
    const prisma = (runs: any[], snaps: any[]) => ({
      aiCitationRun: { findMany: async (a: any) => { calls.push(a); return runs; } },
      aiCitationSnapshot: { findMany: async (a: any) => { calls.push(a); return snaps; } },
      article: { findMany: async () => [] },
    });
    expect(await loadWeeklyAiSummary(prisma([], []), SITE, NOW)).toBeNull();

    const latest = run('r', 1, [{ provider: 'openai', score: 50, probes: [probe('a', { mentioned: true })] }], { headlineScore: 50 });
    const s = await loadWeeklyAiSummary(prisma([latest], [
      { matchVersion: 6, probes: [{ ...probe('a', { mentioned: true }), competitors: [{ name: 'R', mentions: 1 }] }] },
      { matchVersion: 5, probes: [{ ...probe('a'), competitors: [{ name: 'Eski', mentions: 1 }] }] },
    ]), { ...SITE, brandDisplay: 'Görünen Ad' }, NOW);
    expect(s!.siteName).toBe('Görünen Ad');
    expect(s!.sovPct).toBe(50);
    const snapArgs = calls.find((c) => c.where?.date);
    expect(snapArgs.where.date.toISOString()).toBe('2026-11-29T00:00:00.000Z');
  });
});
