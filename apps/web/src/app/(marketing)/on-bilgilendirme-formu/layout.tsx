import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Ön Bilgilendirme Formu',
  description: "RanksUp abonelik planlarını satın almadan önce okunması gereken ön bilgilendirme formu.",
  alternates: { canonical: 'https://ranksup.ai/on-bilgilendirme-formu' },
  robots: { index: true, follow: true },
};

export default function OnBilgilendirmeFormuLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
