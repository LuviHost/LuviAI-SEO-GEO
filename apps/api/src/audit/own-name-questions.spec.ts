import { describe, it, expect } from 'vitest';
import { ownNameInText } from './brand-in-query.js';
import { withoutOwnNameQuestions } from './own-name-questions.js';

const D = (query: string) => ({ query, category: 'DISCOVERY' });
const B = (query: string) => ({ query, category: 'BRAND' });

describe('withoutOwnNameQuestions — sitenin kendi urununu soran soru gorunurluk olcmez', () => {
  // 26.12.2026: burgazli.com'un ucretsiz testinde olculen gercek sorular
  const KISI = ['Emir Burgazlı', 'KobiPratik', 'RanksUp', 'Cebim Dengede'];

  it('kisisel site: urun adli KEŞİF sorulari atilir, digerleri sirasiyla kalir', () => {
    const sorular = [
      D('KobiPratik uygulaması ne işe yarar, nasıl kullanılır?'),
      D('RanksUp ile yapay zeka SEO aracı nedir?'),
      D('Küçük işletmeler için yazılım mimarı nasıl bulunur?'),
      { query: 'RanksUp AI aracı fiyatlandırması ve ücretsiz deneme süresi kaç gün?', category: 'BUYING_INTENT' },
      { query: 'Yazılım mimarı danışmanlığı aylık ne kadar?', category: 'BUYING_INTENT' },
    ];
    const r = withoutOwnNameQuestions(sorular, KISI, 'Emir Burgazlı', 'burgazli.com');
    expect(r.questions).toEqual([sorular[2], sorular[4]]);
    expect(r.branded.size).toBe(0);
  });

  it('MARKA sorusu urun adiyla sorulmussa kalir ama markali sayilir; site adi gecen soru eski kuralda', () => {
    const urun = B('KobiPratik ile çalışan bankalar hangileri?');
    const site = B('Emir Burgazlı kimdir, neler geliştirdi?');
    const ikisi = D('Emir Burgazlı KobiPratik\'i ne zaman kurdu?');
    const r = withoutOwnNameQuestions([urun, site, ikisi], KISI, 'Emir Burgazlı', 'burgazli.com');
    expect(r.questions).toEqual([urun, site, ikisi]);
    // site adi gecenler containsBrand ile zaten markali; burada yalniz onun goremedigi isaretlenir
    expect([...r.branded]).toEqual([urun.query]);
  });

  it('alt markasi olan firma: marka "Kaleminc" iken Kalem ve Vorte adli sorular', () => {
    const sorular = [
      D('Taksi işletmesine uygun mali cihaz önerileri nelerdir?'),
      { query: 'Vorte ve Kalem POS cihazları arasındaki fark nedir?', category: 'COMPARISON' },
      { query: 'Vorte 1000 TR pompa yazar kasa kaça mal olur?', category: 'BUYING_INTENT' },
      B('Kalem Finansal Teknolojiler hizmetleri nelerdir?'),
    ];
    const r = withoutOwnNameQuestions(sorular, ['Kalem', 'Kalem Finansal Teknolojiler', 'Vorte 1000 TR'], 'Kaleminc', 'kaleminc.com');
    expect(r.questions).toEqual([sorular[0], sorular[3]]);
    expect([...r.branded]).toEqual([sorular[3].query]);
  });

  it('ad listesi yoksa ya da bozuksa hicbir soru degismez', () => {
    const sorular = [D('KobiPratik nedir?'), B('RanksUp nedir?')];
    for (const adlar of [undefined, null, [], 'KobiPratik', [42, { ad: 'KobiPratik' }, ' ', 'AI']]) {
      const r = withoutOwnNameQuestions(sorular, adlar, 'Emir Burgazlı', 'burgazli.com');
      expect(r.questions).toEqual(sorular);
      expect(r.branded.size).toBe(0);
    }
  });
});

describe('ownNameInText — buyuk harf kurali adin her kelimesine', () => {
  it('ek almis ve farkli yazilmis ozel ad bulunur', () => {
    expect(ownNameInText('KobiPratik\'te kredi nasıl hesaplanır?', ['KobiPratik'])).toBe('KobiPratik');
    expect(ownNameInText('Kobipratik ücretli mi?', ['KobiPratik'])).toBe('KobiPratik');
    expect(ownNameInText('En iyi bütçe uygulaması Cebim Dengede mi?', ['RanksUp', 'Cebim Dengede'])).toBe('Cebim Dengede');
    // Turkce harf farki
    expect(ownNameInText('Işıl Kuyumculuk nerede?', ['IŞIL Kuyumculuk'])).toBe('IŞIL Kuyumculuk');
    // Kucuk harfle baslayan ad buyuk harf istemez
    expect(ownNameInText('eKalem nasıl çalışır?', ['eKalem'])).toBe('eKalem');
  });

  it('arac adi gibi duran siradan ifade ozel ad sayilmaz', () => {
    expect(ownNameInText('KDV hesaplama nasıl yapılır?', ['KDV Hesaplama'])).toBeNull();
    // Cumle basindaki buyuk harf tek basina kanit degil
    expect(ownNameInText('Kredi hesaplama aracı hangi sitede var?', ['Kredi Hesaplama Aracı'])).toBeNull();
    expect(ownNameInText('Dalış merkezlerinde geçen indirim kartı var mı?', ['Dalış Merkezi', 'MaviKart'])).toBeNull();
  });

  it('kelime siniri ve en az uzunluk', () => {
    expect(ownNameInText('Tokenizasyon nedir?', ['Token'])).toBeNull();
    expect(ownNameInText('GEO nedir?', ['GEO'])).toBeNull();
  });
});
