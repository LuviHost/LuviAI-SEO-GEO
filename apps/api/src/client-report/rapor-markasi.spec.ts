import { describe, expect, it } from 'vitest';
import { guvenliLogoAdresi, guvenliRenk, raporMarkasi, type MarkaKaynagi } from './rapor-markasi.js';

const ajans = (o: Partial<MarkaKaynagi> = {}): MarkaKaynagi => ({
  role: 'AGENCY_OWNER',
  whitelabelEnabled: true,
  whitelabelBrandName: 'Örnek Ajans',
  whitelabelLogoUrl: 'https://ornekajans.com.tr/logo.png',
  whitelabelPrimaryColor: '#1A2B3C',
  ...o,
});
const kullanici = (o: Partial<MarkaKaynagi> = {}): MarkaKaynagi =>
  ajans({ role: 'USER', whitelabelEnabled: false, whitelabelBrandName: null, whitelabelLogoUrl: null, whitelabelPrimaryColor: null, ...o });

describe('raporMarkasi', () => {
  it('site sahibi ajanssa ve beyaz etiket aciksa kendi markasi', () => {
    expect(raporMarkasi(ajans(), null)).toEqual({ ad: 'Örnek Ajans', logoUrl: 'https://ornekajans.com.tr/logo.png', renk: '#1a2b3c' });
  });

  it('sahip normal kullaniciysa bagli oldugu ajansin markasi', () => {
    expect(raporMarkasi(kullanici(), ajans({ whitelabelBrandName: 'Ajans B' }))?.ad).toBe('Ajans B');
  });

  it('beyaz etiket kapaliysa, rol ajans degilse ya da ad bossa marka yok (RanksUp)', () => {
    expect(raporMarkasi(ajans({ whitelabelEnabled: false }), null)).toBeNull();
    expect(raporMarkasi(ajans({ role: 'USER' }), null)).toBeNull();
    expect(raporMarkasi(ajans({ whitelabelBrandName: '   ' }), null)).toBeNull();
    expect(raporMarkasi(kullanici(), ajans({ whitelabelEnabled: false }))).toBeNull();
    expect(raporMarkasi(null, null)).toBeNull();
  });

  it('sahibin kendi markasi ajansinkinden once gelir', () => {
    expect(raporMarkasi(ajans({ whitelabelBrandName: 'Sahip' }), ajans({ whitelabelBrandName: 'Ust ajans' }))?.ad).toBe('Sahip');
  });

  it('marka adi 80 karakterle sinirlanir', () => {
    expect(raporMarkasi(ajans({ whitelabelBrandName: 'x'.repeat(120) }), null)?.ad).toHaveLength(80);
  });

  it('gecersiz logo ve renk atilir, marka adi kalir', () => {
    const m = raporMarkasi(ajans({ whitelabelLogoUrl: 'http://ajans.com/logo.png', whitelabelPrimaryColor: 'red' }), null);
    expect(m).toEqual({ ad: 'Örnek Ajans', logoUrl: null, renk: null });
  });
});

describe('guvenliLogoAdresi / guvenliRenk', () => {
  it('yalniz https, kimlik bilgisi tasimayan adres', () => {
    expect(guvenliLogoAdresi('https://cdn.ajans.com/a.svg')).toBe('https://cdn.ajans.com/a.svg');
    expect(guvenliLogoAdresi('http://cdn.ajans.com/a.svg')).toBeNull();
    expect(guvenliLogoAdresi('https://kul:parola@cdn.ajans.com/a.svg')).toBeNull();
    expect(guvenliLogoAdresi('javascript:alert(1)')).toBeNull();
    expect(guvenliLogoAdresi('/logo.png')).toBeNull();
    expect(guvenliLogoAdresi(null)).toBeNull();
  });

  it('renk yalniz #rrggbb', () => {
    expect(guvenliRenk('#ABCDEF')).toBe('#abcdef');
    expect(guvenliRenk('#abc')).toBeNull();
    expect(guvenliRenk('url(x)')).toBeNull();
  });
});
