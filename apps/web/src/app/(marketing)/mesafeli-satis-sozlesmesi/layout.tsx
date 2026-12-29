import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Mesafeli Satış Sözleşmesi',
  description: "RanksUp abonelik planlarının satın alınmasına ilişkin mesafeli satış sözleşmesi.",
  alternates: { canonical: 'https://ranksup.ai/mesafeli-satis-sozlesmesi' },
  robots: { index: true, follow: true },
};

export default function MesafeliSatisSozlesmesiLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
