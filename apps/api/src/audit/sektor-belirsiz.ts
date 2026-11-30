/**
 * Sektor cikmadi mi ("diğer" ve ozel etiket yok). O zaman ucretsiz testin sorulari jenerik sablondan
 * gelir ("Türkiye'de diğer alanında öne çıkan firmalar") ve skor anlamsizdir (30.11.2026, Arçelik).
 * Saf ve bagimliliksiz: public-citation.service (olcum + onbellek) ve prospect/ucretsiz-test-karne (karne) kullanir.
 */
export function sektorBelirsiz(niche: unknown, customNiche: unknown): boolean {
  const n = typeof niche === 'string' ? niche.trim() : '';
  const c = typeof customNiche === 'string' ? customNiche.trim() : '';
  return (!n || n === 'diğer') && !c;
}
