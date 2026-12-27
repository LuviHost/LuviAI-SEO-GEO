import { describe, it, expect } from 'vitest';
import { withPublicExcerpt } from './public-excerpt.js';
import { PROBE_EXCERPT_CHARS } from './probe-retry.js';

/** Cevap metnini olcum servisiyle ayni yerden keser (ai-citation buildProbe) */
const kes = (cevap: string) => cevap.slice(0, PROBE_EXCERPT_CHARS);

describe('withPublicExcerpt — ucretsiz testte tek alinti bicimi', () => {
  it('Markdown isaretleri atilir; liste ve kalin yazi duz metin olur', () => {
    const r = withPublicExcerpt({ excerpt: 'Öne çıkan şirketler şunlar:\n\n- **HepsiJET (hepsijet.com):** Hızlı teslimatta\n- **Örnek Kargo**' });
    expect(r).toEqual({ excerpt: 'Öne çıkan şirketler şunlar: HepsiJET (hepsijet.com): Hızlı teslimatta Örnek Kargo', excerptTruncated: false });
  });

  it('kesik yerde kapanmamis isaret kalmaz', () => {
    expect(withPublicExcerpt({ excerpt: 'Akaryakıt ödemelerinde kullanılan POS cihazı **pompa yazar kasanın ü' }).excerpt)
      .toBe('Akaryakıt ödemelerinde kullanılan POS cihazı pompa yazar kasanın ü');
    expect(withPublicExcerpt({ excerpt: 'Kaynak: ([kobipratik.com](https://kobipratik.com/?utm_sour' }).excerpt).toBe('Kaynak: (kobipratik.com');
    expect(withPublicExcerpt({ excerpt: 'Kaynak: [kobiprat' }).excerpt).toBe('Kaynak: kobiprat');
  });

  it('"kısaltıldı" karari HAM uzunluktan: temizlenen metin 210 karakterin altina inse de kesik cevap kesiktir', () => {
    const ham = kes('**Marka** '.repeat(60));
    expect(ham).toHaveLength(PROBE_EXCERPT_CHARS);
    const r = withPublicExcerpt({ excerpt: ham });
    expect(r.excerpt!.length).toBeLessThan(210);
    expect(r.excerptTruncated).toBe(true);
    // Sinirin altinda biten cevap butundur
    expect(withPublicExcerpt({ excerpt: 'a'.repeat(PROBE_EXCERPT_CHARS - 1) }).excerptTruncated).toBe(false);
  });

  it('HATA ve YOK satirlari cevap degildir: isaret temizligi ve etiket yok, ham saglayici metni koda iner', () => {
    expect(withPublicExcerpt({ excerpt: 'HATA: bos cevap (finishReason=MAX_TOKENS)' })).toEqual({ excerpt: 'HATA: bos cevap (finishReason=MAX_TOKENS)' });
    expect(withPublicExcerpt({ excerpt: 'YOK: Google bu aramada AI Bakışı göstermedi.' })).toEqual({ excerpt: 'YOK: Google bu aramada AI Bakışı göstermedi.' });
    expect(withPublicExcerpt({ excerpt: 'HATA: HTTP 429: {"org":"org-GIZLI"}' })).toEqual({ excerpt: 'HATA: rate_limited' });
    // Bozuk kayit: damgali HATA satiri da suzgecten kacamaz
    expect(withPublicExcerpt({ excerpt: 'HATA: HTTP 429: {"org":"org-GIZLI"}', excerptTruncated: false }).excerpt).toBe('HATA: rate_limited');
  });

  it('temizlenmis kayit ikinci kez temizlenmez; alintisi olmayan satir aynen doner', () => {
    const bir = withPublicExcerpt({ excerpt: '- 3) **madde** ile baslayan cevap' });
    expect(bir.excerpt).toBe('3) madde ile baslayan cevap');
    expect(withPublicExcerpt(bir)).toEqual(bir);
    const bos: { excerpt?: string } = {};
    expect(withPublicExcerpt(bos)).toBe(bos);
    // Yalniz isaret: bosa inmez, yoksa satir "hic calismadi" sayilip silinirdi
    expect(withPublicExcerpt({ excerpt: '**' }).excerpt).toBe('**');
  });
});
