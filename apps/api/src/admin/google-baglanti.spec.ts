import { describe, expect, it } from 'vitest';
import { googleBaglantilari } from './google-baglanti.js';

describe('googleBaglantilari', () => {
  const t = new Date('2026-12-04T13:26:00Z');

  it('baglanmamis site: ikisi de yok', () => {
    expect(googleBaglantilari({})).toEqual({
      gsc: { durum: 'yok', mulk: null, tarih: null },
      ga: { durum: 'yok', mulk: null, tarih: null },
    });
  });

  it('anahtar + mulk: bagli, tarih ISO', () => {
    const r = googleBaglantilari({
      gscRefreshToken: 'sifreli', gscConnectedAt: t, gscPropertyUrl: 'sc-domain:avasya.com.tr',
      gaRefreshToken: 'sifreli', gaConnectedAt: t.toISOString(), gaPropertyId: '123456789',
    });
    expect(r.gsc).toEqual({ durum: 'bagli', mulk: 'sc-domain:avasya.com.tr', tarih: '2026-12-04T13:26:00.000Z' });
    expect(r.ga).toEqual({ durum: 'bagli', mulk: '123456789', tarih: '2026-12-04T13:26:00.000Z' });
  });

  it('izin verilmis ama mulk secilmemis: mulk_yok (panelde veri gelmez)', () => {
    const r = googleBaglantilari({ gscRefreshToken: 'sifreli', gscConnectedAt: t, gscPropertyUrl: null, gaRefreshToken: 'x', gaConnectedAt: t, gaPropertyId: '  ' });
    expect(r.gsc.durum).toBe('mulk_yok');
    expect(r.ga.durum).toBe('mulk_yok');
  });

  it('tarih ya da anahtar eksikse bagli sayilmaz', () => {
    expect(googleBaglantilari({ gscConnectedAt: t, gscPropertyUrl: 'sc-domain:a.com' }).gsc.durum).toBe('yok');
    expect(googleBaglantilari({ gscRefreshToken: 'x', gscPropertyUrl: 'sc-domain:a.com' }).gsc.durum).toBe('yok');
  });

  it('anahtarin kendisi sonuca girmez', () => {
    const r = googleBaglantilari({ gscRefreshToken: 'GIZLI-ANAHTAR', gscConnectedAt: t, gscPropertyUrl: 'sc-domain:a.com' });
    expect(JSON.stringify(r)).not.toContain('GIZLI-ANAHTAR');
  });
});
