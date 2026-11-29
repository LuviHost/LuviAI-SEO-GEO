import { describe, it, expect } from 'vitest';
import { INTERNAL_TRAFFIC_COOKIE, hasInternalTrafficCookie, internalTrafficCookie, isInternalRole } from './internal-traffic';

describe('dahili trafik isareti', () => {
  it('yalniz yonetici', () => {
    expect(isInternalRole('ADMIN')).toBe(true);
    expect(isInternalRole('USER')).toBe(false);
    expect(isInternalRole('AGENCY_OWNER')).toBe(false);
    expect(isInternalRole(undefined)).toBe(false);
  });

  it('cerez atamasi: ad, 1 yil, Lax; https ise Secure', () => {
    expect(internalTrafficCookie(true)).toBe(`${INTERNAL_TRAFFIC_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure`);
    expect(internalTrafficCookie(false)).not.toContain('Secure');
  });

  it('var olan cerezi tanir, benzer adi tanimaz', () => {
    expect(hasInternalTrafficCookie('_ga=GA1.1; ru_internal=1; x=2')).toBe(true);
    expect(hasInternalTrafficCookie('ru_internal=0')).toBe(false);
    expect(hasInternalTrafficCookie('xru_internal=1')).toBe(false);
  });
});
