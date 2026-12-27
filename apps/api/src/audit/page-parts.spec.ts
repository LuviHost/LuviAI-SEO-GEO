import { describe, it, expect } from 'vitest';
import { pageParts } from './page-parts.js';

/**
 * Anonim ucretsiz testin sayfa okuyucusu (27.12.2026). Okunacak sayfayi isteyen secer: dogru okumasi kadar
 * dusmanca sayfada takilmamasi da kuraldir.
 */

describe('pageParts — basligi, meta etiketlerini ve gorunen metni okur', () => {
  it('ayri ogeler ayri parca; HTML kodlari cozulur, bosluklar tekler', () => {
    const p = pageParts('<!doctype html><html><head><title>\n A &amp; B </title></head><body><h1>Kahve</h1><p>D&uuml;nyas&#x131;&nbsp;\n 1</p>3 < 5</body></html>');
    expect(p.title).toBe('A & B');
    expect(p.texts).toEqual(['Kahve', 'Dünyası 1', '3', '5']);
  });

  it('gorunmeyen metin okunmaz: baslik, betik, stil, yorum, svg', () => {
    const p = pageParts('<title>Baslik</title><SCRIPT>var a="<b>yok</b>"</SCRIPT ><style>p{}</style><!-- <p>yok</p> --><svg><title>yok</title></svg><noscript>yok</noscript><p>var</p>');
    expect(p).toMatchObject({ title: 'Baslik', texts: ['var'] });
  });

  it('meta: name ya da property, oznitelik sirasi ve tirnak turu fark etmez; kesme ve ">" iceren deger tam gelir', () => {
    const p = pageParts(`<meta content="Türkiye'nin > marketi" property="og:site_name"><META NAME='description' CONTENT='Bir "alıntı"'><meta property="og:title" content=""><meta property="og:title" content="İkinci">`);
    expect(p.meta('og:site_name')).toBe('Türkiye\'nin > marketi');
    expect(p.meta('description')).toBe('Bir "alıntı"');
    expect(p.meta('og:title')).toBe('İkinci');
    expect(p.meta('application-name')).toBe('');
  });

  it('adi benzeyen meta karismaz', () => {
    expect(pageParts('<meta property="og:description" content="yanlis"><meta name="twitter:description" content="yanlis">').meta('description')).toBe('');
  });

  it('bozuk sayfada okunabilen kalir', () => {
    expect(pageParts('<p>once</p><a href="x>baglanti</a><p>sonra</p>').texts).toContain('once');
    expect(pageParts('<p>once</p><script>kapanmadi <p>yok</p>').texts).toEqual(['once']);
    expect(pageParts('<p>once</p><!-- kapanmadi <p>yok</p>').texts).toEqual(['once']);
    expect(pageParts('<p>once</p><p kapanmadi')).toMatchObject({ texts: ['once'] });
    expect(pageParts('')).toMatchObject({ title: '', texts: [] });
  });

  it('okuma sinirli: 300 bin karakterden sonraki metne ve 200. meta etiketinden sonrakine bakilmaz', () => {
    expect(pageParts(`<p>${'a '.repeat(200_000)}</p><p>Son</p>`).texts).not.toContain('Son');
    const dolgu = '<meta name="x" content="y">';
    expect(pageParts(`${dolgu.repeat(199)}<meta property="og:site_name" content="Ad">`).meta('og:site_name')).toBe('Ad');
    expect(pageParts(`${dolgu.repeat(200)}<meta property="og:site_name" content="Ad">`).meta('og:site_name')).toBe('');
  });

  it.each([
    ['ic ice <div>', '<div>'], ['kapanmayan <script', '<script '], ['acik tirnak', '<a"'], ['iki tur tirnak', `<a"'<b'"`], ['yorum basi', '<!--'],
    ['<title>', '<title></title>'], ['bos meta', '<meta property="og:site_name" content="">'], ['HTML kodu', '&amp;'], ['etiketli harfler', 'a<b>'], ['yalniz "<"', '< '],
  ])('dusmanca 1 MB sayfa takilmaz: %s', (_ad, parca) => {
    const t = performance.now();
    const p = pageParts(parca.repeat(Math.floor((1024 * 1024) / parca.length)));
    p.meta('og:site_name');
    // Tipik sure 0,4 saniyenin altinda; sinir yalniz karesel surmeyi (dakikalar) yakalar, yuk altinda dusmez
    expect(performance.now() - t).toBeLessThan(5_000);
  }, 20_000);
});
