/**
 * Ucretsiz testten karne (30.11.2026). Sahip: "ücretsiz testte soruları hangi AI'da anılmış anılmamış
 * gösterelim, karne gibi; ek bir daha maliyete gerek yok, ilk görüşme için."
 *
 * SAF modul: kayitli PublicCitationCheck.result'u karneOzeti() girdisine cevirir. YENI OLCUM YOK —
 * hucreler ziyaretcinin testinde zaten alinmis cevaplardan gelir; kilitli (olculmemis) sorular
 * karneye girmez. Sayim kurallari karne-html.ts'te (markali soru skora girmez, HATA olcum degil).
 *
 * Fark (karnede yazar): ucretsiz test hesapli modellerle ve az soruyla olcer; "anildi" ile
 * "atif" karnede ayri sutun degil ayri isarettir — ucretsiz test skoru ikisini birlikte sayar.
 */
import { randomBytes } from 'node:crypto';
import { sektorBelirsiz } from '../audit/sektor-belirsiz.js';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { karneHtml, karneOzeti, type KarneGirdi, type KarneOzet, type KarneSaglayiciSonucu } from './karne-html.js';
import type { SovEntry } from '../audit/share-of-voice.js';
import { normalizeDomain } from './prospect-utils.js';

/** Karnede ucretsiz testten geldigini isaretleyen kaynak */
export const UCRETSIZ_TEST_KAYNAK = 'ucretsiz-test' as const;

/** prospect_karneler.sektor VarChar(64) */
const SEKTOR_UZUNLUGU = 64;

export interface UcretsizTestKaydi {
  domain: string;
  brand: string | null;
  niche: string | null;
  customNiche: string | null;
  result: unknown;
  createdAt: Date;
}

type Satir = {
  query: string;
  brandInQuery?: unknown;
  providers: Array<{ provider?: unknown; label?: unknown; measured?: unknown; cited?: unknown; brandMentioned?: unknown; excerpt?: unknown }>;
};

/** Olculmus (kilitsiz, saglayici satiri olan) soru mu */
function acikSatir(q: any): q is Satir {
  return !!q && q.locked !== true && typeof q.query === 'string' && q.query.trim() !== '' && Array.isArray(q.providers) && q.providers.length > 0;
}

/** public-citation.service measuredRow ile ayni kural: eski kayitta measured yoksa HATA oneki belirler */
function olculdu(p: Satir['providers'][number]): boolean {
  if (typeof p.measured === 'boolean') return p.measured;
  return !(typeof p.excerpt === 'string' && p.excerpt.startsWith('HATA'));
}

/** Ucretsiz testte rakip siralamasi zaten is modeline gore suzulmus (public-citation filterCompetitors) */
function rakipPayi(result: any): SovEntry[] {
  const liste = Array.isArray(result?.competitorRanking) ? result.competitorRanking : [];
  return liste
    .filter((r: any) => r && typeof r.name === 'string' && typeof r.mentions === 'number')
    .map((r: any) => ({ name: r.name, mentions: r.mentions, pct: typeof r.pct === 'number' ? r.pct : 0, ...(r.isBrand ? { isBrand: true } : {}) }));
}

/** Kayittan karne girdisi; olculmus soru yoksa null (karne cikarilmaz) */
export function ucretsizTestKarneGirdisi(k: UcretsizTestKaydi): KarneGirdi | null {
  const result = (k.result ?? {}) as any;
  const satirlar: Satir[] = (Array.isArray(result.queries) ? result.queries : []).filter(acikSatir);
  if (satirlar.length === 0) return null;

  const host = normalizeDomain(k.domain) ?? k.domain;
  const brand = (typeof result.brand === 'string' && result.brand.trim()) || k.brand?.trim() || host;
  const sorular = [...new Set(satirlar.map((q) => q.query))];

  // Asistan sirasi: kayitta ilk goruldugu sira (testte calisan saglayicilar)
  const etiketler = new Map<string, string>();
  for (const q of satirlar) {
    for (const p of q.providers) {
      if (typeof p.provider === 'string' && !etiketler.has(p.provider)) etiketler.set(p.provider, typeof p.label === 'string' ? p.label : p.provider);
    }
  }

  const saglayicilar = [...etiketler].map(([provider, label]) => ({
    provider,
    label,
    available: true,
    // NEDEN cost 0: bu karne yeni cagri yapmaz; testin maliyeti testin kendi kaydinda
    cost: 0,
    probes: satirlar.flatMap((q) => {
      const p = q.providers.find((x) => x.provider === provider);
      if (!p) return [];
      const tamam = olculdu(p);
      return [{
        query: q.query,
        cited: tamam && p.cited === true,
        brandMentioned: tamam && p.brandMentioned === true,
        ...(typeof q.brandInQuery === 'boolean' ? { brandInQuery: q.brandInQuery } : {}),
        // Karne olculemeyen hucreyi HATA onekinden tanir (karne-html hataliProbe); ham metin HTML'e girmez
        excerpt: tamam ? '' : 'HATA: ücretsiz testte ölçülemedi',
        competitors: [],
      }];
    }),
  })) as unknown as KarneSaglayiciSonucu[];

  const alan = (k.customNiche?.trim() || k.niche?.trim() || '').replace(/\s+/g, ' ');
  const sektor = (alan ? `Ücretsiz test · ${alan}` : 'Ücretsiz test').slice(0, SEKTOR_UZUNLUGU);

  return {
    brand,
    host,
    sektor,
    sorular,
    saglayicilar,
    tarih: k.createdAt,
    kaynak: UCRETSIZ_TEST_KAYNAK,
    rakipPayi: rakipPayi(result),
  };
}

/** Karnenin paylasim adresi (KarneService.paylasimUrl ile ayni) */
export function karnePaylasimUrl(token: string): string {
  const base = (process.env.WEB_BASE_URL ?? 'https://ranksup.ai').replace(/\/+$/, '');
  return `${base}/karne/${token}`;
}

export interface UcretsizTestKarnesi {
  id: string;
  token: string;
  url: string;
  ozet: KarneOzet;
  /** false = bu test icin karne zaten vardi, ayni link dondu */
  yeni: boolean;
}

/**
 * Ucretsiz testin karnesini bul ya da olustur — YENI OLCUM YOK, maliyet yok.
 *
 * NEDEN Nest servisi degil, prisma alan fonksiyon: panel (KarneService, prospect modulu) ve her yeni
 * olcumde otomatik karne (PublicCheckAttemptService, audit modulu) ayni yolu kullanir; prospect
 * modulu audit'i import ettigi icin ters yonde servis enjeksiyonu modul dongusu olurdu.
 * Ayni test ikinci kez istenirse ayni link doner (prospect_karneler.ucretsizTestId tekil).
 */
export async function ucretsizTestKarnesi(
  prisma: PrismaService,
  checkId: string,
  randevuUrl: string | null = null,
): Promise<UcretsizTestKarnesi> {
  const varolan = await prisma.prospectKarne.findUnique({
    where: { ucretsizTestId: checkId },
    select: { id: true, token: true, ozet: true },
  });
  if (varolan) return { id: varolan.id, token: varolan.token, url: karnePaylasimUrl(varolan.token), ozet: varolan.ozet as unknown as KarneOzet, yeni: false };

  const k = await prisma.publicCitationCheck.findUnique({
    where: { id: checkId },
    select: { id: true, domain: true, brand: true, niche: true, customNiche: true, result: true, createdAt: true },
  });
  if (!k) throw new NotFoundException('Ölçüm bulunamadı');
  // Site okunamadigi icin jenerik sorularla yapilmis eski test: karne cikmaz (yanlis skor, 30.11.2026)
  if (sektorBelirsiz(k.niche, k.customNiche)) {
    throw new BadRequestException('Bu testte site okunamadığı için genel sorular kullanılmış; karne çıkarılmaz');
  }
  const girdi = ucretsizTestKarneGirdisi(k);
  if (!girdi) throw new BadRequestException('Bu testte ölçülmüş soru yok; karne çıkarılamaz');

  const ozet = karneOzeti(girdi);
  const html = karneHtml(ozet, { randevuUrl });
  const token = randomBytes(24).toString('base64url');
  try {
    const kayit = await prisma.prospectKarne.create({
      data: {
        token,
        brand: girdi.brand.slice(0, 160),
        host: girdi.host,
        sektor: girdi.sektor,
        ozet: ozet as unknown as object,
        html,
        ucretsizTestId: k.id,
        // Cagrilar testte yapildi; bu karne yeni cagri ve maliyet getirmez
        cagriSayisi: 0,
        maliyetUsd: 0,
      },
      select: { id: true, token: true },
    });
    return { id: kayit.id, token: kayit.token, url: karnePaylasimUrl(kayit.token), ozet, yeni: true };
  } catch (err: any) {
    // Ayni anda iki istek (otomatik + panel): tekil anahtar ikinciyi reddeder → olani dondur
    if (err?.code === 'P2002') {
      const o = await prisma.prospectKarne.findUnique({ where: { ucretsizTestId: checkId }, select: { id: true, token: true, ozet: true } });
      if (o) return { id: o.id, token: o.token, url: karnePaylasimUrl(o.token), ozet: o.ozet as unknown as KarneOzet, yeni: false };
    }
    throw err;
  }
}
