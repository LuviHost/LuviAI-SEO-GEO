import { Bolum, Eposta, IcBaglanti, SaticiTablosu, YasalSayfa } from '@/components/yasal-sayfa';
import { SATICI } from '@/lib/satici';

/**
 * Iletisim ve satici bilgileri (24.12.2026). Elektronik Ticaret Hizmet Saglayicilar Yonetmeligi
 * (RG 29.12.2022) md. 5/1: ana sayfadan dogrudan ulasilan "iletisim" basligi altinda kimlik, adres,
 * KEP, e-posta, telefon ve meslek odasi. Deger kaynagi lib/satici.ts.
 */
export default function IletisimPage() {
  return (
    <YasalSayfa baslik="İletişim" yururluk="24 Aralık 2026">
      <Bolum baslik="Satıcı">
        <p>
          ranksup.ai adresindeki RanksUp hizmetinin satıcısı ve hizmet sağlayıcısı {SATICI.ad} şahıs işletmesidir.
          RanksUp, bu işletmenin markasıdır.
        </p>
        <SaticiTablosu />
      </Bolum>

      <Bolum baslik="Faaliyet">
        <p>
          Bilgisayar programlama faaliyetleri: işletmelerin internet sitelerini, arama motorlarındaki ve yapay zekâ
          asistanlarındaki görünürlüğünü ölçen ve iyileştiren, aylık ya da yıllık abonelikle sunulan yazılım hizmeti
          (SaaS). Fiziksel ürün satışı ve kargo gönderimi yoktur.
        </p>
      </Bolum>

      <Bolum baslik="Sözleşmeler ve koşullar">
        <ul className="space-y-1">
          <li>• <IcBaglanti href="/on-bilgilendirme-formu">Ön Bilgilendirme Formu</IcBaglanti></li>
          <li>• <IcBaglanti href="/mesafeli-satis-sozlesmesi">Mesafeli Satış Sözleşmesi</IcBaglanti></li>
          <li>• <IcBaglanti href="/iptal-iade">İptal, İade ve Teslimat</IcBaglanti></li>
          <li>• <IcBaglanti href="/terms">Kullanım Koşulları</IcBaglanti></li>
          <li>• <IcBaglanti href="/privacy">Gizlilik Politikası</IcBaglanti></li>
          <li>• <IcBaglanti href="/kvkk">KVKK Aydınlatma Metni</IcBaglanti></li>
        </ul>
      </Bolum>

      <Bolum baslik="Şikâyet ve talepler">
        <p>
          Soru, şikâyet, iptal ve iade talepleriniz için <Eposta /> adresine yazabilir ya da {SATICI.telefon} numarasını
          arayabilirsiniz. Kişisel verilerinizle ilgili başvurular için <Eposta adres={SATICI.kvkkEposta} /> adresini
          kullanabilirsiniz.
        </p>
        <p>
          Tüketici sıfatıyla yapılan işlemlerden doğan uyuşmazlıklarda, her yıl belirlenen parasal sınırlar içinde
          yerleşim yerinizdeki ya da işlemi yaptığınız yerdeki Tüketici Hakem Heyetine, bu sınırları aşan durumlarda
          Tüketici Mahkemesine başvurabilirsiniz.
        </p>
      </Bolum>
    </YasalSayfa>
  );
}
