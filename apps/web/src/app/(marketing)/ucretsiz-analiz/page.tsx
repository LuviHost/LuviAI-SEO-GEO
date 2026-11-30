import type { Metadata } from 'next';
import { VitrinHero } from '@/components/vitrin/vitrin-page';
import { AnalizTalebiFormu } from '@/components/analiz-talebi/analiz-talebi-formu';

/**
 * Ücretsiz yapay zekâ görünürlük analizi talebi (01.12.2026). Reklam / iş ortağı sitelerinden
 * (ilk: kobipratik.com RanksUp kartı) gelen ziyaretçi için kampanya sayfası.
 *
 * Ana sayfadaki ücretsiz testten farkı: ÖLÇÜM YAPILMAZ, para harcanmaz. Site + e-posta
 * /admin/leads'e "Analiz talebi" olarak düşer; analizi ekip yapıp e-postayla gönderir.
 * Kampanya sayfası olduğu için arama motoruna kapalı (ana sayfa testiyle yarışmasın).
 */

const BASLIK = 'Ücretsiz yapay zekâ görünürlük analizi';
const ACIKLAMA = 'Sitenizi yazın; ChatGPT, Claude ve Perplexity sizi anıyor mu, yerinize kimi öneriyor, analizini e-postanıza gönderelim.';

export const metadata: Metadata = {
  title: BASLIK,
  description: ACIKLAMA,
  alternates: { canonical: 'https://ranksup.ai/ucretsiz-analiz' },
  robots: { index: false, follow: true },
};

export default function UcretsizAnalizPage() {
  return (
    <VitrinHero
      rail="Ücretsiz analiz"
      a="Müşteriniz ChatGPT’ye sorduğunda"
      b="adınız geçiyor mu?"
      lead={
        <p>
          Müşteriler artık yalnız Google’da değil, yapay zekâ asistanlarında da arıyor. Sitenizi yazın; ChatGPT,
          Claude ve Perplexity’nin sizi anıp anmadığını ve yerinize hangi işletmeleri önerdiğini analiz edip
          e-postanıza gönderelim.
        </p>
      }
    >
      <AnalizTalebiFormu />
    </VitrinHero>
  );
}
