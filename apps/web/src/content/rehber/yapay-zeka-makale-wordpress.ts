import type { RehberArticle } from './types';
import { SRC } from './sources';

/**
 * 29.11.2026 (sahip: "eksik olduğumuz gözükmediğimiz sorular için içerikler üretelim"). Hedef soru
 * (GEO Lab, 29.11 ölçümü 0/7): "Yapay zekâ ile SEO makalesi yazıp WordPress'e otomatik yayınlayan bir araç
 * var mı?". Sitede bu soruya özel sayfa yoktu.
 *
 * Google yönergesi ve spam politikası 29.11.2026'da okundu; WordPress uygulama şifreleri Make WordPress Core
 * duyurusundan. RanksUp yayın hedefi alanları api publish-targets/publish-target-catalog.ts ile aynı
 * (App Password, "Yayın durumu" varsayılan Taslak, isteğe bağlı kategori, 5.6 öncesi için XML-RPC). Makale
 * hakkı plans.ts ile aynı: Büyüme ayda 15 (30.11.2026'dan beri), Profesyonel ayda 40, Başlangıç'ta yok, deneme toplam 2.
 *
 * Yazılım için "araç" sözcüğü kullanılmaz (sahip tercihi); "ürün", "platform", "yazılım".
 */
export const article: RehberArticle = {
  slug: 'yapay-zeka-makale-wordpress',
  title: 'Yapay zekâ ile SEO makalesi yazıp WordPress’e otomatik yayınlamak mümkün mü?',
  metaTitle: 'Yapay zekâ ile makale yazıp WordPress’e yayınla',
  description:
    'Yapay zekâyla yazılan SEO makalesini WordPress’e otomatik yayınlamanın yolu, Google’ın bu içerik için kuralları ve yayından önce kontrol edilecekler.',
  topic: 'İçerik',
  answer:
    'Mümkün: WordPress’in uygulama şifreleriyle bir yazılım makaleyi doğrudan sitene gönderebilir; ama Google üretim yönteminden çok içeriğin doğruluğuna ve kullanıcıya kattığı değere bakıyor. Bu yüzden önce taslak olarak gönderip kontrol ederek yayınlamak daha güvenli.',
  quick: [
    'WordPress 5.6’dan beri uygulama şifresiyle dış yazılımlar REST API üzerinden yazı açabiliyor.',
    'Google yapay zekâyla üretilen içeriği yasaklamıyor; değersiz sayfaları toplu üretmek spam sayılıyor.',
    'Otomatik yayında en sık hata yanlış bilgi, tekrar eden konu ve kaynaksız iddia.',
    'İlk yazıları taslak olarak gönder; kontrol listesinden geçince yayına al.',
    'Yazının hangi soruya cevap verdiğini bil; yayından sonra o soruda görünüp görünmediğini ölç.',
  ],
  sections: [
    {
      id: 'nasil-calisir',
      h2: 'Otomatik yayın teknik olarak nasıl çalışır?',
      blocks: [
        {
          t: 'p',
          text: 'WordPress 5.6 ile uygulama şifreleri geldi: WordPress’e dışarıdan kimlik doğrulamalı istek atmanın yolu. Bir yazılım bu şifreyle REST API üzerinden yazı açabilir, durumunu taslak ya da yayında olarak belirleyebilir. Uygulama şifresi profil sayfasında oluşturulur ve ana şifrenden ayrıdır; istediğin zaman iptal edebilirsin.',
          kaynak: ['wp-app-passwords'],
        },
        {
          t: 'ol',
          items: [
            '**WP-Admin → Profil → Uygulama Şifreleri** bölümünde yeni bir şifre oluştur.',
            'Yazılıma site adresini, kullanıcı adını ve bu şifreyi gir.',
            'Yayın durumunu seç: önce **taslak**, güven oluştukça **yayında**.',
            'İstersen kategoriyi belirt; boş bırakırsan WordPress varsayılan kategoriyi kullanır.',
          ],
          kaynak: ['wp-app-passwords', 'ranksup-wordpress'],
        },
      ],
    },
    {
      id: 'google-kurallari',
      h2: 'Google yapay zekâyla yazılan makaleleri cezalandırır mı?',
      blocks: [
        {
          t: 'p',
          text: 'Google’ın yönergesine göre önemli olan içeriğin nasıl üretildiği değil, doğru, kaliteli ve konuyla ilgili olması; özellikle içerik otomatik üretiliyorsa. Kullanıcıya değer katmadan çok sayıda sayfa üretmek için yapay zekâ kullanmak ise “toplu içerik istismarı” spam politikasına girebilir.',
          kaynak: ['google-genai', 'google-spam'],
        },
        {
          t: 'table',
          caption: 'Otomatik yayında risk ve önlem',
          head: ['Risk', 'Önlem'],
          rows: [
            ['Yanlış ya da uydurma bilgi', 'Rakam, tarih ve iddiaların kaynağını kontrol et; kaynaksız iddiayı çıkar'],
            ['Aynı konuyu tekrar eden yazılar', 'Her yazının tek bir soruya cevap verdiğinden ve sitede o sorunun başka cevabı olmadığından emin ol'],
            ['Kimseye bir şey katmayan genel metin', 'Kendi deneyimini, ürün bilgini, fiyatını ya da örneğini ekle'],
            ['Kontrolsüz toplu yayın', 'İlk yazıları taslak olarak al; günde çok sayıda yazıyı aynı anda yayına alma'],
          ],
          kaynak: ['google-genai', 'google-spam'],
        },
      ],
    },
    {
      id: 'hangi-urunler',
      h2: 'Bunu yapan ürünler hangileri?',
      blocks: [
        {
          t: 'p',
          text: 'Türkiye’de satılan ürünlerden SEOYEN, sayfasında “WordPress’e tek tıkla yayınlama” özelliği sunduğunu yazıyor. RanksUp’ta Büyüme ve üstü planlarda makale üretimi ve WordPress’e yayın var. Başka bir ürün seçeceksen yayın durumunu (taslak / yayında) seçtirip seçtirmediğine ve yazıyı sonradan güncelleyip güncelleyemediğine bak.',
          kaynak: ['seoyen', 'ranksup-pricing', 'ranksup-wordpress'],
        },
        {
          t: 'table',
          caption: 'RanksUp’ta makale ve WordPress yayını (plan sayfası 11.11.2026, panel 29.11.2026)',
          head: ['Konu', 'RanksUp (bizim ürünümüz)'],
          rows: [
            ['Hangi planda?', 'Büyüme 9.999 TL/ay (KDV dahil): ayda 15 makale; Profesyonel 17.999 TL/ay: ayda 40 makale; Başlangıç planında makale yok; ücretsiz denemede 2 makale'],
            ['Bağlantı', 'WordPress REST API ve uygulama şifresi; WordPress 5.6 öncesi için XML-RPC'],
            ['Yayın durumu', 'Varsayılan taslak; istersen doğrudan yayında'],
            ['Kategori', 'İsteğe bağlı; boşsa WordPress’in varsayılan kategorisi'],
            ['Konu seçimi', 'Görünürlük ölçümünde görünmediğin sorulardan içerik fırsatı önerilir'],
          ],
          kaynak: ['ranksup-pricing', 'ranksup-terms', 'ranksup-wordpress'],
        },
        {
          t: 'callout',
          title: 'Açıklama',
          text: 'RanksUp bizim ürünümüz. Ürettiği yazıyı da yayından önce okumanı öneriyoruz: varsayılanın taslak olmasının sebebi bu.',
        },
      ],
    },
    {
      id: 'kontrol-listesi',
      h2: 'Yayına almadan önce neyi kontrol etmeliyim?',
      blocks: [
        {
          t: 'ul',
          items: [
            '**Soru:** Yazı tek bir alıcı sorusuna cevap veriyor mu, cevap ilk paragrafta mı?',
            '**Doğruluk:** Fiyat, tarih ve rakamların kaynağı var mı?',
            '**Özgünlük:** Sende olup rakipte olmayan bir bilgi, örnek ya da deneyim var mı?',
            '**Tekrar:** Sitede aynı soruyu cevaplayan başka bir sayfa yok mu?',
            '**Bağlantı:** İlgili ürün ya da hizmet sayfana bağlantı var mı?',
            '**Ölçüm:** Yayından birkaç hafta sonra aynı soruyu asistanlara yeniden soruyor musun?',
          ],
        },
        { t: 'p', text: 'Ölçümü nasıl yapacağını [ChatGPT’de markam görünüyor mu rehberinde](/rehber/chatgpt-markam-gorunuyor-mu) anlattık.' },
      ],
    },
  ],
  faq: [
    {
      q: 'WordPress’e otomatik yayın için eklenti kurmam gerekir mi?',
      a: 'Genelde hayır. WordPress 5.6 ve sonrasında uygulama şifreleri çekirdekte var; dış yazılım REST API ile bağlanır. REST API bir güvenlik eklentisiyle kapatılmışsa ona izin vermen gerekir.',
    },
    {
      q: 'Uygulama şifresi vermek güvenli mi?',
      a: 'Ana şifreni paylaşmaktan daha güvenli: uygulama şifresi ayrı tutulur ve tek tıkla iptal edilir. Yalnız yazı açabilen bir kullanıcı rolüyle oluşturmak riski daha da azaltır.',
    },
    {
      q: 'Yapay zekâyla yazılan makale Google’da sıralama alır mı?',
      a: 'Alabilir. Google üretim yöntemine değil içeriğin doğruluğuna ve kullanıcıya kattığı değere bakıyor. Kontrolsüz ve çok sayıda düşük değerli sayfa üretmek ise spam sayılabilir.',
    },
    {
      q: 'Taslak mı yayında mı göndermeliyim?',
      a: 'Başta taslak. Birkaç yazıyı okuyup düzelttikten ve kaliteye güvendikten sonra doğrudan yayına geçebilirsin.',
    },
    {
      q: 'Otomatik yazılan makaleler asistanlarda görünmemi sağlar mı?',
      a: 'Tek başına garanti etmez. Asistanlar soruya doğrudan cevap veren ve başka sitelerde de anılan kaynakları seçme eğiliminde; yazıdan sonra aynı soruyu yeniden ölçerek etkisini görebilirsin.',
    },
  ],
  sources: [SRC.wpAppPasswords, SRC.googleGenAi, SRC.googleSpam, SRC.seoyen, SRC.ranksupPricing, SRC.ranksupTerms, SRC.ranksupWordpress],
  related: ['chatgpt-markam-gorunuyor-mu', 'kobi-seo-ve-yapay-zeka-gorunurlugu', 'yapay-zeka-gorunurlugu'],
  published: '2026-11-29',
  schemaType: 'Article',
};
