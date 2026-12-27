/** Ucretsiz SEO analizinin ayri sureci. Ice aktarilmaz: public-seo-scan.ts seoTaramaSureci calistirir. */
import { pinProcessToIpv4 } from '../ipv4-pin.js';
import { SiteCrawlerService } from '../sites/site-crawler.service.js';
import { AuditChecksService } from './audit-checks.service.js';
import { seoTara } from './public-seo-scan.js';

pinProcessToIpv4();
// Worker kapandi: sonucu alacak kimse yok
process.once('disconnect', () => process.exit(1));

const sonuc = await seoTara(process.argv[2], new SiteCrawlerService(), new AuditChecksService());
process.send!(sonuc, () => process.exit(0));
