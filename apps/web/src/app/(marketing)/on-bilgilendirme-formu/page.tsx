import { Bolum, IcBaglanti, SaticiTablosu, YasalSayfa } from '@/components/yasal-sayfa';
import {
  CaymaMaddesi,
  FiyatMaddesi,
  IfaMaddesi,
  IptalIadeMaddesi,
  OdemeMaddesi,
  SikayetMaddesi,
  SureVeYenilemeMaddesi,
} from '@/components/yasal-ortak-maddeler';

/**
 * On bilgilendirme formu (24.12.2026). Mesafeli Sozlesmeler Yonetmeligi md. 5'teki bilgiler:
 * temel nitelikler, satici kimligi ve iletisim, vergiler dahil toplam fiyat, teslimat masrafi,
 * odeme / ifa, cayma hakki (istisna md. 15/1-g), dijital icerigin islevselligi ve uyumu, sikayet yolu.
 * Ortak maddeler components/yasal-ortak-maddeler.tsx'te (sozlesmeyle birebir ayni kalsin diye).
 */
export default function OnBilgilendirmeFormuPage() {
  return (
    <YasalSayfa baslik="Ön Bilgilendirme Formu" yururluk="24 Aralık 2026">
      <p className="text-muted-foreground">
        Bu form, RanksUp abonelik planı satın almadan önce sizi bilgilendirmek için hazırlanmıştır. Ödeme sırasında
        bu formu ve <IcBaglanti href="/mesafeli-satis-sozlesmesi">Mesafeli Satış Sözleşmesi</IcBaglanti>’ni okuyup
        onaylamanız istenir.
      </p>

      <Bolum baslik="1. Satıcı">
        <SaticiTablosu />
      </Bolum>

      <Bolum baslik="2. Hizmetin temel nitelikleri">
        <p>
          RanksUp; internet sitelerinin arama motorlarındaki ve yapay zekâ asistanlarındaki (ChatGPT, Gemini, Claude,
          Perplexity gibi) görünürlüğünü ölçen, site denetimi yapan ve yapay zekâ ile içerik üreten, aylık ya da yıllık
          abonelikle sunulan bir yazılım hizmetidir. Her planın kapsamı (site sayısı, ölçülen soru sayısı, ölçüm
          sıklığı, makale hakkı ve diğer özellikler) <IcBaglanti href="/pricing">fiyatlandırma sayfasında</IcBaglanti>{' '}
          yazar; satın aldığınız planın adı, dönemi ve tutarı ödeme sayfasında ayrıca gösterilir.
        </p>
      </Bolum>

      <Bolum baslik="3. Fiyat">
        <FiyatMaddesi />
      </Bolum>

      <Bolum baslik="4. Ödeme">
        <OdemeMaddesi />
      </Bolum>

      <Bolum baslik="5. Hizmetin teslimi (hesaba tanımlanması)">
        <IfaMaddesi />
      </Bolum>

      <Bolum baslik="6. Süre ve yenileme">
        <SureVeYenilemeMaddesi />
      </Bolum>

      <Bolum baslik="7. Cayma hakkı">
        <CaymaMaddesi />
      </Bolum>

      <Bolum baslik="8. İptal ve iade">
        <IptalIadeMaddesi />
      </Bolum>

      <Bolum baslik="9. Kişisel veriler">
        <p>
          Ödeme ve hizmet için işlenen kişisel verileriniz <IcBaglanti href="/kvkk">KVKK Aydınlatma Metni</IcBaglanti>{' '}
          ve <IcBaglanti href="/privacy">Gizlilik Politikası</IcBaglanti>’nda açıklanmıştır.
        </p>
      </Bolum>

      <Bolum baslik="10. Şikâyet ve uyuşmazlık">
        <SikayetMaddesi />
      </Bolum>
    </YasalSayfa>
  );
}
