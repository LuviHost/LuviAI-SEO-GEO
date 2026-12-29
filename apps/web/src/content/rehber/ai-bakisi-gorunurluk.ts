import type { RehberArticle } from './types';
import { SRC } from './sources';

/**
 * "Turkce AI Bakisi Yandex YaCevap'i kaynak gosteriyor" gozlemi ALINMADI: tek kaynak
 * (webtekno, 24.04.2026) tek bir ornege dayaniyor ve gozlemi kimin yaptigi belirtilmiyor;
 * iki-kaynak kuralini gecmedi. Stradiji'nin Turkiye AIO orani da tek kaynak oldugu icin yok.
 *
 * 11.11.2026: "AI Bakışı nedir" ve "kapatılabilir mi" bolumleri eklendi; Search Console'da "ai bakışı"
 * (sira 43) ve "google ai bakışı" (sira 34) sorgulari bu sayfaya dusuyordu, sayfa tanimi vermiyordu.
 * Kaynak: Google Arama Yardim (google-tr-help, 11.11.2026 yeniden okundu; alintilar sources.ts'te).
 *
 * Urun bilgisi kodla dogrulandi (28.12.2026): RanksUp AI Bakisi'ni 16.11'den beri kendisi olcer
 * (api audit/google-ai-surfaces.ts); Search Console Uretken AI verisi 09.12'de API'ye acildi ve
 * Analitik sekmesine kendiliginden gelir, CSV yalniz yedek yol (api analytics/gsc-ai-daily.ts,
 * components/google-ai-surface-card.tsx).
 */
export const article: RehberArticle = {
  slug: 'ai-bakisi-gorunurluk',
  title: 'Google AI Bakışı nedir, nasıl görünürsün? (Türkiye)',
  metaTitle: 'Google AI Bakışı nedir, nasıl görünülür?',
  description:
    'Google AI Bakışı nedir, Türkiye’de ne zaman açıldı, kapatılabilir mi? Kaynakların nasıl seçildiği, Google’ın resmi kuralları ve kontrol listesi.',
  topic: 'Google',
  answer:
    'Google AI Bakışı, arama sonuçlarında üretken yapay zekâyla hazırlanan, kaynak bağlantılı bir özettir; kaynak olmak için sayfanın dizinde ve snippet’e uygun olması gerekir. Google bunun dışında teknik şart koymuyor. Gerisi iyi SEO ve soruya doğrudan cevap veren içerikle ilgili.',
  quick: [
    'AI Bakışı, Google Arama’da üretken yapay zekâyla hazırlanan ve kaynaklara bağlantı veren bir özettir.',
    'Türkiye’de 18 Şubat 2026’dan itibaren kademeli olarak açıldı (Google Türkiye blogu).',
    'Tek şart: dizine eklenme ve snippet ile gösterilmeye uygunluk. Görünme garantisi yok.',
    'Kaynaklar Google’ın temel sıralama sistemleriyle ve ilgili alt aramalarla (query fan-out) bulunuyor.',
    'llms.txt, özel schema ya da içeriği küçük parçalara bölmek gerekmiyor.',
    'Görünürlüğü Search Console’daki Üretken AI performans raporundan izle.',
  ],
  sections: [
    {
      id: 'ai-bakisi-nedir',
      h2: 'Google AI Bakışı nedir?',
      blocks: [
        {
          t: 'p',
          text: 'AI Bakışı (İngilizcesi AI Overviews), Google Arama’da üretken yapay zekâyla hazırlanan özetlerdir. Google’a göre sistem, üretken yapay zekânın faydalı olacağını belirlediğinde özeti gösterir; özet, daha ayrıntılı araştırma için web’deki kaynaklara bağlantılar içerir. Google aynı sayfada AI Bakışı’nda hata olabileceğini de açıkça yazıyor.',
          kaynak: ['google-tr-help'],
        },
        {
          t: 'p',
          text: 'Site sahibi için anlamı şu: özetteki bağlantılar, Google’ın cevabı desteklemek için seçtiği sayfalardır. Bu sayfalardan biri olmak, aramada görünürlüğün yeni bir biçimi. Takip sorusu sorulabilen ayrı arama deneyimi AI Modu’nu [Google AI Modu rehberinde](/rehber/google-ai-modu), yapay zekâ asistanlarındaki görünürlüğün tamamını [yapay zekâ görünürlüğü rehberinde](/rehber/yapay-zeka-gorunurlugu) anlattık.',
          kaynak: ['google-ai-guide'],
        },
      ],
    },
    {
      id: 'turkiyede-ne-zaman-acildi',
      h2: 'AI Bakışı Türkiye’de ne zaman açıldı?',
      blocks: [
        {
          t: 'p',
          text: 'Google Türkiye, 18 Şubat 2026’da AI Modu ve AI Bakışı’nın Türkiye’de kullanıma açıldığını duyurdu. Duyuruya göre özellikler Android ve iOS’taki Google uygulamasında ve arama sonuçlarında kademeli olarak açıldı; AI Modu Gemini 3 ile destekleniyor.',
          kaynak: ['google-tr-blog'],
        },
        {
          t: 'p',
          text: 'Google Arama Yardım’daki Türkçe AI Bakışı sayfasına göre Türkiye ve Türkçe, özelliğin kullanılabildiği ülke ve diller arasında. Aynı sayfa, AI Bakışı’nın hata yapabileceğini de açıkça yazıyor.',
          kaynak: ['google-tr-help'],
        },
      ],
    },
    {
      id: 'kaynaklar-nasil-seciliyor',
      h2: 'Google AI Bakışı’ndaki kaynakları nasıl seçiyor?',
      blocks: [
        {
          t: 'p',
          text: 'Google’ın AI optimizasyon rehberine göre sistem, arama dizininden ilgili ve güncel sayfaları temel arama sıralama sistemleriyle bulur, cevabı bunlardan üretir ve cevabı destekleyen sayfalara tıklanabilir bağlantılar gösterir.',
          kaynak: ['google-ai-guide'],
        },
        {
          t: 'p',
          text: 'Buna ek olarak model, daha fazla bilgi bulmak için soruyla ilgili birkaç alt arama üretir. Google buna “query fan-out” diyor. Yani sayfan yalnızca ana soruda değil, ana sorunun yan sorularında da kaynak olarak seçilebilir.',
          kaynak: ['google-ai-guide', 'google-ai-features'],
        },
        {
          t: 'p',
          text: 'Google’ın AI özellikleri sayfası teknik şartı net koyuyor: sayfa dizine eklenmiş ve Google Arama’da snippet ile gösterilmeye uygun olmalı. Google’ın güncel belgesine göre bir şart daha var: site, Search Console’daki “Search generative AI” ayarıyla AI Bakışı ve AI Modu’ndan çıkarılmamış olmalı. Dizine eklenme ve gösterim yine de garanti değil.',
          kaynak: ['google-ai-features', 'google-gen-ai-attribution'],
        },
      ],
    },
    {
      id: 'ne-gerekmiyor',
      h2: 'AI Bakışı için ne yapmam gerekmiyor?',
      blocks: [
        {
          t: 'ul',
          items: [
            'Yeni makine-okunur dosya, AI metin dosyası (llms.txt gibi), özel işaretleme ya da Markdown.',
            'Üretken AI arama için özel bir schema.org işaretlemesi. Aynı rehber, yapısal veriyi genel SEO stratejisinin parçası olarak kullanmaya devam etmeyi öneriyor; Google Arama’daki diğer zengin sonuçlara uygunluğa yardım ediyor.',
            'İçeriği yapay zekâ için küçük parçalara bölmek.',
            'Yapay zekâ için farklı bir yazım biçimi. Google’a göre sistemler eş anlamlıları ve genel anlamı anlıyor.',
          ],
          kaynak: ['google-ai-guide'],
        },
        { t: 'p', text: 'llms.txt hakkında bilinenleri [ayrı bir rehberde](/rehber/llms-txt-nedir) topladık.' },
      ],
    },
    {
      id: 'kontrol-listesi',
      h2: 'Pratik kontrol listesi nedir?',
      blocks: [
        {
          t: 'table',
          caption: 'AI Bakışı kontrol listesi',
          head: ['Kontrol', 'Nasıl yapılır?', 'Neden?'],
          rows: [
            ['Sayfa dizinde mi?', 'Search Console → URL denetimi', 'Google’ın tek şartının ilk yarısı'],
            ['Snippet engeli var mı?', 'Sayfada nosnippet, max-snippet ve data-nosnippet kullanımını kontrol et', 'Şartın ikinci yarısı: snippet ile gösterilmeye uygunluk'],
            ['Googlebot engelli mi?', 'robots.txt’de Googlebot kurallarını kontrol et', 'Taranamayan sayfa dizine giremez; Google-Extended bu konuda belirleyici değil'],
            ['Sayfa soruya doğrudan cevap veriyor mu?', 'Cevabı ilk paragrafta, kısa cümlelerle ver', 'Sistem cevabı destekleyen sayfalara bağlantı veriyor'],
            ['Yan soruları kapsıyor mu?', 'Ana sorunun alt sorularını ayrı başlıklarda cevapla', 'Query fan-out ilgili alt aramalar üretiyor'],
            ['Bilgi güncel mi?', 'Tarih, fiyat ve sürüm bilgisini güncelle; “Son güncelleme” göster', 'Sistem güncel sayfaları arıyor'],
            ['Sonucu izliyor musun?', 'Search Console → Üretken AI performans raporu', 'Neyin işe yaradığını ancak ölçerek görürsün'],
          ],
          kaynak: ['google-ai-features', 'google-ai-guide'],
        },
      ],
    },
    {
      id: 'nasil-olculur',
      h2: 'AI Bakışı görünürlüğümü nasıl ölçerim?',
      blocks: [
        {
          t: 'p',
          text: 'Google’ın Temmuz 2026 rehberi, içeriğin Google Arama’daki üretken AI özelliklerinde nasıl performans gösterdiğini görmek için Search Console’daki Üretken AI performans raporunu öneriyor. Google’ın AI özellikleri sayfasına göre bu özelliklerden gelen trafik, Performans raporunda genel Web trafiğine de dahil.',
          kaynak: ['google-ai-guide', 'google-ai-features'],
        },
        {
          t: 'p',
          text: 'RanksUp 16 Kasım 2026’dan beri AI Bakışı’nı ve AI Modu’nu kendisi ölçüyor: sektörüne dair soruları Türkiye’den Google’da arar, AI cevabında markanın ya da siten geçip geçmediğine bakar. Google bir soruda AI Bakışı göstermezse o soru “bu soruda yok” diye ayrı yazılır, “anılmadın” sayılmaz. Bunun yanında Search Console’u bağladığında Üretken AI raporundaki gösterim, tıklama ve tıklama oranı (yazılı aramalar) Analitik sekmesine kendiliğinden gelir; Google bu veride AI Bakışı ile AI Modu’nu ayırmıyor, hangi soruda göründüğünü de vermiyor. ChatGPT, Claude, Gemini, Perplexity, Grok ve DeepSeek’teki görünürlüğü ise RanksUp doğrudan ölçer ([nasıl ölçülür](/rehber/chatgpt-markam-gorunuyor-mu)).',
        },
      ],
    },
    {
      id: 'kapatilabilir-mi',
      h2: 'AI Bakışı kapatılabilir mi?',
      blocks: [
        {
          t: 'p',
          text: 'Arama yapan kişi için hayır. Google Arama Yardım’a göre bu özellikler devre dışı bırakılamaz. Arama yaptıktan sonra “Web” filtresini seçersen Google, AI Bakışı gibi özellikler olmadan yalnızca metin tabanlı bağlantıları gösterir.',
          kaynak: ['google-tr-help'],
        },
        { t: 'p', text: 'Site sahibi olarak içeriğinin bu özelliklerde gösterilmesini sınırlamak ise ayrı bir konu; bir sonraki başlıkta anlatıyoruz.' },
      ],
    },
    {
      id: 'ai-bakisini-engellemek',
      h2: 'Sitemi AI Bakışı’ndan çıkarmak istersem ne yapmalıyım?',
      blocks: [
        {
          t: 'p',
          text: 'Google, bu özelliklerde gösterilen içeriği nosnippet, data-nosnippet, max-snippet ya da noindex ile sınırlamayı öneriyor. Bu kontroller normal arama sonuçlarındaki snippet’ları da etkiler. Google-Extended ise AI Bakışı’nı değil, Gemini eğitimini ve Gemini uygulamalarındaki grounding kullanımını yönetir; Google Arama’ya dahil olmayı etkilemez.',
          kaynak: ['google-ai-features', 'google-crawlers'],
        },
        { t: 'p', text: 'Bot bot ayrıntı için [yapay zekâ botları ve robots.txt rehberine](/rehber/yapay-zeka-botlari-robots-txt) bak.' },
      ],
    },
    {
      id: 'neyi-bilmiyoruz',
      h2: 'AI Bakışı hakkında neyi bilmiyoruz?',
      blocks: [
        {
          t: 'ul',
          items: [
            'Google, belirli bir sayfanın neden kaynak seçildiğini sayfa bazında açıklamıyor.',
            'Türkiye’de AI Bakışı’nın hangi sorgularda ne sıklıkla çıktığına ve tıklamalara etkisine dair bağımsız ve tekrarlanmış bir çalışma görmedik. Tek kaynağa dayanan oranları bu yüzden buraya almadık.',
            'Sosyal medyada paylaşılan tekil örnekler (belirli bir sitenin AI Bakışı’nda sık kaynak gösterildiği gibi) genel bir kural göstermez.',
          ],
        },
      ],
    },
  ],
  faq: [
    {
      q: 'AI Bakışı Türkçe aramalarda çıkıyor mu?',
      a: 'Evet. Google Arama Yardım sayfasında Türkiye ve Türkçe, AI Bakışı’nın kullanılabildiği ülke ve diller arasında yer alıyor. Özellik Türkiye’de 18 Şubat 2026’dan itibaren kademeli olarak açıldı.',
    },
    {
      q: 'AI Bakışı için özel bir optimizasyon gerekiyor mu?',
      a: 'Google’a göre özel bir optimizasyon gerekmiyor. Sayfanın dizine eklenmiş ve snippet ile gösterilmeye uygun olması, sitenin de Search Console’daki “Search generative AI” ayarıyla bu özelliklerden çıkarılmamış olması gerekiyor. Görünmek yine de garanti değil.',
    },
    {
      q: 'AI Bakışı trafiğini Search Console’da görebilir miyim?',
      a: 'Evet. Google, üretken AI özelliklerindeki performansı görmek için Search Console’daki Üretken AI performans raporunu öneriyor. Bu özelliklerden gelen trafik Performans raporundaki genel Web trafiğine de dahil.',
    },
    {
      q: 'Sitemi AI Bakışı’ndan çıkarabilir miyim?',
      a: 'Google, gösterilen içeriği nosnippet, data-nosnippet, max-snippet ya da noindex ile sınırlamanı öneriyor. Bu kontroller normal arama sonuçlarındaki snippet’ları da etkiler.',
    },
    {
      q: 'Google AI Bakışı’nı kapatabilir miyim?',
      a: 'Hayır. Google Arama Yardım’a göre AI Bakışı devre dışı bırakılamaz. Arama yaptıktan sonra Web filtresini seçersen yalnızca metin tabanlı bağlantılar, AI Bakışı olmadan gösterilir.',
    },
    {
      q: 'Google-Extended’i engellersem AI Bakışı’ndan çıkar mıyım?',
      a: 'Hayır. Google-Extended, Gemini modellerinin eğitimi ve Gemini uygulamalarındaki grounding için içerik kullanımını yönetir. Google’a göre Google Arama’ya dahil olmayı etkilemez.',
    },
    {
      q: 'RanksUp AI Bakışı’nı ölçüyor mu?',
      a: 'Evet, 16 Kasım 2026’dan beri. Sektörüne dair sorular Türkiye’den Google’da aranır; AI Bakışı ve AI Modu cevabında markanın ya da siten geçiyor mu bakılır. Google bir soruda AI Bakışı göstermezse o soru skora girmez. Search Console’u bağladığında Google’ın kendi AI gösterim ve tıklama sayıları da panele kendiliğinden gelir.',
    },
  ],
  sources: [SRC.googleTrBlog, SRC.googleTrHelp, SRC.googleAiGuide, SRC.googleAiFeatures, SRC.googleCrawlers, SRC.googleGenAiAttribution],
  related: ['google-ai-modu', 'yapay-zeka-gorunurlugu', 'geo-nedir'],
  published: '2026-10-24',
  schemaType: 'Article',
};
