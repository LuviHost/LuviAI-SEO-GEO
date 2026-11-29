import { describe, it, expect } from 'vitest';
import { isComparisonQuery, summarizeComparisonRows, normalizeQueryText, gscTagFor } from './comparison-queries.js';

const row = (query: string, impressions: number, clicks = 0, position = 10) =>
  ({ keys: [query], impressions, clicks, position });

describe('isComparisonQuery', () => {
  it('gercek veride sinanan kiyas sorgulari', () => {
    for (const q of [
      'en uygun pos komisyon oranları 2026',
      'en iyi ticari kredi kartı',
      'kredi karşılaştırma',
      'kredi limitlerini karşılaştırmak istiyorum',
      'en avantajlı pos cihazı hangisi',
      'iyzico alternatifleri',
      'papara vs ininal',
      'kredi karsilastirma',
    ]) expect(isComparisonQuery(q), q).toBe(true);
  });

  it('"farkı" kiyas sayilmaz (vade farkı yanlis pozitifi)', () => {
    expect(isComparisonQuery('vade farkı hesaplama')).toBe(false);
    expect(isComparisonQuery('dekar dönüm farkı')).toBe(false);
  });

  it('site: operatorlu sorgu listeye girmez', () => {
    expect(isComparisonQuery('site:gib.gov.tr en uygun kripto vergisi')).toBe(false);
  });

  it('vs kelime olarak aranir: "vsk" ya da "tvs" eslesmez', () => {
    expect(isComparisonQuery('vsk beyannamesi')).toBe(false);
    expect(isComparisonQuery('tvs motor')).toBe(false);
  });

  it('buyuk harfli girdi de tanınır', () => {
    expect(isComparisonQuery('En Uygun POS')).toBe(true);
    expect(isComparisonQuery('EN İYİ KART')).toBe(true);
  });
});

describe('summarizeComparisonRows', () => {
  it('gosterime gore siralar, tiklamasizlari tutar, toplamlar kesilmeden once', () => {
    const s = summarizeComparisonRows([
      row('en uygun pos komisyon oranları', 738, 1, 17.84),
      row('en uygun pos komisyon oranları 2026', 879, 0, 14.7),
      row('vade farkı hesaplama', 5000, 40),
      row('kredi karşılaştırma', 234, 0, 16.6),
    ], { texts: [] }, 2);
    expect(s.queries.map((q) => q.query)).toEqual(['en uygun pos komisyon oranları 2026', 'en uygun pos komisyon oranları']);
    expect(s.queries[1].position).toBe(17.8);
    expect(s.totals).toEqual({ queries: 3, clicks: 1, impressions: 1851 });
  });

  it('GEO Lab\'de ayni metin varsa takipte isaretlenir (noktalama/buyuk harf farki onemsiz)', () => {
    const s = summarizeComparisonRows([row('kredi limitlerini karşılaştırmak istiyorum', 171)], { texts: ['Kredi limitlerini karşılaştırmak istiyorum?'] });
    expect(s.queries[0].tracked).toBe(true);
  });

  it('soru cumlesine cevrilse de satirin etiketiyle eklenen soru takipte sayilir', () => {
    const q = 'en uygun pos komisyon oranları 2026';
    const s = summarizeComparisonRows([row(q, 879)], { texts: ["KOBİ'ler için en uygun POS komisyonu hangi bankada?"], tags: [gscTagFor(q)] });
    expect(s.queries[0].tracked).toBe(true);
    expect(s.queries[0].tag).toBe(gscTagFor(q));
  });

  it('etiket 40 karakteri gecmez (audit.dto siniri)', () => {
    const t = gscTagFor('kobi ödeme çözümleri için en iyi kartlar hangisi daha avantajlı 2026');
    expect(t.startsWith('gsc:')).toBe(true);
    expect(t.length).toBeLessThanOrEqual(40);
  });

  it('bozuk satir atlanir, gosterimsiz satirin sirasi null', () => {
    const s = summarizeComparisonRows([{ keys: null }, { keys: ['en iyi kart'], impressions: 0, position: 3 }], { texts: [] });
    expect(s.queries).toHaveLength(1);
    expect(s.queries[0].position).toBeNull();
  });

  it('normalize prompt-lab ile ayni bicim', () => {
    expect(normalizeQueryText('  En uygun — POS?  ')).toBe('en uygun pos');
  });
});
