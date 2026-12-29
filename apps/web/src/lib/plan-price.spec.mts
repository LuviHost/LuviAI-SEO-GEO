/**
 * Plan fiyati yazimi (24.12.2026: sabit TL, KDV dahil). Kart TL'yi yazar; Ingilizce "≈ $X" yalniz
 * bilgi notu ve kur bayat / yoksa hic gosterilmez.
 * Calistirma: cd apps/web && ../api/node_modules/.bin/vitest run --root . src/lib
 */
import { describe, expect, it } from 'vitest';
import { BASE_PLANS, PURCHASABLE_PLAN_IDS } from '../../../api/src/billing/plans';
import { approxUsd, approxUsdText, formatTry, formatTryText } from './plan-price';

describe('plan-price', () => {
  it('TL yazimi: TR binlik nokta, EN binlik virgul; panel bicim dili de kabul edilir', () => {
    expect(formatTry(4999)).toBe('₺4.999');
    expect(formatTry(179990, 'tr')).toBe('₺179.990');
    expect(formatTry(4999, 'en')).toBe('₺4,999');
    expect(formatTry(17999, 'en-GB')).toBe('₺17,999');
    expect(formatTry(17999, 'tr-TR')).toBe('₺17.999');
    expect(formatTryText(9999)).toBe('9.999 TL');
  });

  it('≈ $ notu: gunun kuruyla yuvarlanir; kur bayat, eksik ya da gecersizse null', () => {
    expect(approxUsd(4999, { rate: 51.51, stale: false })).toBe(97);
    expect(approxUsdText(17999, { rate: 51.51, stale: false })).toBe('≈ $349');
    expect(approxUsd(4999, { rate: 51.51, stale: true })).toBeNull();
    expect(approxUsd(4999, null)).toBeNull();
    expect(approxUsd(4999, { rate: 0 })).toBeNull();
    expect(approxUsd(0, { rate: 51.51 })).toBeNull();
    expect(approxUsdText(4999, undefined)).toBeNull();
  });

  it('satistaki planlarin fiyati sabit TL ve yillik = 10 aylik ucret (api plans.ts)', () => {
    for (const id of PURCHASABLE_PLAN_IDS) {
      const p = BASE_PLANS.find((x) => x.id === id)!;
      expect(p.monthly_try, id).toBeGreaterThan(0);
      expect(p.annual_try, id).toBe(p.monthly_try * 10);
      expect(Object.keys(p).some((k) => /usd/i.test(k)), `${id}: USD fiyat alani geri geldi`).toBe(false);
    }
  });
});
