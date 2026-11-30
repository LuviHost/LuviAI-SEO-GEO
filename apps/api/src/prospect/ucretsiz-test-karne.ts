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
import type { KarneGirdi, KarneSaglayiciSonucu } from './karne-html.js';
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
