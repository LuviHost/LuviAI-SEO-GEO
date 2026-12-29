import { Bolum, Eposta, IcBaglanti, YasalSayfa } from '@/components/yasal-sayfa';
import { SikayetMaddesi } from '@/components/yasal-ortak-maddeler';

/**
 * Islem rehberi (24.12.2026). Elektronik Ticaret Hizmet Saglayicilar Yonetmeligi (RG 29.12.2022)
 * md. 7 ve 6563 sayili Kanun md. 3/1-b..d: sozlesme kurulmasinin teknik adimlari, sozlesmenin
 * saklanip saklanmadigi ve ne kadar erisilebilecegi, hata duzeltme araclari, uyusmazlik cozum yolu.
 * Adimlar koddaki akisla ayni: fiyat sayfasi / plan penceresi → onay kutusu (sozlesme-onayi.tsx)
 * → odeme kurulusu (PayTR) sayfasi ya da havale / EFT → bildirimle plan acilir (paytr.service markInvoicePaid) → plan_upgraded e-postasi.
 */
export default function IslemRehberiPage() {
  return (
    <YasalSayfa baslik="İşlem Rehberi" yururluk="24 Aralık 2026">
      <Bolum baslik="1. Satın alma adımları">
        <ol className="space-y-2">
          <li>1. ranksup.ai üzerinde ücretsiz hesap açın.</li>
          <li>
            2. <IcBaglanti href="/pricing">Fiyatlandırma sayfasında</IcBaglanti> ya da panelde planınızı ve ödeme
            dönemini (aylık ya da yıllık) seçin.
          </li>
          <li>
            3. <IcBaglanti href="/on-bilgilendirme-formu">Ön Bilgilendirme Formu</IcBaglanti>’nu ve{' '}
            <IcBaglanti href="/mesafeli-satis-sozlesmesi">Mesafeli Satış Sözleşmesi</IcBaglanti>’ni okuyun; onay
            kutusunu işaretleyin. Kutu işaretlenmeden ödeme başlatılamaz.
          </li>
          <li>
            4. Kartla ödeme açıksa, ödeme düğmesine bastığınızda ödeme kuruluşunun güvenli ödeme sayfası açılır;
            ödenecek TL tutarı bu sayfada gösterilir, kart bilgilerinizi girip ödemeyi onaylarsınız. Kartla ödeme
            kapalıysa <Eposta /> adresine yazın; ödenecek tutar ve banka hesap bilgileri e-postayla gönderilir, ödeme
            hesaba geçince planınız tanımlanır.
          </li>
          <li>
            5. Ödeme onaylandığında planınız hesabınızda açılır ve sipariş numarası, ödenen tutar ve onayladığınız
            metinlerin bağlantılarını içeren bir e-posta gönderilir. Bu anda sözleşme kurulmuş olur.
          </li>
        </ol>
      </Bolum>

      <Bolum baslik="2. Sözleşmenin saklanması">
        <p>
          Onay verdiğiniz tarih ve saat ile onayladığınız metnin sürümü satıcının kayıtlarında, ödeme kaydıyla
          birlikte en az 3 yıl saklanır. Yürürlükteki metinler bu sitede her zaman açıktır; geçmiş ödemelerinizi
          paneldeki “Abonelik ve faturalar” sayfasında görebilirsiniz. Onayladığınız sürümün bir kopyasını <Eposta />{' '}
          adresine yazarak isteyebilirsiniz.
        </p>
      </Bolum>

      <Bolum baslik="3. Hataların düzeltilmesi">
        <p>
          Ödeme sayfasına geçmeden önce planı ve ödeme dönemini istediğiniz kadar değiştirebilirsiniz. Kartla ödeme
          sayfasında ödemeyi onaylamadan geri dönerseniz sipariş oluşmaz ve ücret alınmaz. Ödemeden sonra yanlış plan
          seçtiğinizi fark ederseniz <Eposta /> adresine yazın; durum{' '}
          <IcBaglanti href="/iptal-iade">iptal ve iade koşullarına</IcBaglanti> göre çözülür.
        </p>
      </Bolum>

      <Bolum baslik="4. Uyuşmazlık çözüm yolları">
        <SikayetMaddesi />
      </Bolum>
    </YasalSayfa>
  );
}
