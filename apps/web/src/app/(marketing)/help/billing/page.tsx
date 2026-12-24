import { CreditCard } from 'lucide-react';
import { HelpArticle, Step, Tip } from '@/components/help-article';
import { yardimMeta } from '../yardim-meta';

export const metadata = yardimMeta('billing', 'Plan, fatura, iptal ve kotalar · RanksUp Yardım', 'RanksUp\'ta plan seçimi, ödeme geçmişi, iptal ve kotalar: Abonelik sayfasından neyi nasıl yönetirsin?');

// Kodla dogrulandi (Ekim 2026):
//  - Iade kurali Kullanim Sartlari md. 4 ile ayni (terms/page.tsx); eski
//    "ilk 7 gun kosulsuz iade" vaadi hicbir yerde gecmiyordu. Iade otomatik
//    degil (billing/page.tsx notu).
//  - Plan satin alininca hemen etkinlesir (paytr.service activateSubscription);
//    "downgrade ay sonu" diye bir zamanlama yok.
//  - Fatura gecmisi: tarih, aciklama, TL tutar, durum (billing/page.tsx). PDF
//    indirme ve TCKN/VKN alani yok — eski metin bunlari vaat ediyordu.
//  - Kota sayaclari takvim ayi basinda sifirlanir (quota.service
//    maybeReset*); deneme hesabinin 2 makalesi sifirlanmaz.
//  - Gunluk otomatik AI olcumu KAPALI; olcum kullanici tetikli, haftada bir.
//  - Haftalik hak hesap basina (measurement-allowance.service kv anahtari
//    ai-olcum:<userId>), tum siteler ortak. Plan listesindeki calistirma sayisi
//    bir olcum hakki degil aylik TAVAN (QuotaService citationTests): AI testi 1,
//    Prompt Lab'de her soru ve her dal 1. Panelin "Tumunu calistir" dugmesi tek
//    olcumde en fazla 25 soru calistirir (prompt-lab-panel runAllPrompts limit).
//    Eski liste "20 calistirma" diyordu ve ayda 20 olcum gibi okunuyordu.
//  - 11.11.2026 paket yapisi (api plans.ts): uc ucretli plan — Baslangic (eski Buyume;
//    makale uretimi yok, 4 asistan), Profesyonel, Kurumsal (teklifle; eski Ajans
//    ozellikleri bu planda). Ajans satistan kalkti, listede yok. Liste satistaki
//    planlari (publicPlans) ve plan basina asistan sayisini yazar; public-docs.spec.ts denetler.
//  - 11.11.2026 maliyet sinirlari (sahip: "zarar etmeyelim"): AI butcesi AI gorunurluk olcumu
//    disindaki her AI harcamasini sayar; dolunca makale uretimi (kullanicinin baslattigi +
//    takvim), ceviri ve Asistan durur (api quota.service SPEND_CAP_USD, enforceAiCostBudget /
//    aiBudgetBlock). Asistan 18.11.2026'dan beri musteriye kapali (api chat/chat-access.ts):
//    mesaj hakki maddesi kaldirildi, sayilar plans.ts chatMessagesPerMonth'ta durur.
export default function Page() {
  return (
    <HelpArticle slug="billing"
      icon={CreditCard}
      badge="Faturalama"
      title="Plan, fatura, iptal, kotalar"
      intro="Plan seçimi, ödeme geçmişi, iptal ve kotalar — hepsi panelindeki Abonelik sayfasından yönetilir."
    >
      {/* Fiyat YAZILMAZ — tek kaynak /pricing (api plans.ts monthly_try). Burada elle yazilan
          tutarlar bayatliyordu (₺1.499 / ₺4.999 ... gercegin bes'te biriydi). Kotalar plans.ts ile ayni.
          24.12.2026: fiyatlar sabit TL, KDV dahil (32 sayili Karar md. 4/g); kur cumlesi kalkti.
          Ayrica "post" ve "video" kotalari urunden kaldirilmisti, burada
          hala satiliyordu. */}
      <h2>Planlar</h2>
      <p>
        Her planda her site 7 günde 1, ayda en fazla 4 kez ölçülür; planlar ölçüm sıklığında değil, site ve soru sayısında ayrışır. Aylık çalıştırma tavanı haftalık ölçümü kesmeyecek kadar yüksektir; dal ölçümü gibi çok çalıştırma kullanan işlerde devreye girer
        (ayrıntı aşağıda, <a href="#kotalar">Kotalar</a> bölümünde).
      </p>
      <ul>
        <li><strong>Ücretsiz Deneme</strong> — 2 makale + 3 AI görünürlük çalıştırması (haftada en fazla 1 ölçüm) + 4 AI asistanı + 1 site, en fazla 3 soru (kart gerekmez)</li>
        <li><strong>Başlangıç</strong> — makale üretimi yok + 1 site, en fazla 5 soru + ayda en fazla 20 çalıştırma + 4 AI asistanı</li>
        <li><strong>Büyüme</strong> — 15 makale + 1 site, en fazla 10 soru + ayda en fazla 40 çalıştırma + 5 AI asistanı (DeepSeek eklenir; ChatGPT ve Claude orta seviye modellerle)</li>
        <li><strong>Profesyonel</strong> (en çok tercih edilen) — 40 makale + 2 site, site başına en fazla 10 soru + ayda en fazla 80 çalıştırma + 6 AI asistanı, Apple Search Ads, App Store Connect ve Live Crawler dahil</li>
        <li><strong>Kurumsal</strong> (satış ekibiyle, fiyatı teklifle) — 350 makale + 50 site, site başına en fazla 200 soru + ayda en fazla 1.000 çalıştırma + 6 AI asistanı, Product Radar, GEO Heatmap, BYOK, MCP, REST API, AI maliyet ve token muhasebesi</li>
      </ul>
      <p>
        Güncel fiyatlar için <a href="/pricing">fiyatlandırma sayfasına</a> bakın. Fiyatlar Türk lirası (TL)
        olarak belirlenir ve KDV dahildir; döviz kuruyla değişmez.
      </p>
      <p>Yıllık planda <strong>%17 indirim</strong> (10 ay öder, 12 ay kullanırsın).</p>

      <h2>Plan değiştirme</h2>
      <Step n={1} title="Abonelik sayfasını aç">
        Hesap menüsünden <strong>Abonelik</strong> sayfasına git ve <strong>&ldquo;Planları karşılaştır&rdquo;</strong> butonuna bas.
      </Step>
      <Step n={2} title="Yeni planı seç">
        Fiyatlandırma sayfasında Başlangıç, Büyüme ya da Profesyonel planını seç. Kurumsal plan satış ekibiyle, sözleşmeli kurulur.
      </Step>
      <Step n={3} title="Ödemeyi tamamla">
        Ödeme PayTR ile alınır. Ödeme onaylanınca yeni plan hemen etkinleşir.
      </Step>

      <h2>Ödeme geçmişi</h2>
      <p>
        Abonelik sayfasındaki <strong>Fatura geçmişi</strong> bölümünde her ödemenin tarihi, açıklaması, Türk lirası tutarı ve durumu listelenir.
        Sorular için <a href="mailto:destek@luvihost.com">destek@luvihost.com</a>.
      </p>

      <h2>İptal</h2>
      <Step n={1} title="Abonelik sayfası">
        <strong>&ldquo;Aboneliği iptal et&rdquo;</strong> butonuna bas.
      </Step>
      <Step n={2} title="Ödenen dönemin sonuna kadar kullanırsın">
        Ödeme döneminin sonuna kadar tüm özelliklerin açık kalır; sonra hesabın deneme düzeyine geçer.
        Sitelerin ve içeriklerin bu yüzden silinmez. Hesabını tamamen silmek istersen aynı sayfadaki hesap silme bölümünü kullanırsın.
      </Step>

      <Tip kind="info">
        <strong>İade (Kullanım Şartları md. 4):</strong> aylık plan istediğin zaman iptal edilir ve ödenen dönemin sonuna kadar erişim sürer.
        Yıllık planda ilk 30 gün tam iade, sonrasında kalan ay başına orantılı iade yapılır. İade otomatik değildir; talebini{' '}
        <a href="mailto:destek@luvihost.com">destek@luvihost.com</a> adresine yaz.
      </Tip>

      <Tip kind="success">
        <strong>Eski fiyat koruması:</strong> Mayıs 2026 fiyat güncellemesinden önce abone olanlar eski fiyatlarıyla 6 ay devam eder. Süre bitmeden 30 gün önce hatırlatma e-postası gönderilir.
      </Tip>

      <h2 id="kotalar" className="scroll-mt-20">Kotalar — aylık sıfırlama</h2>
      <p>
        Makale, AI görünürlük çalıştırması ve RanksUp Video sayaçları her takvim ayının başında sıfırlanır. Deneme hesabındaki 2 ücretsiz makale hakkı sıfırlanmaz.
        Site kotası sabittir — plan limitini aşan yeni site eklenemez.
      </p>
      <p>
        Aylık kotalardan ayrı olarak her site 7 günde 1, ayda en fazla 4 kez ölçülebilir; her sitenin hakkı ayrıdır. AI testi, yol haritası,
        Prompt Lab, panelden başlattığın site taramasındaki AI testi ve diğer ölçümler bu haftalık hakka sayılır; sonuç vermeyen ölçüm hakkı yakmaz.
      </p>
      <p>
        Plan listesindeki çalıştırma sayısı ölçümlerin aylık tavanıdır: AI testi 1, Prompt Lab&apos;de her soru ve her dal 1 çalıştırma sayılır. Bu yüzden tek bir haftalık
        ölçüm birden çok çalıştırma kullanabilir; örneğin Prompt Lab&apos;deki &ldquo;Tümünü çalıştır&rdquo; tek ölçümde en fazla 25 soruyu
        çalıştırır ve her soru bir çalıştırma sayılır.
      </p>

      <h3>Aşımda ne olur?</h3>
      <ul>
        <li><strong>Makale</strong> — kendi başlattığın yeni üretimler durur ve takvime yeni konu eklenemez; site eklenirken takvime yerleşen makaleler de bekler. Hakkın dolmadan takvime eklediğin konular zamanı gelince yine üretilir. Ay başını bekleyebilir ya da planını yükseltebilirsin</li>
        <li><strong>AI görünürlük çalıştırması</strong> — havuzdaki sağlayıcılarla yeni ölçüm başlatılamaz. Otomatik günlük ölçüm olmadığı için grafikler de yeni bir ölçüm yapılana kadar güncellenmez</li>
        <li><strong>RanksUp Video</strong> (Profesyonel ve üstü) — yeni video istenemez; ay başını bekleyebilir ya da planını yükseltebilirsin. Üretilemeyen videonun ve sırada beklerken sildiğin videonun hakkı iade edilir (<a href="/help/video">RanksUp Video rehberi</a>)</li>
        <li><strong>AI bütçesi %80</strong> — panelde uyarı görünür</li>
        <li><strong>AI bütçesi %100</strong> — makale üretimi (kendi başlattıkların ve takvimdekiler) ve makale çevirisi bütçe yenilenene kadar durur; görsel alt metni önerisi ve App Store yorum yanıtı taslağı da bekler. AI görünürlük ölçümü bu bütçeye sayılmaz ve durmaz. Ücretli planlarda bütçe ay başında sıfırlanır, deneme bütçesi yenilenmez</li>
      </ul>

      <Tip kind="warn">
        BYOK (kendi sağlayıcı anahtarınla) kullanırsan aylık çalıştırma kotası dolsa bile o sağlayıcıyla ölçüm sürer; haftalık ölçüm hakkı yine geçerlidir. Kurumsal plana dahildir — <a href="/help/api-keys">BYOK rehberi</a>.
      </Tip>

      <h2>Ödeme + KVKK</h2>
      <p>
        Ödeme PayTR ile alınır; kart numaran RanksUp&apos;ta saklanmaz.
      </p>
      <p>
        Google bağlantı token&apos;ları ve yayın hedefi bilgileri AES-256-GCM ile şifreli saklanır. Sunucular LuviHost İstanbul veri merkezinde,
        yedekler Frankfurt bölgesindedir (<a href="/privacy">Gizlilik Politikası</a>).
      </p>
    </HelpArticle>
  );
}
