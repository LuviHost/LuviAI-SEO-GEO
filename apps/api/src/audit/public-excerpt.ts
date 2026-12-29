import { isErrorProbe } from './citation-score.js';
import { PROBE_EXCERPT_CHARS, sanitizeProbeExcerpt } from './probe-retry.js';
import { plainExcerpt } from './prompt-latest-run.js';

/**
 * Ucretsiz testte AI cevabindan alinti — ekrana, e-postaya ve uygulamaya giden TEK bicim.
 *
 * NEDEN (26.12.2026): alinti cevabin ilk 220 HAM karakteri. Asistanlar Markdown yazdigi icin sonuc
 * ekraninda "**KobiPratik**, ..." gorunuyordu. Panel ayni metni zaten temizliyordu (plainExcerpt).
 *
 *  - 'HATA:' / 'YOK:' satiri cevap degildir: yalniz guvenli bicime cevrilir (sanitizeProbeExcerpt).
 *  - Temizlik metni kisaltir. "(kısaltıldı)" etiketi bu yuzden temiz metnin uzunlugundan degil, HAM
 *    alintinin sinira dayanip dayanmadigindan gelir → excerptTruncated.
 *  - excerptTruncated yazilmis satir zaten temizdir; ikinci kez temizlenmez (kayit okunurken).
 */
export function withPublicExcerpt<T extends { excerpt?: string | null; excerptTruncated?: boolean }>(
  row: T,
): T & { excerptTruncated?: boolean } {
  if (typeof row.excerpt !== 'string') return row;
  const safe = sanitizeProbeExcerpt(row.excerpt) ?? '';
  if (isErrorProbe({ excerpt: safe }) || typeof row.excerptTruncated === 'boolean') return { ...row, excerpt: safe };
  return {
    ...row,
    // Yalniz isaretten ibaret metin bosa inerse ham hali kalir: bos alinti "hic calismadi" sayilir (legacyNeverRan)
    excerpt: plainExcerpt(safe) || safe,
    excerptTruncated: safe.length >= PROBE_EXCERPT_CHARS,
  };
}
