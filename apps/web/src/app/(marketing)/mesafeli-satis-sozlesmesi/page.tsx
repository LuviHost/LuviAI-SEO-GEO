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
 * Mesafeli satis sozlesmesi (24.12.2026). 6502 sayili Kanun ve Mesafeli Sozlesmeler Yonetmeligi.
 * Fiyat, odeme, ifa, sure, cayma ve iade maddeleri on bilgilendirme formuyla ortak
 * (components/yasal-ortak-maddeler.tsx). Alici bilgileri hesap kaydindan ve odeme sayfasindan gelir;
 * onay ani faturaya yazilir (api Invoice.sozlesmeOnayAt).
 */
export default function MesafeliSatisSozlesmesiPage() {
  return (
    <YasalSayfa baslik="Mesafeli Satış Sözleşmesi" yururluk="24 Aralık 2026">
      <Bolum baslik="1. Taraflar">
        <p>
          <strong className="text-foreground">Satıcı:</strong>
        </p>
        <SaticiTablosu />
        <p>
          <strong className="text-foreground">Alıcı:</strong> ranksup.ai üzerinde hesap açarak abonelik planı satın
          alan gerçek ya da tüzel kişi. Alıcının adı, e-posta adresi ve ödeme bilgileri hesap kaydından ve ödeme
          sayfasından alınır.
        </p>
      </Bolum>

      <Bolum baslik="2. Sözleşmenin konusu">
        <p>
          Bu sözleşme, alıcının ranksup.ai üzerinden elektronik ortamda satın aldığı RanksUp abonelik planının
          sunulmasına ve tarafların hak ve yükümlülüklerine ilişkindir. Sözleşme, 6502 sayılı Tüketicinin Korunması
          Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği hükümlerine tabidir.
        </p>
      </Bolum>

      <Bolum baslik="3. Hizmet">
        <p>
          Hizmet; internet sitelerinin arama motorlarındaki ve yapay zekâ asistanlarındaki görünürlüğünü ölçen, site
          denetimi yapan ve yapay zekâ ile içerik üreten yazılım hizmetidir. Satın alınan planın adı, dönemi (aylık ya
          da yıllık), kapsamı ve tutarı ödeme sayfasında gösterilir; planların kapsamı{' '}
          <IcBaglanti href="/pricing">fiyatlandırma sayfasında</IcBaglanti> yazar. Hizmetin kullanımına ilişkin diğer
          kurallar <IcBaglanti href="/terms">Kullanım Koşulları</IcBaglanti>’ndadır.
        </p>
      </Bolum>

      <Bolum baslik="4. Fiyat">
        <FiyatMaddesi />
      </Bolum>

      <Bolum baslik="5. Ödeme">
        <OdemeMaddesi />
      </Bolum>

      <Bolum baslik="6. İfa (hizmetin hesaba tanımlanması)">
        <IfaMaddesi />
      </Bolum>

      <Bolum baslik="7. Süre ve yenileme">
        <SureVeYenilemeMaddesi />
      </Bolum>

      <Bolum baslik="8. Cayma hakkı">
        <CaymaMaddesi />
      </Bolum>

      <Bolum baslik="9. İptal ve iade">
        <IptalIadeMaddesi />
      </Bolum>

      <Bolum baslik="10. Tarafların yükümlülükleri">
        <ul className="space-y-1">
          <li>
            • Satıcı, ödemesi yapılan dönem boyunca planın kapsamındaki hizmeti sunar; bakım ve zorunlu kesintileri
            mümkün olduğunca önceden duyurur.
          </li>
          <li>
            • Alıcı, hesap bilgilerinin doğruluğundan ve gizliliğinden, hizmeti{' '}
            <IcBaglanti href="/terms">Kullanım Koşulları</IcBaglanti>’na uygun kullanmaktan ve yapay zekâ ile üretilen
            içeriği yayınlamadan önce gözden geçirmekten sorumludur.
          </li>
          <li>
            • Arama motoru ve yapay zekâ asistanlarındaki sıralama ya da görünürlük sonuçları üçüncü tarafların
            kontrolündedir; satıcı belirli bir sonucu garanti etmez.
          </li>
        </ul>
      </Bolum>

      <Bolum baslik="11. Kişisel veriler">
        <p>
          Alıcının kişisel verileri <IcBaglanti href="/kvkk">KVKK Aydınlatma Metni</IcBaglanti> ve{' '}
          <IcBaglanti href="/privacy">Gizlilik Politikası</IcBaglanti>’na uygun işlenir.
        </p>
      </Bolum>

      <Bolum baslik="12. Uyuşmazlık">
        <SikayetMaddesi />
      </Bolum>

      <Bolum baslik="13. Yürürlük">
        <p>
          Alıcı, ödeme sırasında <IcBaglanti href="/on-bilgilendirme-formu">Ön Bilgilendirme Formu</IcBaglanti>’nu ve
          bu sözleşmeyi okuduğunu ve onayladığını işaretleyip ödemeyi tamamladığında sözleşme kurulur. Onay tarihi ve
          saati satıcının kayıtlarında saklanır. Sözleşmenin bu sürümü, ödeme anında yürürlükte olan ve bu sayfada
          yayımlanan metindir.
        </p>
      </Bolum>
    </YasalSayfa>
  );
}
