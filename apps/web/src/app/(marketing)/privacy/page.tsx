'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';
import { SATICI } from '@/lib/satici';
import {
  CONSENT_CHANGE_EVENT,
  browserConsentStorage,
  openCookiePreferences,
  readConsent,
  type ConsentState,
} from '@/lib/consent';

/**
 * Cerez bolumu (4) NEDEN yeniden yazildi: eski metin "Analytics icin Plausible
 * (cookie-free) tercih edilir" diyordu; sitede Plausible yok. Gercekte Google
 * Tag Manager (GA4, Google Ads donusum + yeniden pazarlama) ve Microsoft
 * Clarity kullaniliyor ve artik yalniz onayla yukleniyor (lib/consent.ts).
 * Liste koddan dogrulandi: Auth.js cerezleri (@auth/core defaultCookies,
 * auth.ts maxAge 30 gun), luviai_admin_unlocked (lib/admin-unlock.ts, 24 saat),
 * ru_internal (lib/internal-traffic.ts, 1 yil; yalniz ADMIN; GTM surum 8 okur → GA4 traffic_type),
 * luvi_ref (ref-tracker.tsx, middleware.ts: 60 gun), luvi_lsid / luvi_utm
 * (lib/landing-track.ts: suresiz localStorage; yalniz ana sayfa bilesenleri ve
 * onboarding'deki signup_complete cagirir; landing_events'te IP yok, ua,
 * yol, referrer, utm var), AI tarayici sayaci (tracker.controller.ts: cerezsiz,
 * IP yazilmaz). Arac cerezleri: GA4 _ga/_ga_<id> 2 yil
 * (https://support.google.com/analytics/answer/11397207), Google Ads _gcl_*
 * 90 gun (https://business.safety.google/adscookies/), Clarity _clck 1 yil ve
 * _clsk 1 gun (https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-cookies
 * ile clarity-js types/data.d.ts Setting.Expire=365, SessionExpire=1), Cloudflare
 * guvenlik cerezleri zorunlu (https://developers.cloudflare.com/fundamentals/reference/policies-compliances/cloudflare-cookies/,
 * KVKK cerez rehberi 5.10). KVKK rehberi 9: aydinlatmada cerezin adi, amaci,
 * suresi ve birinci/ucuncu taraf oldugu bilgisine yer verilmesi tavsiye edilir;
 * 7.3: riza geri alinabilir olmali.
 * Yeni bir arac ya da GTM etiketi eklenirse bu liste ve bant metni ayni committe
 * guncellenmeli.
 *
 * Bolum 3 (aktarim listesi), bolum 1 baglanan hesaplar ve bolum 8 (ucretsiz araclar)
 * 28.10.2026'da koddan dogrulanarak eklendi:
 *  - AI olcum saglayicilari: audit/ai-citation.service.ts (anthropic, gemini, openai,
 *    perplexity, xai, deepseek, meta). Meta = Muse (Meta Model API, 11.11.2026; once
 *    Groq uzerinden Llama idi ve uretimde cagrilmiyordu). Muse yalniz META_MODEL_API_KEY
 *    tanimliyken cagrilir; aktarim baslamadan listede olsun diye anahtardan once eklendi.
 *  - Gorsel: articles/image-generator.service.ts (IMAGE_PROVIDER: gemini-flash varsayilan,
 *    gpt-image-1, flux-pro = BFL, ideogram-v3); istem makale basligini icerir (publisher.service).
 *  - Sentry: api main.ts + web sentry.server/edge.config.ts; sendDefaultPii YOK (varsayilan
 *    false) → @sentry/core requestDataIntegration IP'yi ve IP basliklarini cikarir ama
 *    basliklar, cerezler, url ve govde varsayilan olarak dahildi → beforeSend sentryOlayTemizle (28.10)
 *    cerez/govde/kimlik basliklari/sorgu dizesini siler; tracesSampleRate 0.1.
 *    sentry.client.config.ts (replay) yuklenmiyor: withSentryConfig / instrumentation-client yok.
 *  - Turnstile: landing ai-visibility-checker.tsx; siteverify'a remoteip gider.
 *  - IndexNow: audit/ai-indexing-pinger.service.ts (yalniz anahtar dosyasi sitede varsa);
 *    Bing anonim ping'i ve Google Indexing API kullanilmaz. PageSpeed: audit/pagespeed.service.ts.
 *  - PayTR: billing/paytr.service.ts (email, user_name, user_ip, varsa adres/telefon).
 *  - Ucretsiz test: PublicCitationCheck.ip = hash (public-citation.service hashIp);
 *    abonelik cift onayli, 15/30/60/90 gun, iptal = UNSUBSCRIBED (satir silinmez),
 *    otomatik silme yok; ayni e-postayla acilan hesap silinince account-purge.plan siler.
 *    GBP karne: Places icerigi saklanmaz, IP hash'li sayac kv_store'da 3 gun.
 * Bu davranislardan biri degisirse ilgili madde (TR + EN) ve KVKK sayfasi ayni committe.
 */

const CONTENT = {
  tr: {
    backHome: '← Ana sayfa',
    titleA: 'Gizlilik',
    titleB: 'Politikası',
    effective: 'Yürürlük: 27 Nisan 2026',
    // Icerik degisti (cerez bolumu; KVKK silme yollari + silme sonrasi fatura saklama; bolum 5
    // kaldirilan sosyal medya baglantilari, bolum 6 kullanilmayan saglayicilar; bolum 2 artik
    // "pazarlama amacli paylasilmaz" demiyor, pazarlama paylasiminin yalniz onayla yuklenen Google
    // reklam etiketleriyle oldugunu soyluyor). Yururluk tarihi korunur; okuyan metnin degistigini
    // gorsun diye son guncelleme ve not ayrica yazilir. Bolum 2 duzeltmesi de notta: okuyan,
    // onceki metnin tersini soyledigi bir iddianin degistigini gormeli. luvi_ref maddesine eklenen
    // ortaklik paneli cumlesi de notta: ortaga hangi verinin gittigi yeni bir bilgi.
    // 21 Ekim 2026: RanksUp Video (bolum 1 maddesi + bolum 6 cumlesi) eklendi, notun sonunda.
    // 28 Ekim 2026: aktarim listesi (bolum 3), baglanan hesaplar (bolum 1), ucretsiz araclar
    // (yeni bolum 8; iletisim 9 oldu) ve tasinabilirlik maddesi (bolum 7); notun sonunda.
    // 2 Kasim 2026: Grok ve DeepSeek de web aramali olculuyor (yontem v5) — bolum 6'daki
    // 'web aramasi yapabilir' cumlesi 6 servisi kapsar; aktarim listesi degismedi. Notun sonunda.
    // 11 Kasim 2026: AI olcumune Meta (Muse) eklendi — bolum 3 listesi ve web aramasi cumlesi.
    // 16 Kasim 2026: Google AI Modu / AI Bakisi olcumu icin DataForSEO (Estonya) — bolum 3, olcum maddesi.
    // Tarih bu icerigin yayin gunu (11 Kasim 2026); KVKK sayfasindaki tarih de ayni gun.
    updated: 'Son güncelleme: 26 Aralık 2026',
    changeNote: 'Değişiklik (26 Aralık 2026): Cloudflare Turnstile bot doğrulamasının kullanıldığı formlara ücretsiz analiz talebi ve ücretsiz SEO analizi eklendi. 24 Aralık 2026: 9. bölümde veri sorumlusu, RanksUp’ı işleten şahıs işletmesinin adı ve adresiyle yazıldı (önceden yalnız marka adı yazıyordu). 1 Aralık 2026: 8. bölüme ücretsiz analiz talebi formu (ranksup.ai/ucretsiz-analiz) eklendi: alan adı, ana sayfadan okunan başlık ve marka adı, IP özeti ve yönlendiren site, e-posta bırakılmasa da taramayı başlatınca kaydedilir. 30 Kasım 2026: 8. bölümde ücretsiz testin IP özetine, bu tarihten sonraki testler için yeni bir amaç eklendi: aynı kaynaktan yapılan testleri birlikte görüp uygun dönüş yapmak (yalnız yöneticiler görür, IP özeti gösterilmez). 29 Kasım 2026: 4. bölümün analitik grubuna yalnız RanksUp yöneticilerinin tarayıcısında oluşan ru_internal işareti eklendi (ekibin kendi ziyaretleri istatistiklere girmesin diye). 25 Kasım 2026: 8. bölüme ücretsiz SEO analizi eklendi (alan adı, analiz sonucu, IP özeti, sonucu görmek için yazılan e-posta ve isteğe bağlı ticari ileti onayı; ana sayfa adresi hız ölçümü için Google PageSpeed Insights’a gider). 16 Kasım 2026: Google AI Modu ve AI Bakışı ölçümü için DataForSEO (Estonya, AB) 3. bölüme eklendi; ona yalnız ölçüm soruları gider. Önceki değişiklik: çerezler bölümü yeniden yazıldı (kullanılan araçlar, amaçları, süreleri ve onayın nasıl geri alınacağı); hesap silme yolları (mobil uygulama ve web paneli) ile silme sonrası fatura ve ödeme kayıtlarının saklanması eklendi; kaldırılan sosyal medya bağlantıları bölümü güncellendi ve artık kullanılmayan yapay zekâ sağlayıcıları (HeyGen, Runway, ElevenLabs) listeden çıkarıldı; veri kullanımı bölümü (2), pazarlama amaçlı veri paylaşımının yalnız onayınızla yüklenen Google reklam etiketleriyle (dönüşüm ölçümü ve yeniden pazarlama) yapıldığını belirtecek şekilde düzeltildi; çerezler bölümündeki ortaklık bağlantısı (luvi_ref) maddesine, sizi davet eden iş ortağının ortaklık panelinde hakkınızda neleri gördüğü eklendi; RanksUp Video için sitenizden okunan marka bilgileri ve üretilen video dosyaları (1. bölüm) ile video metni için yapay zekâ kullanımı (6. bölüm) eklendi; aynı gün site ve ürün tanıtım videoları için okunan sayfa metni ve ürün görseli de bu iki bölüme eklendi. 28 Ekim 2026: verilerin aktarıldığı hizmet sağlayıcılar (3. bölüm) eksiksiz yazıldı (AI görünürlük ölçümünde kullanılan OpenAI, Perplexity, xAI ve DeepSeek, görsel üreticileri, ödeme, e-posta, hata izleme, bot koruması, arama motoru bildirimi ve sayfa hızı ölçümü); bağladığınız hesaplar ve Apple ile giriş 1. bölüme eklendi; hesabı olmayan ziyaretçilerin kullandığı ücretsiz araçlar için yeni 8. bölüm eklendi, iletişim bölümü 9. bölüm oldu; 7. bölümdeki “veri taşınabilirliği (JSON export)” maddesi, verilerinizin bir kopyasının talep üzerine e-postayla iletileceği şeklinde düzeltildi (panelde otomatik dışa aktarma yok). 2 Kasım 2026: AI görünürlük ölçümünde Grok (xAI) ve DeepSeek de cevap üretirken web araması yapabildiği için 6. bölümdeki ilgili cümle altı servisi kapsayacak şekilde güncellendi; aktarılan veri ve servis listesi değişmedi. Aynı gün, müşterinin kendi sitesine kurduğu Canlı Tarayıcı kodunun yalnız kendini yapay zekâ botu olarak tanıtan isteklerde IP adresini doğrulama için ilettiği ve IP’nin saklanmadığı çerezler bölümüne eklendi. 11 Kasım 2026: AI görünürlük ölçümünde kullanılan servislere Meta (Muse, ABD) eklendi (3. bölüm); Meta’ya da diğer servislerle aynı veriler (marka adı, alan adı, sektör, varsa rakip adları ve ölçüm soruları) gönderilir.',
    s1: '1. Toplanan Veriler',
    s1items: [
      'Hesap bilgileri: email, ad, varsa profil fotoğrafı',
      'Apple ile giriş (mobil uygulama): Apple’ın ilettiği e-posta adresi (Apple’ın gizli aktarım adresi olabilir), ilk girişte paylaştığınız ad ve Apple kullanıcı kimliği; hesabınızı sildiğinizde Apple oturumunu iptal edebilmek için Apple’dan alınan yenileme anahtarı (AES-256-GCM şifreli)',
      'Site bilgileri: URL, marka adı, niş',
      // Baglanan hesaplar: yalniz kullanici baglarsa. Anahtarlar @luviai/shared encrypt (aes-256-gcm):
      // gscRefreshToken, gaRefreshToken, googleAdsRefreshToken, metaAdsAccessToken, SiteGbp.refreshToken,
      // ASC/ASA encryptedKey, SiteAiProviderKey. GBP: SiteGbp yalniz placeId + OAuth kimlikleri tutar.
      'Bağladığınız hizmetler (yalnız siz bağlarsanız): Google Search Console ve Google Analytics 4 bağlantı anahtarları ile bu hesaplardan okunan arama performansı ve trafik verileri; Google Ads ve Meta (Facebook) reklam hesabı bağlantı anahtarları, seçtiğiniz reklam hesabı ve Facebook Sayfası kimliği ile reklam kampanyası verileri; App Store Connect ve Apple Search Ads için girdiğiniz API anahtarları ile uygulama, yorum ve reklam kampanyası verileri; kendi yapay zekâ sağlayıcı anahtarlarınız. Tüm bağlantı anahtarları AES-256-GCM ile şifreli saklanır',
      'Google İşletme Profili: işletmenizin Google Haritalar kimliği (place_id). Google’dan okunan puan, yorum, çalışma saati gibi bilgiler saklanmaz, her denetimde yeniden okunur. Profil yönetimini bağlarsanız erişim anahtarı (şifreli), Google hesap ve konum kimliği ile profil adınız saklanır; yorum yanıtı taslağı istediğinizde yorumun metni ve puanı taslağı hazırlamak için yapay zekâ sağlayıcısına gönderilir, taslak siz onaylamadan yayımlanmaz',
      'Yayın hedefi giriş bilgileri (WordPress, FTP/SFTP, cPanel, GitHub, Webflow, Ghost ve diğer hedefler; AES-256-GCM şifreli)',
      "Ödeme bilgileri PayTR'de saklanır, biz kart numarası tutmayız",
      // RanksUp Video (api videos/): marka sitenin herkese acik sayfasindan okunur, dosyalar
      // apps/api/public/videos/<siteId>/ altinda (nginx /videos/); video silinince, site silinince
      // ve hesap kalici silinince dosyalar da silinir (videos.service remove, sites.service remove,
      // account-purge.service). Davranis degisirse bu madde (TR + EN) ayni committe.
      'RanksUp Video: video istediğinizde sitenizin herkese açık sayfalarından okunan ad, logo ve tema rengi; site ya da ürün tanıtım videosu istediğinizde ayrıca sitenizin ana sayfasının ya da belirttiğiniz ürün/hizmet sayfasının metni ve ürün görseli; üretilen video dosyası ve kapak görseli. Video dosyaları tahmin edilmesi güç bir bağlantıyla sunucularımızda saklanır, bağlantıyı bilen herkes açabilir; videoyu ya da siteyi sildiğinizde ve hesabınız kalıcı olarak silindiğinde dosyalar da silinir',
    ],
    s2: '2. Veri Kullanımı',
    // Bolum 2 NEDEN degisti: eski metin "sadece hizmet sunumu" ve "pazarlama amacli
    // paylasilmaz" diyordu; oysa onay veren ziyaretcide Google Ads donusum olcumu ve
    // yeniden pazarlama etiketleri (bant: cookie-consent.tsx, bolum 4) ziyaret verisini
    // reklam icin Google'a gonderir. Dogrusu: satis yok; pazarlama paylasimi yalniz bu
    // onayli Google etiketleriyle. GTM container'ina baska bir pazarlama etiketi (Meta
    // Pixel, LinkedIn vb.) eklenirse bu paragraf, bolum 4 ve bant ayni committe guncellenmeli.
    s2p: 'Hesap, site, bağlantı ve ödeme bilgileriniz (1. bölüm) hizmeti sunmak için kullanılır: AI içerik üretimi, SEO denetimi, GSC analizi ve yayın otomasyonu. Verileriniz üçüncü taraflara satılmaz. Pazarlama ve yeniden pazarlama için veri paylaşımı yalnız çerez bandında “Kabul et” derseniz yüklenen Google etiketleriyle olur: Google Ads dönüşüm ölçümü ve yeniden pazarlama, reklamlarımızın kayıt ve satın almaya dönüşüp dönüşmediğini ölçer ve sitemizi ziyaret edenlere Google’da reklamlarımızın gösterilmesini sağlar. Analitik araçlar (Google Analytics 4, Microsoft Clarity) da yalnız bu onayla yüklenir; kabul etmezseniz hiçbiri yüklenmez. Araçların listesi, çerezleri ve onayınızı nasıl geri alacağınız 4. bölümdedir.',
    s3: '3. Veri İşleme Konumu',
    s3p: "Sunucularımız LuviHost İstanbul veri merkezinde bulunur. Yedeklemeler S3-compatible storage'da Frankfurt bölgesinde tutulur. Hizmeti sunabilmek için aşağıdaki hizmet sağlayıcılara yalnız belirtilen amaçla veri aktarılır. Bu sağlayıcıların çoğu yurt dışında yerleşiktir; bu durumda verileriniz yurt dışına aktarılmış olur.",
    s3items: [
      'AI görünürlük ölçümü: markanızın adı, alan adınız, sektörünüz, varsa rakiplerinizin adları ve ölçümde sorulan sorular, markanızın yapay zekâ asistanlarının cevaplarında geçip geçmediğini ölçmek için Anthropic (Claude, ABD), Google (Gemini, ABD), OpenAI (ChatGPT, ABD), Perplexity (ABD), xAI (Grok, ABD), DeepSeek (Çin) ve Meta (Muse, ABD) servislerine gönderilir. Aynı aktarım, hesabı olmayan ziyaretçilerin ücretsiz AI görünürlük testinde (8. bölüm) de yapılır. Bu servislerin hepsi cevap üretirken web araması yapabilir. Google AI Modu ve Google AI Bakışı ölçümünde yalnız ölçüm soruları, aramayı Türkiye konumundan Google\'da yapıp sonucu bize ileten DataForSEO\'ya (Estonya, AB) gönderilir; bu ölçüm ücretsiz testte yapılmaz.',
      'İçerik ve görsel üretimi: site ve marka bilgileriniz, anahtar kelimeler ve içerik taslakları Anthropic, Google ve OpenAI’ye (ABD) gönderilir (6. bölüm). Makale görseli için makalenin başlığını içeren görsel tarifi, seçili görsel üreticisine gönderilir: Google, OpenAI, Black Forest Labs (Flux) ya da Ideogram (yurt dışı).',
      'Ödeme: PayTR (Türkiye). Ödeme sırasında e-posta adresiniz, adınız, IP adresiniz, sipariş bilgisi ve girdiyseniz adres ve telefonunuz iletilir.',
      'E-posta: hesap, rapor ve bildirim e-postaları ile ücretsiz test e-postaları (8. bölüm) Resend (yurt dışı) üzerinden gönderilir; e-posta adresiniz ve e-postanın içeriği bu sağlayıcıya iletilir.',
      'Hata izleme: sunucularımızda beklenmeyen bir hata oluştuğunda hata kaydı Sentry’ye (yurt dışı) gönderilir. Kayıt, hatanın teknik ayrıntılarıyla birlikte hataya yol açan isteğin adresini (sorgu parametreleri olmadan), yöntemini ve tarayıcı bilgisi gibi genel istek başlıklarını içerebilir. Çerezler, oturum ve kimlik bilgileri, istekle gönderilen veri ve IP adresiniz kayda eklenmez; varsa hesap kimliğiniz dışındaki kullanıcı bilgileri silinir. Performansı izlemek için isteklerin yaklaşık onda birinin adresi ve süresi de Sentry’ye gönderilir.',
      'Altyapı ve bot koruması: Cloudflare (yurt dışı) sitenin içerik dağıtımını ve saldırılara karşı korumasını sağlar. Ücretsiz AI görünürlük testi, ücretsiz analiz talebi, ücretsiz SEO analizi ve Google İşletme karnesi formlarında bot koruması için Cloudflare Turnstile kullanılır: tarayıcınızda Cloudflare’ın doğrulama betiği çalışır ve doğrulama için IP adresiniz Cloudflare’a iletilir.',
      'Arama motoru bildirimi ve sayfa hızı: sitenizde IndexNow anahtar dosyası varsa yayınlanan yazılarınızın adresi IndexNow servisine (Bing, Yandex gibi arama motorlarının ortak bildirim servisi) bildirilir. Site denetiminde sayfalarınızın adresi hız ölçümü için Google PageSpeed Insights’a gönderilir.',
      'Bağladığınız hizmetler: Google (Search Console, Analytics, Ads, İşletme Profili), Meta (Facebook) ve Apple (App Store Connect, Apple Search Ads, Apple ile giriş) ile veri alışverişi yalnız bu hesapları bağladığınızda ya da Apple ile giriş yaptığınızda, verdiğiniz yetki kapsamında yapılır. Ücretsiz Google İşletme karnesinde aradığınız işletme adı Google Places API’ye gönderilir.',
    ],
    s4: '4. Çerezler ve Benzeri Teknolojiler',
    s4intro: 'Bu sitede kullanılan çerezler ve tarayıcı depolama kayıtları amaçları, süreleri ve kimin yerleştirdiğiyle birlikte aşağıdadır. Analitik ve pazarlama araçları (Google ve Microsoft) yalnız çerez bandında “Kabul et” derseniz yüklenir. “Reddet” derseniz ya da seçim yapmazsanız hiç yüklenmez ve bu araçların ranksup.ai üzerinde daha önce bıraktığı çerezler silinir.',
    s4groups: [
      {
        title: 'Zorunlu (her zaman açık, onay gerektirmez)',
        items: [
          'Oturum ve giriş güvenliği: __Secure-authjs.session-token (30 gün, siteyi kullandıkça yenilenir), __Host-authjs.csrf-token ve __Secure-authjs.callback-url (tarayıcı kapanınca silinir), Google ile girişte __Secure-authjs.state ve __Secure-authjs.pkce.code_verifier (15 dakika). Birinci taraf; yalnız sunucumuz okuyabilir.',
          'Yönetici güvenliği: luviai_admin_unlocked (24 saat, birinci taraf). Yalnız RanksUp yöneticilerinde oluşur.',
          'Çerez tercihiniz: luviai-cookie-consent (tarayıcı depolaması, 12 ay geçerli). Seçiminizi hatırlar; süre dolunca yeniden sorarız.',
          'Altyapı güvenliği: altyapı sağlayıcımız Cloudflare, siteyi bot ve saldırılara karşı korurken gerektiğinde kendi güvenlik çerezlerini (ör. cf_clearance, __cf_bm) yerleştirebilir.',
        ],
      },
      {
        title: 'Kendi ölçümümüz ve arayüz tercihleri (reklam veya analiz şirketleriyle paylaşılmaz)',
        items: [
          // Ortaklik paneli cumlesi NEDEN: davet kaydi ortaga kisisel veri gosterir; okuyan neyin
          // gittigini bilmeli. Alanlar affiliate.service getStats'in ortaga (revealContacts yok)
          // dondurdugu acik alan listesi: 1. seviye etiket, status, clickedAt (kayitta yazilir),
          // signedUpAt, firstPaidAt, commissionUntil, totalCommissionEarned; 2. seviye ayni ama
          // komisyon alanlari yok. Etiket kurali referral-label.ts (14 / 12, alan adi yok). API
          // alan listesi ya da etiket kurali degisirse bu cumle (TR + EN) ve KVKK sayfasi ayni committe.
          'Ortaklık bağlantısı: luvi_ref (60 gün, birinci taraf). Yalnız bir iş ortağının ?ref= bağlantısıyla gelirseniz oluşur; kaydolursanız sizi yönlendiren ortağı komisyon hesabı için belirler. Bu durumda sizi davet eden ortak, ortaklık panelinde adınızı (14 karakterden uzunsa yalnız ilk 12 karakterini; adınız kayıtlı değilse e-posta adresinizin @ işaretinden önceki kısmını aynı kuralla), kayıt ve ilk ödeme tarihinizi, ödeme durumunuzu, komisyon süresinin bitiş tarihini ve ödemelerinizden kazandığı komisyon tutarını görür; e-posta adresinizi görmez. Sizi davet eden kişi de bir ortağın davetlisiyse, o ortak adınızı aynı kuralla, kayıt ve ilk ödeme tarihinizi ve ödeme durumunuzu görür; bu ikinci seviye davetten komisyon ödenmez.',
          'Ana sayfa ölçümü: luvi_lsid ve luvi_utm (tarayıcı depolaması). Ana sayfadaki sayfa görüntüleme, kaydırma derinliği, bölüm görüntüleme ve buton tıklamaları ile kaydın tamamlandığı an kendi sunucumuza kaydedilir. Tarayıcınızda rastgele bir ziyaret kimliği ve kampanya bağlantısıyla geldiyseniz kampanya etiketleri (utm) saklanır; siz tarayıcı verilerini silene kadar kalır. Kayıtlarda IP adresi tutulmaz; sayfa yolu, geldiğiniz adres ve tarayıcı bilgisi (user agent) tutulur.',
          'AI tarayıcı sayacı (ranksup.ai/api/tracker.js): çerez kullanmaz, tarayıcınıza bir şey yazmaz. Yalnız ziyaretçi bir yapay zekâ botuysa ya da ChatGPT, Perplexity, Claude, Gemini veya Copilot gibi bir yapay zekâ asistanından gelmişse açılan sayfanın adresini sunucumuza bildirir. Günlük toplamlar olarak saklanır (asistandan gelen ziyaretlerde en çok açılan 10 sayfa adresiyle birlikte); IP adresi saklanmaz.',
          'Canlı Tarayıcı kodu (müşterinin kendi sitesine kurduğu Cloudflare Worker, WordPress eklentisi ya da nginx kodu): yalnız kendini yapay zekâ botu olarak tanıtan isteklerde açılan sayfanın adresini, yanıt kodunu, tarayıcı bilgisini (user agent) ve isteğin IP adresini sunucumuza iletir. IP adresi yalnız isteğin gerçekten o şirketin botundan gelip gelmediğini şirketlerin yayımladığı resmi IP listeleri ve DNS kaydıyla doğrulamak için kullanılır ve saklanmaz; yalnız doğrulama sonucu ve ağ numarası (ASN) saklanır.',
          'Arayüz tercihleri: dil ve tema seçiminiz, panelde açık bıraktığınız sekme, kapattığınız bildirimler ve ödeme adımı yarıda kalmasın diye geçici sipariş bilgisi (kart bilgisi değil) yalnız tarayıcınızda tutulur.',
        ],
      },
      {
        title: 'Analitik ve pazarlama (yalnız onayınızla)',
        items: [
          'Google Tag Manager ve Google Analytics 4 (Google): ziyaret istatistikleri, yani hangi sayfaların görüntülendiği ve ziyaretlerin nereden geldiği. Çerezler: _ga ve _ga_<kimlik> (2 yıl, ranksup.ai üzerinde).',
          'Google Ads dönüşüm ölçümü ve yeniden pazarlama (Google): reklamlarımızın kayıt ve satın almaya dönüşüp dönüşmediğini ölçmek ve sitemizi ziyaret edenlere Google’da reklam gösterebilmek. Çerezler: _gcl_au ve diğer _gcl_ çerezleri (90 gün, ranksup.ai üzerinde); Google kendi alan adlarında da çerez kullanabilir.',
          'Microsoft Clarity (Microsoft): sayfaların nasıl kullanıldığını anlamak için oturum kaydı (tıklama, kaydırma ve fare hareketleri) ve ısı haritası. Çerezler: _clck (1 yıl) ve _clsk (1 gün) ranksup.ai üzerinde; Microsoft kendi alan adlarında MUID ve CLID gibi çerezler kullanır.',
          'Ekip trafiği işareti: ru_internal (1 yıl, birinci taraf). Yalnız RanksUp yöneticilerinin tarayıcısında, panele giriş yaptıklarında oluşur; müşteri ve ziyaretçi tarayıcılarına yazılmaz. Google Analytics yüklüyse okunur ve ekibimizin kendi ziyaretleri istatistiklerden çıkarılsın diye Google’a “dahili trafik” bilgisi olarak gider.',
          'Bu araçların topladığı veriler yurt dışında yerleşik Google ve Microsoft’a aktarılır.',
        ],
      },
    ],
    s4manageTitle: 'Tercihinizi değiştirme ve onayı geri alma',
    // Geri alma NEDEN diger sekmeleri anlatiyor: lib/consent.ts planConsent + createConsentController
    // (bilesen: cookie-consent.tsx storage olayi, 'sync') etiketleri yuklemis diger acik sekmeleri
    // de yeniler; consent "denied" yuklu Google container'ini durdurmaz, yenilenmeyen sekme
    // cerezsiz olcum gonderirdi. O sekmenin sayfasinda bir form alanina yazildiysa yenileme bir
    // sonraki sayfa gecisine kalir (beforeunload korumasi yok, yarim metin silinmesin). Metin bu
    // ertelemeyi de soyler; "her sekme hemen yenilenir" demez. Kod degisirse metin ayni committe.
    s4manageP: 'Onayınızı istediğiniz zaman aşağıdaki düğmeyle geri alabilir ya da yeniden verebilirsiniz. Geri aldığınızda Google ve Clarity’nin ranksup.ai üzerinde bıraktığı çerezler silinir, sayfa yenilenir ve bu araçlar bir daha yüklenmez. Aynı tarayıcıda bu araçların yüklendiği diğer açık sekmeler de yenilenir; böyle bir sekmede bir form alanına yazdıysanız, yazdıklarınız kaybolmasın diye o sekme bir sonraki sayfa geçişinde yenilenir. Google ve Microsoft’un kendi alan adlarındaki çerezleri tarayıcı ayarlarınızdan silebilirsiniz.',
    s4button: 'Çerez tercihlerini değiştir',
    s4status: {
      unset: 'Bu tarayıcıda kayıtlı bir çerez tercihi yok.',
      granted: 'Bu tarayıcıdaki tercihiniz: kabul edildi.',
      denied: 'Bu tarayıcıdaki tercihiniz: reddedildi.',
    },
    s5: '5. Sosyal Medya Bağlantıları',
    s5p1: 'RanksUp’ın sosyal medya paylaşım özelliği (LinkedIn, X, Bluesky, TikTok, YouTube, Facebook, Instagram, Threads ve Pinterest hesaplarını bağlayıp gönderi yayımlama) kaldırıldı; RanksUp artık bu hesaplarda paylaşım yapmıyor. Özellik kaldırılmadan önce bir hesap bağladıysanız o bağlantıdan aşağıdaki kayıtlar kalmış olabilir. Bu bağlantıların erişim bilgileri artık hiçbir işlemde kullanılmaz.',
    s5items: [
      'Şifreli erişim bilgileri (OAuth access_token ve refresh_token, AES-256-GCM ile şifreli)',
      'Bağlı hesabın adı ve profil görselinin adresi',
      'Hazırlanan ve paylaşılan gönderilerin metni ve medya bağlantıları; paylaşılanların bağlantısı ve platformdaki kimliği',
    ],
    s5p2: 'Bu kayıtlar ilgili siteyi sildiğinizde hemen silinir. Hesabınızı sildiğinizde erişim bilgileri, hesap adı ve profil görseli hemen silinir; kalan kayıtlar 30 gün sonra kalıcı olarak silinir. Daha erken silinmesini isterseniz kvkk@luvihost.com adresine yazabilirsiniz. Bağlantıyı ilgili platformun hesap ayarlarındaki bağlı uygulamalar bölümünden de kaldırabilirsiniz. Reklam yönetimi için bağlanan Google Ads ve Meta (Facebook) reklam hesabı bağlantıları ayrı bir özelliktir; bu bölüm onları kapsamaz.',
    s6: '6. Yapay Zeka Üretim Sistemleri',
    s6p: 'İçerik üretimi için Anthropic Claude, Google Gemini ve OpenAI ile iletişim kurulur. Kullanıcı içeriği yalnızca o üretim için gönderilir, model eğitiminde kullanılmaz (her sağlayıcının "no-train" politikalarına uygun çağrı yapılır). Kendi yapay zekâ sağlayıcı anahtarınızı girdiyseniz ilgili çağrılar sizin anahtarınızla yapılır. Makale görselleri seçili görsel üreticisinde (Google, OpenAI, Black Forest Labs Flux ya da Ideogram) üretilir; bu üreticiye yalnızca makalenin başlığını içeren görsel tarifi gönderilir. AI görünürlük ölçümünde kullanılan sağlayıcılar 3. bölümde yazar. RanksUp Video’da yalnızca makalenizin metni, video metnini çıkarmak için Anthropic Claude’a gönderilir; site ve ürün tanıtım videolarında bunun yerine sitenizin kendi sayfasının metni (ve site tanıtımında RanksUp’taki marka profilinizin özeti) gönderilir. Logonuz, ürün görselleriniz ve marka renginiz yapay zekâ sağlayıcısına gönderilmez, videonun kendisi sunucularımızda üretilir.',
    s7: '7. Haklarınız (KVKK)',
    s7items: [
      'Verilerinize erişim talep etme',
      'Düzeltme talep etme',
      'Silme talep etme: hesabınızı mobil uygulamada “Hesabı sil”, web panelinde “Hesabım & Abonelik” sayfasından silebilirsiniz. Erişim hemen kapanır, aboneliğiniz iptal edilir; verileriniz 30 gün sonra geri dönüşsüz silinir. Fatura ve ödeme kayıtları, vergi ve ticaret mevzuatı gereği saklanması zorunlu olduğundan kişisel bağlantısı kaldırılarak saklanır.',
      // Panelde/API'de dis aktarma ucu yok (28.10.2026): kopya elle hazirlanir
      'Verilerinizin bir kopyasını isteme: kvkk@luvihost.com adresine yazdığınızda verilerinizin bir kopyası elle hazırlanarak size e-postayla iletilir',
    ],
    s8: '8. Ücretsiz Araçlar (Hesabı Olmayan Ziyaretçiler)',
    s8intro: 'Ücretsiz AI görünürlük testini ya da ücretsiz Google İşletme karnesini hesap açmadan kullanırsanız aşağıdaki veriler işlenir.',
    s8items: [
      'Ücretsiz AI görünürlük testi: girdiğiniz alan adı, sitenizin ana sayfasından tespit edilen marka adı ve sektör, ölçüm sonuçları ve IP adresinizin geri döndürülemez biçimde özetlenmiş (hash) hâli kaydedilir. IP özeti kötüye kullanımı önlemek ve test hakkını sınırlamak için kullanılır; 30 Kasım 2026’dan sonra yapılan testlerde ayrıca aynı kaynaktan (aynı IP özetiyle) yapılan testleri birlikte görüp size uygun dönüş yapabilmek için kullanılır (örneğin birden çok siteyi test eden bir ajansa ajans koşullarını iletmek). Bu birlikte görme yalnız RanksUp yöneticilerine açıktır ve IP özetinin kendisi gösterilmez; ham IP adresiniz bu kayıtta tutulmaz. Marka adı, alan adı, sektör ve test soruları ölçüm için 3. bölümde sayılan yapay zekâ sağlayıcılarına gönderilir.',
      'Sonucu görmek için e-posta: ücretsiz testin sonucu e-posta adresinizi yazdıktan sonra gösterilir. Bu adres ve isteğe bağlı ticari ileti onayınız test kaydıyla birlikte saklanır; sonucu göstermek ve bu testle ilgili sizinle iletişim kurmak için kullanılır. Ticari ileti onayı verdiyseniz yapay zekâ görünürlüğüyle ilgili bilgilendirme ve kampanya e-postaları da gönderilebilir; onayınızı kvkk@luvihost.com adresinden geri alabilirsiniz.',
      'Tekrar ölçüm e-postaları: test sonucunda e-posta adresinizi bırakıp onay kutusunu işaretlerseniz e-posta adresiniz, test ettiğiniz alan adı, marka adı ve sektör, dil tercihiniz, onay zamanınız ve size gönderilen e-postaların kaydı saklanır. Önce bir onay e-postası gönderilir; içindeki bağlantıyla aboneliği onaylamazsanız başka e-posta gönderilmez. Onaylarsanız sitenizin AI görünürlüğü 15, 30, 60 ve 90. günlerde yeniden ölçülür ve sonuç size e-postayla gönderilir; dört ölçümden sonra e-postalar kendiliğinden durur. Aynı e-posta adresiyle RanksUp’a kaydolursanız da durur.',
      'Abonelikten çıkma: her e-postadaki “Aboneliği iptal et” bağlantısıyla istediğiniz an çıkabilirsiniz; çıktığınızda size bu kapsamda bir daha e-posta gönderilmez.',
      'Saklama: ücretsiz test kayıtları ile e-posta aboneliği kaydı (e-posta adresi ve alan adı) belirli bir süre sonunda ya da abonelikten çıktığınızda kendiliğinden silinmez. Silinmesini kvkk@luvihost.com adresine yazarak isteyebilirsiniz. Aynı e-posta adresiyle RanksUp hesabı açıp hesabınızı silerseniz abonelik kaydınız ve gönderilen e-postaların kaydı hesabınızla birlikte silinir.',
      'Ücretsiz SEO analizi (ranksup.ai/seo-analizi): girdiğiniz alan adı, analiz sonucu ve IP adresinizin özetlenmiş (hash) hâli kaydedilir; sonucu görmek için yazdığınız e-posta adresi ve isteğe bağlı ticari ileti onayınız da saklanır. Sitenizin en fazla 10 sayfası RanksUpBot ile okunur, ana sayfa adresi hız ölçümü için Google PageSpeed Insights’a gönderilir. E-posta adresiniz sonucu göstermek ve bu analizle ilgili size ulaşmak için kullanılır; ticari ileti onayı vermediyseniz kampanya e-postası gönderilmez. Kayıtlar kendiliğinden silinmez; silinmesini kvkk@luvihost.com adresinden isteyebilirsiniz.',
      'Ücretsiz analiz talebi (ranksup.ai/ucretsiz-analiz): bu formda ölçüm yapılmaz; girdiğiniz alan adı, sitenizin ana sayfasından okunan başlık ve marka adı, IP adresinizin özetlenmiş (hash) hâli ve sizi yönlendiren sitenin adı (ör. reklamın yayımlandığı site) kaydedilir. Taramayı başlattığınızda e-posta adresinizi bırakmasanız da bu kayıt oluşur; e-posta bırakmayan işletmelere sitelerindeki iletişim bilgileri üzerinden ulaşabiliriz. E-posta adresinizi ve isteğe bağlı ticari ileti onayınızı bırakırsanız analizi ekibimiz hazırlayıp bu adrese gönderir.',
      'Ücretsiz Google İşletme karnesi: aradığınız işletme adı Google Places API’ye gönderilir; Google’dan gelen puan, yorum ve çalışma saati gibi bilgiler saklanmaz. Günlük kullanım hakkını izlemek için IP adresinizin özetlenmiş (hash) hâli 3 gün tutulur.',
    ],
    s9: '9. İletişim',
    s9label: `Veri sorumlusu: ${SATICI.ad} (RanksUp’ı işleten şahıs işletmesi), ${SATICI.adres}. E-posta: `,
  },
  en: {
    backHome: '← Back to home',
    titleA: 'Privacy',
    titleB: 'Policy',
    effective: 'Effective: April 27, 2026',
    updated: 'Last updated: December 26, 2026',
    changeNote: 'Change (December 26, 2026): the free analysis request and free SEO analysis forms were added to the forms that use Cloudflare Turnstile bot verification. December 24, 2026: section 9 now names the data controller as the sole proprietorship operating RanksUp, with its address (previously only the brand name was given). December 1, 2026: the free analysis request form (ranksup.ai/ucretsiz-analiz) was added to section 8: the domain, the title and brand name read from the home page, the IP hash and the referring site are stored when the scan starts, even without an e-mail address. November 30, 2026: in section 8, a new purpose was added to the free test IP hash for tests made after this date: seeing tests from the same source together to follow up appropriately (visible to administrators only; the IP hash itself is not shown). November 29, 2026: the ru_internal marker, set only in RanksUp administrators’ browsers, was added to the analytics group in section 4 (so that the team’s own visits stay out of the statistics). November 25, 2026: the free SEO analysis was added to section 8 (domain, analysis result, IP hash, the e-mail entered to see the result and optional consent to commercial e-mails; the home page address goes to Google PageSpeed Insights for the speed measurement). November 16, 2026: DataForSEO (Estonia, EU) was added to section 3 for Google AI Mode and AI Overviews measurement; only the measurement questions are sent to it. Previous change: rewrote the cookie section (the tools we use, their purposes and durations, and how to withdraw consent); added the account deletion paths (mobile app and web dashboard) and how invoices and payment records are kept after deletion; updated the section on the removed social media connections and removed AI providers we no longer use (HeyGen, Runway, ElevenLabs) from the list; corrected the data use section (2) to state that data is shared for marketing only through the Google ad tags that load with your consent (conversion measurement and remarketing); added to the partner link (luvi_ref) item in the cookie section what the partner who invited you sees about you in their partner dashboard; added the brand details read from your site and the video files produced for RanksUp Video (section 1) and the use of AI for the video text (section 6); on the same day the page text and product image read for site and product promo videos were added to these two sections. October 28, 2026: section 3 now lists every service provider data is transferred to (OpenAI, Perplexity, xAI and DeepSeek used for AI visibility measurement, image generators, payments, e-mail, error monitoring, bot protection, search engine notification and page speed measurement); connected accounts and Sign in with Apple were added to section 1; a new section 8 covers the free tools used by visitors without an account, and the contact section is now section 9; the “data portability (JSON export)” item in section 7 was corrected: a copy of your data is sent by e-mail on request (there is no automatic export in the dashboard). November 2, 2026: because Grok (xAI) and DeepSeek may now also search the web while answering in AI visibility measurement, the related sentence in section 6 now covers all six services; the data sent and the list of providers did not change. The same day, the cookie section now explains that the Live Crawler code a customer installs on their own site sends the IP address of requests that identify themselves as an AI bot for verification only, and that the IP is not stored. November 11, 2026: Meta (Muse, US) was added to the services used for AI visibility measurement (section 3); Meta receives the same data as the other services (brand name, domain, sector, competitors’ names if any and the measurement questions).',
    s1: '1. Data Collected',
    s1items: [
      'Account info: email, name, profile photo if any',
      'Sign in with Apple (mobile app): the e-mail address Apple shares (it may be an Apple private relay address), the name you share on first sign-in and your Apple user ID; plus an Apple refresh token (AES-256-GCM encrypted) so that the Apple session can be revoked when you delete your account',
      'Site info: URL, brand name, niche',
      'Services you connect (only if you connect them): Google Search Console and Google Analytics 4 connection tokens and the search performance and traffic data read from those accounts; Google Ads and Meta (Facebook) ad account connection tokens, the ad account and Facebook Page ID you select and ad campaign data; the API keys you enter for App Store Connect and Apple Search Ads and app, review and ad campaign data; your own AI provider keys. All connection credentials are stored encrypted with AES-256-GCM',
      'Google Business Profile: your business’s Google Maps ID (place_id). Ratings, reviews, opening hours and similar details read from Google are not stored; they are read again on every audit. If you connect profile management, the access token (encrypted), the Google account and location IDs and your profile name are stored; when you ask for a review reply draft, the review text and rating are sent to an AI provider to prepare the draft, and the draft is not published until you approve it',
      'Publish target credentials (WordPress, FTP/SFTP, cPanel, GitHub, Webflow, Ghost and other targets; AES-256-GCM encrypted)',
      'Payment data is stored at PayTR; we do not hold card numbers',
      'RanksUp Video: when you request a video, the name, logo and theme colour read from the public pages of your site; for a site or product promo video also the text of your home page or of the product/service page you name and the product image; plus the produced video file and cover image. Video files are stored on our servers under a hard-to-guess link that anyone with the link can open; they are deleted when you delete the video or the site, and when your account is permanently deleted',
    ],
    s2: '2. Data Use',
    s2p: 'Your account, site, connection and payment details (section 1) are used to provide the service: AI content generation, SEO audits, GSC analysis and publish automation. Your data is not sold to third parties. Data is shared for marketing and remarketing only through the Google tags that load if you click “Accept” in the cookie banner: Google Ads conversion measurement and remarketing measure whether our ads lead to sign-ups and purchases and let Google show our ads to people who visited our site. The analytics tools (Google Analytics 4, Microsoft Clarity) also load only with this consent; if you do not accept, none of them load. Section 4 lists these tools, their cookies and how to withdraw your consent.',
    s3: '3. Data Processing Location',
    s3p: 'Our servers are in the LuviHost Istanbul data center. Backups are kept on S3-compatible storage in the Frankfurt region. To provide the service, data is transferred to the service providers below, only for the stated purpose. Most of these providers are based outside Turkey; in that case your data is transferred abroad.',
    s3items: [
      'AI visibility measurement: your brand name, domain, sector, your competitors’ names if any and the questions asked in the measurement are sent to Anthropic (Claude, US), Google (Gemini, US), OpenAI (ChatGPT, US), Perplexity (US), xAI (Grok, US), DeepSeek (China) and Meta (Muse, US) to measure whether your brand appears in AI assistants’ answers. The same transfer happens in the free AI visibility test used by visitors without an account (section 8). All of these services may search the web while answering. For Google AI Mode and Google AI Overviews measurement, only the measurement questions are sent to DataForSEO (Estonia, EU), which runs the search on Google from Turkey and returns the result to us; this measurement is not part of the free test.',
      'Content and image generation: your site and brand details, keywords and content drafts are sent to Anthropic, Google and OpenAI (US) (section 6). For an article image, an image prompt containing the article title is sent to the selected image generator: Google, OpenAI, Black Forest Labs (Flux) or Ideogram (outside Turkey).',
      'Payments: PayTR (Turkey). At checkout your e-mail address, name, IP address, order details and, if you entered them, your address and phone number are passed on.',
      'E-mail: account, report and notification e-mails and the free test e-mails (section 8) are sent through Resend (outside Turkey); your e-mail address and the e-mail content are passed to this provider.',
      'Error monitoring: when an unexpected error occurs on our servers, an error report is sent to Sentry (outside Turkey). Besides the technical details of the error, the report may contain the address (without query parameters), method and general headers (e.g. browser details) of the request that caused it. Cookies, session and authentication data, submitted request data and your IP address are not added to the report; user details other than your account ID are removed. To monitor performance, the address and duration of about one in ten requests are also sent to Sentry.',
      'Infrastructure and bot protection: Cloudflare (outside Turkey) delivers the site and protects it against attacks. The free AI visibility test, free analysis request, free SEO analysis and Google Business scorecard forms use Cloudflare Turnstile for bot protection: Cloudflare’s verification script runs in your browser and your IP address is passed to Cloudflare for the check.',
      'Search engine notification and page speed: if your site hosts an IndexNow key file, the address of your published articles is reported to the IndexNow service (a shared notification service of search engines such as Bing and Yandex). During site audits your page addresses are sent to Google PageSpeed Insights for speed measurement.',
      'Services you connect: data is exchanged with Google (Search Console, Analytics, Ads, Business Profile), Meta (Facebook) and Apple (App Store Connect, Apple Search Ads, Sign in with Apple) only when you connect these accounts or sign in with Apple, within the permissions you grant. In the free Google Business scorecard, the business name you search for is sent to the Google Places API.',
    ],
    s4: '4. Cookies and Similar Technologies',
    s4intro: 'Below are the cookies and browser storage entries this site uses, with their purpose, duration and who sets them. Analytics and marketing tools (Google and Microsoft) are loaded only if you click “Accept” in the cookie banner. If you click “Decline” or make no choice, they are never loaded, and the cookies they previously left on ranksup.ai are deleted.',
    s4groups: [
      {
        title: 'Strictly necessary (always on, no consent needed)',
        items: [
          'Session and sign-in security: __Secure-authjs.session-token (30 days, renewed as you use the site), __Host-authjs.csrf-token and __Secure-authjs.callback-url (deleted when you close the browser), and during Google sign-in __Secure-authjs.state and __Secure-authjs.pkce.code_verifier (15 minutes). First-party; only our server can read them.',
          'Admin security: luviai_admin_unlocked (24 hours, first-party). Set only for RanksUp administrators.',
          'Your cookie choice: luviai-cookie-consent (browser storage, valid for 12 months). Remembers your choice; we ask again when it expires.',
          'Infrastructure security: our infrastructure provider Cloudflare may set its own security cookies (e.g. cf_clearance, __cf_bm) when protecting the site against bots and attacks.',
        ],
      },
      {
        title: 'Our own measurement and interface preferences (not shared with advertising or analytics companies)',
        items: [
          'Partner link: luvi_ref (60 days, first-party). Set only if you arrive through a partner’s ?ref= link; if you sign up, it identifies the referring partner for their commission. In that case, the partner who invited you sees in their partner dashboard your name (only its first 12 characters if it is longer than 14; if no name is saved, the part of your e-mail address before the @ sign, under the same rule), your sign-up and first payment dates, your payment status, the end date of their commission period and the commission they earned from your payments; they do not see your e-mail address. If the person who invited you was themselves invited by a partner, that partner sees your name under the same rule, your sign-up and first payment dates and your payment status; no commission is paid on this second-level referral.',
          'Home page measurement: luvi_lsid and luvi_utm (browser storage). Page views, scroll depth, section views and button clicks on the home page, and the moment sign-up completes, are recorded on our own server. A random visit ID and, if you arrived through a campaign link, the campaign tags (utm) are kept in your browser until you clear your browser data. The records do not contain your IP address; they contain the page path, the address you came from and your browser’s user agent.',
          'AI crawler counter (ranksup.ai/api/tracker.js): uses no cookies and stores nothing in your browser. Only if the visitor is an AI bot, or arrived from an AI assistant such as ChatGPT, Perplexity, Claude, Gemini or Copilot, it reports the address of the opened page to our server. It is stored as daily totals (with the 10 most opened page addresses for visits from assistants); IP addresses are not stored.',
          'Live Crawler code (the Cloudflare Worker, WordPress plugin or nginx snippet a customer installs on their own site): only for requests that identify themselves as an AI bot, it sends the opened page address, the response code, the browser information (user agent) and the request’s IP address to our server. The IP address is used only to check, against the official IP lists and DNS records published by the companies, whether the request really comes from that company’s bot, and it is not stored; only the verification result and the network number (ASN) are stored.',
          'Interface preferences: your language and theme, the tab you left open in the dashboard, notices you dismissed and, so that checkout is not interrupted, temporary order details (not card details) are kept only in your browser.',
        ],
      },
      {
        title: 'Analytics and marketing (only with your consent)',
        items: [
          'Google Tag Manager and Google Analytics 4 (Google): visit statistics, i.e. which pages are viewed and where visits come from. Cookies: _ga and _ga_<id> (2 years, on ranksup.ai).',
          'Google Ads conversion measurement and remarketing (Google): to measure whether our ads lead to sign-ups and purchases, and to be able to show ads on Google to people who visited our site. Cookies: _gcl_au and other _gcl_ cookies (90 days, on ranksup.ai); Google may also use cookies on its own domains.',
          'Microsoft Clarity (Microsoft): session recordings (clicks, scrolling and mouse movements) and heatmaps to understand how pages are used. Cookies: _clck (1 year) and _clsk (1 day) on ranksup.ai; Microsoft uses cookies such as MUID and CLID on its own domains.',
          'Team traffic marker: ru_internal (1 year, first-party). Set only in RanksUp administrators’ browsers when they sign in to the dashboard; never written to customers’ or visitors’ browsers. If Google Analytics is loaded, it is read and sent to Google as “internal traffic” so that our team’s own visits are left out of the statistics.',
          'Data collected by these tools is transferred to Google and Microsoft, which are based outside Turkey.',
        ],
      },
    ],
    s4manageTitle: 'Changing your choice and withdrawing consent',
    s4manageP: 'You can withdraw or give your consent again at any time with the button below. When you withdraw, the cookies Google and Clarity left on ranksup.ai are deleted, the page reloads and these tools are not loaded again. Other open tabs in the same browser that loaded these tools also reload; if you typed into a form field in such a tab, that tab reloads at its next page change so that what you typed is not lost. Cookies on Google’s and Microsoft’s own domains can be deleted in your browser settings.',
    s4button: 'Change cookie preferences',
    s4status: {
      unset: 'No cookie choice is saved in this browser.',
      granted: 'Your choice in this browser: accepted.',
      denied: 'Your choice in this browser: declined.',
    },
    s5: '5. Social Media Connections',
    s5p1: 'RanksUp’s social media posting feature (connecting LinkedIn, X, Bluesky, TikTok, YouTube, Facebook, Instagram, Threads and Pinterest accounts to publish posts) has been removed; RanksUp no longer posts to these accounts. If you connected an account before the feature was removed, the records below may remain from that connection. The access credentials of these connections are no longer used for anything.',
    s5items: [
      'Encrypted access credentials (OAuth access_token and refresh_token, AES-256-GCM encrypted)',
      'The connected account’s name and the address of its profile image',
      'The text and media links of drafted and shared posts; for shared posts, their link and ID on the platform',
    ],
    s5p2: 'These records are deleted immediately when you delete the related site. When you delete your account, the access credentials, account name and profile image are deleted immediately, and the remaining records are permanently deleted 30 days later. To have them deleted sooner, write to kvkk@luvihost.com. You can also remove the connection in the connected apps section of the platform’s account settings. Google Ads and Meta (Facebook) ad account connections made for ad management are a separate feature and are not covered by this section.',
    s6: '6. AI Generation Systems',
    s6p: 'Content generation uses Anthropic Claude, Google Gemini and OpenAI. User content is sent only for that generation request and is not used for model training (each provider is called following its "no-train" policy). If you entered your own AI provider key, the related calls are made with your key. Article images are generated by the selected image generator (Google, OpenAI, Black Forest Labs Flux or Ideogram); only an image prompt containing the article title is sent to it. The providers used for AI visibility measurement are listed in section 3. For RanksUp Video only your article text is sent to Anthropic Claude to extract the video text; for site and product promo videos the text of your own site’s page (and, for a site promo, the summary of your brand profile in RanksUp) is sent instead. Your logo, product images and brand colour are not sent to any AI provider, and the video itself is produced on our servers.',
    s7: '7. Your Rights (GDPR/KVKK)',
    s7items: [
      'Request access to your data',
      'Request correction',
      'Request deletion: delete your account in the mobile app (“Delete account”) or on the dashboard’s account & subscription page. Access ends immediately and your subscription is canceled; your data is permanently removed 30 days later. Invoices and payment records are retained with the personal link removed, as tax and commercial law require.',
      'Request a copy of your data: write to kvkk@luvihost.com and a copy of your data is prepared manually and sent to you by e-mail',
    ],
    s8: '8. Free Tools (Visitors Without an Account)',
    s8intro: 'If you use the free AI visibility test or the free Google Business scorecard without an account, the data below is processed.',
    s8items: [
      'Free AI visibility test: the domain you enter, the brand name and sector detected from your home page, the measurement results and an irreversibly summarised (hashed) form of your IP address are stored. The IP hash is used to prevent abuse and to limit the number of tests; for tests made after November 30, 2026 it is also used to see tests made from the same source (the same IP hash) together so we can follow up appropriately (for example, offering agency terms to an agency that tests several sites). Only RanksUp administrators can see this grouping, and the IP hash itself is not shown; your raw IP address is not kept in this record. The brand name, domain, sector and test questions are sent to the AI providers listed in section 3 for the measurement.',
      'E-mail to see the result: the free test result is shown after you enter your e-mail address. This address and your optional commercial e-mail consent are stored with the test record and used to show the result and to contact you about this test. If you gave commercial e-mail consent, we may also send information and campaign e-mails about AI visibility; you can withdraw consent by writing to kvkk@luvihost.com.',
      'Re-test e-mails: if you leave your e-mail address after the test and tick the consent box, your e-mail address, the tested domain, brand name and sector, your language, the time of your consent and a record of the e-mails sent to you are stored. A confirmation e-mail is sent first; unless you confirm the subscription with its link, no further e-mails are sent. If you confirm, your site’s AI visibility is measured again on days 15, 30, 60 and 90 and the result is e-mailed to you; the e-mails stop on their own after the four measurements. They also stop if you sign up to RanksUp with the same e-mail address.',
      'Unsubscribing: you can unsubscribe at any time with the “Aboneliği iptal et” (Unsubscribe) link in every e-mail; after that you receive no more e-mails of this kind.',
      'Retention: free test records and the e-mail subscription record (e-mail address and domain) are not deleted automatically after a set period or when you unsubscribe. You can ask for them to be deleted by writing to kvkk@luvihost.com. If you open a RanksUp account with the same e-mail address and later delete it, your subscription record and the record of e-mails sent are deleted together with your account.',
      'Free SEO analysis (ranksup.ai/seo-analizi): the domain you enter, the analysis result and a hashed form of your IP address are stored, together with the e-mail address you enter to see the result and your optional consent to commercial e-mails. Up to 10 pages of your site are read by RanksUpBot and the home page address is sent to Google PageSpeed Insights for the speed measurement. Your e-mail address is used to show the result and to contact you about this analysis; without consent to commercial e-mails you receive no campaign e-mails. The records are not deleted automatically; you can ask for deletion at kvkk@luvihost.com.',
      'Free analysis request (ranksup.ai/ucretsiz-analiz): no measurement runs on this form; the domain you enter, the title and brand name read from your home page, a hashed form of your IP address and the name of the site that referred you (for example, the site showing the ad) are stored. This record is created when you start the scan, even if you do not leave your e-mail address; we may contact businesses that leave no e-mail through the contact details on their own site. If you leave your e-mail address and optional consent to commercial e-mails, our team prepares the analysis and sends it to that address.',
      'Free Google Business scorecard: the business name you search for is sent to the Google Places API; ratings, reviews, opening hours and similar details returned by Google are not stored. A hashed form of your IP address is kept for 3 days to track the daily allowance.',
    ],
    s9: '9. Contact',
    s9label: `Data controller: ${SATICI.ad} (sole proprietorship operating RanksUp), ${SATICI.adres}, Türkiye. Email: `,
  },
} as const;

/** Durum satiri: bant bu sekmede karar verince (CONSENT_CHANGE_EVENT) ya da baska sekmede (storage) yeniden okunur */
function subscribeConsent(callback: () => void) {
  window.addEventListener(CONSENT_CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CONSENT_CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}
const consentSnapshot = (): ConsentState => readConsent(browserConsentStorage, Date.now());
// Sunucuda tercih bilinmez: durum satiri yalniz istemcide cizilir
const consentServerSnapshot = (): ConsentState | null => null;

export default function PrivacyPage() {
  const { locale } = useT();
  const d = CONTENT[locale];
  const consent = useSyncExternalStore<ConsentState | null>(subscribeConsent, consentSnapshot, consentServerSnapshot);

  return (
    <main className="relative">
      <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="hidden" />
      </div>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 prose dark:prose-invert">
        <Link href="/" className="text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground">{d.backHome}</Link>
        <h1 className="text-vitrin-2 mt-8 mb-6">
          <span className="text-foreground">
            {d.titleA}
          </span>{' '}
          {d.titleB}
        </h1>
        <p className="text-sm text-muted-foreground mb-1">{d.effective}</p>
        <p className="text-sm text-muted-foreground mb-1">{d.updated}</p>
        <p className="text-sm text-muted-foreground mb-8">{d.changeNote}</p>

        <h2 className="text-xl font-bold mt-8 mb-3">{d.s1}</h2>
        <ul className="space-y-1 text-sm">
          {d.s1items.map((it) => <li key={it}>• {it}</li>)}
        </ul>

        <h2 className="text-xl font-bold mt-8 mb-3">{d.s2}</h2>
        <p className="text-sm text-muted-foreground">{d.s2p}</p>

        <h2 className="text-xl font-bold mt-8 mb-3">{d.s3}</h2>
        <p className="text-sm text-muted-foreground">{d.s3p}</p>
        <ul className="space-y-1 text-sm mt-2">
          {d.s3items.map((it) => <li key={it}>• {it}</li>)}
        </ul>

        {/* id="cerezler": cerez bandindaki baglanti buraya iner (cookie-consent.tsx) */}
        <h2 id="cerezler" className="text-xl font-bold mt-8 mb-3 scroll-mt-24">{d.s4}</h2>
        <p className="text-sm text-muted-foreground">{d.s4intro}</p>
        {d.s4groups.map((g) => (
          <div key={g.title}>
            <h3 className="text-base font-semibold mt-6 mb-2">{g.title}</h3>
            <ul className="space-y-1 text-sm">
              {g.items.map((it) => <li key={it}>• {it}</li>)}
            </ul>
          </div>
        ))}
        <h3 className="text-base font-semibold mt-6 mb-2">{d.s4manageTitle}</h3>
        <p className="text-sm text-muted-foreground">{d.s4manageP}</p>
        <div className="not-prose mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => openCookiePreferences()}>
            {d.s4button}
          </Button>
          {consent && (
            <span className="text-sm text-muted-foreground" aria-live="polite">
              {d.s4status[consent]}
            </span>
          )}
        </div>

        {/* Bolum 5 NEDEN boyle: sosyal medya modulu (OAuth baglantilari, TikTok yayini,
            "Sosyal Kanallar" ayari) 0db5a1c'de kaldirildi; eski metin hala baglanildigini ve
            panelden baglanti kesilebildigini soyluyordu. "Sosyal medya hesabina hic baglanmaz"
            DENMEZ: Meta Ads baglantisi Facebook Login ile Sayfa izni ister (oauth/meta-permissions.ts);
            o reklam ozelligi suruyor, bolum onu kapsamaz. social_channels / social_posts
            tablolari silinmedi (migration ayri karar): kayitlari kalmis olabilecek kullaniciya
            ne kaldigi ve nasil silindigi yazilir. Kod: kimlik bilgisini okuyan yer yok;
            site silme (sites.service siteRemovalSteps) kanallari ve gonderileri siler; hesap
            silme (me/account-deletion.service freezeAccountData) erisim bilgisini, hesap adini
            ve gorselini hemen bosaltir, account-purge.plan 30 gun sonra satirlari siler.
            Bolum 6: HeyGen, Runway ve ElevenLabs (video/ses) ayni committe kaldirildi; kodda
            cagrisi yok. */}
        <h2 className="text-xl font-bold mt-8 mb-3">{d.s5}</h2>
        <p className="text-sm text-muted-foreground">{d.s5p1}</p>
        <ul className="space-y-1 text-sm mt-2">
          {d.s5items.map((it) => <li key={it}>• {it}</li>)}
        </ul>
        <p className="text-sm text-muted-foreground mt-2">{d.s5p2}</p>

        <h2 className="text-xl font-bold mt-8 mb-3">{d.s6}</h2>
        <p className="text-sm text-muted-foreground">{d.s6p}</p>

        <h2 className="text-xl font-bold mt-8 mb-3">{d.s7}</h2>
        <ul className="space-y-1 text-sm">
          {d.s7items.map((it) => <li key={it}>• {it}</li>)}
        </ul>

        {/* id="ucretsiz-araclar": ucretsiz test / karne ziyaretcileri icin dogrudan baglanti verilebilsin */}
        <h2 id="ucretsiz-araclar" className="text-xl font-bold mt-8 mb-3 scroll-mt-24">{d.s8}</h2>
        <p className="text-sm text-muted-foreground">{d.s8intro}</p>
        <ul className="space-y-1 text-sm mt-2">
          {d.s8items.map((it) => <li key={it}>• {it}</li>)}
        </ul>

        <h2 className="text-xl font-bold mt-8 mb-3">{d.s9}</h2>
        <p className="text-sm text-muted-foreground">
          {d.s9label}<a href="mailto:kvkk@luvihost.com" className="text-brand-vivid underline-offset-2 hover:underline">kvkk@luvihost.com</a>
        </p>
      </div>
    </main>
  );
}
