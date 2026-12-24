import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'İşlem Rehberi',
  description: 'RanksUp abonelik planı satın alma adımları, sözleşmenin saklanması, hataların düzeltilmesi ve uyuşmazlık çözüm yolları.',
  alternates: { canonical: 'https://ranksup.ai/islem-rehberi' },
  robots: { index: true, follow: true },
};

export default function IslemRehberiLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
