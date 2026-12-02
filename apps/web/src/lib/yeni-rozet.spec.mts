import { describe, it, expect } from 'vitest';
import { yeniMi } from './yeni-rozet';

describe('yeniMi — sureli "Yeni" rozeti', () => {
  it('bitis gunu dahil gorunur (Istanbul saati), ertesi gun kalkar', () => {
    expect(yeniMi('2026-12-16', new Date('2026-12-02T10:00:00+03:00'))).toBe(true);
    expect(yeniMi('2026-12-16', new Date('2026-12-16T23:59:00+03:00'))).toBe(true);
    expect(yeniMi('2026-12-16', new Date('2026-12-17T00:00:01+03:00'))).toBe(false);
  });
  it('bozuk tarih rozet gostermez', () => {
    expect(yeniMi('yarin')).toBe(false);
  });
});
