import { Bolum, IcBaglanti, YasalSayfa } from '@/components/yasal-sayfa';
import { CaymaMaddesi, IfaMaddesi, IptalIadeMaddesi, SureVeYenilemeMaddesi } from '@/components/yasal-ortak-maddeler';

/**
 * Iptal, iade ve teslimat (24.12.2026). Maddeler on bilgilendirme formu ve mesafeli satis
 * sozlesmesiyle ortak (components/yasal-ortak-maddeler.tsx); terms 4. madde ile ayni kural.
 */
export default function IptalIadePage() {
  return (
    <YasalSayfa baslik="İptal, İade ve Teslimat" yururluk="24 Aralık 2026">
      <Bolum baslik="Teslimat">
        <IfaMaddesi />
      </Bolum>

      <Bolum baslik="Süre ve yenileme">
        <SureVeYenilemeMaddesi />
      </Bolum>

      <Bolum baslik="İptal ve iade">
        <IptalIadeMaddesi />
      </Bolum>

      <Bolum baslik="Cayma hakkı">
        <CaymaMaddesi />
      </Bolum>

      <p className="text-muted-foreground">
        Ayrıntılar için <IcBaglanti href="/on-bilgilendirme-formu">Ön Bilgilendirme Formu</IcBaglanti> ve{' '}
        <IcBaglanti href="/mesafeli-satis-sozlesmesi">Mesafeli Satış Sözleşmesi</IcBaglanti>’ne bakabilirsiniz.
      </p>
    </YasalSayfa>
  );
}
