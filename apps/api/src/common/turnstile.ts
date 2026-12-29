import { HttpException, HttpStatus, type Logger } from '@nestjs/common';

/**
 * Cloudflare Turnstile sunucu dogrulamasi — herkese acik formlar icin TEK yer
 * (ucretsiz AI testi, /ucretsiz-analiz, /seo-analizi).
 *
 * TURNSTILE_SECRET yoksa dogrulama kapali. SIRA: once web NEXT_PUBLIC_TURNSTILE_SITE_KEY ile
 * derlenip yayina alinir, SONRA sunucuya TURNSTILE_SECRET yazilir; tersi olursa formlar 403 doner.
 */

/** Dogrulama tutmadiginda istemciye giden metin (Cloudflare'in ziyaretciye onerdigi adimlar) */
export const TURNSTILE_FAILED_MESSAGE =
  "Güvenlik kontrolü tamamlanamadı. Tekrar deneyin; sürerse reklam engelleyici ve VPN'i kapatın ya da başka bir tarayıcıdan açın.";

/** Tarayici jeton alamazsa jeton yerine nedenini yollar (web turnstile-jeton.ts JETON_HATA_ONEKI) */
const HATA_ONEKI = 'hata:';

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const ZAMAN_ASIMI_MS = 10_000;

/** Bos / metin olmayan deger ve `hata:<neden>` token sayilmaz */
export function turnstileToken(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() && !v.startsWith(HATA_ONEKI) ? v : undefined;
}

/** Istemciden gelir: loga yalniz kisa ve sade bicimde girer */
function jetonsuzNeden(v: unknown): string {
  if (typeof v !== 'string' || !v.startsWith(HATA_ONEKI)) return 'bildirilmedi';
  return v.slice(HATA_ONEKI.length).replace(/[^a-z0-9-]/gi, '').slice(0, 32) || 'bildirilmedi';
}

/** @param ham istekteki `turnstileToken` alani, oldugu gibi: token yoksa nedeni loga yazilir */
export async function verifyTurnstile(ham: unknown, ip: string, secret: string, log: Logger): Promise<boolean> {
  const token = turnstileToken(ham);
  if (!token) {
    log.warn(`Turnstile jetonu yok: ${jetonsuzNeden(ham)}`);
    return false;
  }
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.append('remoteip', ip);
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(ZAMAN_ASIMI_MS),
    });
    const data = await res.json() as { success?: boolean; 'error-codes'?: string[] };
    // invalid-input-secret = anahtar yanlis, HERKES reddediliyor demektir; loglanmazsa fark edilmez
    if (!data.success) log.warn(`Turnstile reddetti: ${(data['error-codes'] ?? []).join(', ') || 'neden yok'}`);
    return !!data.success;
  } catch (err: any) {
    log.warn(`Turnstile verify fail: ${err?.message}`);
    return false;
  }
}

/** TURNSTILE_SECRET tanimliysa gecerli token ister, yoksa 403 */
export async function insanDogrulamasiIste(token: unknown, ip: string, log: Logger): Promise<void> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return;
  if (!(await verifyTurnstile(token, ip, secret, log))) {
    throw new HttpException(TURNSTILE_FAILED_MESSAGE, HttpStatus.FORBIDDEN);
  }
}
