/**
 * Plan fiyati yazimi — TEK YER.
 *
 * 24.12.2026 (sahip karari; 32 sayili Karar md. 4/g + HMB SSS soru 10): plan fiyatlari SABIT TL,
 * KDV dahil. /billing/plans yanitindaki `monthly` / `annual` TL'dir (api billing/plans.ts
 * monthly_try / annual_try); kurla carpilmaz, herkes TL oder. Eskiden `monthly` USD idi ve kartlar
 * "$349 ≈ ₺13.960" yaziyordu.
 *
 * Ingilizce arayuzde istege bagli "≈ $X" YALNIZ BILGI notudur (gunun kuruyla yuvarlanir): tahsilat,
 * fatura ve sozlesme TL'dir. Kur bayatsa ya da yoksa not hic gosterilmez (approxUsd null).
 */

/** 'tr' | 'en' ya da panelin bicim dili (lib/ceviri/durum bicimDili: 'tr-TR' | 'en-GB') */
export type PriceLocale = 'tr' | 'en' | 'tr-TR' | 'en-GB' | 'en-US';

/** "₺4.999" (TR) / "₺4,999" (EN). Kart ve buyuk fiyat yazimi. */
export function formatTry(amount: number, locale: PriceLocale = 'tr'): string {
  const n = Math.round(Number(amount) || 0);
  return `₺${n.toLocaleString(locale.startsWith('en') ? 'en-US' : 'tr-TR')}`;
}

/** "4.999 TL" — duz metin icindeki yazim (meta aciklama, SSS, rehber cumlesi gibi) */
export function formatTryText(amount: number): string {
  return `${Math.round(Number(amount) || 0).toLocaleString('tr-TR')} TL`;
}

/** /billing/plans yanitindaki fx alani (yalniz bilgi notu icin) */
export type PlanFx = { rate?: number; stale?: boolean } | null | undefined;

/**
 * TL tutarinin bilgi amacli yaklasik USD karsiligi (tam sayiya yuvarlanir). Kur yoksa, gecersizse
 * ya da bayatsa null — yanlis bir dolar sayisi gostermektense hic gosterilmez.
 */
export function approxUsd(amountTry: number, fx: PlanFx): number | null {
  const rate = Number(fx?.rate);
  if (!fx || fx.stale || !Number.isFinite(rate) || rate <= 0) return null;
  const n = Number(amountTry);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n / rate);
}

/** "≈ $97" — approxUsd null ise null */
export function approxUsdText(amountTry: number, fx: PlanFx): string | null {
  const usd = approxUsd(amountTry, fx);
  return usd === null ? null : `≈ $${usd.toLocaleString('en-US')}`;
}
