import { describe, it, expect, vi } from 'vitest';
import { ucretsizTestKarneGirdisi } from './ucretsiz-test-karne.js';
import { karneOzeti, karneHtml } from './karne-html.js';
import { KarneService, geriCekilmisKarne } from './karne.service.js';

/**
 * Ucretsiz testten karne (sahip 30.11.2026: "soruları hangi AI'da anılmış anılmamış gösterelim,
 * karne gibi; ek maliyete gerek yok, ilk görüşme için"). Kayitli cevaplardan; yeni olcum YOK.
 */
const saglayici = (provider: string, label: string, o: { cited?: boolean; brandMentioned?: boolean; measured?: boolean } = {}) => ({
  provider, label, measured: o.measured ?? true, cited: !!o.cited, brandMentioned: !!o.brandMentioned, excerpt: 'cevap',
});

const kayit = (result: unknown) => ({
  domain: 'www.maltstudio.co', brand: 'Malt Studio', niche: 'ajans', customNiche: 'Reklam ajansı', result, createdAt: new Date('2026-11-29T10:00:00Z'),
});

const ornekSonuc = {
  brand: 'Malt Studio',
  queries: [
    { query: 'Tekirdağ reklam ajansı önerir misin?', brandInQuery: false, providers: [
      saglayici('anthropic', 'Claude', { brandMentioned: true }),
      saglayici('openai', 'ChatGPT', { cited: true }),
      saglayici('perplexity', 'Perplexity'),
      saglayici('gemini', 'Gemini', { measured: false }),
    ] },
    { query: 'Malt Studio yorumları', brandInQuery: true, providers: [
      saglayici('anthropic', 'Claude', { brandMentioned: true }),
      saglayici('openai', 'ChatGPT', { brandMentioned: true }),
      saglayici('perplexity', 'Perplexity', { brandMentioned: true }),
      saglayici('gemini', 'Gemini', { brandMentioned: true }),
    ] },
    { query: 'Kilitli soru', locked: true, providers: [] },
  ],
  competitorRanking: [{ name: 'rakipajans.com', mentions: 2, pct: 67 }, { name: 'Malt Studio', mentions: 1, pct: 33, isBrand: true }],
};

describe('ucretsizTestKarneGirdisi — kayitli testten karne girdisi', () => {
  it('yalniz olculmus sorular; kilitli soru karneye girmez; maliyet 0', () => {
    const g = ucretsizTestKarneGirdisi(kayit(ornekSonuc))!;
    expect(g.sorular).toEqual(['Tekirdağ reklam ajansı önerir misin?', 'Malt Studio yorumları']);
    expect(g.host).toBe('maltstudio.co');
    expect(g.sektor).toBe('Ücretsiz test · Reklam ajansı');
    expect(g.kaynak).toBe('ucretsiz-test');
    expect(g.tarih?.toISOString()).toBe('2026-11-29T10:00:00.000Z');
    expect(g.saglayicilar.map((s) => s.provider)).toEqual(['anthropic', 'openai', 'perplexity', 'gemini']);
    expect(g.saglayicilar.every((s) => s.cost === 0)).toBe(true);
  });

  it('hucreler: anildi / atif / anilmadi / olculemedi; markali soru skora girmez', () => {
    const o = karneOzeti(ucretsizTestKarneGirdisi(kayit(ornekSonuc))!);
    const h = (p: string, i: number) => o.saglayicilar.find((s) => s.provider === p)!.hucreler[i];
    expect(h('anthropic', 0)).toMatchObject({ olculdu: true, anildi: true, atif: false });
    expect(h('openai', 0)).toMatchObject({ olculdu: true, anildi: false, atif: true });
    expect(h('perplexity', 0)).toMatchObject({ olculdu: true, anildi: false, atif: false });
    expect(h('gemini', 0)).toMatchObject({ olculdu: false, hata: true });
    expect(o.markaliSorular).toEqual(['Malt Studio yorumları']);
    // Markasiz tek soruda olculen 3 cevap; 1 anildi, 1 atif
    expect(o.toplam).toMatchObject({ olculenCevap: 3, anilanCevap: 1, atifCevap: 1, hataliCevap: 1 });
    // Kayitli rakip siralamasi aynen (testte is modeline gore suzulmustu)
    expect(o.rakipPayi.map((r) => r.name)).toEqual(['rakipajans.com', 'Malt Studio']);
    expect(o.maliyetUsd).toBe(0);
    expect(o.kaynak).toBe('ucretsiz-test');
  });

  it('eski kayitta measured yoksa HATA oneki olculemedi demektir', () => {
    const eski = { queries: [{ query: 'Soru', providers: [{ provider: 'openai', label: 'ChatGPT', cited: false, brandMentioned: false, excerpt: 'HATA: 429' }] }] };
    const o = karneOzeti(ucretsizTestKarneGirdisi(kayit(eski))!);
    expect(o.saglayicilar[0].hucreler[0]).toMatchObject({ olculdu: false, hata: true });
  });

  it('olculmus soru yoksa karne cikmaz', () => {
    expect(ucretsizTestKarneGirdisi(kayit({ queries: [{ query: 'x', locked: true, providers: [] }] }))).toBeNull();
    expect(ucretsizTestKarneGirdisi(kayit(null))).toBeNull();
  });

  it('HTML ucretsiz testten geldigini soyler; markali soru varken "hicbirinde kurum adi gecmez" demez; LuviHost yok', () => {
    const html = karneHtml(karneOzeti(ucretsizTestKarneGirdisi(kayit(ornekSonuc))!));
    expect(html).toContain('<b>RanksUp</b><span>ücretsiz test karnesi</span>');
    expect(html).toContain('ücretsiz AI görünürlük testinin</strong> kayıtlı cevaplarından çizildi; ayrıca ölçüm yapılmadı');
    expect(html).toContain('Skora yalnız <strong>markasız</strong> sorular girer');
    expect(html).not.toContain('hiçbirinde kurum adı geçmez');
    expect(html).toContain('yalnız aynı işi yapan firmalar listelendi');
    expect(html).not.toMatch(/Luvi ?Host/i);
  });
});

describe('KarneService.ucretsizTesttenUret', () => {
  function kur(o: { varolan?: unknown; test?: unknown } = {}) {
    const runPublicProbes = vi.fn();
    const create = vi.fn(async () => ({ id: 'k1', token: 'tok' }));
    const karneBul = vi.fn(async () => o.varolan ?? null);
    const testBul = vi.fn(async () => o.test ?? null);
    const prisma = { prospectKarne: { create, findUnique: karneBul }, publicCitationCheck: { findUnique: testBul } };
    const svc = new KarneService(prisma as any, { runPublicProbes } as any, { getString: vi.fn(async () => '') } as any);
    return { svc, runPublicProbes, create, testBul };
  }

  it('yeni olcum yapmaz; karne kaydi teste baglanir, maliyet 0', async () => {
    const t = kur({ test: { id: 'c1', ...kayit(ornekSonuc) } });
    const k = await t.svc.ucretsizTesttenUret('c1');
    expect(k.yeni).toBe(true);
    expect(k.url).toMatch(/\/karne\/tok$/);
    expect(t.runPublicProbes).not.toHaveBeenCalled();
    const data = (t.create.mock.calls[0] as any)[0].data;
    expect(data).toMatchObject({ ucretsizTestId: 'c1', host: 'maltstudio.co', cagriSayisi: 0, maliyetUsd: 0, sektor: 'Ücretsiz test · Reklam ajansı' });
    expect(data.html).toContain('ücretsiz test karnesi');
  });

  it('ayni test ikinci kez istenirse ayni link doner (sayac bolunmez)', async () => {
    const t = kur({ varolan: { id: 'k0', token: 'eski', ozet: {} } });
    const k = await t.svc.ucretsizTesttenUret('c1');
    expect(k).toMatchObject({ id: 'k0', yeni: false });
    expect(k.url).toMatch(/\/karne\/eski$/);
    expect(t.create).not.toHaveBeenCalled();
    expect(t.testBul).not.toHaveBeenCalled();
  });

  it('site okunamadigi icin jenerik sorulu test (sektor "diğer", ozel etiket yok): karne cikmaz (30.11.2026)', async () => {
    const t = kur({ test: { id: 'c3', ...kayit(ornekSonuc), niche: 'diğer', customNiche: null } });
    await expect(t.svc.ucretsizTesttenUret('c3')).rejects.toThrow('site okunamadığı için');
    expect(t.create).not.toHaveBeenCalled();
  });

  it('kayit yoksa / olculmus soru yoksa hata', async () => {
    await expect(kur().svc.ucretsizTesttenUret('yok')).rejects.toThrow('Ölçüm bulunamadı');
    await expect(kur({ test: { id: 'c2', ...kayit({ queries: [] }) } }).svc.ucretsizTesttenUret('c2')).rejects.toThrow('ölçülmüş soru yok');
  });
});

describe('geriCekilmisKarne — sektoru belirsiz ucretsiz test karnesi yayinlanmaz (30.11.2026)', () => {
  it('yalniz ucretsiz testten ve "Ücretsiz test · diğer" sektorunde', () => {
    expect(geriCekilmisKarne({ sektor: 'Ücretsiz test · diğer', ucretsizTestId: 'c1' })).toBe(true);
    expect(geriCekilmisKarne({ sektor: 'Ücretsiz test · beyaz eşya', ucretsizTestId: 'c1' })).toBe(false);
    expect(geriCekilmisKarne({ sektor: 'diğer', ucretsizTestId: null })).toBe(false);
  });

  it('herkese acik linkte bulunamadi; sayac artmaz', async () => {
    const update = vi.fn(async () => ({}));
    const prisma = { prospectKarne: { findUnique: vi.fn(async () => ({ id: 'k', brand: 'Arcelik', html: 'x', ozet: {}, sektor: 'Ücretsiz test · diğer', ucretsizTestId: 'c' })), update } };
    const svc = new KarneService(prisma as any, {} as any, { getString: vi.fn(async () => '') } as any);
    await expect(svc.getirVeSay('tok')).rejects.toThrow('Karne bulunamadı');
    expect(update).not.toHaveBeenCalled();
  });
});
