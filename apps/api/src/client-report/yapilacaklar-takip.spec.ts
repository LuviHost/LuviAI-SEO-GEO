import { describe, it, expect, vi } from 'vitest';
import {
  YapilacaklarTakipService, bildirimBasligi, durumuGuncelle, durumuOku, kvAnahtari, takipEdilenIsler,
} from './yapilacaklar-takip.js';
import type { RaporAksiyon } from './client-report.types.js';

/**
 * 01.12.2026, sahip: "yeni cikan maddeler olursa menude (1) seklinde gosterelim
 * ki gorunsun, ayrica bildirim kisminda da olsun."
 */
const is = (baslik: string, kaynak: 'tarama' | 'plan' = 'tarama'): RaporAksiyon =>
  ({ baslik, aciklama: null, etki: 'orta', efor: 'kolay', kaynak, durum: 'todo' });

describe('durumuGuncelle — yeni cikan isler', () => {
  it('ilk tarama TABANDIR: mevcut isler yeni sayilmaz, bildirim yok', () => {
    const r = durumuGuncelle(null, ['A', 'B']);
    expect(r).toEqual({ durum: { bilinen: ['A', 'B'], yeni: [] }, eklenen: [] });
  });

  it('onceki taramada olmayan is yeni; cozulen is listeden duser', () => {
    const r = durumuGuncelle({ bilinen: ['A', 'B'], yeni: [] }, ['B', 'C']);
    expect(r.eklenen).toEqual(['C']);
    expect(r.durum).toEqual({ bilinen: ['B', 'C'], yeni: ['C'] });
  });

  it('gorulmemis yeni is sonraki taramada da sayilir; cozulduyse duser; tekrar bildirilmez', () => {
    const ilk = durumuGuncelle({ bilinen: ['A'], yeni: [] }, ['A', 'C', 'D']).durum;
    const ikinci = durumuGuncelle(ilk, ['A', 'C']);
    expect(ikinci.eklenen).toEqual([]);
    expect(ikinci.durum.yeni).toEqual(['C']);
  });
});

describe('yardimcilar', () => {
  it('yalniz taramadan turetilen isler takip edilir (plan maddesi elle yazilir)', () => {
    expect(takipEdilenIsler([is('A'), is('El yazisi', 'plan'), is(' A ')])).toEqual(['A']);
  });

  it('bozuk ya da eski bicimli kayit null (yeniden taban yazilir)', () => {
    expect(durumuOku(null)).toBeNull();
    expect(durumuOku('{bozuk')).toBeNull();
    expect(durumuOku('{"bilinen":["A"]}')).toBeNull();
    expect(durumuOku('{"bilinen":["A",1],"yeni":[]}')).toEqual({ bilinen: ['A'], yeni: [] });
  });

  it('bildirim basligi', () => {
    expect(bildirimBasligi('KobiPratik', 2)).toBe('KobiPratik: 2 yeni yapılacak iş');
  });
});

function kur(oncekiDeger: string | null, aksiyonlar: RaporAksiyon[]) {
  const rows = new Map<string, string>();
  if (oncekiDeger !== null) rows.set(kvAnahtari('s1'), oncekiDeger);
  const prisma = {
    site: { findUnique: vi.fn(async () => ({ userId: 'u1', name: 'kobipratik', brandDisplay: 'KobiPratik' })) },
    kvStore: {
      findUnique: vi.fn(async ({ where }: any) => (rows.has(where.key) ? { value: rows.get(where.key) } : null)),
      upsert: vi.fn(async ({ where, create, update }: any) => { rows.set(where.key, rows.has(where.key) ? update.value : create.value); }),
      update: vi.fn(async ({ where, data }: any) => { rows.set(where.key, data.value); }),
    },
  };
  const rapor = { build: vi.fn(async () => ({ aksiyonlar })) };
  const notifications = { create: vi.fn(async () => ({})) };
  const svc = new YapilacaklarTakipService(prisma as never, rapor as never, notifications as never);
  return { svc, rows, notifications, prisma };
}

describe('YapilacaklarTakipService', () => {
  it('yeni is varsa zile bildirim gider (Yapılacaklar gorunumune baglanti); menu sayaci sayar; goruldu sifirlar', async () => {
    const t = kur(JSON.stringify({ bilinen: ['A'], yeni: [] }), [is('A'), is('B')]);
    expect(await t.svc.taramaSonrasi('s1')).toEqual({ eklenen: ['B'] });
    expect(t.notifications.create).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'u1', type: 'SYSTEM', title: 'KobiPratik: 1 yeni yapılacak iş', body: '• B',
      link: '/sites/s1/report/musteri?gorunum=yapilacaklar', channels: ['inapp'],
    }));
    expect(await t.svc.yeniler('s1')).toEqual({ sayi: 1, basliklar: ['B'] });
    await t.svc.goruldu('s1');
    expect(await t.svc.yeniler('s1')).toEqual({ sayi: 0, basliklar: [] });
    // Bilinen liste korunur: ayni is bir sonraki taramada yeniden "yeni" sayilmaz
    await t.svc.taramaSonrasi('s1');
    expect(t.notifications.create).toHaveBeenCalledTimes(1);
  });

  it('ilk taramada bildirim yok (taban)', async () => {
    const t = kur(null, [is('A'), is('B')]);
    await t.svc.taramaSonrasi('s1');
    expect(t.notifications.create).not.toHaveBeenCalled();
    expect(await t.svc.yeniler('s1')).toEqual({ sayi: 0, basliklar: [] });
  });

  it('rapor derlenemezse hata firlatmaz (tarama sonucu etkilenmez)', async () => {
    const t = kur(null, []);
    (t.svc as any).rapor.build = vi.fn(async () => { throw new Error('db'); });
    const warn = vi.spyOn((t.svc as any).log, 'warn').mockImplementation(() => {});
    await expect(t.svc.taramaSonrasi('s1')).resolves.toBeNull();
    warn.mockRestore();
  });
});
