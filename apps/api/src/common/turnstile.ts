import { randomUUID } from 'node:crypto';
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
/**
 * Her denemenin siniri. NEDEN birden cok (29.12.2026): sunucudan cikan yeni baglantilar ara sira 10 sn
 * takiliyor, hemen sonraki geciyor; tek denemede gecerli jetonlu ziyaretci 403 aliyordu. Ayni
 * `idempotency_key` ile yeniden sormak guvenli, jeton iki kez harcanmis sayilmaz
 * (developers.cloudflare.com/turnstile/get-started/server-side-validation).
 */
const DENEME_SINIRLARI_MS = [5_000, 5_000, 10_000];
const DENEME_ARASI_MS = 300;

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
  const form = new URLSearchParams({ secret, response: token, idempotency_key: randomUUID() });
  if (ip) form.append('remoteip', ip);
  let hata = '';
  for (const [i, sinir] of DENEME_SINIRLARI_MS.entries()) {
    if (i) await new Promise((r) => setTimeout(r, DENEME_ARASI_MS));
    try {
      const res = await fetch(SITEVERIFY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(sinir),
      });
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { success?: boolean; 'error-codes'?: string[] };
      const kodlar = data['error-codes'] ?? [];
      if (data.success) {
        if (i) log.warn(`Turnstile ${i + 1}. denemede dogruladi (once: ${hata})`);
        return true;
      }
      // Cloudflare'in kendi hatasi: "Retry the request"
      if (kodlar.includes('internal-error')) throw new Error('internal-error');
      // invalid-input-secret = anahtar yanlis, HERKES reddediliyor demektir; loglanmazsa fark edilmez
      log.warn(`Turnstile reddetti: ${kodlar.join(', ') || 'neden yok'}`);
      return false;
    } catch (err: any) {
      hata = String(err?.message);
    }
  }
  log.warn(`Turnstile'a ulasilamadi, ${DENEME_SINIRLARI_MS.length} deneme: ${hata}`);
  return false;
}

/** TURNSTILE_SECRET tanimliysa gecerli token ister, yoksa 403 */
export async function insanDogrulamasiIste(token: unknown, ip: string, log: Logger): Promise<void> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return;
  if (!(await verifyTurnstile(token, ip, secret, log))) {
    throw new HttpException(TURNSTILE_FAILED_MESSAGE, HttpStatus.FORBIDDEN);
  }
}
