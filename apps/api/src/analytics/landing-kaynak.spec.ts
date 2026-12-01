import { describe, it, expect } from 'vitest';
import { KAYNAKSIZ, kaynakTablosu, type KaynakOlayi } from './landing-kaynak.js';

const o = (sessionId: string, type: string, x: Partial<KaynakOlayi> = {}): KaynakOlayi => ({ sessionId, type, path: null, meta: null, utm: null, ...x });

describe('kaynakTablosu', () => {
  it('kobipratik huni: sayfa → tarama → e-posta, tekil oturum sayilir', () => {
    const t = kaynakTablosu([
      o('a', 'pageview', { path: '/ucretsiz-analiz?alan=x.com&utm_source=kobipratik', utm: { source: 'kobipratik' } }),
      o('a', 'cta_click', { meta: { ctaId: 'analiz_tara', kaynak: 'kobipratik' }, utm: { source: 'kobipratik' } }),
      o('a', 'cta_click', { meta: { ctaId: 'analiz_tara', kaynak: 'kobipratik' }, utm: { source: 'kobipratik' } }),
      o('a', 'cta_click', { meta: { ctaId: 'analiz_talebi', kaynak: 'kobipratik' }, utm: { source: 'kobipratik' } }),
      o('b', 'pageview', { path: '/ucretsiz-analiz', utm: { source: 'kobipratik' } }),
      o('b', 'cta_click', { meta: { ctaId: 'analiz_tara' }, utm: { source: 'kobipratik' } }),
    ]);
    expect(t).toEqual([{ kaynak: 'kobipratik', oturum: 2, analizSayfasi: 2, taramaBaslatan: 2, epostaBirakan: 1, kayit: 0 }]);
  });

  it('utm yoksa formun meta.kaynak degeri kullanilir; kaynak oturumun tum olaylarina yayilir', () => {
    const t = kaynakTablosu([
      o('a', 'pageview', { path: '/ucretsiz-analiz' }),
      o('a', 'cta_click', { meta: { ctaId: 'analiz_tara', kaynak: 'KobiPratik' } }),
    ]);
    expect(t[0]).toMatchObject({ kaynak: 'kobipratik', oturum: 1, analizSayfasi: 1, taramaBaslatan: 1 });
  });

  it('kaynaksiz oturumlar en sonda tek satir', () => {
    const t = kaynakTablosu([
      o('d1', 'pageview', { path: '/' }),
      o('d2', 'signup_complete'),
      o('l', 'pageview', { path: '/', utm: { source: 'linkedin' } }),
    ]);
    expect(t.map((r) => r.kaynak)).toEqual(['linkedin', KAYNAKSIZ]);
    expect(t[1]).toMatchObject({ oturum: 2, kayit: 1, analizSayfasi: 0 });
  });
});
