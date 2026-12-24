import Link from 'next/link';
import { SATICI } from '@/lib/satici';

/**
 * Satici bilgileri, mesafeli satis sozlesmesi, on bilgilendirme formu ve iptal / iade sayfalarinin
 * ortak kabugu (24.12.2026). Duzen KVKK sayfasiyla ayni: baslik, yururluk ve son guncelleme satiri,
 * numarali bolumler. Metinler yalniz Turkce: sozlesme Turk hukukuna tabi, taraflar Turkce metne bagli.
 */
export function YasalSayfa({
  baslik,
  yururluk,
  guncelleme,
  children,
}: {
  baslik: string;
  yururluk: string;
  guncelleme?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="relative">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <Link href="/" className="text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground">← Ana sayfa</Link>
        <h1 className="text-vitrin-2 mt-8 mb-6 text-foreground">{baslik}</h1>
        <p className="text-sm text-muted-foreground mb-1">Yürürlük: {yururluk}</p>
        {guncelleme && <p className="text-sm text-muted-foreground mb-1">Son güncelleme: {guncelleme}</p>}
        {/* Mesafeli Sozlesmeler Yon. md. 6/1: on bilgilendirme en az 12 punto — govde 16px (text-base) */}
        <div className="mt-8 space-y-6 text-base leading-relaxed">{children}</div>
      </div>
    </main>
  );
}

export function Bolum({ id, baslik, children }: { id?: string; baslik: string; children: React.ReactNode }) {
  return (
    <section id={id} className={id ? 'scroll-mt-24' : undefined}>
      <h2 className="text-xl font-bold mb-2">{baslik}</h2>
      <div className="space-y-3 text-muted-foreground">{children}</div>
    </section>
  );
}

const LINK = 'text-brand-vivid underline-offset-2 hover:underline';

export function Eposta({ adres = SATICI.eposta }: { adres?: string }) {
  return <a href={`mailto:${adres}`} className={LINK}>{adres}</a>;
}

export function IcBaglanti({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className={LINK}>{children}</Link>;
}

/** Satici kimlik tablosu — satici bilgileri sayfasinda ve sozlesmelerin "Taraflar" bolumunde ayni. */
export function SaticiTablosu() {
  const satirlar: Array<[string, React.ReactNode]> = [
    ['Satıcı', `${SATICI.ad} (şahıs işletmesi)`],
    ['Marka', SATICI.marka],
    ['Adres', SATICI.adres],
    ['Vergi dairesi', SATICI.vergiDairesi],
    ['Vergi kimlik no', SATICI.vergiKimlikNo],
    ['Telefon', <a key="tel" href={SATICI.telefonHref} className={LINK}>{SATICI.telefon}</a>],
    ['E-posta', <Eposta key="ep" />],
    ...(SATICI.kep ? ([['KEP adresi', SATICI.kep]] as Array<[string, React.ReactNode]>) : []),
    ['Web sitesi', <a key="web" href={SATICI.web} className={LINK}>ranksup.ai</a>],
  ];
  return (
    <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 rounded-lg border border-border p-4 text-foreground">
      {satirlar.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
