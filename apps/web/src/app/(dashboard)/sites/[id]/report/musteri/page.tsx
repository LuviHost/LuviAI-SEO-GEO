'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, FileDown, RefreshCw, UserRound } from 'lucide-react';
import { useSiteContext } from '../../site-context';
import { api } from '@/lib/api';
import { siteHref } from '@/lib/site-routes';
import { YAPILACAKLAR_GORULDU_OLAYI, raporGorunumu, trTarih, type MusteriRaporu, type RaporGorunumu } from '@/lib/musteri-raporu';
import { SectionHeader } from '@/components/ui/section-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/async-state';
import { RaporBelgesi } from '@/components/musteri-raporu/rapor-belgesi';
import { RaporBaskiKopyasi, useRaporYazdir } from '@/components/musteri-raporu/rapor-baski';
import { RaporPaylasim } from '@/components/musteri-raporu/rapor-paylasim';

/**
 * Musteri raporu (Site Raporu) — sahibin / ajansin musteriye verdigi tek ekran.
 *
 * Veri kayitli son olcumlerden gelir (GET /client-report); bu sayfa tarama ya
 * da AI olcumu BASLATMAZ — tum planlarda ve suresi dolan denemede acik.
 * "PDF indir" tarayicinin yazdir penceresidir (A4, bolum basina yeni sayfa,
 * koyu vitrin kagidi; globals.css "Musteri raporu"). "Bağlantı paylaş" raporun o anki
 * halini dondurur (rapor-paylasim.tsx).
 *
 * "Yapılacaklar" gorunumu (01.12.2026): ayni govdeden yalniz aksiyonlar — kim
 * yapar, nasil yapilir, etkilenen sayfalar, resmi kaynak. Siteyi yoneten ajansa
 * ya da gelistiriciye PDF ya da baglanti olarak iletilir; RanksUp isi yapmaz.
 */
export default function MusteriRaporuPage() {
  const { site } = useSiteContext();
  const [rapor, setRapor] = useState<MusteriRaporu | null>(null);
  const [hata, setHata] = useState<unknown>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  // ?gorunum=yapilacaklar: zil bildirimi ve rapor sayfasindaki dugme dogrudan is listesini acar
  const arama = useSearchParams();
  const [gorunum, setGorunum] = useState<RaporGorunumu>(() => raporGorunumu(arama?.get('gorunum')));
  const yazdir = useRaporYazdir(rapor, gorunum);

  // Yeni cikan isler (01.12.2026): sayfa acilisinda okunur, listede "Yeni" etiketiyle isaretlenir.
  // Yapılacaklar gorunumu acilinca "goruldu" yazilir; menu sayaci sifirlanir. Etiketler bu ziyaret
  // boyunca kalir (okur neyin yeni oldugunu gorebilsin). Hata sessiz: etiket ve sayac yok.
  const [yeniIsler, setYeniIsler] = useState<string[]>([]);
  const gorulduYazildi = useRef(false);
  useEffect(() => {
    api.getYapilacaklarYeni(site.id).then((r) => setYeniIsler(r.basliklar)).catch(() => setYeniIsler([]));
  }, [site.id]);
  useEffect(() => {
    if (gorunum !== 'yapilacaklar' || yeniIsler.length === 0 || gorulduYazildi.current) return;
    gorulduYazildi.current = true;
    api.yapilacaklarGoruldu(site.id)
      .then(() => window.dispatchEvent(new Event(YAPILACAKLAR_GORULDU_OLAYI)))
      .catch(() => { gorulduYazildi.current = false; });
  }, [gorunum, yeniIsler, site.id]);

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    setHata(null);
    try {
      setRapor(await api.getClientReport(site.id));
    } catch (err) {
      setHata(err);
    } finally {
      setYukleniyor(false);
    }
  }, [site.id]);

  useEffect(() => { yukle(); }, [yukle]);

  return (
    <div className="space-y-5">
      <div className="space-y-4 print:hidden">
        <Link href={siteHref(site.id, 'report')} className="v-rail inline-flex items-center gap-1.5 transition-colors duration-200 hover:text-foreground">
          <ArrowLeft className="h-3 w-3" aria-hidden /> Raporlar
        </Link>
        <SectionHeader
          icon={UserRound}
          title="Müşteri raporu"
          description={
            rapor
              ? `SEO, GEO ve AI görünürlük sonuçları tek belgede · ${trTarih(rapor.generatedAt)} itibarıyla kayıtlı son ölçümlerden`
              : 'SEO, GEO ve AI görünürlük sonuçları tek belgede — kayıtlı son ölçümlerden, yeni ölçüm çalıştırmadan.'
          }
          actions={
            <>
              <Button size="sm" variant="outline" onClick={yukle} disabled={yukleniyor}>
                <RefreshCw className={`h-4 w-4 ${yukleniyor ? 'animate-spin' : ''}`} aria-hidden /> Yenile
              </Button>
              <Button size="sm" onClick={yazdir} disabled={!rapor}>
                <FileDown className="h-4 w-4" aria-hidden /> PDF indir
              </Button>
            </>
          }
        />
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Rapor görünümü" className="inline-flex rounded-lg border border-border p-0.5">
            {([['tam', 'Tam rapor'], ['yapilacaklar', 'Yapılacaklar']] as const).map(([g, ad]) => (
              <button
                key={g}
                type="button"
                aria-pressed={gorunum === g}
                onClick={() => setGorunum(g)}
                className={`h-8 rounded-md px-3 text-sm transition-colors duration-200 ${gorunum === g ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {ad}
                {g === 'yapilacaklar' && yeniIsler.length > 0 && (
                  <span className="ml-1.5 font-mono text-label tabular-nums text-brand">({yeniIsler.length} yeni)</span>
                )}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            {gorunum === 'yapilacaklar'
              ? 'Puan ve grafik olmadan yalnız işler: kim yapar, nasıl yapılır, hangi sayfalar, hangi resmî kaynağa göre. Siteni yöneten ajansa ya da geliştiriciye ilet.'
              : 'Müşteriye ya da yöneticiye verilecek tam rapor.'}
          </p>
        </div>
        <RaporPaylasim siteId={site.id} />
      </div>

      {yukleniyor && !rapor ? (
        <div className="mx-auto max-w-4xl space-y-4" aria-busy="true" aria-label="Rapor hazırlanıyor">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : hata ? (
        <ErrorState error={hata} onRetry={yukle} />
      ) : rapor ? (
        <>
          <div className="mx-auto max-w-4xl rounded-lg border border-border bg-muted p-2 sm:p-4 print:hidden">
            <RaporBelgesi rapor={rapor} gorunum={gorunum} yeniIsler={yeniIsler} className="rounded-lg border border-border p-5 sm:p-10" />
          </div>
          <RaporBaskiKopyasi rapor={rapor} gorunum={gorunum} />
        </>
      ) : null}
    </div>
  );
}
