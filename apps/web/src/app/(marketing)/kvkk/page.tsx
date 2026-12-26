import Link from 'next/link';
import { SATICI } from '@/lib/satici';

export default function KvkkPage() {
  return (
    <main className="relative">
      <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="hidden" />
      </div>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <Link href="/" className="text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground">← Ana sayfa</Link>
        <h1 className="text-vitrin-2 mt-8 mb-6">
          <span className="text-foreground">
            KVKK
          </span>{' '}
          Aydınlatma Metni
        </h1>
        {/* Icerik degisti (Aktarilan Taraflar: yalniz cerez onayiyla yuklenen Google ve Microsoft
            araclari) ama sayfada yalniz yururluk tarihi vardi; okuyan metnin degistigini goremezdi.
            Gizlilik sayfasindaki duzen: yururluk tarihi korunur, son guncelleme ve degisiklik notu
            ayrica yazilir (okuyan neyin degistigini de gorsun). Tarih bu icerigin yayin gunu
            (28 Ekim 2026: aktarim listesi, ucretsiz test ve LinkedIn), gizlilik sayfasiyla ayni gun.
            2 Kasim 2026: Canli Tarayici kodunun bot dogrulamasi icin ilettigi (saklanmayan) IP adresi
            Islenen Kisisel Veriler bolumune eklendi; gizlilik sayfasiyla ayni gun.
            11 Kasim 2026: Aktarilan Taraflar'a AI olcumu icin Meta (Muse) eklendi; gizlilik sayfasiyla ayni gun. */}
        <p className="text-sm text-muted-foreground mb-1">Yürürlük: 27 Nisan 2026</p>
        <p className="text-sm text-muted-foreground mb-1">Son güncelleme: 26 Aralık 2026</p>
        <p className="text-sm text-muted-foreground mb-8">
          Değişiklik (26 Aralık 2026): Turnstile bot doğrulamasının kullanıldığı ücretsiz araç formları tek tek yazıldı.
          24 Aralık 2026: Veri Sorumlusu bölümünde, RanksUp’ı işleten şahıs işletmesinin adı ve adresi
          yazıldı (önceden yalnız marka adı yazıyordu). Önceki değişiklik (1 Aralık 2026): ücretsiz AI görünürlük testi bölümüne, ölçüm yapılmadan alan adı ve e-posta
          bırakılan ücretsiz analiz talebi eklendi. Önceki değişiklik (30 Kasım 2026): ücretsiz testte IP özetinin amaçlarına, bu tarihten sonraki testler için aynı
          kaynaktan yapılan testleri birlikte görüp uygun dönüş yapmak eklendi. Önceki değişiklik: Aktarılan Taraflar bölümüne yalnız çerez onayınızla yüklenen Google ve Microsoft araçları ile sizi
          davet eden iş ortağının ortaklık panelinde gördüğü bilgiler eklendi. İşlenen Kişisel Veriler bölümüne RanksUp
          Video için sitenizden okunan marka bilgileri ve üretilen video dosyaları eklendi (21 Ekim 2026). Aktarılan
          Taraflar listesi kodda kullanılan tüm hizmet sağlayıcılarla tamamlandı (AI görünürlük ölçümü için OpenAI,
          Perplexity, xAI ve DeepSeek; görsel üreticileri; Sentry; Cloudflare Turnstile; IndexNow; bağladığınız Google,
          Meta ve Apple hizmetleri); ücretsiz AI görünürlük testi ve tekrar ölçüm e-postaları için yeni bölüm eklendi;
          Kurumsal İletişim bölümü LinkedIn kanalını da kapsayacak şekilde genişletildi (28 Ekim 2026). İşlenen Kişisel
          Veriler bölümüne, Canlı Tarayıcı kodunun bot doğrulaması için ilettiği ve saklanmayan IP adresi eklendi
          (2 Kasım 2026). Aktarılan Taraflar bölümüne AI görünürlük ölçümü için Meta (Muse, ABD) eklendi (11 Kasım
          2026). Aktarılan Taraflar bölümüne Google AI Modu ve AI Bakışı ölçümü için DataForSEO (Estonya, AB) eklendi;
          ona yalnız ölçüm soruları gider (16 Kasım 2026). Ücretsiz SEO Analizi bölümü eklendi (25 Kasım 2026).
          Gizlilik politikasının çerez bölümüne yalnız RanksUp yöneticilerinin tarayıcısında oluşan ekip trafiği işareti
          (ru_internal) eklendi; bu metnin içeriği değişmedi (29 Kasım 2026).
        </p>

        <div className="space-y-6 text-sm leading-relaxed">
          <section>
            <h2 className="text-xl font-bold mb-2">Veri Sorumlusu</h2>
            <p className="text-muted-foreground">
              {/* 24.12.2026: veri sorumlusu RanksUp'i isleten sahis isletmesi (LuviHost yalniz marka; lib/satici.ts) */}
              {SATICI.ad} (RanksUp’ı işleten şahıs işletmesi), {SATICI.adres}. Veri sorumlusu iletişim:{' '}
              <a href="mailto:kvkk@luvihost.com" className="text-brand-vivid underline-offset-2 hover:underline">kvkk@luvihost.com</a>
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold mb-2">İşlenen Kişisel Veriler</h2>
            <p className="text-muted-foreground">
              Hesap bilgileri (email, ad), site bilgileri (URL, marka), GSC OAuth tokens (şifreli), publish
              credentials (şifreli), ödeme bilgileri (PayTR aracılığıyla, biz tutmayız). RanksUp Video kullanırsanız
              sitenizin herkese açık sayfalarından okunan ad, logo ve tema rengi, site ya da ürün tanıtım videosunda ayrıca
              ana sayfanızın ya da belirttiğiniz ürün/hizmet sayfasının metni ve ürün görseli ile üretilen video dosyaları;
              video metni için yalnızca makale metni ya da sitenizin kendi sayfasının metni Anthropic’e gönderilir, görseller
              gönderilmez (Gizlilik Politikası 1. ve 6. bölüm).
            </p>
            <p className="text-muted-foreground mt-2">
              Apple ile girişte Apple’ın ilettiği e-posta adresi, ad ve Apple kullanıcı kimliği; yalnız siz bağlarsanız
              Google Search Console, Google Analytics 4, Google Ads, Google İşletme Profili, Meta (Facebook) reklam hesabı,
              App Store Connect ve Apple Search Ads bağlantı anahtarları (şifreli) ile bu hesaplardan okunan veriler; ödeme
              sırasında PayTR’ye iletilen ad, e-posta ve IP adresi; sunucu hatalarında hata kaydına giren istek bilgileri
              (Gizlilik Politikası 1. ve 3. bölüm). Sitenize Canlı Tarayıcı kodunu kurarsanız yalnız kendini yapay zekâ
              botu olarak tanıtan isteklerin sayfa adresi, tarayıcı bilgisi ve IP adresi; IP adresi yalnız resmi IP
              listeleri ve DNS kaydıyla bot doğrulaması için kullanılır ve saklanmaz, yalnız doğrulama sonucu ve ağ
              numarası (ASN) saklanır (Gizlilik Politikası 4. bölüm). Hesabı olmayan ziyaretçilerde ücretsiz testte girilen alan adı, IP
              adresinin özetlenmiş (hash) hâli, sonucu görmek için yazılan e-posta adresi ve tekrar ölçüm e-postası istenirse
              abonelik bilgileri (aşağıda ve Gizlilik Politikası 8. bölüm).
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold mb-2">İşleme Amaçları</h2>
            <ul className="text-muted-foreground space-y-1">
              <li>• Hizmet sunumu (AI içerik üretimi, SEO audit)</li>
              <li>• AI görünürlük ölçümü (hesap sahipleri ve ücretsiz testi kullanan ziyaretçiler için)</li>
              <li>• Bağladığınız hizmetlerden veri okunması ve sizin adınıza yayın ya da reklam yönetimi</li>
              <li>• Hizmet güvenliği, kötüye kullanımın önlenmesi ve hataların tespiti</li>
              <li>• Ücretsiz test sonrası, onay verdiğiniz tekrar ölçüm e-postalarının gönderilmesi</li>
              <li>• Kullanıcı destek hizmeti</li>
              <li>• Ödeme işlemleri</li>
              <li>• Yasal yükümlülüklerin yerine getirilmesi</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-bold mb-2">Aktarılan Taraflar</h2>
            {/* Liste koddan dogrulandi (28.10.2026; ayrinti privacy/page.tsx baslik yorumu). Meta (Muse)
                yalniz META_MODEL_API_KEY tanimliyken cagrilir; aktarim baslamadan listede (11.11.2026). Ulke bilgisi yalniz AI
                olcum saglayicilari ve PayTR icin yazili; digerleri "yurt disi" olarak gecer. */}
            <ul className="text-muted-foreground space-y-1">
              <li>
                • AI görünürlük ölçümü ve içerik üretimi: Anthropic (Claude, ABD), Google (Gemini, ABD), OpenAI (ChatGPT,
                ABD), Perplexity (ABD), xAI (Grok, ABD), DeepSeek (Çin), yalnız ölçümde Meta (Muse, ABD) ve Google AI Modu / AI Bakışı
                ölçümü için yalnız ölçüm soruları DataForSEO (Estonya, AB). Ölçümde marka adı, alan adı, sektör, varsa rakip
                adları ve ölçüm soruları; içerik üretiminde site ve marka bilgileri, anahtar kelimeler ve içerik taslakları
                gönderilir.
              </li>
              <li>
                • Makale görseli üretimi: seçili görsel üreticisi (Google, OpenAI, Black Forest Labs Flux ya da Ideogram);
                yalnız makale başlığını içeren görsel tarifi gönderilir.
              </li>
              <li>• Ödeme: PayTR (Türkiye).</li>
              <li>• E-posta: Resend (hesap, bildirim ve ücretsiz test e-postaları), Mailjet (kurumsal e-posta gönderimi).</li>
              <li>• Hata izleme: Sentry (sunucu hatalarının teknik kaydı; IP adresi eklenmez).</li>
              <li>• Altyapı ve güvenlik: Cloudflare (CDN, saldırı koruması ve ücretsiz AI görünürlük testi, ücretsiz analiz talebi, ücretsiz SEO analizi formlarında Turnstile bot doğrulaması; doğrulamada IP adresi iletilir).</li>
              <li>
                • Arama motoru bildirimi ve sayfa hızı: IndexNow (yayınlanan yazı adresleri; Bing, Yandex gibi arama
                motorlarının ortak bildirim servisi), Google PageSpeed Insights (sayfa adresleri).
              </li>
              <li>
                • Bağladığınız hizmetler: Google (Search Console, Analytics, Ads, İşletme Profili, Places), Meta (Facebook)
                ve Apple (App Store Connect, Apple Search Ads, Apple ile giriş); yalnız bu hesapları bağladığınızda ya da
                Apple ile giriş yaptığınızda.
              </li>
            </ul>
            <p className="text-muted-foreground mt-2">
              PayTR dışındaki sağlayıcıların çoğu yurt dışında yerleşiktir; bu sağlayıcılara aktarılan veriler yurt dışına
              aktarılmış olur. Ayrıntılar{' '}
              <Link href="/privacy" className="text-brand-vivid underline-offset-2 hover:underline">Gizlilik Politikası’nın 3. bölümünde</Link>.
              Hiçbir veri pazarlama amaçlı 3. taraflara satılmaz.
            </p>
            {/* Analitik ve pazarlama araclari bu listede yoktu; layout bunlari yalniz cerez
                onayindan sonra yukler (lib/consent.ts). Ifade gizlilik sayfasinin cerez
                bolumuyle ayni. Yurt disina aktarimin hukuki dayanagi (KVKK m.9) icin bir iddia
                YAZILMAZ, yalniz olgu: dayanak sahip/hukuk karari. */}
            <p className="text-muted-foreground mt-2">
              Yalnız çerez bandında “Kabul et” derseniz: Google (Google Tag Manager ve Google Analytics 4 ile ziyaret
              istatistikleri, Google Ads ile dönüşüm ölçümü ve yeniden pazarlama) ve Microsoft (Microsoft Clarity ile
              oturum kaydı ve ısı haritası). “Reddet” derseniz ya da seçim yapmazsanız bu araçlar hiç yüklenmez. Bu
              araçların topladığı veriler yurt dışında yerleşik Google ve Microsoft’a aktarılır. Ayrıntılar ve onayı geri
              alma yolu{' '}
              <Link href="/privacy#cerezler" className="text-brand-vivid underline-offset-2 hover:underline">Gizlilik Politikası’nın çerezler bölümünde</Link>.
            </p>
            {/* Ortaklik paneli de bir alicidir: ortak davetlisinin kisaltilmis etiketini ve davet
                olgularini gorur (affiliate.service getStats, referral-label.ts). Ifade gizlilik
                sayfasinin luvi_ref maddesiyle ayni; biri degisirse digeri ayni committe. */}
            <p className="text-muted-foreground mt-2">
              Bir iş ortağının davet bağlantısıyla kaydolduysanız: sizi davet eden ortak, ortaklık panelinde adınızı (14
              karakterden uzunsa yalnız ilk 12 karakterini; adınız kayıtlı değilse e-posta adresinizin @ işaretinden önceki
              kısmını aynı kuralla), kayıt ve ilk
              ödeme tarihinizi, ödeme durumunuzu, komisyon süresinin bitiş tarihini ve ödemelerinizden kazandığı komisyon
              tutarını görür; e-posta adresinizi görmez. Sizi davet eden kişi de başka bir ortağın davetlisiyse, o ortak da
              aynı adı, kayıt ve ilk ödeme tarihinizi ve ödeme durumunuzu görür; bu ikinci seviyeden komisyon ödenmez. Ayrıntılar{' '}
              <Link href="/privacy#cerezler" className="text-brand-vivid underline-offset-2 hover:underline">Gizlilik Politikası’nın çerezler bölümünde</Link>{' '}
              (luvi_ref).
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold mb-2">Veri Sahibinin Hakları</h2>
            <p className="text-muted-foreground">
              KVKK 11. madde kapsamında: bilgilendirilme, erişim, düzeltme, silme, işleme itiraz, taşınabilirlik
              hakları kullanılabilir. Talepler{' '}
              <a href="mailto:kvkk@luvihost.com" className="text-brand-vivid underline-offset-2 hover:underline">kvkk@luvihost.com</a>{' '}
              adresine yapılır. Verilerinizin bir kopyasını da bu adrese yazarak isteyebilirsiniz; panelde otomatik dışa
              aktarma bulunmadığından kopya elle hazırlanarak e-postayla iletilir.
            </p>
          </section>

          {/* Ucretsiz test ziyaretcileri hesap sahibi degil; yukaridaki hesap-temelli bolumler bu
              islemeyi tam kapsamiyor. Davranis: audit/public-citation*.ts (hash IP, cift onay,
              15/30/60/90 gun, iptal satiri silmez, otomatik silme yok). Hukuki sebep YAZILMADI:
              sahip/hukuk karari (onay kutusu var: checker-overlay.tsx). */}
          <section id="ucretsiz-test" className="scroll-mt-24">
            <h2 className="text-xl font-bold mb-2">Ücretsiz AI Görünürlük Testi ve Tekrar Ölçüm E-postaları</h2>
            <ul className="text-muted-foreground space-y-2">
              <li>
                <strong className="text-foreground">İşlenen veriler:</strong> test ettiğiniz alan adı, sitenizden tespit
                edilen marka adı ve sektör, ölçüm sonuçları ve IP adresinizin geri döndürülemez biçimde özetlenmiş (hash)
                hâli, sonucu görmek için yazdığınız e-posta adresi ve isteğe bağlı ticari ileti onayınız. Ücretsiz analiz talebi
                formunda (ranksup.ai/ucretsiz-analiz) bıraktığınız alan adı, sitenizin ana sayfasından okunan başlık ve marka
                adı, e-posta adresiniz, isteğe bağlı ticari ileti onayınız ve sizi yönlendiren sitenin adı (ör. reklamın
                yayımlandığı site) da bu bölüm kapsamında işlenir. Bu formda taramayı başlattığınızda, e-posta adresinizi
                bırakmasanız da alan adınız, IP özetiniz ve sizi yönlendiren site kaydedilir. Tekrar ölçüm
                e-postası isterseniz ayrıca dil tercihiniz, onay zamanınız ve size gönderilen e-postaların kaydı.
              </li>
              <li>
                <strong className="text-foreground">Amaç:</strong> markanızın yapay zekâ asistanlarındaki görünürlüğünü
                ölçmek ve sonucu göstermek; analiz talebinde ölçümü ekibimizin yapıp sonucu e-postanıza göndermesi; analiz
                formunda taramayı başlatıp e-posta bırakmayan işletmelere sitelerindeki iletişim bilgileri üzerinden ulaşabilmek, kötüye kullanımı önlemek ve test hakkını sınırlamak, 30 Kasım 2026'dan sonraki
                testlerde aynı kaynaktan (aynı IP özetiyle) yapılan testleri birlikte görüp size uygun dönüş yapmak, bu testle ilgili sizinle
                iletişim kurmak; ticari ileti onayı verdiyseniz yapay zekâ görünürlüğüyle ilgili bilgilendirme ve kampanya
                e-postaları göndermek; onay verirseniz sitenizi 15, 30, 60 ve 90.
                günlerde yeniden ölçüp sonucu e-postayla göndermek. Onay e-postasındaki bağlantıyla aboneliği onaylamazsanız
                başka e-posta gönderilmez; dört ölçümden sonra e-postalar kendiliğinden durur.
              </li>
              <li>
                <strong className="text-foreground">Aktarım:</strong> marka adı, alan adı, sektör ve test soruları ölçüm için
                Aktarılan Taraflar bölümündeki yapay zekâ sağlayıcılarına; e-postalar Resend üzerinden gönderilir; bot
                doğrulamasında IP adresiniz Cloudflare’a iletilir.
              </li>
              <li>
                <strong className="text-foreground">Saklama:</strong> test kayıtları ve abonelik kaydı belirli bir süre sonunda
                ya da abonelikten çıktığınızda kendiliğinden silinmez; silinmesini aşağıdaki adresten isteyebilirsiniz. Aynı
                e-posta adresiyle açılan RanksUp hesabı silinirse abonelik kaydı da hesapla birlikte silinir.
              </li>
              <li>
                <strong className="text-foreground">Abonelikten çıkma ve haklar:</strong> her e-postadaki “Aboneliği iptal
                et” bağlantısıyla istediğiniz an çıkabilirsiniz. Silme ve diğer KVKK md. 11 talepleriniz için{' '}
                <a href="mailto:kvkk@luvihost.com" className="text-brand-vivid underline-offset-2 hover:underline">kvkk@luvihost.com</a>{' '}
                adresine yazabilirsiniz. Ayrıntılar{' '}
                <Link href="/privacy#ucretsiz-araclar" className="text-brand-vivid underline-offset-2 hover:underline">Gizlilik Politikası’nın 8. bölümünde</Link>.
              </li>
            </ul>
          </section>

          {/* 25.11.2026: ucretsiz SEO analizi (api audit/public-seo-analysis*: IP hash, e-posta, ticari ileti
              onayi isteğe bagli kutu, otomatik silme yok). Hukuki sebep yukaridaki bolumle ayni nedenle YAZILMADI. */}
          <section id="ucretsiz-seo-analizi" className="scroll-mt-24">
            <h2 className="text-xl font-bold mb-2">Ücretsiz SEO Analizi</h2>
            <ul className="text-muted-foreground space-y-2">
              <li>
                <strong className="text-foreground">İşlenen veriler:</strong> analiz ettiğiniz alan adı, analiz sonucu, IP
                adresinizin geri döndürülemez biçimde özetlenmiş (hash) hâli, sonucu görmek için yazdığınız e-posta adresi ve
                isteğe bağlı ticari ileti onayınız.
              </li>
              <li>
                <strong className="text-foreground">Amaç:</strong> sitenizin teknik SEO analizini yapmak ve sonucu göstermek,
                kötüye kullanımı önlemek ve analiz hakkını sınırlamak, bu analizle ilgili sizinle iletişim kurmak; onay
                verdiyseniz SEO ve yapay zekâ görünürlüğüyle ilgili bilgilendirme ve kampanya e-postaları göndermek.
              </li>
              <li>
                <strong className="text-foreground">Aktarım:</strong> sitenizin en fazla 10 sayfası RanksUpBot ile okunur; ana
                sayfa adresi hız ölçümü için Google PageSpeed Insights’a gönderilir. E-postalar Resend üzerinden gönderilir.
              </li>
              <li>
                <strong className="text-foreground">Saklama ve haklar:</strong> kayıtlar belirli bir süre sonunda kendiliğinden
                silinmez. Silme ve diğer KVKK md. 11 talepleriniz için{' '}
                <a href="mailto:kvkk@luvihost.com" className="text-brand-vivid underline-offset-2 hover:underline">kvkk@luvihost.com</a>{' '}
                adresine yazabilirsiniz; ticari ileti onayınızı aynı adresten geri alabilirsiniz.
              </li>
            </ul>
          </section>

          {/* Kurumsal soğuk e-posta / araştırma daveti kampanyası için ayrı aydınlatma: alıcılar
              RanksUp kullanıcısı değil, kamuya açık kurumsal kaynaklardan derlenen yetkililer olduğu
              için yukarıdaki hesap-temelli bölümler bu işlemeyi kapsamıyor. Gönderilen e-postalar
              bu bölüme #kurumsal-iletisim çapasıyla bağlantı verir; id'yi değiştirme.
              LinkedIn kanali (28.10.2026, intel/linkedin-outreach.service.ts + schema LinkedinProspect,
              ProspectKarne): ad, soyad, firma, unvan, sektor, profil URL'si, gonderilen not/mesaj metni,
              istek/kabul/mesaj/cevap tarihleri, adim ekran goruntuleri, insan satis notu; kurum karnesi
              runPublicProbes'a yalniz kurum adi + alan adi gonderir, karne linkinin acilma sayisi tutulur.
              Cevap gelince (REPLIED) bot yazmaz; ret → SKIPPED (elle). Otomatik silme yok.
              E-posta kanali: EpostaHedef firma, web, kaynak sayfa, Mailjet olaylari (acilma/tiklama dahil). */}
          <section id="kurumsal-iletisim" className="scroll-mt-24">
            <h2 className="text-xl font-bold mb-2">Kurumsal İletişim ve Araştırma Davetleri</h2>
            <p className="text-muted-foreground mb-3">
              RanksUp, kurumsal karar vericilere ürün tanıtımı ve araştırma/görüşme daveti amacıyla
              e-posta ve LinkedIn üzerinden ileti gönderebilir. Bu iletişim kapsamında işlenen veriler ve
              koşullar aşağıdadır.
            </p>
            <ul className="text-muted-foreground space-y-2">
              <li>
                <strong className="text-foreground">İşlenen veriler (e-posta):</strong> ad, soyad, unvan ve kurumsal
                e-posta adresi (çoğu durumda yalnızca info@ gibi kurumsal bir adres ile firma adı ve web sitesi);
                verinin alındığı kaynak sayfa; e-postanın teslim, açılma, tıklanma, ret ve geri dönme olayları.
              </li>
              <li>
                <strong className="text-foreground">İşlenen veriler (LinkedIn):</strong> ad, soyad, unvan, çalışılan kurum,
                sektör ve LinkedIn profil adresi; gönderilen bağlantı notu ve mesajların metni; bağlantı isteğinin,
                kabulün, mesajın ve cevabın tarihleri; işlemin doğru kişiye yapıldığını kanıtlamak için LinkedIn sayfasının
                o anki ekran görüntüsü; görüşme sürecine ilişkin iç notlar. Kurumunuz için ücretsiz AI görünürlük raporu
                hazırlanırsa raporun bağlantısının kaç kez ve en son ne zaman açıldığı da kaydedilir.
              </li>
              <li>
                <strong className="text-foreground">Veri kaynağı:</strong> kamuya açık kurumsal kaynaklar
                (KAP bildirimleri, şirket web siteleri, basın ve atama haberleri) ile LinkedIn’de görüntülenebilen
                profesyonel profil bilgileri (LinkedIn arama sonuçları ve profil sayfaları). Veriler ilgili kişiden
                doğrudan toplanmamıştır; bu bölüm KVKK md. 10 kapsamındaki aydınlatma yükümlülüğünü
                yerine getirir.
              </li>
              <li>
                <strong className="text-foreground">Hukuki sebep:</strong> KVKK md. 5/2-f uyarınca veri
                sorumlusunun meşru menfaati; e-posta iletileri için ayrıca 6563 sayılı Elektronik Ticaretin
                Düzenlenmesi Hakkında Kanun md. 6/2 uyarınca tacir ve esnafa yönelik ticari elektronik ileti istisnası.
              </li>
              <li>
                <strong className="text-foreground">Aktarım:</strong> e-postalar, RanksUp adına kullanılan posta kutularından
                gönderim yapan bir e-posta gönderim aracı ya da Mailjet üzerinden iletilir; veriler yalnızca gönderim amacıyla
                bu sağlayıcılara aktarılır. LinkedIn
                iletişimi LinkedIn platformu üzerinden yürütülür: bağlantı istekleri ve mesajlar, günlük ve haftalık
                gönderim sınırları olan bir otomasyon aracıyla RanksUp adına kullanılan bir LinkedIn hesabından
                gönderilir; cevap verdiğinizde yazışmayı bir kişi devralır ve otomatik ileti gönderilmez. Kurumunuz için
                AI görünürlük raporu hazırlanırsa yalnız kurumunuzun adı ve alan adı Aktarılan Taraflar bölümündeki yapay
                zekâ sağlayıcılarına gönderilir; adınız ve profil bilgileriniz gönderilmez.
              </li>
              <li>
                <strong className="text-foreground">Saklama:</strong> veriler, ilgili kişi ret veya itiraz
                bildirene kadar saklanır. Ret talepleri 3 iş günü içinde işlenir ve İleti Yönetim Sistemi
                (İYS) kaydına ret olarak işlenir; sonrasında ilgili adrese yeniden ticari ileti gönderilmez.
                LinkedIn üzerinden ret bildirirseniz kaydınız işaretlenir ve size LinkedIn üzerinden yeniden ileti
                gönderilmez; kayıtların silinmesini ayrıca isteyebilirsiniz.
              </li>
              <li>
                <strong className="text-foreground">Haklar ve itiraz:</strong> KVKK md. 11 kapsamındaki
                haklarınızı kullanmak, işlemeye itiraz etmek veya ileti almayı reddetmek için{' '}
                <a href="mailto:kvkk@luvihost.com" className="text-brand-vivid underline-offset-2 hover:underline">kvkk@luvihost.com</a>{' '}
                adresine yazabilir, e-postadaki ret bağlantısını kullanabilir ya da LinkedIn mesajına
                cevap olarak ret bildirebilirsiniz.
              </li>
            </ul>
          </section>

          {/* Pazarlama izni (02.11.2026): ucretsiz test sonucundaki ayri, varsayilan bos kutu
              (checker-overlay OptinCard, PublicCitationSubscriber.marketingConsentAt/Source). Rapor
              aboneliginden bagimsiz; cift onayla tamamlanir, abonelik iptali izni de geri ceker. */}
          <section id="pazarlama-izni" className="scroll-mt-24">
            <h2 className="text-xl font-bold mb-2">Pazarlama E-postası İzni</h2>
            <p className="text-muted-foreground">
              Ücretsiz AI görünürlük testinin sonucunda, rapor e-postalarından ayrı ve varsayılan olarak işaretsiz bir kutu
              ile RanksUp ürün haberleri, ipuçları ve kampanya e-postaları almayı seçebilirsiniz. Kutuyu işaretlerseniz
              e-posta adresiniz, izni verdiğiniz an ve formun sürümü kaydedilir; izin, size gönderilen onay e-postasındaki
              bağlantıya tıkladığınızda tamamlanır (6563 sayılı Kanun md. 6/1, KVKK md. 5/1 açık rıza). Bu e-postalar
              e-posta gönderim hizmeti sağlayıcısı aracılığıyla iletilir. İzninizi her e-postadaki ret bağlantısıyla ya da{' '}
              <a href="mailto:kvkk@luvihost.com" className="text-brand-vivid underline-offset-2 hover:underline">kvkk@luvihost.com</a> adresine yazarak
              istediğiniz zaman geri alabilirsiniz; rapor aboneliğinden çıkmanız da bu izni geri çeker.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
