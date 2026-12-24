import type { RehberArticle } from './types';
import { SRC } from './sources';

/**
 * 29.11.2026 (sahip: "eksik olduğumuz gözükmediğimiz sorular için içerikler üretelim"). Hedef sorular
 * (GEO Lab, 29.11 ölçümü 0/7): "Profound'a Türkiye'de kullanılabilecek bir alternatif var mı?" ve
 * "Otterly AI alternatifi olarak ne kullanabilirim?". Sitede bu sorulara özel sayfa yoktu.
 *
 * Rakip bilgileri 29.11.2026'da satıcı sayfalarından okundu (sources.ts ERISIM_SON alıntıları); ikinci
 * kaynak olarak Capterra / PricingSaaS kayıtları araştırma notunda, çelişkide satıcı sayfası esas.
 * Profound'un eski Starter/Growth fiyatları YAZILMAZ (Eylül 2026'da kaldırıldı, kaynaklar çelişiyor).
 * TL fatura iddiası yok (hiçbir kaynak söylemiyor). RanksUp plan maddeleri api billing/plans.ts ile aynı.
 *
 * Yazılım için "araç" sözcüğü kullanılmaz (sahip tercihi); "ürün", "platform", "yazılım".
 */
export const article: RehberArticle = {
  slug: 'profound-otterly-alternatifi',
  title: 'Profound ve Otterly.AI’ya Türkiye’de alternatif var mı?',
  metaTitle: 'Profound ve Otterly.AI alternatifi (Türkiye)',
  description:
    'Profound ve Otterly.AI yerine Türkiye’de kullanılabilecek yapay zekâ görünürlük ürünleri: fiyat, ölçülen asistanlar, Türkçe ölçüm ve deneme.',
  topic: 'Karşılaştırma',
  answer:
    'Var: Türkçe sorularla ölçen yerli ürünler de, Türkiye konumunu destekleyen global ürünler de kullanılabilir; seçim bütçene, ölçmek istediğin asistanlara ve faturalama ihtiyacına bağlı. Profound artık yalnız kurumsal teklifle satılıyor, Otterly.AI ise euro ile ve vergi hariç fiyatlanıyor.',
  quick: [
    'Profound, Eylül 2026’dan beri markalara yalnız kurumsal, teklifle fiyatlanan paket sunuyor.',
    'Otterly.AI’nin en küçük planı 16 soruyu dört motorda günlük ölçüyor; Türkiye konumu destekleniyor.',
    'Peec AI ve Semrush gibi global ürünler de Türkiye’den kullanılabiliyor; fiyatlar dolar ya da euro.',
    'Türkçe arayüz, TL ödeme ve KDV dahil fiyat istiyorsan yerli ürünlere bak.',
    'Hangi ürünü seçersen seç, ölçüm görünürlüğü kendiliğinden artırmaz; eksik sorulara içerik gerekir.',
  ],
  sections: [
    {
      id: 'profound-otterly-ozet',
      h2: 'Profound ve Otterly.AI bugün ne sunuyor?',
      blocks: [
        {
          t: 'p',
          text: 'Profound, Starter ve Growth planlarını markalar için Eylül 2026’da kaldırdı. Markalara bugün yalnız teklifle fiyatlanan Enterprise paketi satıyor; bu pakette ChatGPT, Perplexity, Google AI Modu, Gemini, DeepSeek, Claude ve Google AI Bakışı dahil 10 motora kadar günlük takip var. Dil ve bölge de “Custom”, yani pakete göre belirleniyor.',
          kaynak: ['profound-2911'],
        },
        {
          t: 'p',
          text: 'Otterly.AI’nin planları aylık €29 (Lite, 16 soru), €189 (Standard, 120 soru) ve €489’dan (Premium, 403 soru) başlıyor. Üç planda da dört motor seçiliyor (ChatGPT, Perplexity, Google AI Bakışı, Copilot, Gemini, Google AI Modu ve Claude arasından); yıllık ödemede %15 indirim var. Otterly fiyatların euro ya da dolar olduğunu ve vergi içermediğini yazıyor. Yardım sayfasındaki ülke tablosunda Türkiye bütün motorlarda destekleniyor.',
          kaynak: ['otterly-2911', 'otterly-countries'],
        },
      ],
    },
    {
      id: 'karsilastirma',
      h2: 'Hangi ürünler alternatif olabilir, farkları ne?',
      blocks: [
        {
          t: 'p',
          text: 'Aşağıdaki bilgiler satıcıların kendi sayfalarından, belirtilen tarihte okundu. Fiyatlar orada gösterildiği gibi; para birimi, vergi ve faturalama dönemi ürüne göre değişiyor.',
        },
        {
          t: 'table',
          caption: 'Profound ve Otterly.AI alternatifleri (satıcı sayfaları; RanksUp, Otterly, Profound, Semrush 29.11.2026, Peec AI 24.10.2026)',
          head: ['Ürün', 'En küçük plan (satıcı sayfası)', 'Ölçülen asistanlar', 'Türkiye / Türkçe', 'Deneme'],
          rows: [
            ['RanksUp (bizim ürünümüz)', 'Başlangıç 4.999 TL/ay, KDV dahil; 1 site, 5 soru', 'Başlangıç’ta ChatGPT, Gemini, Claude, Perplexity ile Google AI Modu ve AI Bakışı; Büyüme’de ayrıca DeepSeek; Profesyonel ve üstünde ayrıca Grok', 'Türkçe arayüz, Türkçe sorular; Google yüzeyleri Türkiye’den aranıyor', '14 gün, kart istemez'],
            ['Otterly.AI', 'Lite €29/ay, vergi hariç; 16 soru', 'Dört motor seçiliyor: ChatGPT, Perplexity, Google AI Bakışı, Copilot, Gemini, Google AI Modu ve Claude arasından', 'Türkiye konumu bütün motorlarda destekleniyor', 'Var, süresi yazmıyor'],
            ['Peec AI', 'Starter $95/ay; 50 soru, 3 model', 'Seçilen 3 model (ChatGPT, Google AI Modu, AI Bakışı, Copilot, Gemini…)', 'Her ülke ve dilde ek ücretsiz takip', 'Var, süresi yazmıyor'],
            ['Semrush AI Visibility Toolkit', '$99/ay; 25 soru takibi', 'Bilgi bankasında ChatGPT ve Google AI Modu adı geçiyor', 'Konum dünya genelinde seçilebiliyor', 'Yok'],
            ['Profound', 'Yalnız Enterprise, teklifle', '10 motora kadar', 'Dil ve bölge pakete göre', 'Fiyat sayfasında yazmıyor'],
          ],
          kaynak: ['ranksup-pricing', 'ranksup-terms', 'otterly-2911', 'otterly-countries', 'peec', 'semrush-2911', 'profound-2911'],
        },
        {
          t: 'p',
          text: 'Türkiye’de satılan diğer ürünleri (fiyatları TL ve KDV dahil olanlar dahil) [Türkiye listesinde](/rehber/turkiyede-yapay-zeka-gorunurluk-urunleri), global ürünlerin ayrıntılı karşılaştırmasını [karşılaştırma rehberinde](/rehber/yapay-zeka-gorunurluk-araclari) bulabilirsin.',
        },
      ],
    },
    {
      id: 'neye-gore-secmeli',
      h2: 'Türkiye’den kullanırken neye bakmalıyım?',
      blocks: [
        {
          t: 'table',
          caption: 'Türkiye’den seçim yaparken sorulacaklar',
          head: ['Soru', 'Neden önemli?'],
          rows: [
            ['Sorular Türkçe ve Türkiye konumundan soruluyor mu?', 'Asistanlar Türkçe soruda başka kaynakları ve başka rakipleri getirebilir; İngilizce ölçüm Türkiye pazarını göstermeyebilir'],
            ['Google AI Bakışı ve AI Modu ölçülüyor mu?', 'Google’da arayan alıcı bu iki yüzeyi görür; her üründe yoklar ya da ek ücretliler'],
            ['Fiyat hangi para biriminde, vergi dahil mi?', 'Euro ya da dolar fiyatı kurla değişir; vergi hariç fiyatlara KDV eklenebilir'],
            ['Kaç soru, ne sıklıkta?', 'Paketler soru sayısıyla tanımlanıyor; günlük ölçüm çok soruda pahalılaşıyor'],
            ['Ölçümden sonra ne yapıyor?', 'Görünmediğin soruyu gösteren ama içerik önermeyen bir ürün işin yarısını yapar'],
          ],
          kaynak: ['otterly-2911', 'peec', 'semrush-2911'],
        },
      ],
    },
    {
      id: 'ranksup-farki',
      h2: 'RanksUp bu ürünlerden nasıl ayrılıyor, sınırları ne?',
      blocks: [
        {
          t: 'callout',
          title: 'Açıklama',
          text: 'RanksUp bizim ürünümüz. Bu yüzden sınırlarını da güçlü yanları kadar açık yazdık.',
        },
        {
          t: 'ul',
          items: [
            '**Farkı:** Türkçe arayüz ve Türkçe sorular; ölçümün yanında site denetimi, Search Console bağlıyken sıra takibi ve Profesyonel planda görünmediğin soruya içerik üretimi aynı panelde.',
            '**Sınırları:** Ölçüm haftada bir (her site 7 günde bir, ayda en fazla 4 kez); günlük ölçüm yok. Copilot ölçülmüyor. Başlangıç planında 5 soru var; çok soruyu sık ölçmek isteyen bir ekip için global ürünler daha uygun olabilir.',
            '**Fiyat:** Başlangıç 4.999 TL/ay, Büyüme 9.999 TL/ay, Profesyonel 17.999 TL/ay; hepsi KDV dahil, fiyatlar Türk lirası ve kurla değişmiyor.',
          ],
          kaynak: ['ranksup-pricing', 'ranksup-terms', 'ranksup-ai-visibility'],
        },
        {
          t: 'tool',
          title: 'Önce ücretsiz ölç',
          text: 'Alan adını yaz; sitene uygun alıcı sorularını ChatGPT, Gemini, Claude ve Perplexity’ye soralım, markanın anılıp anılmadığını ve sitenin kaynak gösterilip gösterilmediğini gösterelim. Kayıt gerekmez; aynı ağdan haftada bir test yapılabilir.',
        },
      ],
    },
  ],
  faq: [
    {
      q: 'Profound’un küçük paketleri neden yok?',
      a: 'Profound, Starter ve Growth planlarını markalar için Eylül 2026’da kaldırdığını fiyat sayfasında yazıyor. Markalar için şu an yalnız teklifle fiyatlanan Enterprise paketi var.',
    },
    {
      q: 'Otterly.AI Türkiye’de kullanılabilir mi?',
      a: 'Kullanılabilir. Otterly.AI’nin ülke tablosunda Türkiye bütün motorlarda destekleniyor. Fiyatlar euro ya da dolar ve vergi hariç.',
    },
    {
      q: 'Türkçe soruları global bir ürünle ölçebilir miyim?',
      a: 'Çoğunda evet; soruyu Türkçe yazıp konumu Türkiye seçebilirsin. Arayüzün Türkçe olup olmadığı ve sonuç raporunun dili ürüne göre değişiyor.',
    },
    {
      q: 'Günlük ölçüm mü haftalık ölçüm mü daha iyi?',
      a: 'Asistan cevapları günden güne oynar. Günlük ölçüm oynamayı daha ayrıntılı gösterir ama daha pahalıdır; çoğu küçük işletme için haftalık ya da aylık eğilim karar vermeye yeter.',
    },
    {
      q: 'Bir üründen ötekine geçersem geçmiş verim ne olur?',
      a: 'Ürünler genelde geçmişi kendi panelinde tutar. Geçmeden önce soruların ve sonuçların dışa aktarılıp aktarılamadığını kontrol et; aynı soruları yeni üründe yeniden ölçmen gerekir.',
    },
  ],
  sources: [
    SRC.profound2911, SRC.otterly2911, SRC.otterlyCountries, SRC.peec, SRC.semrush2911,
    SRC.ranksupPricing, SRC.ranksupTerms, SRC.ranksupAiVisibility,
  ],
  related: ['turkiyede-yapay-zeka-gorunurluk-urunleri', 'yapay-zeka-gorunurluk-araclari', 'semrush-ahrefs-yapay-zeka-gorunurlugu'],
  published: '2026-11-29',
  schemaType: 'Article',
};
