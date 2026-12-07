/** Calistirma: cd apps/web && ../api/node_modules/.bin/vitest run --root . src/lib/ceviri */
import { describe, expect, it } from 'vitest';
import { ceviriciKur } from './cekirdek';
import sozluk from './en/index';
import { prosCevir } from './proslar';

const c = ceviriciKur({
  'Kaydet': 'Save',
  'Analitik': 'Analytics',
  'Oturum (30 gün)': 'Sessions (30 days)',
  '{0} sayfa': '{0} {0|page|pages}',
  '{0} gün': '{0} {0|day|days}',
  '{0} sayfa ilk sayfada takılı': '{0} {0|page is|pages are} stuck on page one',
  '"{0}" için {1} sürümünü bul': 'Find the {1} version of "{0}"',
  'Hesabı {0} sayfasından bağla.': 'Connect the account on the {0} page.',
  '{0} Rapor oluştur': '{0} Create report',
  'Site bulunamadı': 'Site not found',
  'Biraz sonra tekrar dene.': 'Try again shortly.',
  'Skor{0}': 'Score{0}',
  '(yeni)': '(new)',
});
const oge = (ad: string) => ({ oge: ad });

describe('ceviriciKur', () => {
  it('tam metin, cevre boslugu korunur, karsiligi yoksa null', () => {
    expect(c.metin('Kaydet')).toBe('Save');
    expect(c.metin('  Kaydet ')).toBe('  Save ');
    expect(c.metin('Mehmet Usta Lokantası')).toBeNull();
    expect(c.metin('1.234')).toBeNull();
  });
  it('degisken, siralama ve tekil/cogul', () => {
    expect(c.metin('100 sayfa ilk sayfada takılı')).toBe('100 pages are stuck on page one');
    expect(c.metin('1 sayfa ilk sayfada takılı')).toBe('1 page is stuck on page one');
    expect(c.metin('"Kobi" için Android sürümünü bul')).toBe('Find the Android version of "Kobi"');
  });
  it('kisa birim sablonu serbest metne uymaz', () => {
    expect(c.metin('7 gün')).toBe('7 days');
    expect(c.metin('Her şey bir gün')).toBeNull();
  });
  it('degiskenin icindeki metin de cevrilir; bitisik degisken', () => {
    expect(c.metin('Skor (yeni)')).toBe('Score (new)');
  });
  it('kodda birlestirilmis cumleler ayri cevrilir', () => {
    expect(c.metin('Site bulunamadı. Biraz sonra tekrar dene.')).toBe('Site bulunamadı. Try again shortly.');
    expect(c.metin('Analitik · 3 sayfa')).toBe('Analytics · 3 pages');
  });
  it('JSX cocuklari: oge cevirideki yerine tasinir', () => {
    const a = oge('link');
    expect(c.cocuklar(['Hesabı ', a, ' sayfasından bağla.'])).toEqual(['Connect the account on the ', a, ' page.']);
    expect(c.cocuklar([a, ' Rapor oluştur'])).toEqual([a, ' Create report']);
    expect(c.cocuklar([3, ' sayfa'])).toEqual(['3 pages']);
  });
  it('kosulla gizli oge (null / false) metni bozmaz', () => {
    expect(c.cocuklar([null, ' Rapor oluştur'])).toEqual([null, ' Create report']);
    expect(c.cocuklar([false, 'Kaydet'])).toEqual([false, 'Save']);
  });
  it('yuzde isareti sona gecer, adres bozulmaz', () => {
    expect(c.metin('%12,5')).toBe('12.5%');
    expect(c.cocuklar(['%', 22])).toEqual(['22%']);
    expect(c.metin('https://a.com/x%20y')).toBeNull();
  });
  it('metin olmayan cocuklara dokunulmaz', () => {
    expect(c.cocuklar([oge('a'), oge('b')])).toBeNull();
    expect(c.cocuklar([5, 6])).toBeNull();
  });
});

describe('prosCevir', () => {
  it('degisiklik yoksa ayni nesne', () => {
    const p = { className: 'x', children: 'Mehmet' };
    expect(prosCevir(c, 'div', p, false)).toBe(p);
  });
  it('HTML nitelikleri cevrilir, className ve girdi degeri cevrilmez', () => {
    expect(prosCevir(c, 'input', { placeholder: 'Kaydet', value: 'Kaydet' }, false)).toEqual({ placeholder: 'Save', value: 'Kaydet' });
  });
  it('option: yazilmamis value Turkce kalir', () => {
    expect(prosCevir(c, 'option', { children: 'Analitik' }, false)).toEqual({ children: 'Analytics', value: 'Analitik' });
    expect(prosCevir(c, 'option', { children: 'Analitik', value: 'a' }, false)).toEqual({ children: 'Analytics', value: 'a' });
  });
  it('kod ve translate="no" atlanir', () => {
    const p = { translate: 'no', children: 'Kaydet' };
    expect(prosCevir(c, 'p', p, false)).toBe(p);
    const k = { children: 'Kaydet' };
    expect(prosCevir(c, 'code', k, false)).toBe(k);
  });
});

describe('sozluk (en/*.json) ile', () => {
  const c = ceviriciKur(sozluk);
  it('her anahtar kendi cevirisini bulur', () => {
    const doldur = (en: string) => en.replace(/\{(\d+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, n, a, b) => (a !== undefined ? b : String(21 + Number(n)))).replace(/(^|[\s(])%(\d+)/g, '$1$2%');
    const duz = (s: string) => s.replace(/\s+/g, ' ').trim();
    const bozuk = Object.entries(sozluk).filter(([tr, en]) => {
      if (!en) return false;
      const s = tr.replace(/\{(\d+)\}/g, (_, n) => String(21 + Number(n)));
      return duz(c.metin(s) ?? s) !== duz(doldur(en));
    });
    // Sapma yalniz ayni metne uyan ikizlerde olur ("{0}dk önce" / "{0} dk önce"); artarsa kalip kurali bozulmustur
    expect(bozuk.map(([tr]) => tr).length, bozuk.map(([tr]) => tr).join('\n')).toBeLessThan(15);
  });
  it('ceviride kaynakta olmayan degisken yok', () => {
    const fazla = Object.entries(sozluk).filter(([tr, en]) => [...en.matchAll(/\{(\d+)/g)].some((m) => !tr.includes(`{${m[1]}}`)));
    expect(fazla).toEqual([]);
  });
  it('kodda parcalardan kurulan cumleler', () => {
    expect(c.metin('Aylık kotanın %80\'ini kullandın. Daha fazlası için planını yükseltebilirsin.')).toBe("You've used 80% of your monthly quota. You can upgrade your plan for more.");
    expect(c.metin('Ürün Radarı Kurumsal planına dahildir.')).toMatch(/ is included in the (Enterprise|Corporate) plan\.$/);
    expect(c.metin('6 Aralık 2026')).toBe('6 December 2026');
    expect(c.metin('4 cevap · 5 soru · 3 asistan')).toBe('4 answers · 5 questions · 3 assistants');
  });
  it('musterinin kendi metnine dokunmaz', () => {
    for (const s of ['Listede olmayan müşteriler için KOBİ rehberi', 'Esnaf için e-fatura geçiş rehberi: Makale', 'Kadıköy kuaför fiyatları 2026', 'Yeni sezon elbise modelleri']) expect(c.metin(s)).toBeNull();
  });
});

describe('canlida gorulen birlesik cumleler (07.12.2026)', () => {
  const c = ceviriciKur(sozluk);
  it.each([
    ['Ana sayfa "Hakkımızda" sayfasına bağlanıyor (hakkımızda); bulunan: e-posta, şemada iletişim', 'The homepage links to the "Hakkımızda" page (about us); found: email, contact in schema'],
    ["Site haritası bulundu: /sitemap.xml (robots.txt'de bildirilmiş, site haritası dizini)", 'Sitemap found: /sitemap.xml (declared in robots.txt, sitemap index)'],
    ['→ [Otorite Sinyalleri] Rekabet manzarası: 1 rakip tanımlı', '→ [Authority signals] Competitive landscape: 1 competitor defined'],
    ['App Store için saklanmış yorum yok; Google Play için saklanmış yorum yok', 'No stored reviews for App Store; No stored reviews for Google Play'],
    ['Düşük — AI görünürlük', 'Low — AI visibility'],
  ])('%s', (tr, en) => expect(c.metin(tr)?.trim()).toBe(en));
});
