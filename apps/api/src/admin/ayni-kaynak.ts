/**
 * Ucretsiz testte AYNI KAYNAK (ayni IP ozeti) gruplamasi — saf kurallar (30.11.2026).
 *
 * Sahip: "Aynı IP'den gelen kişilerin hangi siteleri taratmış görebilelim; ajans ise ona göre dönüş
 * yaparız." Gizlilik politikasi 8. bolum ve KVKK aydinlatma metni ayni gun guncellendi: IP ozeti
 * eskiden YALNIZ kotuye kullanim ve test hakki icindi. Yeni amac yalniz YURURLUK ANINDAN SONRAKI
 * testlere uygulanir — onceki denemeler eski metinle toplandigi icin gruplanmaz.
 *
 * Yoneticiye IP ozetinin KENDISI verilmez: yalniz ayni kaynaktan test edilen diger alan adlari.
 */

/** Gizlilik metninin yeni amacla yayina girdigi an (30 Kasim 2026 03:00, Istanbul). Oncesi gruplanmaz. */
export const AYNI_KAYNAK_BASLANGIC = new Date('2026-11-30T00:00:00Z');

/** Bu kadar ve fazla farkli site test eden kaynak panelde "ajans olabilir" diye isaretlenir */
export const AJANS_ESIGI = 3;

export interface KaynakDenemesi {
  id: string;
  domain: string;
  ip: string | null;
  createdAt: Date;
}

const anahtar = (d: string) => d.trim().toLowerCase().replace(/^www\./, '');

/**
 * Her deneme icin ayni kaynaktan test edilen DIGER alan adlari (kendi alan adi haric, tekrar yok,
 * ilk gorulme sirasiyla). Yururluk oncesi ya da IP ozeti olmayan deneme bos liste alir.
 */
export function ayniKaynakSiteleri(denemeler: readonly KaynakDenemesi[], baslangic: Date = AYNI_KAYNAK_BASLANGIC): Map<string, string[]> {
  const uygun = (d: KaynakDenemesi) => !!d.ip && d.createdAt.getTime() >= baslangic.getTime();
  const kaynakSiteleri = new Map<string, string[]>();
  for (const d of [...denemeler].filter(uygun).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const liste = kaynakSiteleri.get(d.ip!) ?? [];
    if (!liste.some((x) => anahtar(x) === anahtar(d.domain))) liste.push(d.domain);
    kaynakSiteleri.set(d.ip!, liste);
  }
  const sonuc = new Map<string, string[]>();
  for (const d of denemeler) {
    sonuc.set(d.id, uygun(d) ? (kaynakSiteleri.get(d.ip!) ?? []).filter((x) => anahtar(x) !== anahtar(d.domain)) : []);
  }
  return sonuc;
}
