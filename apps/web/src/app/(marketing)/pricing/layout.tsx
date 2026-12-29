import type { Metadata } from 'next';
import { pageUpdated, SITE_URL } from '@/lib/page-updated';

// Paket yapisi (api plans.ts): Baslangic (4 asistan, makale uretimi yok), Buyume (5 asistan, 15
// makale), Profesyonel (6 asistan, makale, 13 yayin hedefi), Kurumsal teklifle (liste fiyati
// YAZILMAZ). Ajans satistan kalkti.
// 24.12.2026: fiyatlar SABIT TL, KDV dahil (plans.ts monthly_try; 32 sayili Karar md. 4/g — yurt ici
// yazilimda dovize endeksli bedel yasak). Onceki metin USD fiyat + "TL tutarı ödeme anındaki TCMB
// kuruyla" diyordu.
export const metadata: Metadata = {
  title: 'Fiyatlandırma — Başlangıç 4.999 TL / Büyüme 9.999 TL / Profesyonel 17.999 TL / Kurumsal teklifle',
  description: 'Başlangıç 4.999 TL, Büyüme 9.999 TL, Profesyonel 17.999 TL (aylık, KDV dahil), Kurumsal teklifle — aylık iptal, taahhüt yok. 14 gün ücretsiz dene (kart gerekmez). Başlangıç’ta 4, Büyüme’de 5, Profesyonel’de 6 AI asistanı; makale üretimi Büyüme ve üstünde.',
  alternates: { canonical: `${SITE_URL}/pricing` },
  openGraph: {
    title: 'RanksUp Fiyatlandırma — Başlangıç 4.999 TL / Büyüme 9.999 TL / Profesyonel 17.999 TL / Kurumsal teklifle',
    // Ozellikler plana gore kademeli (plans.ts FEATURE_MIN_PLAN); "tüm özellikler dahil" yanlisti
    description: '14 gün ücretsiz, kart gerekmez. 4 ücretli plan; özellikler plana göre artar.',
    url: `${SITE_URL}/pricing`,
  },
};

// SoftwareApplication + plan başına Offer — Google "fiyat" rich result + AI'ların plan/fiyat
// alıntılaması (GEO) için. Product yerine SoftwareApplication: RanksUp fiziksel ürün değil,
// site genelindeki diğer schema'larla (layout.tsx, page.tsx) tutarlı.
// DIKKAT: bu degerler apps/api/src/billing/plans.ts (BASE_PLANS) ile AYNI
// olmak ZORUNDA. SEO metadata'si crawler icin statik olmak durumunda oldugundan
// buraya elle yazilir; senkron kalmasi seo-price-sync.spec.ts ile test edilir.
// Onceden TL cinsinden ve BAYAT degerler yaziliydi (₺1.499 / ₺4.999 ...) —
// yani Google'a rich result olarak GERCEGIN BESTE BIRI fiyat yayinlaniyordu.
// Para birimi TRY (24.12.2026'dan beri fiyat sabit TL; oncesinde USD yaziliydi).
// 11.11.2026: yalniz musterinin FIYAT gordugu planlar (herkese acik, ucretli, teklifle degil).
// Kurumsal teklifle satilir — liste fiyati yayimlanmaz ve fiyatsiz Offer gecersizdir, bu yuzden
// listede yok; Ajans satistan kalkti. Aralik bu planlardan (aylik TL, KDV dahil).
const PLANS = [
  { name: 'Başlangıç',   price: '4999',  desc: 'Tek site, KOBİ ve freelancer için 4 AI asistanında görünürlük ölçümü, site SEO/GEO denetimi ve ASO. Makale üretimi yok.' },
  { name: 'Büyüme',      price: '9999',  desc: 'Tek site için 5 AI asistanında ölçüm (DeepSeek eklenir; ChatGPT ve Claude orta seviye modellerle) ve aylık 15 makale, 13 yayın hedefi.' },
  { name: 'Profesyonel', price: '17999', desc: 'Büyüyen markalar için 6 AI asistanında ölçüm, Apple Search Ads, App Store Connect ve App Prompt Lab dahil. Aylık 40 makale, 13 yayın hedefi.' },
];

const pricingJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/pricing#software`,
      name: 'RanksUp',
      description: 'AI destekli GEO + SEO, içerik üretimi, ASO ve Apple Search Ads otomasyon platformu.',
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'SEO + Content Automation',
      operatingSystem: 'Web',
      url: `${SITE_URL}/pricing`,
      provider: { '@id': `${SITE_URL}/#organization` },
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'TRY',
        lowPrice: '4999',
        highPrice: '17999',
        offerCount: PLANS.length,
        offers: PLANS.map((p) => ({
          '@type': 'Offer',
          name: `RanksUp ${p.name}`,
          description: p.desc,
          price: p.price,
          priceCurrency: 'TRY',
          url: `${SITE_URL}/pricing`,
          availability: 'https://schema.org/InStock',
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            price: p.price,
            priceCurrency: 'TRY',
            // KDV dahil fiyat (plans.ts); schema.org valueAddedTaxIncluded
            valueAddedTaxIncluded: true,
            referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' },
          },
        })),
      },
    },
    // Sayfa dugumu — dateModified gorunur "Son güncelleme" satiriyla ve sitemap ile ayni kaynak
    {
      '@type': 'WebPage',
      '@id': `${SITE_URL}/pricing#page`,
      url: `${SITE_URL}/pricing`,
      name: 'RanksUp Fiyatlandırma',
      inLanguage: 'tr-TR',
      dateModified: pageUpdated('/pricing'),
      isPartOf: { '@id': `${SITE_URL}/#website` },
      mainEntity: { '@id': `${SITE_URL}/pricing#software` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Ana Sayfa', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Fiyatlandırma', item: `${SITE_URL}/pricing` },
      ],
    },
  ],
};

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pricingJsonLd) }}
      />
      {children}
    </>
  );
}
