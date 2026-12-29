import type { RehberArticle } from './types';
import { SRC } from './sources';

/**
 * 29.11.2026 (sahip: "eksik olduğumuz gözükmediğimiz sorular için içerikler üretelim"). Hedef sorular
 * (GEO Lab, 29.11 ölçümü 0/7 ve 0/6): "Yapay zekâ görünürlüğü için Semrush mu Ahrefs mi daha iyi?" ve
 * "Semrush ve Ahrefs'e alternatif, AI asistanlarındaki görünürlüğü ölçen uygun fiyatlı araçlar hangileri?".
 *
 * Semrush ve Ahrefs bilgileri 29.11.2026'da satıcı sayfalarından okundu (sources.ts ERISIM_SON); Ahrefs
 * motor listesi 24.10.2026 okumasından (`ahrefs`), bugünkü sayfada da Claude'un yalnız Custom Prompts'ta
 * 8 kontrol yediği yazıyor. Ahrefs'in Türkiye konumu satıcı sayfasında yok: iddia edilmez.
 *
 * Yazılım için "araç" sözcüğü kullanılmaz (sahip tercihi); "ürün", "platform", "yazılım".
 */
export const article: RehberArticle = {
  slug: 'semrush-ahrefs-yapay-zeka-gorunurlugu',
  title: 'Yapay zekâ görünürlüğü için Semrush mu Ahrefs mi, alternatifi ne?',
  metaTitle: 'AI görünürlüğü: Semrush mu Ahrefs mi?',
  description:
    'Semrush AI Visibility Toolkit ile Ahrefs Brand Radar’ı fiyat, ölçülen asistanlar ve soru takibiyle karşılaştırdık; daha uygun fiyatlı alternatifler de var.',
  topic: 'Karşılaştırma',
  answer:
    'Zaten hangisini kullanıyorsan onun eklentisiyle başlamak en kolayı; ikisi de yapay zekâ görünürlüğünü ana SEO aboneliğinin yanında ek bir ürün olarak satıyor. Yalnız görünürlük ölçmek istiyorsan daha küçük, odaklı ürünler daha az maliyetle başlamanı sağlar.',
  quick: [
    'Semrush’ta yapay zekâ görünürlüğü ayrı bir paket: 25 soru takibi dahil, ücretsiz deneme yok.',
    'Ahrefs’te kendi soruların için takip ücretli Lite ve üstü planlara dahil; ek paketler ayrıca satılıyor.',
    'Ahrefs, kendi soruların dışında 595 milyon soruluk hazır bir dizinden de görünürlük gösteriyor.',
    'İki ürün de güçlü SEO verisi sunuyor; görünürlük ölçümü için tek başına alınacak en ucuz yol değiller.',
    'Türkçe sorular ve Türkiye konumu senin için önemliyse satın almadan önce bunu dene.',
  ],
  sections: [
    {
      id: 'semrush',
      h2: 'Semrush AI Visibility Toolkit ne sunuyor?',
      blocks: [
        {
          t: 'p',
          text: 'Semrush’un bilgi bankasına göre AI Visibility Toolkit ayda $99; içinde 1 proje, 1 alan adı ve 25 soruluk takip var. Ek alan adı ya da konum her biri için $99. Ücretsiz denemesi yok. Konum seçiminde dünya genelinde 68.000’den fazla seçenek bulunuyor.',
          kaynak: ['semrush-2911'],
        },
      ],
    },
    {
      id: 'ahrefs',
      h2: 'Ahrefs Brand Radar ne sunuyor?',
      blocks: [
        {
          t: 'p',
          text: 'Ahrefs Brand Radar iki parçadan oluşuyor. Kendi sorularını takip ettiğin Custom Prompts, ücretli Ahrefs Lite ve üstü planlara dahil; daha fazla kontrol için ek paketler ayda $50’den başlıyor. Hazır soru dizinine dayanan AI Visibility Index ise ayda $199’dan başlıyor, bütün modeller için $699. Custom Prompts’ta Claude her güncellemede 8 kontrol harcıyor.',
          kaynak: ['ahrefs-2911'],
        },
        {
          t: 'p',
          text: 'Dizinde ölçülen yüzeyler Google AI Bakışı, Google AI Modu, ChatGPT, Perplexity, Gemini ve Copilot; Claude yalnız Custom Prompts’ta var. Brand Radar sayfası ülke listesi yayımlamıyor, bu yüzden Türkiye konumunu satın almadan önce kontrol et.',
          kaynak: ['ahrefs', 'ahrefs-2911'],
        },
      ],
    },
    {
      id: 'karsilastirma',
      h2: 'Semrush ile Ahrefs yan yana nasıl görünüyor?',
      blocks: [
        {
          t: 'table',
          caption: 'Semrush ve Ahrefs’in yapay zekâ görünürlüğü ürünleri (satıcı sayfaları, 29.11.2026)',
          head: ['', 'Semrush AI Visibility Toolkit', 'Ahrefs Brand Radar'],
          rows: [
            ['Başlangıç', '$99/ay, 25 soru takibi', 'Custom Prompts ücretli Lite ve üstü planlara dahil; ek paket $50/ay’dan'],
            ['Hazır soru dizini', 'Prompt Research ve AI analiz raporları pakette', 'AI Visibility Index $199/ay’dan, bütün modeller $699/ay'],
            ['Ölçülen yüzeyler', 'Bilgi bankasında ChatGPT ve Google AI Modu adı geçiyor', 'AI Bakışı, AI Modu, ChatGPT, Perplexity, Gemini, Copilot; Claude yalnız Custom Prompts’ta'],
            ['Konum', 'Dünya genelinde 68.000’den fazla seçenek', 'Ülke listesi yayımlanmamış'],
            ['Deneme', 'Yok', 'Brand Radar sayfasında yazmıyor'],
          ],
          kaynak: ['semrush-2911', 'ahrefs-2911', 'ahrefs'],
        },
        {
          t: 'p',
          text: 'Kısacası: Semrush kullanıyorsan eklentisi soru takibine hızlı başlamanı sağlar; Ahrefs kullanıyorsan Custom Prompts zaten planında olabilir. Hiçbirini kullanmıyorsan yalnız görünürlük ölçmek için bu aboneliklerden birini almak gerekmiyor.',
        },
      ],
    },
    {
      id: 'alternatifler',
      h2: 'Daha uygun fiyatlı alternatifler hangileri?',
      blocks: [
        {
          t: 'table',
          caption: 'Yalnız yapay zekâ görünürlüğüne odaklanan ürünler (satıcı sayfaları; RanksUp, Otterly 29.11.2026, Peec AI 24.10.2026)',
          head: ['Ürün', 'En küçük plan', 'Not'],
          rows: [
            ['RanksUp (bizim ürünümüz)', 'Başlangıç 4.999 TL/ay, KDV dahil; 1 site, 5 soru', 'Türkçe; ChatGPT, Gemini, Claude, Perplexity, Google AI Modu ve AI Bakışı; site denetimi ve Search Console verisi aynı panelde'],
            ['Otterly.AI', 'Lite €29/ay, vergi hariç; 16 soru', 'Dört motor, günlük; Türkiye konumu destekleniyor'],
            ['Peec AI', 'Starter $95/ay; 50 soru, 3 model', 'Her ülke ve dilde ek ücretsiz takip'],
          ],
          kaynak: ['ranksup-pricing', 'ranksup-terms', 'otterly-2911', 'otterly-countries', 'peec'],
        },
        {
          t: 'p',
          text: 'Profound ve Otterly.AI’ya alternatif arıyorsan [ayrı karşılaştırmamıza](/rehber/profound-otterly-alternatifi), Türkiye’de satılan ürünler için [Türkiye listesine](/rehber/turkiyede-yapay-zeka-gorunurluk-urunleri) bakabilirsin.',
        },
        {
          t: 'callout',
          title: 'Açıklama',
          text: 'RanksUp bizim ürünümüz. Sınırlarını da yazalım: ölçüm her site için haftada bir yapılıyor, günlük ölçüm yok; Copilot ölçülmüyor; Başlangıç planında 5 soru var.',
          kaynak: ['ranksup-pricing', 'ranksup-ai-visibility'],
        },
      ],
    },
  ],
  faq: [
    {
      q: 'Semrush’un yapay zekâ görünürlüğü paketinde deneme var mı?',
      a: 'Hayır. Semrush’un bilgi bankası AI Visibility Toolkit için ücretsiz deneme olmadığını yazıyor.',
    },
    {
      q: 'Ahrefs Brand Radar’da kendi sorularımı takip edebilir miyim?',
      a: 'Evet. Custom Prompts ile kendi sorularını ekleyebilirsin; ücretli Lite ve üstü planlara dahil. Claude’u seçersen her güncelleme daha fazla kontrol harcıyor.',
    },
    {
      q: 'Hazır soru dizini mi kendi sorularım mı daha faydalı?',
      a: 'Hazır dizin, markan zaten yaygınsa pazarın genel resmini hızlı verir. Yeni ya da niş bir markaysan alıcılarının soracağı kendi sorularını takip etmek daha anlamlı sonuç verir.',
    },
    {
      q: 'Semrush ya da Ahrefs aboneliğim varsa ayrıca bir ürün almalı mıyım?',
      a: 'Şart değil. Önce mevcut aboneliğindeki görünürlük özelliğini Türkçe sorularınla dene; Türkçe ölçüm, Google AI Bakışı ya da raporlama ihtiyacın karşılanmıyorsa odaklı bir ürüne bak.',
    },
    {
      q: 'Bu ürünlerden hangisi görünürlüğümü artırır?',
      a: 'Hiçbiri tek başına artırmaz; ölçerler. Görünürlüğü, görünmediğin sorulara cevap veren sayfalar ve başka sitelerde markandan bahsedilmesi artırır.',
    },
  ],
  sources: [SRC.semrush2911, SRC.ahrefs2911, SRC.ahrefs, SRC.otterly2911, SRC.otterlyCountries, SRC.peec, SRC.ranksupPricing, SRC.ranksupTerms, SRC.ranksupAiVisibility],
  related: ['profound-otterly-alternatifi', 'yapay-zeka-gorunurluk-araclari', 'kobi-seo-ve-yapay-zeka-gorunurlugu'],
  published: '2026-11-29',
  schemaType: 'Article',
};
