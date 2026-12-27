import { describe, expect, it } from 'vitest';
import { excerptTruncated } from './probe-error-text';

describe('excerptTruncated — "(kısaltıldı)" etiketi', () => {
  it('API söylüyorsa ona uyar: temizlenmiş kısa metin de kesik olabilir, uzun metin bütün olabilir', () => {
    expect(excerptTruncated({ excerpt: 'kısa', excerptTruncated: true })).toBe(true);
    expect(excerptTruncated({ excerpt: 'a'.repeat(219), excerptTruncated: false })).toBe(false);
  });

  it('alan yoksa (eski API yanıtı) uzunluk kuralı', () => {
    expect(excerptTruncated({ excerpt: 'a'.repeat(210) })).toBe(true);
    expect(excerptTruncated({ excerpt: 'a'.repeat(209) })).toBe(false);
    expect(excerptTruncated({})).toBe(false);
  });
});
