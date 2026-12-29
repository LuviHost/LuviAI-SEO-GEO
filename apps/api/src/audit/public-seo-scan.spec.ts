import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SiteCrawlerService } from '../sites/site-crawler.service.js';
import { AuditChecksService } from './audit-checks.service.js';
import { runLimitedProcess } from '../common/limited-process.js';
import { SEO_TARAMA_SINIRI, seoTara, seoTaramaSureci } from './public-seo-scan.js';
import { TAKILMA_MS } from './public-seo-analysis.js';

vi.mock('../common/limited-process.js', () => ({ runLimitedProcess: vi.fn() }));

const SAYFA = '<!doctype html><html lang="tr"><head><title>Örnek kırtasiye</title></head><body><h1>Örnek</h1><a href="/a">Defterler</a></body></html>';
const site = (yollar: Record<string, string>) => async (adres: string): Promise<any> => {
  const govde = yollar[new URL(adres).pathname];
  return {
    ok: govde !== undefined, status: govde === undefined ? 404 : 200, url: adres, text: govde ?? '',
    contentType: 'text/html', headers: {}, truncated: false, binary: false,
  };
};

describe('ucretsiz SEO analizi — surecin icindeki tarama', () => {
  it('sayfalari tarar, 15 kontrolu kosar, hizi bos birakir', async () => {
    const o = await seoTara('ornek.com', new SiteCrawlerService(site({ '/': SAYFA, '/a': SAYFA })), new AuditChecksService());
    expect(o).toMatchObject({ domain: 'ornek.com', url: 'https://ornek.com/', taranan: 2, hiz: null, engel: null });
    expect(o.kontroller).toHaveLength(15);
    expect(o.puan).toBeGreaterThan(0);
    expect(o.kontroller.find((k) => k.id === 'meta_title')?.puan).toEqual(expect.any(Number));
  });

  it('ana sayfa okunamazsa kontrol kosulmaz, neden yazilir', async () => {
    const o = await seoTara('ornek.com', new SiteCrawlerService(site({})), new AuditChecksService());
    expect(o).toMatchObject({ taranan: 0, puan: 0, kontroller: [] });
    expect(o.engel).toMatch(/404/);
  });

  it('en fazla 10 sayfa ister, canonical icin ek istek atmaz', async () => {
    const crawl = vi.fn().mockResolvedValue({ pages: [], stoppedEarly: null });
    const o = await seoTara('ornek.com', { crawl }, new AuditChecksService());
    expect(crawl).toHaveBeenCalledWith('https://ornek.com/', 10, { stopIfHomeUnreadable: true, canonicalProbeMax: 0 });
    expect(o.engel).toBe('Ana sayfa okunamadı.');
  });
});

describe('ucretsiz SEO analizi — ayri surec', () => {
  beforeEach(() => vi.mocked(runLimitedProcess).mockReset());

  it('alan adini betige sinirlarla verir, sonucu dondurur', async () => {
    vi.mocked(runLimitedProcess).mockResolvedValue({ puan: 70 });
    await expect(seoTaramaSureci('ornek.com')).resolves.toEqual({ puan: 70 });
    expect(runLimitedProcess).toHaveBeenCalledWith(expect.stringMatching(/\/audit\/public-seo-scan-process\.js$/), ['ornek.com'], SEO_TARAMA_SINIRI);
  });

  it('betigin kaynagi modulun yaninda ve aga baglanmadan once IPv4 sabitlenir', () => {
    const betik = new URL('./public-seo-scan-process.ts', import.meta.url);
    expect(existsSync(betik)).toBe(true);
    // Uretim sunucusunda IPv6 yolu yok (ipv4-pin.ts); ayri surec ana surecin ayarini devralmaz
    expect(readFileSync(betik, 'utf8')).toMatch(/pinProcessToIpv4\(\);[\s\S]*await seoTara\(/);
  });

  it('tarama, ziyaretcinin "takildi" suresinden once biter', () => {
    expect(SEO_TARAMA_SINIRI.wallMs).toBeLessThan(TAKILMA_MS);
  });
});
