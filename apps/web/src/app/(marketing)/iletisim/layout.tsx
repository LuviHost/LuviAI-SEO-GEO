import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'İletişim ve Satıcı Bilgileri',
  description: "RanksUp'ın satıcısı, adresi, vergi bilgileri, telefonu ve e-posta adresi.",
  alternates: { canonical: 'https://ranksup.ai/iletisim' },
  robots: { index: true, follow: true },
};

export default function IletisimLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
