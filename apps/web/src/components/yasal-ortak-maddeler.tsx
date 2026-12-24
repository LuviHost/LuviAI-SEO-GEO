import { Eposta, IcBaglanti } from '@/components/yasal-sayfa';
import { SATICI } from '@/lib/satici';

/**
 * On bilgilendirme formu, mesafeli satis sozlesmesi ve iptal / iade sayfasinda AYNI olmasi gereken
 * maddeler (24.12.2026). Uc metin birbirinden farkli sey soylerse tuketici lehine olan yorumlanir;
 * bu yuzden tek yerde yazilir.
 *
 * Dayanaklar (kod):
 * - Fiyat sabit TL, KDV dahil (sahip karari 24.12.2026; 32 sayili Karar md. 4/g: yurt ici yazilimda
 *   dovize endeksli bedel yasak): api billing/plans.ts monthly_try / annual_try, terms 2. ve 3. madde.
 * - Plan odeme onaylaninca acilir: PayTR bildirimi faturayi PAID yapar (markInvoicePaid).
 * - Otomatik yenileme kapali (PAYTR_RECURRING_ENABLED prod'da yok); kartsiz abonede donem sonuna
 *   3 gun kala e-posta, donem sonu + 7 gunde plan dener (billing renewal-policy.ts).
 * - Iptal donem sonunda gecerli (expireCanceledSubscriptions); iade kurali terms 4. madde.
 */

export function FiyatMaddesi() {
  return (
    <>
      <p>
        Planların güncel fiyatları <IcBaglanti href="/pricing">fiyatlandırma sayfasında</IcBaglanti> Türk lirası
        (TL) olarak gösterilir ve her faturalama dönemi (aylık ya da yıllık) için sabittir. Fiyatlara KDV dahildir.
        Satın aldığınız planın vergiler dahil toplam tutarı, ödemeyi onaylamadan önce ayrıca gösterilir. Hizmet
        elektronik ortamda sunulduğu için teslimat ya da kargo ücreti yoktur.
      </p>
      <p>
        Yıllık planda 12 ay yerine 10 aylık ücret alınır. Ödediğiniz tutar, ödenmiş dönem boyunca değişmez; fiyat
        değişiklikleri yalnız sonraki dönemler için geçerli olur ve yeni dönem ödemesinden önce gösterilir.
      </p>
    </>
  );
}

export function OdemeMaddesi() {
  return (
    <p>
      Ödeme havale / EFT ile ya da, açık olduğunda, kredi veya banka kartıyla alınır. Kartla ödeme lisanslı bir
      ödeme kuruluşunun güvenli ödeme sayfasında yapılır; kart bilgileriniz satıcıya iletilmez ve satıcı tarafından
      saklanmaz. Kartla ödemenin açık olup olmadığı <IcBaglanti href="/pricing">fiyatlandırma sayfasında</IcBaglanti>{' '}
      yazar. Havale / EFT için <Eposta /> adresine yazmanız yeterlidir; ödenecek tutar ve satıcının banka hesap
      bilgileri size e-postayla bildirilir.
    </p>
  );
}

export function IfaMaddesi() {
  return (
    <p>
      Hizmet fiziksel olarak teslim edilmez; seçtiğiniz plan RanksUp hesabınıza tanımlanır ve panel üzerinden
      kullanılır. Kartla ödemede plan, ödeme kuruluşu ödemeyi onayladığı anda hesabınızda açılır. Havale / EFT ile
      ödemede plan, ödeme satıcının hesabına geçtikten sonra satıcı tarafından hesabınıza tanımlanır ve size
      e-postayla bildirilir. Hizmeti kullanmak için güncel bir internet tarayıcısı (Chrome, Safari, Edge ya da Firefox)
      ve internet bağlantısı yeterlidir; sitenize yayın, Search Console, Analytics gibi bağlantı gerektiren özellikler
      yalnız sizin verdiğiniz erişimle çalışır.
    </p>
  );
}

export function SureVeYenilemeMaddesi() {
  return (
    <>
      <p>
        Aylık plan ödeme tarihinden itibaren 30 gün, yıllık plan 365 gün geçerlidir. Kartınız saklanmaz ve abonelik
        kendiliğinden yenilenmez; dönem bitmeden yaklaşık 3 gün önce size hatırlatma e-postası gönderilir. Yeni dönem
        için ödeme yapmazsanız, dönem bitiminden 7 gün sonra hesabınız ücretli plandan çıkar; verileriniz silinmez,
        ücretli plan özellikleri kapanır.
      </p>
      <p>
        İleride kartla otomatik yenileme sunulursa, bu seçenek yalnız ödeme sırasında ayrıca ve açıkça onay
        vermeniz hâlinde kullanılır.
      </p>
    </>
  );
}

export function CaymaMaddesi() {
  return (
    <p>
      RanksUp, elektronik ortamda anında ifa edilen bir hizmettir: plan, ödeme onaylandığı anda hesabınızda
      kullanıma açılır. Mesafeli Sözleşmeler Yönetmeliği’nin 15. maddesinin birinci fıkrasının (ğ) bendi uyarınca
      elektronik ortamda anında ifa edilen hizmetlere ilişkin sözleşmelerde cayma hakkı bulunmaz. Ödemeden önce
      hizmetin hemen başlamasını kabul ettiğinizi ve bu nedenle cayma hakkınızın bulunmadığını bildiğinizi ayrıca
      onaylarsınız. Cayma hakkı olmasa da satıcı aşağıdaki iptal ve iade koşullarını sunar.
    </p>
  );
}

export function IptalIadeMaddesi() {
  return (
    <>
      <ul className="space-y-1">
        <li>
          • <strong className="text-foreground">Aylık plan:</strong> istediğiniz zaman iptal edebilirsiniz. İptal,
          ödemesi yapılmış dönemin sonunda geçerli olur; dönem sonuna kadar hizmeti kullanmaya devam edersiniz.
          Başlamış aylık dönem için iade yapılmaz.
        </li>
        <li>
          • <strong className="text-foreground">Yıllık plan:</strong> ödeme tarihinden itibaren ilk 30 gün içinde
          iptal ederseniz ödediğiniz tutarın tamamı iade edilir. 30 günden sonra iptal ederseniz kullanılmamış tam
          aylar için orantılı iade yapılır.
        </li>
      </ul>
      <p>
        İptal için paneldeki “Abonelik ve faturalar” sayfasında aboneliği iptal edebilir ya da <Eposta /> adresine yazabilirsiniz.
        İade talebinizi aynı adrese iletebilirsiniz. Onaylanan iade, talebin satıcıya ulaştığı tarihten itibaren en
        geç 14 gün içinde, kartla ödemede ödemenin yapıldığı karta, havale / EFT ile ödemede
        bildirdiğiniz banka hesabına yapılır. Tutarın kartınıza ya da hesabınıza yansıma süresi bankanıza göre
        değişebilir.
      </p>
    </>
  );
}

export function SikayetMaddesi() {
  return (
    <p>
      Soru ve şikâyetlerinizi <Eposta /> adresine ya da {SATICI.telefon} numarasına iletebilirsiniz. Tüketici sıfatıyla
      yapılan işlemlerden doğan uyuşmazlıklarda, Ticaret Bakanlığınca her yıl belirlenen parasal sınırlar içinde
      Tüketici Hakem Heyetine, bu sınırları aşan durumlarda Tüketici Mahkemesine başvurabilirsiniz.
    </p>
  );
}
