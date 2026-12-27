import { fileURLToPath } from 'node:url';
import { runLimitedProcess } from '../common/limited-process.js';
import type { SiteCrawlerService } from '../sites/site-crawler.service.js';
import { OVERALL_SCORE_WEIGHTS, type AuditChecksService } from './audit-checks.service.js';
import { TARANACAK_SAYFA, analizOzeti, type SeoAnalizSonucu } from './public-seo-analysis.js';

/**
 * Ucretsiz SEO analizinin taramasi. Adresi uye olmayan biri yazar; sayfa kotu niyetliyse islenmesi
 * cok uzun surebilir. Worker'daki musteri isleri bunu beklemesin diye ayri surecte kosar (27.12.2026).
 *
 * SINIRLAR: 250 bin adresli haritasi ve on tane 2 MB sayfasi olan duzgun site 7 sn islemci suresi ve
 * 192 MB yiginla bitti; 206 gercek ana sayfanin en agiri 0,2 sn. Pay, sunucu daha yavas diye genis.
 */
export const SEO_TARAMA_SINIRI = { cpuSeconds: 60, wallMs: 4 * 60_000, memoryMb: 384 };

const SUREC_DOSYASI = fileURLToPath(new URL('./public-seo-scan-process.js', import.meta.url));

/** Taramayi ayri surecte calistirir; sinir asilirsa ya da surec duserse hata atar. Hiz (PageSpeed) bos doner. */
export function seoTaramaSureci(domain: string): Promise<SeoAnalizSonucu> {
  return runLimitedProcess<SeoAnalizSonucu>(SUREC_DOSYASI, [domain], SEO_TARAMA_SINIRI);
}

/** Tarama + 15 kontrol + ozet: surecin icinde calisan is (public-seo-scan-process.ts) */
export async function seoTara(
  domain: string,
  crawler: Pick<SiteCrawlerService, 'crawl'>,
  checks: Pick<AuditChecksService, 'runAllChecks' | 'computeOverallScore'>,
): Promise<SeoAnalizSonucu> {
  const url = `https://${domain}/`;
  // canonicalProbeMax 0: KVKK / gizlilik metni "en fazla 10 sayfa okunur" der
  const crawl = await crawler.crawl(url, TARANACAK_SAYFA, { stopIfHomeUnreadable: true, canonicalProbeMax: 0 });
  const okunamadi = crawl.pages.length === 0;
  const sonuclar = okunamadi ? [] : await checks.runAllChecks(crawl);
  return analizOzeti({
    domain,
    url,
    checks: sonuclar,
    puan: checks.computeOverallScore(sonuclar),
    taranan: crawl.pages.length,
    psi: null,
    engel: okunamadi ? crawl.stoppedEarly || 'Ana sayfa okunamadı.' : null,
    puanliKontroller: new Set(Object.keys(OVERALL_SCORE_WEIGHTS)),
  });
}
