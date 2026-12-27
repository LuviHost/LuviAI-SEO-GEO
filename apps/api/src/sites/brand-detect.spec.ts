import { describe, it, expect } from 'vitest';
import { detectBrandName, detectNewSiteBrand, kisaAd, pickHomePage } from './brand-detect.js';
import type { CrawledPage } from './site-crawler.service.js';

/** Gercek ana sayfalardan alinmis sinyaller (22.11.2026) */
const org = (name: string, extra: Record<string, unknown> = {}) => ({ '@context': 'https://schema.org', '@type': 'Organization', name, ...extra });

describe('marka adi tespiti — ana sayfadan', () => {
  it('Kalem: baslik + schema ayni ad → kisa ad "Kalem", gorunen ad Kalem', () => {
    const r = detectBrandName({
      title: 'Kalem Finansal Teknolojiler | Ödemenin Geleceği',
      ogTags: {},
      jsonLdBlocks: [org('Kalem Finansal Teknolojiler', { url: 'https://www.kaleminc.com/' }), org('Ana Holding')],
    }, 'https://www.kaleminc.com');
    expect(r).toEqual({ display: 'Kalem', aliases: ['Kalem'] });
  });

  it('og:site_name alan adiyla ortusurse tek kaynak yeter; slogan eklenmez', () => {
    expect(detectBrandName({ title: 'Liman Hizmetleri - En Uygun Teklifler', ogTags: { 'og:site_name': 'MaviLiman' } }, 'https://maviliman.com'))
      .toEqual({ display: 'MaviLiman', aliases: ['MaviLiman'] });
    expect(detectBrandName({ title: 'Online Alışveriş Sitesi | Al-Gel', ogTags: { 'og:site_name': 'Al-Gel' } }, 'https://al-gel.com'))
      .toEqual({ display: 'Al-Gel', aliases: ['Al-Gel'] });
  });

  it('alan adi tam adi tasiyorsa kisa ad yok ("Ayşe" ya da "Güvenli" tek basina marka degil)', () => {
    expect(detectBrandName({ title: 'Dental | Ayşe Demir', ogTags: { 'og:site_name': 'Ayşe Demir' } }, 'https://aysedemir.co.uk'))
      .toEqual({ display: 'Ayşe Demir', aliases: ['Ayşe Demir'] });
    expect(detectBrandName({ title: 'Güvenli Kasa', ogTags: { 'og:site_name': 'Güvenli Kasa' } }, 'https://www.guvenlikasa.com'))
      .toEqual({ display: 'Güvenli Kasa', aliases: ['Güvenli Kasa'] });
  });

  it('gundelik kelimeden ibaret ad: gorunen ad olur, eslesmeye (diger adlara) girmez', () => {
    expect(detectBrandName({ title: 'Emlak İlanları', ogTags: { 'og:site_name': 'Emlak' } }, 'https://emlak.com'))
      .toEqual({ display: 'Emlak', aliases: [] });
  });

  it('uzun hal kisa ad listedeyse eklenmez; sirket eki atilir', () => {
    const r = detectBrandName({
      title: 'Paramix POS: Hızlı Ödeme Alın',
      ogTags: { 'og:site_name': 'Paramix' },
      jsonLdBlocks: [org('Paramix Ödeme Kuruluşu A.Ş.')],
    }, 'https://www.paramix.com');
    expect(r).toEqual({ display: 'Paramix', aliases: ['Paramix'] });
  });

  it('dayanagi olmayan baslik parcasi ad sayilmaz (tek kaynak, alan adiyla ilgisiz)', () => {
    expect(detectBrandName({ title: 'Ana Sayfa | Hoş Geldiniz', ogTags: {} }, 'https://ornekfirma.com')).toBeNull();
    expect(detectBrandName(null, 'https://ornekfirma.com')).toBeNull();
  });

  it('@graph icindeki kurum adi okunur', () => {
    const r = detectBrandName({
      title: 'Zirvo',
      jsonLdBlocks: [{ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', name: 'Zirvo' }, { '@type': 'WebPage', name: 'Anasayfa' }] }],
    }, 'https://zirvo.com');
    expect(r).toEqual({ display: 'Zirvo', aliases: ['Zirvo'] });
  });
});

describe('marka adi tespiti — kenar durumlar', () => {
  it('alt alan adindaki site ana sirketin adini almaz; alt alan adiyla ortusen ad alinir', () => {
    const meta = { title: 'Ana Sirket | Egitim', ogTags: { 'og:site_name': 'Ana Sirket' }, jsonLdBlocks: [org('Ana Sirket')] };
    expect(detectBrandName(meta, 'https://urun.anasirket.com')).toBeNull();
    expect(detectBrandName({ ...meta, title: 'Zentra | Ana Sirket' }, 'https://zentra.anasirket.com'))
      .toEqual({ display: 'Zentra', aliases: ['Zentra'] });
    // www alt alan sayilmaz
    expect(detectBrandName(meta, 'https://www.anasirket.com')?.display).toBe('Ana Sirket');
  });
  it('adin sonundaki alan adi uzantisi atilir', () => {
    expect(detectBrandName({ title: 'Zirve Etkinlikleri.com', ogTags: { 'og:site_name': 'Zirve Etkinlikleri.com' } }, 'https://zirveetkinlikleri.com'))
      .toEqual({ display: 'Zirve Etkinlikleri', aliases: ['Zirve Etkinlikleri'] });
  });
});

describe('kisa ad kurali', () => {
  it('kok ilk kelimeyle baslayip baska kelimeyle devam ediyorsa kisa ad', () => {
    expect(kisaAd('Kalem Finansal Teknolojiler', 'kaleminc')).toBe('Kalem');
    expect(kisaAd('Norvex Teknoloji', 'norvex')).toBe('Norvex');
  });
  it('kok sonraki kelimeleri de tasiyorsa yok', () => {
    expect(kisaAd('Pirlanta Digital Solutions', 'pirlantadigital')).toBeNull();
    expect(kisaAd('Güvenli Kasa', 'guvenlikasa')).toBeNull();
    expect(kisaAd('Tek', 'tek')).toBeNull();
  });
});

/** Taranan sayfanin ad tespitinde okunan alanlari */
const sayfa = (url: string, alanlar: Partial<CrawledPage> = {}) => ({
  url, title: '', metaDescription: '', h1: '', h2s: [], textSample: '', ogTags: {}, jsonLdBlocks: [], ...alanlar,
}) as CrawledPage;

describe('hic olculmemis site: alan adinin sitedeki yazimi (27.12.2026)', () => {
  /** Yazimlar o sitelerin kendi sayfalarindan */
  const SURAT = [
    sayfa('https://suratkargo.com.tr/', { title: 'Anasayfa' }),
    sayfa('https://suratkargo.com.tr/ambalaj', { title: 'Ambalaj', textSample: 'Ürünler Sürat Kargo’nun koruma köpüğü ile taşınır.' }),
  ];

  it('ana sayfada ad yoksa diger sayfalardan bulunur', () => {
    expect(detectBrandName(SURAT[0], 'https://suratkargo.com.tr')).toBeNull();
    expect(detectNewSiteBrand(SURAT, 'https://suratkargo.com.tr')).toEqual({ display: 'Sürat Kargo', aliases: ['Sürat Kargo'] });
  });

  it('baslik ve aciklamadaki ek de ozel ad kanitidir', () => {
    for (const alan of [{ metaDescription: 'Örnek Mobilya\'da indirim' }, { ogTags: { 'og:description': 'Örnek Mobilya\'da indirim' } }]) {
      expect(detectNewSiteBrand([sayfa('https://ornekmobilya.com/', { title: 'Koltuk Modelleri', ...alan })], 'https://ornekmobilya.com'))
        .toEqual({ display: 'Örnek Mobilya', aliases: ['Örnek Mobilya'] });
    }
    expect(detectNewSiteBrand([sayfa('https://ornekmobilya.com/', { title: 'Koltuk Modelleri' }), sayfa('https://ornekmobilya.com/a', { h2s: ['Neler var', 'Örnek Mobilya\'nın mağazaları'] })], 'https://ornekmobilya.com')?.display)
      .toBe('Örnek Mobilya');
  });

  it('marka isareti ve kurulus yili atilir: cevapta oyle yazilmaz', () => {
    expect(detectNewSiteBrand([sayfa('https://www.ustadonerci.com/', { title: 'Usta Dönerci®' })], 'https://www.ustadonerci.com'))
      .toEqual({ display: 'Usta Dönerci', aliases: ['Usta Dönerci'] });
    const hafiz = sayfa('https://www.hafizmustafa.com/', { title: 'HAFIZ MUSTAFA 1864', ogTags: { 'og:site_name': 'HAFIZ MUSTAFA 1864' } });
    expect(detectNewSiteBrand([hafiz], 'https://www.hafizmustafa.com')).toEqual({ display: 'HAFIZ MUSTAFA', aliases: ['HAFIZ MUSTAFA'] });
    // Adin parcasi olan sayi kalir: alan adi da onu tasiyor, ya da yil degil
    expect(detectNewSiteBrand([sayfa('https://meydan1864.com/', { title: 'Meydan 1864' })], 'https://meydan1864.com')?.display).toBe('Meydan 1864');
    expect(detectNewSiteBrand([sayfa('https://ornekfirma.com/', { title: 'Örnek Firma 3000' })], 'https://ornekfirma.com')?.display).toBe('Örnek Firma 3000');
  });

  it('site kendini hem bitisik hem ayri yaziyorsa ikisi de aranir, ayri yazim gosterilir', () => {
    const pages = [sayfa('https://www.englishhome.com/', {
      title: 'English Home Online Alışveriş | English Home', metaDescription: 'Ev tekstili English Home\'da.', ogTags: { 'og:site_name': 'englishhome' },
    })];
    expect(detectBrandName(pages[0], 'https://www.englishhome.com')?.display).toBe('englishhome');
    expect(detectNewSiteBrand(pages, 'https://www.englishhome.com')).toEqual({ display: 'English Home', aliases: ['englishhome', 'English Home'] });
  });

  it('daha uzun resmi ad gosterilmeye devam eder, alan adinin yazimi yalniz aranan adlara eklenir', () => {
    const pages = [sayfa('https://www.mehmetefendi.com/', {
      title: 'KURUKAHVECİ MEHMET EFENDİ', ogTags: { 'og:site_name': 'Kurukahveci Mehmet Efendi' }, textSample: 'Mehmet Efendi’nin torunları işin başında.',
    })];
    expect(detectNewSiteBrand(pages, 'https://www.mehmetefendi.com')).toEqual({
      display: 'Kurukahveci Mehmet Efendi', aliases: ['Mehmet Efendi', 'Kurukahveci Mehmet Efendi'],
    });
  });

  it('siradan soz ad sayilmaz: kanit yoksa ya da kucuk harfle de geciyorsa sonuc bugunkuyle ayni', () => {
    const ayni = (pages: CrawledPage[], url: string) => expect(detectNewSiteBrand(pages, url)).toEqual(detectBrandName(pages[0], url));
    ayni([sayfa('https://haliyikama.com/', { title: 'Uygun Fiyatlar', textSample: 'Halı Yıkama fiyatları ve Halı Yıkama hizmeti.' })], 'https://haliyikama.com');
    ayni([sayfa('https://celikkapi.com/', { title: 'Uygun Fiyatlar', textSample: 'Çelik kapı ustası. Çelik kapılar uzun ömürlüdür.' })], 'https://celikkapi.com');
    ayni([sayfa('https://ornekfirma.com/', { title: 'Ana Sayfa | Hoş Geldiniz' })], 'https://ornekfirma.com');
  });

  it('gundelik kelimelerden kurulu ad gosterilir ama cevaplarda aranmaz', () => {
    expect(detectNewSiteBrand([sayfa('https://kitapmarket.com/', { title: 'Yeni Çıkanlar', metaDescription: 'Kitap Market\'te indirim' })], 'https://kitapmarket.com'))
      .toEqual({ display: 'Kitap Market', aliases: [] });
  });

  it('alt alan adindaki sitede ve okunan sayfa yoksa sonuc bugunkuyle ayni', () => {
    // Alt alan adi "zentra"; sayfadaki "Ana Şirket'in" ana sirketin adidir
    const pages = [sayfa('https://zentra.anasirket.com/', { title: 'Zentra | Ana Şirket', textSample: 'Ana Şirket\'in ürünü.' })];
    expect(detectNewSiteBrand(pages, 'https://zentra.anasirket.com')).toEqual({ display: 'Zentra', aliases: ['Zentra'] });
    expect(detectNewSiteBrand([], 'https://ornekfirma.com')).toBeNull();
    expect(detectNewSiteBrand([sayfa('https://ornekfirma.com/', { title: 'Örnek Firma' })], 'adres degil')).toEqual(detectBrandName({ title: 'Örnek Firma' }, 'adres degil'));
  });

  it('dusmanca uzun metin kurulumu bekletmez', () => {
    const uzun = 'a '.repeat(500_000);
    const pages = Array.from({ length: 30 }, (_, i) => sayfa(`https://aaaaaaaaaaaaaaaa.com/${i || ''}`, { title: uzun, metaDescription: uzun, h1: uzun, h2s: Array(10).fill(uzun), ogTags: {} }));
    const t = performance.now();
    detectNewSiteBrand(pages.map((p, i) => (i === 0 ? { ...p, title: 'a' } : p)), 'https://aaaaaaaaaaaaaaaa.com');
    expect(performance.now() - t).toBeLessThan(3_000);
  });
});

describe('ana sayfa secimi', () => {
  it('yolu "/" olan sayfa; yoksa ilk', () => {
    const pages = [{ url: 'https://ornek.com/hakkimizda' }, { url: 'https://www.ornek.com/' }];
    expect(pickHomePage(pages, 'https://ornek.com')?.url).toBe('https://www.ornek.com/');
    expect(pickHomePage([{ url: 'https://ornek.com/x' }], 'https://ornek.com')?.url).toBe('https://ornek.com/x');
    expect(pickHomePage([], 'https://ornek.com')).toBeNull();
  });
});

describe('PATCH /sites/:id — diger adlar ve gorunen ad yalniz yoneticide', async () => {
  const { vi } = await import('vitest');
  const { SitesService } = await import('./sites.service.js');
  function svc() {
    const site = { id: 's1', userId: 'u1', name: 'kaleminc', url: 'https://www.kaleminc.com' };
    const prisma = {
      site: {
        findUnique: vi.fn(async () => site),
        update: vi.fn(async (args: any) => ({ ...site, ...args.data })),
      },
    };
    return { s: new SitesService(prisma as any, {} as any, {} as any), prisma };
  }
  const dto = { name: 'kaleminc', brandAliases: ['Uretici', 'Google'], brandDisplay: 'Kalem' };

  it('musteri: alanlar yok sayilir, geri kalan kaydedilir', async () => {
    const { s, prisma } = svc();
    await s.update('s1', dto as any, { id: 'u1', role: 'USER' } as any);
    const data = (prisma.site.update.mock.calls[0] as any[])[0].data;
    expect(data).toEqual({ name: 'kaleminc' });
  });

  it('yonetici: temizlenip yazilir; bos gorunen ad = kaldir', async () => {
    const { s, prisma } = svc();
    await s.update('s1', { ...dto, brandDisplay: '  Kalem  ' } as any, { id: 'admin', role: 'ADMIN' } as any);
    expect((prisma.site.update.mock.calls[0] as any[])[0].data).toMatchObject({ brandAliases: ['Uretici', 'Google'], brandDisplay: 'Kalem' });
    await s.update('s1', { brandDisplay: '' } as any, { id: 'admin', role: 'ADMIN' } as any);
    expect((prisma.site.update.mock.calls[1] as any[])[0].data).toEqual({ brandDisplay: null });
  });
});

describe('kurulum: beyin uretilirken tespit yazilir', async () => {
  const { vi } = await import('vitest');
  const { BrainGeneratorService } = await import('./brain-generator.service.js');
  const kalem = sayfa('https://www.kaleminc.com/', {
    title: 'Kalem Finansal Teknolojiler | Ödemenin Geleceği', jsonLdBlocks: [org('Kalem Finansal Teknolojiler')],
  });
  /** Ayni taramada iki kural ayri sonuc verir: eski ad "ornekmobilya", yeni ad "Örnek Mobilya" */
  const mobilya = sayfa('https://ornekmobilya.com/', {
    title: 'Koltuk Modelleri', ogTags: { 'og:site_name': 'ornekmobilya' }, textSample: 'Örnek Mobilya\'nın mağazaları',
  });
  function svc(olcum: { gunluk?: boolean; soru?: boolean } = {}) {
    const update = vi.fn(async () => ({}));
    const gunluk = vi.fn(async () => (olcum.gunluk ? { id: 'a1' } : null));
    const soru = vi.fn(async () => (olcum.soru ? { id: 'g1' } : null));
    const b = new BrainGeneratorService({ site: { update }, aiCitationSnapshot: { findFirst: gunluk }, geoPromptRun: { findFirst: soru } } as any, {} as any);
    return { yaz: (site: Record<string, unknown>, pages: CrawledPage[]) => (b as any).applyDetectedBrand({ id: 's1', brandAliases: null, ...site }, pages), update, gunluk, soru };
  }
  const MOBILYA = { name: 'ornekmobilya', url: 'https://ornekmobilya.com' };

  it('mevcut diger adlar korunur, bulunanlar eklenir, gorunen ad yazilir', async () => {
    for (const olcum of [{}, { gunluk: true }]) {
      const { yaz, update } = svc(olcum);
      await yaz({ name: 'kaleminc', url: 'https://www.kaleminc.com', brandAliases: ['Uretici'] }, [kalem]);
      expect(update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { brandDisplay: 'Kalem', brandAliases: ['Uretici', 'Kalem'] } });
    }
  });
  it('hic olculmemis site yeni kuralla adlandirilir', async () => {
    const { yaz, update, gunluk, soru } = svc();
    await yaz(MOBILYA, [mobilya]);
    expect(update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { brandDisplay: 'Örnek Mobilya', brandAliases: ['Örnek Mobilya'] } });
    for (const bak of [gunluk, soru]) expect(bak).toHaveBeenCalledWith({ where: { siteId: 's1' }, select: { id: true } });
  });
  it('olculmus sitede ad kurali degismez: yeni olcum eskisiyle kiyaslanabilir kalir', async () => {
    for (const olcum of [{ gunluk: true }, { soru: true }]) {
      const { yaz, update } = svc(olcum);
      await yaz(MOBILYA, [mobilya]);
      expect(update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { brandDisplay: 'ornekmobilya', brandAliases: [] } });
    }
  });
  it('guvenilir ad yoksa hicbir sey yazilmaz', async () => {
    for (const olcum of [{}, { gunluk: true }]) {
      const { yaz, update } = svc(olcum);
      await yaz({ name: 'ornek', url: 'https://ornek.com' }, [sayfa('https://ornek.com/', { title: 'Ana Sayfa' })]);
      expect(update).not.toHaveBeenCalled();
    }
  });
  it('yalniz gorunen ad bossa calisir (yoneticinin sildigi ad geri gelmez)', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('./brain-generator.service.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/if \(!site\.brandDisplay\) \{\s*await this\.applyDetectedBrand/);
  });
});
