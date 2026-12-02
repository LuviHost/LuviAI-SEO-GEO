/**
 * YAPILACAKLAR REHBERI — raporun aksiyonlarini dis ekibe (ajans, gelistirici,
 * icerik ekibi) devredilebilir hale getirir: kim yapar, nasil yapilir, hangi
 * resmi belgeye dayanir.
 *
 * 01.12.2026, sahip: "biz yapmayalim ama en azindan rapor cikaralim ki dis
 * kaynaktan hizmet alana aktaralim ya da siteleri kendileri yonetiyorsa
 * iletebilelim."
 *
 * KURALLAR
 *  - Her kaynak birincil belgedir (Google Search Central, OpenAI, Anthropic,
 *    Perplexity, Bing, RFC, web.dev) ya da adi verilen olcum/calismadir.
 *    Baglantilarin hepsi 01.12.2026'da HTTP 200 dondu.
 *  - Kanitla desteklenmeyen sey vaat edilmez: yapisal verinin AI cevaplarina
 *    etkisi kontrollu testte gorulmedi (Ahrefs 11.05.2026; Google AI rehberi
 *    "ozel isaretleme gerekmez" diyor); bu yuzden schema adimi "zengin sonuc
 *    icin" der, "AI icin" demez. llms.txt aksiyonu rapordan cikarildi
 *    (client-report-build.ts RAPOR_DISI_AKSIYONLAR).
 *  - Tarih yalniz icerik gercekten degisince guncellenir (Google: yalniz
 *    tarihi degistirmek uyari isareti).
 *  - Metin "siz" dilindedir: govde herkese acik paylasim baglantisinda da
 *    doner ve ucuncu kisiye iletilir.
 */

import type { IsKaynagi, IsSahibi } from './client-report.types.js';

export interface IsRehberi {
  kim: IsSahibi;
  adimlar: string[];
  kaynaklar: IsKaynagi[];
}

const K = {
  googleAi: { ad: 'Google Search Central: AI özellikleri ve web siteniz', url: 'https://developers.google.com/search/docs/appearance/ai-features' },
  googleAiRehber: { ad: 'Google Search Central: AI aramasına hazırlık rehberi', url: 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide' },
  robotsMeta: { ad: 'Google Search Central: robots meta etiketi ve X-Robots-Tag', url: 'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag' },
  googleAiKontrol: { ad: 'Google Search Central: içeriğin Google’ın üretken yapay zekâsında kullanımını yönetme', url: 'https://developers.google.com/search/docs/fundamentals/gen-ai-controls' },
  robotsGiris: { ad: 'Google Search Central: robots.txt nedir', url: 'https://developers.google.com/search/docs/crawling-indexing/robots/intro' },
  rfc9309: { ad: 'RFC 9309: Robots Exclusion Protocol', url: 'https://www.rfc-editor.org/rfc/rfc9309.html' },
  siteHaritasi: { ad: 'Google Search Central: site haritası oluşturma ve gönderme', url: 'https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap' },
  bing: { ad: 'Bing Webmaster Yönergeleri', url: 'https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a' },
  openai: { ad: 'OpenAI: tarayıcılar ve kullanıcı botları', url: 'https://developers.openai.com/api/docs/bots' },
  anthropic: { ad: 'Anthropic: Claude tarayıcıları', url: 'https://support.claude.com/en/articles/8896518-anthropic-crawlers' },
  perplexity: { ad: 'Perplexity: PerplexityBot', url: 'https://docs.perplexity.ai/guides/perplexitybot' },
  urlDenetimi: { ad: 'Search Console Yardım: URL Denetimi aracı', url: 'https://support.google.com/webmasters/answer/9012289' },
  jsSeo: { ad: 'Google Search Central: JavaScript SEO temelleri', url: 'https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics' },
  vercel: { ad: 'Vercel ve MERJ ölçümü: AI tarayıcıları JavaScript çalıştırmıyor (Aralık 2024)', url: 'https://vercel.com/blog/the-rise-of-the-ai-crawler' },
  baslik: { ad: 'Google Search Central: başlık bağlantıları (title)', url: 'https://developers.google.com/search/docs/appearance/title-link' },
  snippet: { ad: 'Google Search Central: arama sonucundaki önizleme metni ve meta açıklama', url: 'https://developers.google.com/search/docs/appearance/snippet' },
  baslangic: { ad: 'Google Search Central: SEO başlangıç rehberi', url: 'https://developers.google.com/search/docs/fundamentals/seo-starter-guide' },
  canonical: { ad: 'Google Search Central: yinelenen adresleri birleştirme (canonical)', url: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls' },
  gorsel: { ad: 'Google Search Central: görsel SEO ve alt metin', url: 'https://developers.google.com/search/docs/appearance/google-images' },
  yararli: { ad: 'Google Search Central: yararlı, güvenilir ve insanlar için içerik', url: 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content' },
  hreflang: { ad: 'Google Search Central: sayfanın yerelleştirilmiş sürümleri (hreflang)', url: 'https://developers.google.com/search/docs/specialty/international/localized-versions' },
  yapisalVeri: { ad: 'Google Search Central: yapısal verilere giriş', url: 'https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data' },
  zenginSonuc: { ad: 'Google Zengin Sonuçlar Testi', url: 'https://search.google.com/test/rich-results' },
  vitals: { ad: 'web.dev: Core Web Vitals', url: 'https://web.dev/articles/vitals' },
  sayfaDeneyimi: { ad: 'Google Search Central: sayfa deneyimi', url: 'https://developers.google.com/search/docs/appearance/page-experience' },
  httpHatalari: { ad: 'Google Search Central: HTTP durum kodları ve ağ hataları', url: 'https://developers.google.com/search/docs/crawling-indexing/http-network-errors' },
  yonlendirme: { ad: 'Google Search Central: yönlendirmeler (301)', url: 'https://developers.google.com/search/docs/crawling-indexing/301-redirects' },
  baglanti: { ad: 'Google Search Central: taranabilir bağlantılar', url: 'https://developers.google.com/search/docs/crawling-indexing/links-crawlable' },
  tarihler: { ad: 'Google Search Central: yayın tarihleri', url: 'https://developers.google.com/search/docs/appearance/publication-dates' },
  hsts: { ad: 'MDN: Strict-Transport-Security', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Strict-Transport-Security' },
  ogp: { ad: 'Open Graph protokolü', url: 'https://ogp.me/' },
  xKart: { ad: 'X geliştirici belgeleri: kartlar', url: 'https://developer.x.com/en/docs/x-for-websites/cards/overview/abouts-cards' },
  geoMakalesi: { ad: 'Aggarwal ve diğ., "GEO: Generative Engine Optimization" (KDD 2024)', url: 'https://arxiv.org/abs/2311.09735' },
} satisfies Record<string, IsKaynagi>;

const SEARCH_CONSOLE_KONTROL = 'Değişiklikten sonra Search Console’da URL Denetimi ile sayfanın yeniden taranmasını isteyin.';

/**
 * Sorun TIPINE ozel rehber (once bakilir). Anahtarlar AKSIYON_TIP_METINLERI ile
 * ayni (client-report-texts.ts); tipte yoksa kontrolun genel rehberi.
 */
export const TIP_REHBERI: Readonly<Record<string, IsRehberi>> = {
  robots_missing: {
    kim: 'gelistirici',
    adimlar: [
      'Site köküne (alanadiniz.com/robots.txt) bir robots.txt dosyası koyun.',
      'Dosyaya site haritasının tam adresini “Sitemap: https://alanadiniz.com/sitemap.xml” satırıyla yazın.',
      'Bir botu bilerek engellemiyorsanız “Disallow: /” satırı eklemeyin; dosyanın yokluğu botları zaten engellemez, eksik olan yalnız site haritası bildirimidir.',
    ],
    kaynaklar: [K.robotsGiris, K.rfc9309],
  },
  robots_no_sitemap: {
    kim: 'gelistirici',
    adimlar: [
      'robots.txt dosyasının sonuna site haritasının tam adresini “Sitemap: https://alanadiniz.com/sitemap.xml” biçiminde ekleyin.',
      'Birden çok site haritası varsa her biri için ayrı bir Sitemap satırı yazın.',
    ],
    kaynaklar: [K.siteHaritasi, K.rfc9309],
  },
  robots_search_engine_blocked: {
    kim: 'gelistirici',
    adimlar: [
      'robots.txt’te Googlebot ya da Bingbot’u engelleyen “Disallow: /” satırını bulun.',
      'Engel bilinçli değilse satırı silin. Bot “User-agent: *” grubuyla engelleniyorsa ona “Allow: /” içeren ayrı bir grup ekleyin.',
      'Search Console’daki robots.txt raporunda dosyanın yeniden okunduğunu kontrol edin.',
    ],
    kaynaklar: [K.robotsGiris, K.bing, K.rfc9309],
  },
  robots_ai_search_blocked: {
    kim: 'gelistirici',
    adimlar: [
      'Engelin bilinçli bir karar olup olmadığını site sahibine sorun; engelli botların adı bulguda yazıyor.',
      'Bilinçli değilse o botun grubundaki “Disallow: /” satırını kaldırın.',
      'Yalnız yapay zekâ eğitimini reddetmek isteniyorsa eğitim botlarını (GPTBot, ClaudeBot) engelleyip arama botlarını (OAI-SearchBot, Claude-SearchBot, PerplexityBot) açık bırakın: bunlar ayrı botlardır.',
      'Cloudflare ya da başka bir güvenlik duvarı kullanılıyorsa aynı botların orada da engellenmediğini kontrol edin; robots.txt açık olsa bile güvenlik duvarı botu durdurabilir.',
    ],
    kaynaklar: [K.openai, K.anthropic, K.perplexity],
  },
  tls_chain_incomplete: {
    kim: 'gelistirici',
    adimlar: [
      'Sunucuya site sertifikasıyla birlikte ara sertifikaları da yükleyin (tam zincir, çoğunlukla “fullchain” dosyası).',
      'Nginx’te ssl_certificate satırı tam zincir dosyasını göstermeli; cPanel’de sertifika yüklerken “CA Bundle” alanı doldurulmalı.',
      'Kontrol: “openssl s_client -connect alanadiniz.com:443 -showcerts” çıktısında zincir eksiksiz görünmeli.',
    ],
    kaynaklar: [],
  },
  hreflang_missing: {
    kim: 'gelistirici',
    adimlar: [
      'Her dil sürümünün head bölümüne kendisini ve diğer dil sürümlerini gösteren link rel="alternate" hreflang etiketlerini ekleyin.',
      'Etiketler karşılıklı olmalı: A sayfası B’yi gösteriyorsa B de A’yı göstermeli.',
    ],
    kaynaklar: [K.hreflang],
  },
  js_shell_pages: {
    kim: 'gelistirici',
    adimlar: [
      'Listelenen sayfaların kaynak kodunu (tarayıcıda “sayfa kaynağını görüntüle”) açın; ana metin ham HTML’de yoksa sorun budur.',
      'Sayfaları sunucu tarafında (SSR) ya da derleme sırasında (statik üretim) oluşturun; Next.js, Nuxt gibi çatılarda bu bir ayardır.',
      'En azından başlık, ana metin ve iç bağlantılar ham HTML’de bulunmalı: ChatGPT, Claude ve Perplexity’nin tarayıcıları JavaScript çalıştırmıyor.',
    ],
    kaynaklar: [K.vercel, K.jsSeo],
  },
  google_home_noindex: {
    kim: 'gelistirici',
    adimlar: [
      'Anasayfanın HTML’inde <meta name="robots" content="noindex"> ya da sunucu yanıtında “X-Robots-Tag: noindex” olup olmadığına bakın.',
      'Bilinçli değilse kaldırın. Çoğunlukla test ortamından kalan bir ayardır; WordPress’te Ayarlar › Okuma › “Arama motorlarını engelle” kutusudur.',
      SEARCH_CONSOLE_KONTROL,
    ],
    kaynaklar: [K.robotsMeta, K.googleAi, K.urlDenetimi],
  },
  google_home_nosnippet: {
    kim: 'gelistirici',
    adimlar: [
      'Anasayfadaki “nosnippet” ya da “max-snippet:0” yönergesini meta robots etiketinden ve X-Robots-Tag başlığından kaldırın.',
      'Yalnız belirli bir bölümün gösterilmesini istemiyorsanız sayfanın tamamını değil, o bölümü data-nosnippet ile işaretleyin.',
      SEARCH_CONSOLE_KONTROL,
    ],
    kaynaklar: [K.robotsMeta, K.googleAi],
  },
  google_pages_nosnippet: {
    kim: 'gelistirici',
    adimlar: [
      'Önizleme yasağı olan sayfalarda “nosnippet” ya da “max-snippet:0” yönergesinin bilinçli olup olmadığını kontrol edin; çoğunlukla bir eklentinin ya da şablonun varsayılanıdır.',
      'Bilinçli değilse kaldırın; yalnız bir bölümü gizlemek için data-nosnippet kullanın.',
    ],
    kaynaklar: [K.robotsMeta, K.googleAi],
  },
  google_home_max_snippet: {
    kim: 'gelistirici',
    adimlar: [
      'Anasayfadaki max-snippet sınırının bilinçli olup olmadığını kontrol edin.',
      'Bilinçli değilse kaldırın ya da “max-snippet:-1” yapın; Google bu sınırı AI Bakışı ve AI Modu’na girdi olan metne de uygular.',
    ],
    kaynaklar: [K.robotsMeta, K.googleAi],
  },
  google_pages_noindex: {
    kim: 'site_sahibi',
    adimlar: [
      'Dizine kapalı sayfaların listesini gözden geçirin: teşekkür, sepet, hesap gibi sayfalarda noindex doğrudur.',
      'Aranmasını istediğiniz bir sayfa listede varsa noindex yönergesini kaldırtın ve Search Console’da yeniden taranmasını isteyin.',
    ],
    kaynaklar: [K.robotsMeta, K.urlDenetimi],
  },
  h1_duplicate: {
    kim: 'icerik',
    adimlar: [
      'Aynı H1 başlığını taşıyan sayfalara o sayfanın konusunu anlatan kendine özgü bir başlık yazın.',
      'Başlık şablondan (ör. site adı) geliyorsa şablonu sayfa başlığını kullanacak şekilde değiştirtin.',
    ],
    kaynaklar: [K.baslangic],
  },
  meta_desc_short: {
    kim: 'icerik',
    adimlar: ['Kısa meta açıklamaları sayfanın içeriğini özetleyen bir iki tam cümleye genişletin; her sayfanın açıklaması kendine özgü olsun.'],
    kaynaklar: [K.snippet],
  },
  meta_title_short: {
    kim: 'icerik',
    adimlar: ['Kısa sayfa başlıklarını sayfanın konusunu ve markayı anlatacak biçimde genişletin; her sayfanın başlığı kendine özgü olsun.'],
    kaynaklar: [K.baslik],
  },
  schema_low_coverage: {
    kim: 'gelistirici',
    adimlar: [
      'Anasayfaya Organization, ürün sayfalarına Product, fiziksel işletme varsa LocalBusiness yapısal verisini JSON-LD olarak ekleyin.',
      'Yapısal veri sayfada görünen bilgiyle aynı olmalı; Zengin Sonuçlar Testi ile doğrulayın.',
      'Not: bu adım Google’ın zengin sonuçları içindir. Yapısal verinin AI cevaplarına doğrudan etkisi kontrollü bir testte görülmedi; önceliği buna göre belirleyin.',
    ],
    kaynaklar: [K.yapisalVeri, K.zenginSonuc, K.googleAiRehber],
  },
  broken_pages: {
    kim: 'gelistirici',
    adimlar: [
      'Listelenen adresleri açın: sayfa taşındıysa en yakın güncel sayfaya kalıcı (301) yönlendirme verin, kaldırıldıysa 404 ya da 410 dönmesi doğrudur.',
      'Bu adreslere bağlantı veren site içi bağlantıları güncel adresle değiştirin.',
    ],
    kaynaklar: [K.httpHatalari, K.yonlendirme],
  },
  canonical_target_broken: {
    kim: 'gelistirici',
    adimlar: [
      'Canonical etiketi açılmayan bir adresi gösteren sayfalarda etiketi sayfanın kendi (ya da asıl) çalışan adresine çevirin.',
      'Etiket şablondan üretiliyorsa şablondaki adres oluşturma kuralını düzeltin.',
    ],
    kaynaklar: [K.canonical],
  },
  google_not_indexed: {
    kim: 'site_sahibi',
    adimlar: [
      'Search Console’da listelenen sayfaları URL Denetimi ile tek tek açın; dizinde olmama nedeni orada yazar (ör. “Tarandı, şu anda dizine eklenmedi”, yönlendirme, canonical farkı).',
      'Teknik bir engel varsa geliştiriciye iletin; içerik zayıfsa sayfayı güçlendirin ya da benzer sayfayla birleştirin.',
    ],
    kaynaklar: [K.urlDenetimi],
  },
};

/** Kontrolun genel rehberi (tipe ozel rehber yoksa). Anahtarlar AKSIYON_METINLERI ile ayni. */
export const KONTROL_REHBERI: Readonly<Record<string, IsRehberi>> = {
  sitemap_xml: {
    kim: 'gelistirici',
    adimlar: [
      'Sitenin içerik yönetim sisteminin site haritası özelliğini açın (WordPress 5.5 ve sonrası /wp-sitemap.xml üretir; Yoast ve Rank Math da üretir).',
      'Site haritasının adresini robots.txt’e “Sitemap:” satırıyla yazın ve Search Console’da gönderin.',
      'lastmod tarihleri yalnız sayfa gerçekten değişince güncellenmeli; her gün değişen sahte tarih Google’ın tarihlere güvenmemesine yol açar.',
    ],
    kaynaklar: [K.siteHaritasi, K.bing],
  },
  robots_txt: {
    kim: 'gelistirici',
    adimlar: [
      'robots.txt dosyasını bulgudaki soruna göre düzenleyin; mevcut Disallow kurallarını, bilinçli olup olmadıklarını sormadan silmeyin.',
      'Dosyanın sonunda site haritasının adresi “Sitemap:” satırıyla yazılı olsun.',
    ],
    kaynaklar: [K.robotsGiris, K.rfc9309],
  },
  schema_markup: TIP_REHBERI.schema_low_coverage,
  meta_title: {
    kim: 'icerik',
    adimlar: [
      'Başlık etiketi eksik ya da çok kısa sayfalara sayfanın konusunu anlatan, kendine özgü bir başlık yazın.',
      'Başlıklar şablondan üretiliyorsa şablonun sayfa adını kullandığından emin olun.',
    ],
    kaynaklar: [K.baslik],
  },
  meta_description: {
    kim: 'icerik',
    adimlar: ['Meta açıklaması olmayan sayfalara içeriği özetleyen, kendine özgü bir iki cümle yazın.'],
    kaynaklar: [K.snippet],
  },
  open_graph: {
    kim: 'gelistirici',
    adimlar: ['Şablonun head bölümüne og:title, og:description, og:image ve og:url etiketlerini ekleyin; değerler sayfanın kendi başlığı, açıklaması ve görselinden gelsin.'],
    kaynaklar: [K.ogp],
  },
  twitter_card: {
    kim: 'gelistirici',
    adimlar: ['Şablona <meta name="twitter:card" content="summary_large_image"> etiketini ekleyin; başlık ve görsel Open Graph etiketlerinden okunur.'],
    kaynaklar: [K.xKart],
  },
  canonical: {
    kim: 'gelistirici',
    adimlar: [
      'Her sayfanın head bölümüne kendi asıl adresini gösteren link rel="canonical" etiketini ekleyin.',
      'Aynı içeriğin birden çok adresi varsa (parametreli, www’li/www’siz) hepsi aynı asıl adresi göstermeli.',
    ],
    kaynaklar: [K.canonical],
  },
  https: {
    kim: 'gelistirici',
    adimlar: [
      'Sitenin tamamını HTTPS üzerinden sunun ve HTTP adreslerini kalıcı (301) olarak HTTPS’e yönlendirin.',
      'Her şey çalıştıktan sonra Strict-Transport-Security başlığını ekleyin.',
    ],
    kaynaklar: [K.sayfaDeneyimi, K.hsts],
  },
  h1_uniqueness: {
    kim: 'icerik',
    adimlar: ['Her sayfanın görünen ana başlığı (H1) o sayfanın konusunu anlatsın ve sayfadan sayfaya tekrarlanmasın.'],
    kaynaklar: [K.baslangic],
  },
  image_alt: {
    kim: 'icerik',
    adimlar: [
      'İçerik görsellerine görselde ne olduğunu anlatan kısa bir alt metin yazın (ör. “mavi deri sırt çantası, ön görünüm”).',
      'Süs görsellerinde alt metni boş bırakın (alt=""); anahtar kelime doldurmayın.',
    ],
    kaynaklar: [K.gorsel],
  },
  internal_linking: {
    kim: 'icerik',
    adimlar: [
      'Hiçbir sayfadan bağlantı almayan sayfalara konuyla ilgili sayfalardan, ne anlattığını söyleyen bağlantı metniyle bağlantı verin.',
      'Bağlantılar JavaScript olayı değil, href’i olan gerçek <a> etiketleri olmalı.',
    ],
    kaynaklar: [K.baglanti],
  },
  hreflang: TIP_REHBERI.hreflang_missing,
  google_ai_eligibility: {
    kim: 'gelistirici',
    adimlar: [
      'Sayfalardaki noindex, nosnippet ve max-snippet yönergelerinin bilinçli olup olmadığını kontrol edin.',
      'Bilinçli değilse kaldırın: Google’a göre AI Bakışı ve AI Modu’nda kaynak olmanın sayfa şartı dizinde ve önizlemeye açık olmasıdır.',
      'Search Console → Ayarlar’da “Search generative AI” ayarının siteyi AI özelliklerinden çıkarmadığını kontrol edin; bu ayar sitenin sayfalarından görünmez, yalnız Search Console’a erişimi olanlar görür.',
    ],
    kaynaklar: [K.googleAi, K.googleAiKontrol, K.robotsMeta],
  },
  geo_faq: {
    kim: 'icerik',
    adimlar: [
      'Müşterilerin gerçekten sorduğu soruları toplayın: Search Console’daki arama sorguları, satış ve destek ekibine gelen sorular.',
      'Bu soruları ilgili sayfada görünür soru-cevap olarak yanıtlayın: önce kısa ve net cevap, ardından ayrıntı.',
      'Yapısal veri (FAQ şeması) şart değil; önemli olan cevabın sayfada görünür olmasıdır.',
    ],
    kaynaklar: [K.yararli, K.googleAiRehber],
  },
  geo_definition: {
    kim: 'icerik',
    adimlar: ['Sektörünüzün temel kavramlarını ve sunduğunuz hizmeti açıkça tanımlayan bölümler yazın; tanım ilk cümlede olsun, örnek ve ayrıntı ardından gelsin.'],
    kaynaklar: [K.yararli],
  },
  geo_citation_format: {
    kim: 'icerik',
    adimlar: ['Fiyat, özellik, adım ve karşılaştırma gibi bilgileri düz paragraf yerine liste ya da tablo olarak verin; okurun aradığını hızla bulması amaçtır.'],
    kaynaklar: [K.yararli],
  },
  geo_freshness: {
    kim: 'icerik',
    adimlar: [
      'Sayfalarda yayın tarihi ve son güncelleme tarihi görünür olsun.',
      'Tarihi yalnız içerik gerçekten değiştiğinde güncelleyin; içeriği değiştirmeden tarihi yenilemek Google’ın uyardığı bir davranıştır.',
    ],
    kaynaklar: [K.tarihler, K.yararli],
  },
  geo_evidence: {
    kim: 'icerik',
    adimlar: [
      'İçeriğe kaynağı belirtilmiş rakamlar, kendi deneyiminizden örnekler ve gerektiğinde karşılaştırma tablosu ekleyin.',
      'Kaynaksız rakam yazmayın; her rakamın nereden geldiği sayfada belli olsun.',
    ],
    kaynaklar: [K.yararli, K.geoMakalesi],
  },
  geo_depth: {
    kim: 'icerik',
    adimlar: ['İnce kalan sayfaları okurun asıl sorusunu cevaplayacak şekilde alt başlıklarla genişletin ya da benzer sayfalarla birleştirin; yalnız uzunluk için metin eklemeyin.'],
    kaynaklar: [K.yararli],
  },
  ai_citation: {
    kim: 'icerik',
    adimlar: [
      'Raporun AI görünürlük bölümünde markanın anılmadığı soruları seçin.',
      'Her biri için o soruya özgün bilgi ve kendi deneyiminizle cevap veren bir sayfa yazın ya da mevcut sayfayı güçlendirin.',
      'Şablonla çoğaltılmış, birbirinin aynısı sayfalar üretmeyin; Google bunu spam sayar.',
    ],
    kaynaklar: [K.yararli, K.googleAiRehber],
  },
  pagespeed: {
    kim: 'gelistirici',
    adimlar: [
      'PageSpeed Insights’ta anasayfayı mobil profilde ölçün ve önerilen iyileştirmeleri en büyük kazançtan başlayarak uygulayın.',
      'Hedef Core Web Vitals eşikleri: ana içerik 2,5 saniyede yüklensin, tıklamaya tepki 200 ms altında, sayfa kayması 0,1 altında olsun.',
    ],
    kaynaklar: [K.vitals, K.sayfaDeneyimi],
  },
};

/** Tipe ozel rehber varsa o; yoksa kontrolun rehberi; ikisi de yoksa null */
export function isRehberi(anahtar: string, tip: unknown): IsRehberi | null {
  const ozel = typeof tip === 'string' ? TIP_REHBERI[tip] : undefined;
  return ozel ?? KONTROL_REHBERI[anahtar] ?? null;
}

export const IS_SAHIBI_ETIKETI: Readonly<Record<IsSahibi, string>> = {
  gelistirici: 'Geliştirici',
  icerik: 'İçerik ekibi',
  site_sahibi: 'Site sahibi',
};
