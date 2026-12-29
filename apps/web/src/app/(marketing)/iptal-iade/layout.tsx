import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'İptal, İade ve Teslimat',
  description: "RanksUp abonelik planlarında iptal, iade ve hizmetin teslimi (hesaba tanımlanması) koşulları.",
  alternates: { canonical: 'https://ranksup.ai/iptal-iade' },
  robots: { index: true, follow: true },
};

export default function IptalIadeLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
