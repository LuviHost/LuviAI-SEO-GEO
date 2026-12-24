/**
 * Invoice.description yazim siniri.
 *
 * Sutun VARCHAR(191): semada `description String?` (MySQL'de Prisma'nin String
 * varsayilani VARCHAR(191)), init migration'da `description VARCHAR(191) NULL`.
 *
 * NEDEN VAR: markInvoiceFailed basarisizlik nedenini aciklamanin sonuna ekleyip
 * 500 karaktere kirpiyordu. Uzun bir PayTR hata metni sutunu asinca MySQL
 * (strict mod) yazimi reddediyor, Prisma P2000 atiyor, PayTR bildirimi 500
 * donuyordu. PayTR "OK" almadikca ayni bildirimi yeniden gonderir; fatura
 * PENDING'de kaliyor, her tekrar ayni hataya carpiyordu.
 *
 * Sinir KARAKTER (kod noktasi) sayisidir: utf8mb4'te VARCHAR(n) n karakter
 * tutar. String.slice UTF-16 birimi sayar ve emoji gibi iki birimlik bir
 * karakteri ortadan bolebilir; Array.from kod noktasi uzerinden keser.
 */
export const INVOICE_DESCRIPTION_MAX = 191;

/** Invoice.description'a yazilacak her metin buradan gecer. */
export function capInvoiceDescription(text: string): string {
  const chars = Array.from(text);
  return chars.length <= INVOICE_DESCRIPTION_MAX ? text : chars.slice(0, INVOICE_DESCRIPTION_MAX).join('');
}

/**
 * Basarisiz odeme aciklamasi. Asil aciklama BASTA kalir: odeme donemi oradan
 * okunur (subscription-period.ts cycleFromDescription "— annual"); kirpma
 * gerekirse saglayici mesajinin sonundan kirpilir.
 */
export function failedInvoiceDescription(base: string | null | undefined, code?: string, msg?: string): string {
  return capInvoiceDescription(`${base ?? ''} — ${code ?? '?'}: ${msg ?? ''}`);
}

/** TL tutari Turkce yazimla: 4999 → "4.999", 1234.5 → "1.234,50" */
export function formatTry(amount: number): string {
  const kurusVar = Math.round(amount * 100) % 100 !== 0;
  return amount.toLocaleString('tr-TR', { minimumFractionDigits: kurusVar ? 2 : 0, maximumFractionDigits: 2 });
}

/**
 * Plan faturasinin aciklamasi: "RanksUp Profesyonel — monthly (17.999 TL)".
 *
 * Donem kelimesi (monthly | annual) " — " ardindan GELMEK ZORUNDA: donem sonu buradan okunur
 * (subscription-period.ts cycleFromDescription). 24.12.2026'ya kadar parantezde USD ve kur
 * ("$349 @ 40") yaziyordu; bedel artik sabit TL oldugu icin yalniz TL tutari yazilir.
 */
export function invoiceDescription(
  planName: string,
  cycle: 'monthly' | 'annual',
  amountTry: number,
  opts: { renewal?: boolean } = {},
): string {
  return `RanksUp ${planName} — ${cycle}${opts.renewal ? ' yenileme' : ''} (${formatTry(amountTry)} TL)`;
}
