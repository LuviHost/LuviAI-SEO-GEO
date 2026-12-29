/**
 * Yonetici "Siteler" listesi icin Search Console ve Google Analytics baglanti durumu
 * (04.12.2026). Sahip "kimler GA / GSC baglamis gorelim" dedi.
 *
 * Durumlar:
 *  - 'yok'       : baglanmamis (ya da baglanti kesilmis; disconnect tarihi siler).
 *  - 'bagli'     : yenileme anahtari var ve bir mulk secili.
 *  - 'mulk_yok'  : Google izni verilmis ama mulk secilmemis. Baglanan Google hesabinin
 *                  bu siteye Search Console / Analytics erisimi yoksa boyle kalir; panelde
 *                  "bagli" gorunur ama veri gelmez — yoneticinin gormesi gereken durum budur.
 *
 * Anahtarin hala gecerli olup olmadigi burada BILINMEZ (veritabaninda tutulmuyor); tarih
 * yalniz baglanma anidir.
 *
 * Yanit tarayiciya gider: sifreli anahtarlarin kendisi asla dondurulmez, yalniz var/yok.
 */

export type GoogleBaglantiDurumu = 'yok' | 'bagli' | 'mulk_yok';

export interface GoogleBaglanti {
  durum: GoogleBaglantiDurumu;
  /** GSC: "sc-domain:ornek.com" / "https://ornek.com/"; GA: sayisal mulk kimligi. */
  mulk: string | null;
  /** Baglanma ani (ISO). */
  tarih: string | null;
}

export interface GoogleBaglantiSatiri {
  gscRefreshToken?: string | null;
  gscConnectedAt?: Date | string | null;
  gscPropertyUrl?: string | null;
  gaRefreshToken?: string | null;
  gaConnectedAt?: Date | string | null;
  gaPropertyId?: string | null;
}

function tekBaglanti(anahtar: unknown, tarih: Date | string | null | undefined, mulk: string | null | undefined): GoogleBaglanti {
  const temizMulk = typeof mulk === 'string' && mulk.trim() ? mulk.trim() : null;
  const iso = tarih ? new Date(tarih).toISOString() : null;
  if (!anahtar || !iso) return { durum: 'yok', mulk: null, tarih: null };
  return { durum: temizMulk ? 'bagli' : 'mulk_yok', mulk: temizMulk, tarih: iso };
}

export function googleBaglantilari(s: GoogleBaglantiSatiri): { gsc: GoogleBaglanti; ga: GoogleBaglanti } {
  return {
    gsc: tekBaglanti(s.gscRefreshToken, s.gscConnectedAt, s.gscPropertyUrl),
    ga: tekBaglanti(s.gaRefreshToken, s.gaConnectedAt, s.gaPropertyId),
  };
}
