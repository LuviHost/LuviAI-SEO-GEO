import { describe, expect, it } from 'vitest';
import { sektorBelirsiz } from './sektor-belirsiz.js';
import { pickReusableSnapshot } from './public-citation.service.js';

/**
 * Site okunamadi + sektor cikmadi (30.11.2026, Arçelik karnesi): jenerik sorulu olcum
 * yapilmaz, onbellekten tekrar gosterilmez, karneye girmez.
 */
describe('sektorBelirsiz', () => {
  it('"diğer" ve ozel etiket yoksa belirsiz; ozel etiket ya da bilinen sektor varsa degil', () => {
    expect(sektorBelirsiz('diğer', undefined)).toBe(true);
    expect(sektorBelirsiz('diğer', '  ')).toBe(true);
    expect(sektorBelirsiz(null, null)).toBe(true);
    expect(sektorBelirsiz('diğer', 'beyaz eşya üreticisi')).toBe(false);
    expect(sektorBelirsiz('e-ticaret', undefined)).toBe(false);
  });
});

describe('pickReusableSnapshot — sektoru cikmamis anonim kayit tekrar verilmez', () => {
  const sonuc = { access: { tier: 'anon' }, totalLlmCalls: 8 };
  const simdi = Date.now();
  it('kolondaki "diğer" (ozel etiketsiz) kayit atlanir, saglam kayit verilir', () => {
    const bozuk = { id: 'b', createdAt: new Date(simdi - 1000), niche: 'diğer', customNiche: null, result: sonuc };
    const saglam = { id: 's', createdAt: new Date(simdi - 5000), niche: 'diğer', customNiche: 'beyaz eşya', result: sonuc };
    expect(pickReusableSnapshot([bozuk], 'anon', simdi)).toBeUndefined();
    expect(pickReusableSnapshot([bozuk, saglam], 'anon', simdi)?.id).toBe('s');
  });
  it('kolon yoksa sonuc JSON\'undaki nis okunur', () => {
    const bozuk = { createdAt: new Date(simdi), result: { ...sonuc, niche: 'diğer' } };
    expect(pickReusableSnapshot([bozuk], 'anon', simdi)).toBeUndefined();
  });
});
