'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { trackCta, trackPageview } from '@/lib/landing-track';
import { TURNSTILE_KUTU_SINIFI, useTurnstile } from '@/lib/use-turnstile';

/**
 * /ucretsiz-analiz akışı (01.12.2026, sahip: "ölçüm başlatma, sadece veri al; analiz sonucunu
 * sizlere paylaşacağız diyelim").
 *
 * DÜRÜST ANİMASYON: tarama adımları YALNIZ gerçekten yapılan işi gösterir — alan adı denetimi,
 * ana sayfanın okunması, marka/başlığın çıkarılması (api analizOnKontrol; LLM yok, ölçüm yok).
 * Tarama başlayınca alan adı /admin/leads'e "Yarım kaldı" olarak düşer; e-posta gelirse talep olur.
 * "Yapay zekâya soruldu" gibi yapılmayan bir adım GÖSTERİLMEZ; ölçümü ekip sonra yapar.
 *
 * Giriş: ?alan=ornek.com gelirse tarama kendiliğinden başlar (kobipratik reklam kartı).
 * Kaynak: utm_source → api'ye `kaynak` (talep kaydında "kaynak: kobipratik").
 */

type Asama = 'giris' | 'taraniyor' | 'eposta' | 'tamam';
type AdimDurumu = 'bekliyor' | 'suruyor' | 'tamam';

/** [sürerken, bitince] — adım bitince geçmiş zamana döner */
const ADIMLAR = [
  ['Alan adı denetleniyor', 'Alan adı denetlendi'],
  ['Ana sayfanız okunuyor', 'Ana sayfanız okundu'],
  ['Marka ve sayfa başlığı çıkarılıyor', 'Marka bulundu'],
] as const;

/** Her adım en az bu kadar görünür: gerçek iş daha hızlı biterse göz takip edebilsin */
const ADIM_MIN_MS = 650;

const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function AnalizTalebiFormu() {
  const [asama, setAsama] = useState<Asama>('giris');
  const [alan, setAlan] = useState('');
  const [adimlar, setAdimlar] = useState<AdimDurumu[]>(['bekliyor', 'bekliyor', 'bekliyor']);
  const [site, setSite] = useState<{ domain: string; brand: string; title: string; okundu: boolean } | null>(null);
  const [email, setEmail] = useState('');
  const [izin, setIzin] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const kaynak = useRef<string | null>(null);
  const basladi = useRef(false);
  const { kutuRef, jetonAl, isit } = useTurnstile('analiz-talebi');

  const adimYap = (i: number, d: AdimDurumu) => setAdimlar((a) => a.map((x, j) => (j === i ? d : x)));

  const tara = async (girdi: string) => {
    const temiz = girdi.trim();
    if (!temiz) return;
    setHata(null);
    setAsama('taraniyor');
    setAdimlar(['suruyor', 'bekliyor', 'bekliyor']);
    trackCta('analiz_tara', { kaynak: kaynak.current });
    try {
      // Robot kontrolu ilk adimin icinde; adimlar istek gidince ilerler
      const jeton = await jetonAl();
      const is = api.analizOnKontrol(temiz, kaynak.current, jeton);
      // Hata adim beklemeleri sirasinda gelirse "yakalanmamis" sayilmasin; asagidaki await yakalar
      is.catch(() => undefined);
      await bekle(ADIM_MIN_MS);
      adimYap(0, 'tamam');
      adimYap(1, 'suruyor');
      const [sonuc] = await Promise.all([is, bekle(ADIM_MIN_MS)]);
      adimYap(1, 'tamam');
      adimYap(2, 'suruyor');
      await bekle(ADIM_MIN_MS);
      adimYap(2, 'tamam');
      setSite(sonuc);
      await bekle(350);
      setAsama('eposta');
    } catch (err) {
      // Alan adı hatası (IP, port, iç ağ, çözülmeyen ad): Türkçe mesajla girişe dön
      setHata(err instanceof ApiError ? err.message : 'Siteye ulaşılamadı. Alan adını kontrol edip tekrar deneyin.');
      setAsama('giris');
    }
  };

  useEffect(() => {
    if (basladi.current) return;
    basladi.current = true;
    const q = new URLSearchParams(window.location.search);
    const utm = q.get('utm_source');
    kaynak.current = utm && /^[a-z0-9._-]{1,40}$/i.test(utm) ? utm.toLowerCase() : null;
    // /admin/landing "Kaynaklara göre": sayfayı açan oturum (kaynak utm'den, landing-track yapıştırır)
    trackPageview();
    const gelen = (q.get('alan') ?? '').trim().slice(0, 200);
    if (gelen) {
      setAlan(gelen);
      void tara(gelen);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gonder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!site || !email.trim()) return;
    setGonderiliyor(true);
    setHata(null);
    try {
      const turnstileToken = await jetonAl();
      await api.analizTalebi({ turnstileToken, domain: site.domain, email: email.trim(), pazarlamaIzni: izin, kaynak: kaynak.current, marka: site.brand });
      trackCta('analiz_talebi', { kaynak: kaynak.current, pazarlama: izin });
      setAsama('tamam');
    } catch (err) {
      setHata(err instanceof ApiError ? err.message : 'Talebiniz kaydedilemedi. Lütfen tekrar deneyin.');
    } finally {
      setGonderiliyor(false);
    }
  };

  if (asama === 'tamam' && site) {
    return (
      <div className="mt-10 max-w-[38rem] rounded-xl border border-border bg-card p-6 sm:p-8" role="status">
        <p className="flex items-center gap-2 text-base font-medium text-foreground">
          <Check className="h-5 w-5 text-brand-vivid" aria-hidden /> Talebiniz alındı
        </p>
        <p className="mt-3 text-sm leading-[1.8] text-muted-foreground">
          <strong className="text-foreground">{site.domain}</strong> için yapay zekâ görünürlük analizinizi hazırlayıp{' '}
          <strong className="text-foreground">{email.trim()}</strong> adresine göndereceğiz. Gelen kutunuzda göremezseniz
          gereksiz klasörüne de bakın.
        </p>
        <p className="mt-5 text-sm text-muted-foreground">
          Beklerken:{' '}
          <Link href="/rehber/chatgpt-markam-gorunuyor-mu" className="underline underline-offset-4 hover:text-foreground">
            markanız ChatGPT’de görünüyor mu, nasıl anlaşılır
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mt-10 max-w-[38rem]">
      {asama === 'giris' && (
        <form
          onSubmit={(e) => { e.preventDefault(); void tara(alan); }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <label htmlFor="analiz-alan" className="sr-only">Sitenizin adresi</label>
          <input
            id="analiz-alan"
            value={alan}
            onChange={(e) => setAlan(e.target.value)}
            onFocus={isit}
            placeholder="siteniz.com"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            required
            className="h-12 w-full min-w-0 shrink-0 rounded-md sm:w-auto sm:flex-1 border border-input bg-background px-4 text-base outline-none transition-colors placeholder:text-muted-foreground/60 focus-visible:border-foreground"
          />
          <button type="submit" disabled={!alan.trim()} className="v-btn h-12 px-6 text-base">
            Analizi başlat
          </button>
        </form>
      )}

      {(asama === 'taraniyor' || asama === 'eposta') && (
        <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <p className="truncate text-sm text-muted-foreground">
            <span className="text-foreground">{site?.domain ?? alan.trim()}</span>
          </p>
          <ol className="mt-5 space-y-3" aria-live="polite">
            {ADIMLAR.map(([suren, biten], i) => (
              <li key={suren} className="flex items-center gap-3 text-sm">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden>
                  {adimlar[i] === 'tamam' && <Check className="h-4 w-4 text-brand-vivid" />}
                  {adimlar[i] === 'suruyor' && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                  {adimlar[i] === 'bekliyor' && <span className="h-1.5 w-1.5 rounded-full bg-border" />}
                </span>
                <span className={adimlar[i] === 'bekliyor' ? 'text-muted-foreground/60' : 'text-foreground'}>
                  {i === 2 && adimlar[2] === 'tamam' && site ? (
                    <>{biten}: <strong className="font-medium">{site.brand}</strong></>
                  ) : adimlar[i] === 'tamam' ? biten : suren}
                </span>
              </li>
            ))}
          </ol>

          {asama === 'eposta' && site && (
            <form onSubmit={gonder} className="mt-8 border-t border-border pt-6" aria-describedby="analiz-eposta-not">
              <p className="text-base font-medium text-foreground">Analiziniz nereye gönderilsin?</p>
              <p className="mt-2 text-sm leading-[1.8] text-muted-foreground">
                {site.okundu ? '' : 'Ana sayfanızın içeriği tam okunamadı; analizi ekibimiz elle yapacak. '}
                Müşterilerinizin sektörünüzde sorduğu sorularda ChatGPT, Claude ve Perplexity sizi anıyor mu, yerinize
                hangi işletmeleri öneriyor: analizi ekibimiz hazırlayıp sonucu e-postanıza gönderecek. Ücretsiz.
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <label htmlFor="analiz-eposta" className="sr-only">E-posta adresiniz</label>
                <input
                  id="analiz-eposta"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ad@sirketiniz.com"
                  autoComplete="email"
                  autoFocus
                  required
                  disabled={gonderiliyor}
                  className="h-12 w-full min-w-0 shrink-0 rounded-md sm:w-auto sm:flex-1 border border-input bg-background px-4 text-base outline-none transition-colors placeholder:text-muted-foreground/60 focus-visible:border-foreground"
                />
                <button type="submit" disabled={gonderiliyor || !email.trim()} className="v-btn h-12 px-6 text-base">
                  {gonderiliyor && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  Analizimi gönder
                </button>
              </div>
              <label className="mt-4 flex cursor-pointer items-start gap-2 text-xs leading-snug text-muted-foreground">
                <input type="checkbox" checked={izin} onChange={(e) => setIzin(e.target.checked)} className="mt-0.5 shrink-0 accent-foreground" />
                <span>İsteğe bağlı: RanksUp’tan yapay zekâ görünürlüğü ipuçları ve kampanya e-postaları almak istiyorum.</span>
              </label>
              <p id="analiz-eposta-not" className="mt-3 text-xs text-muted-foreground">
                Adresiniz bu analizi göndermek ve analizle ilgili size ulaşmak için kullanılır.{' '}
                <Link href="/kvkk#ucretsiz-test" className="underline underline-offset-4">KVKK aydınlatma metni</Link>
              </p>
            </form>
          )}
        </div>
      )}

      <div ref={kutuRef} className={TURNSTILE_KUTU_SINIFI} />

      {hata && (
        <p role="alert" className="mt-4 rounded-md border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{hata}</p>
      )}
    </div>
  );
}
