/**
 * RanksUp'in yasal satici bilgileri — tek kaynak.
 *
 * Dayanak: Osmangazi Vergi Dairesi vergi levhasi ve ise baslama bildirimi (gercek usul, ise baslama
 * 01.04.2026, ana faaliyet 621000 bilgisayar programlama). Sahip karari 24.12.2026: LuviHost yalniz
 * marka, ayri sirket degil; satici ve veri sorumlusu sahis isletmesi. Adres ve telefon vergi
 * kaydindakiyle ayni yazilir (sahip onayi). Vergi kimlik numarasi gercek kiside TC kimlik numarasidir;
 * Elektronik Ticaret Hizmet Saglayicilar Yonetmeligi md. 5/1-a esnaf icin ad, VKN ve adresi zorunlu
 * tutar (MERSIS yok); sahip 24.12.2026'da "TC no yazilsin" dedi. KEP de zorunlu (md. 5/1-b): sahip
 * alacak, gelince `kep` alanina yazilir.
 *
 * Bu degerler mesafeli satis sozlesmesi, on bilgilendirme formu, satici bilgileri sayfasi, KVKK ve
 * gizlilik sayfalarinda kullanilir; degisirse hepsi birlikte degisir.
 */
export const SATICI = {
  /** Vergi kaydindaki ad (sahis isletmesinde yasal satici adi). */
  ad: 'Emirhan Burgazlı',
  marka: 'RanksUp',
  adres: 'Altıparmak Mah. 2. Anadolu Sk. Vataner Ap. No: 18 İç Kapı No: 3, Osmangazi / Bursa',
  vergiDairesi: 'Osmangazi Vergi Dairesi',
  vergiKimlikNo: '34258167062',
  /** KEP adresi: sahip alacak (24.12.2026). Bos kalirken sayfada satir cikmaz. */
  kep: '',
  telefon: '0553 721 70 71',
  telefonHref: 'tel:+905537217071',
  eposta: 'destek@luvihost.com',
  kvkkEposta: 'kvkk@luvihost.com',
  web: 'https://ranksup.ai',
} as const;
