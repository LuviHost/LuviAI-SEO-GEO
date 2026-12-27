import { describe, it, expect } from 'vitest';
import { brandSignals, publicBrand, type BrandHints } from './public-brand.js';
import { brandMatcher } from './brand-in-query.js';
import { foldForMatch, normalizeText } from '../common/text-normalize.js';

/**
 * Ucretsiz testte sitenin adi (27.12.2026).
 *
 * Iki yon de sabitlenir, cunku biri duzeltilirken digeri bozulur:
 *  - EKSIK SAYMA: cevapta "Hafız Mustafa" yaziyor, test "Hafizmustafa" arayip 0 gosteriyor.
 *  - FAZLA SAYMA: kahvemakinesi.com testinde "### Kahve Makinesi Seçerken" basligi marka anilmasi sayiliyor.
 */

interface Page { title?: string; siteName?: string; appName?: string; ogTitle?: string; desc?: string; body?: string }
const html = (p: Page): string => `<!doctype html><html><head>
  ${p.title ? `<title>${p.title}</title>` : ''}
  ${p.siteName ? `<meta property="og:site_name" content="${p.siteName}">` : ''}
  ${p.appName ? `<meta name="application-name" content="${p.appName}">` : ''}
  ${p.ogTitle ? `<meta property="og:title" content="${p.ogTitle}">` : ''}
  ${p.desc ? `<meta name="description" content="${p.desc}">` : ''}
</head><body>${p.body ?? ''}</body></html>`;

const markaOf = (host: string, page: Page | '', hints?: BrandHints) => publicBrand(brandSignals(page === '' ? '' : html(page), host), host, hints);
const adOf = (host: string, page: Page | '', hints?: BrandHints): string => markaOf(host, page, hints).name;
/** Cevapta anildi sayilan yazim; sayilmadiysa null (olcum servisiyle ayni cagri) */
const gecen = (host: string, page: Page | '', cevap: string, hints?: BrandHints): string | null => {
  const t = normalizeText(cevap);
  return brandMatcher(markaOf(host, page, hints), host).matchInFolded(foldForMatch(t), t)?.name ?? null;
};

describe('ad, alan adinin sitedeki yazimindan cikar', () => {
  // Sayfada og:site_name sehir/yil ekli, baslik buyuk harfli (hafizmustafa.com'un gercek hali)
  const HAFIZ: Page = { siteName: 'HAFIZ MUSTAFA 1864', title: 'HAFIZ MUSTAFA 1864 | Baklava ve Lokum' };

  it('bitisik alan adi, ayri yazilan ad: cevaptaki her yazim sayilir', () => {
    const hints = { ownNames: ['Hafız Mustafa'], questions: ['İstanbul\'da baklava nereden alınır?'] };
    expect(adOf('hafizmustafa.com', HAFIZ, hints)).toBe('HAFIZ MUSTAFA');
    for (const yazim of ['Hafız Mustafa', 'HAFIZ MUSTAFA', 'HafızMustafa', 'hafizmustafa']) {
      expect(gecen('hafizmustafa.com', HAFIZ, `Baklava için ${yazim} önerilir.`, hints)).toBe(yazim);
    }
    expect(gecen('hafizmustafa.com', HAFIZ, 'Karaköy Güllüoğlu ve Hafız Ahmet öne çıkıyor.', hints)).toBeNull();
  });

  it('model listelemese de sayfadaki ek ("Hafız Mustafa\'nın") ozel ad kanitidir', () => {
    const page = { ...HAFIZ, body: '<p>Hafız Mustafa\'nın mağazaları</p>' };
    expect(gecen('hafizmustafa.com', page, 'Hafız Mustafa en bilineni.')).toBe('Hafız Mustafa');
  });

  it('slogan, HTML kodu, adres, iki parcali uzanti ve sirket turu ada girmez', () => {
    expect(adOf('gratis.com', { siteName: 'Gratis | Türkiye&#x27;nin Kişisel Bakım Marketi' })).toBe('Gratis');
    expect(adOf('koctas.com.tr', { siteName: 'Koctas.com.tr', title: 'Koçtaş | Evinizin Her Şeyi' })).toBe('Koçtaş');
    expect(adOf('ornekmobilya.com', { siteName: 'https://www.ornekmobilya.com', title: 'Örnek Mobilya - Koltuk ve Yatak', body: 'Örnek Mobilya\'da' })).toBe('Örnek Mobilya');
    expect(adOf('ugurokullari.k12.tr', { title: 'Uğur Okulları', body: 'Uğur Okulları\'nda eğitim' })).toBe('Uğur Okulları');
    expect(adOf('ornekrulman.com.tr', { siteName: 'Örnek Rulman A.Ş.', body: 'Örnek Rulman\'ın deposu' })).toBe('Örnek Rulman');
    expect(adOf('marmara.com.tr', { siteName: 'Marmara Teknoloji A.Ş.' })).toBe('Marmara Teknoloji');
    expect(adOf('koctas.com.tr', { siteName: 'Türkiye', title: 'Koçtaş' })).toBe('Koçtaş');
  });

  it('iki yazim da varsa tamami buyuk harfli olan secilmez', () => {
    expect(adOf('hafizmustafa.com', { title: 'HAFIZ MUSTAFA | Hafız Mustafa Baklava' }, { ownNames: ['Hafız Mustafa'] })).toBe('Hafız Mustafa');
  });

  it('kendini kucuk harfle yazan marka oyle kalir; cevapta iki yazim da sayilir', () => {
    const page = { title: 'iyzico | Ödeme çözümleri', body: '<p>iyzico\'yla ödeme al</p><p>Iyzico hesabı aç</p>' };
    expect(adOf('iyzico.com', page)).toBe('iyzico');
    expect(gecen('iyzico.com', page, 'PayTR ve Iyzico yaygın kullanılır.')).toBe('Iyzico');
  });

  it('site alan adindan bambaska bir ad beyan ediyorsa o ad', () => {
    expect(adOf('flypgs.com', { siteName: 'Pegasus Hava Yolları', body: 'flypgs.com' })).toBe('Pegasus Hava Yolları');
  });

  it('beyan slogansa ve sayfa ile model alan adinda birlesiyorsa alan adinin yazimi', () => {
    const page = { siteName: 'Türkiye\'nin Mobilya Mağazası', body: 'Vivense\'de indirim' };
    expect(adOf('vivense.com', page, { ownNames: ['Vivense'] })).toBe('Vivense');
  });

  it('sayfa okunamadiysa: model listelediyse o yazim, listelemediyse alan adi', () => {
    expect(adOf('jollytur.com', '', { ownNames: ['Jolly Tur'] })).toBe('Jolly Tur');
    expect(gecen('jollytur.com', '', 'Jolly Tur ve Setur öne çıkıyor.', { ownNames: ['Jolly Tur'] })).toBe('Jolly Tur');
    expect(adOf('jollytur.com', '')).toBe('Jollytur');
  });
});

describe('uzun ad kendiliginden kisaltilmaz — ilk sozcuk tek basina baska sey demektir', () => {
  it.each([
    ['marmara.com.tr', 'Marmara Teknoloji', 'Marmara Denizi bir iç denizdir.'],
    ['pamukkale.com.tr', 'Pamukkale Turizm', 'Denizli\'de Pamukkale travertenleri gezilir.'],
    ['bahcesehir.k12.tr', 'Bahçeşehir Koleji', 'Bahçeşehir semtinde birçok okul var.'],
    ['guzel.net.tr', 'Güzel Hosting', 'Güzel bir arayüzü var.'],
  ])('%s → "%s"', (host, ad, baskaSey) => {
    const page = { siteName: ad, title: `${ad} | Ana Sayfa` };
    const hints = { ownNames: [ad] };
    expect(adOf(host, page, hints)).toBe(ad);
    expect(gecen(host, page, baskaSey, hints)).toBeNull();
    expect(gecen(host, page, `Bu alanda ${ad} öne çıkıyor.`, hints)).toBe(ad);
  });

  it('kisa ad iki yoldan kabul edilir: sayfada ek almasi ya da modelin onu aynen listelemesi; sorularda geciyorsa hicbiri', () => {
    const page = { siteName: 'Medicana Sağlık Grubu' };
    expect(adOf('medicana.com.tr', page)).toBe('Medicana Sağlık Grubu');
    expect(adOf('medicana.com.tr', { ...page, body: 'Medicana\'da tedavi' })).toBe('Medicana');
    expect(adOf('medicana.com.tr', page, { ownNames: ['Medicana', 'Medicana Sağlık Grubu'] })).toBe('Medicana');
    // Markasiz soruda gecen sozcuk siradandir: "logo" herkesin sozu
    const logo = { siteName: 'Logo Yazılım', body: 'Logo\'da çözümler' };
    expect(adOf('logo.com.tr', logo, { ownNames: ['Logo'], questions: ['Şirketim için logo tasarımı nasıl yapılır?'] })).toBe('Logo Yazılım');
  });
});

describe('adi siradan soz olan alanda skor sismez', () => {
  const BASLIK = '### Kahve Makinesi Seçerken Dikkat Edilecekler\nKapasite ve basınç önemlidir.';

  it('sayfa sozu kucuk harfle kullaniyorsa ad degildir, model oyle listelese de', () => {
    const page = { title: 'Kahve Makinesi Modelleri ve Fiyatları', body: 'Evine uygun kahve makinesi burada' };
    const hints = { ownNames: ['Kahve Makinesi'] };
    expect(markaOf('kahvemakinesi.com', page, hints)).toMatchObject({ name: 'Kahvemakinesi', anySpacing: false });
    expect(gecen('kahvemakinesi.com', page, BASLIK, hints)).toBeNull();
    // Alan adinin bitisik yazimi baska bir sey olamaz: sayilir
    expect(gecen('kahvemakinesi.com', page, 'Kahvemakinesi sitesinden alınabilir.', hints)).toBe('Kahvemakinesi');
  });

  it('cekimli gecis de siradan sozdur ("çelik kapılar")', () => {
    const page = { title: 'Çelik Kapı | Fiyatlar', body: 'Bursa\'da çelik kapılar' };
    expect(gecen('celikkapi.com', page, '### Çelik Kapı Seçerken', { ownNames: ['Çelik Kapı'] })).toBeNull();
  });

  it('sayfa ele vermezse markasiz soru verir', () => {
    const page = { title: 'Klima Servisi' };
    const hints = { ownNames: ['Klima Servisi'], questions: ['İstanbul\'da klima servisi nasıl seçilir?'] };
    expect(gecen('klimaservisi.com', page, '### Klima Servisi Seçerken', hints)).toBeNull();
  });

  it('site sozu ad diye beyan etse de model onu ad saymadiysa ad degildir; model de sayarsa addir', () => {
    const page = { siteName: 'İşitme Cihazı - Yapay Zeka Destekli', body: 'Size uygun işitme cihazı' };
    expect(gecen('isitmecihazi.com', page, '### İşitme Cihazı Seçerken', { ownNames: ['Audibel'] })).toBeNull();
    const tarif = { siteName: 'Nefis Yemek Tarifleri', body: 'Binlerce nefis yemek tarifleri' };
    expect(gecen('nefisyemektarifleri.com', tarif, 'Nefis Yemek Tarifleri en bilinen sitedir.', { ownNames: ['Nefis Yemek Tarifleri'] })).toBe('Nefis Yemek Tarifleri');
    // Soz sayfada siradan gecmiyorsa beyan yeter: model adi atlasa da gercek firma sifir almaz
    expect(adOf('barisozcan.com', { siteName: 'Barış Özcan', title: 'Barış Özcan' }, { ownNames: ['111 Hz'] })).toBe('Barış Özcan');
  });

  it('hicbir kanit yoksa ayri yazim aranmaz', () => {
    expect(markaOf('kahvemakinesi.com', { title: 'Kahve Makinesi' })).toMatchObject({ name: 'Kahvemakinesi', anySpacing: false });
  });

  it('site adini bitisik yaziyorsa benzer soz sayilmaz: Enuygun ↔ "En Uygun Otobüs Bileti"', () => {
    const page = { siteName: 'Enuygun', title: 'Enuygun | Uçak Bileti', body: 'Enuygun\'da ara' };
    expect(gecen('enuygun.com', page, '### En Uygun Otobüs Bileti', { ownNames: ['Enuygun'] })).toBeNull();
    expect(gecen('enuygun.com', page, 'Enuygun ve Obilet karşılaştırma yapar.', { ownNames: ['Enuygun'] })).toBe('Enuygun');
  });

  it('ayni bicimdeki gercek marka sayilir: "Kahve Dünyası\'nda"', () => {
    const page = { siteName: 'Kahve Dünyası', body: 'Kahve Dünyası\'nda bu hafta' };
    expect(gecen('kahvedunyasi.com', page, 'Zincirlerden Kahve Dünyası öne çıkıyor.')).toBe('Kahve Dünyası');
  });
});

describe('sayfa okuma', () => {
  it('ayri kutulardaki sozcukler birlesip ad olmaz; betik ve stil okunmaz', () => {
    const sig = brandSignals(html({ body: '<span>Kahve</span><span>Dünyası\'nda</span><script>var a = "Kahve Dünyası\'nda"</script>' }), 'kahvedunyasi.com');
    expect(sig).toMatchObject({ own: null, proper: false });
  });

  it('adres icindeki gecis ad degildir (e-posta, alan adi, yol)', () => {
    expect(brandSignals(html({ body: 'info@ornekfirma.com.tr www.ornekfirma.com.tr /ornekfirma/' }), 'ornekfirma.com.tr').own).toBeNull();
  });

  it('baslik ve aciklama cozulmus gelir; bos sayfada bos', () => {
    expect(brandSignals(html({ title: 'A &amp; B  Test', desc: 'Bir&nbsp;cümle' }), 'ab-test.com')).toMatchObject({ title: 'A & B Test', description: 'Bir cümle' });
    expect(brandSignals('', 'ornek.com')).toMatchObject({ declared: null, own: null, title: '', description: '' });
  });

  it('dusmanca alan adi + sayfa takilmaz (tek harfli sozcukler; sayfanin kendisi: page-parts.spec.ts)', () => {
    const host = `${'a'.repeat(60)}.com`;
    const t = performance.now();
    publicBrand(brandSignals('a-'.repeat(512 * 1024), host), host, { ownNames: ['a a a'], questions: ['a a'] });
    expect(performance.now() - t).toBeLessThan(5_000);
  }, 20_000);
});
