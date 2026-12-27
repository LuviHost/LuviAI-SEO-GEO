'use client';

import { CHECKOUT_STORAGE_KEY } from '@/components/direct-checkout-form';
import { SozlesmeOnayi } from '@/components/sozlesme-onayi';
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { AlertCircle, ArrowLeft, Check, Minus } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { formatTry } from '@/lib/plan-price';
import { bicimDili } from '@/lib/ceviri/durum';
import { invalidateEntitlements } from '@/lib/entitlements';
import { PURCHASE_CONTACT_EMAIL, purchaseState } from '@/lib/checkout-availability';
import { PENDING_MERCHANT_OID_KEY } from '@/lib/payment-status';

/**
 * Plan verisi ELLE YAZILMAZ — /billing/plans'tan gelir.
 *
 * Burada sabit bir tablo duruyordu ve fena halde bayatlamisti: plan adlari
 * eskiydi ('Baslangic' -> 'Buyume', agency'ye 'Kurumsal' deniyordu), fiyatlar
 * TL sabitiydi (₺3.080 / ₺6.980 / ₺13.610 — gerceginin yarisindan azi),
 * makale sayilari tutmuyordu (10/50/250 yerine 15/40/100) ve artik urunde
 * OLMAYAN "sosyal medya postu" ozelligi satiliyordu. Ustelik burasi bir
 * YUKSELTME modali: kullanici yanlis fiyat gorup odemeye gidiyordu.
 *
 * 11.11.2026 paket yapisi: /billing/plans yalniz satistaki planlari doner (Baslangic,
 * Profesyonel, Kurumsal; Ajans satistan kalkti). Kurumsal contactSales oldugu icin modalda
 * iki plan gorunur; Baslangic makale uretmez (asagidaki bildirim metni bunu gozetir).
 *
 * 15.11.2026: bu pencere yazilmis ama HICBIR yere bagli degildi; butun yukseltme dugmeleri
 * musteriyi panelden cikarip fiyat sayfasina atiyordu. Artik components/upgrade-gate.tsx
 * acar: kilitli bir dugmeye basildiginda ya da sunucu plan siniri (403 PLAN_LIMIT)
 * dondugunde. `reason` musterinin carptigi duvari, `liftedBy` o duvari kaldiran en dusuk
 * plani soyler: kartlar "Bu sınırı kaldırır" / "Bu sınırı kaldırmaz" diye isaretlenir
 * (makale icin Baslangic'i alan musteri duvarin yerinde kaldigini odemeden once gorsun).
 */
type Plan = {
  id: string;
  name: string;
  monthly: number;
  annual: number;
  monthlyTry: number;
  annualTry: number;
  articlesPerMonth: number;
  features: string[];
  popular?: boolean;
  contactSales?: boolean;
};


export function UpgradePlanModal({
  open,
  onClose,
  onSuccess,
  reason,
  liftedBy,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  reason?: string;
  /**
   * Musterinin carptigi siniri kaldiran EN DUSUK planin kimligi (sunucudan: api
   * billing/plan-limit.ts). Liste dusukten yuksege siralidir (api publicPlans); o plan ve
   * ustundekiler siniri kaldirir, altindakiler kaldirmaz. Bilinmiyorsa isaret cizilmez.
   */
  liftedBy?: string | null;
}) {
  const { data: session } = useSession();
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [sozlesmeOnayi, setSozlesmeOnayi] = useState(false);
  const [iframeUrl, setIframeUrl] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [originalPlan, setOriginalPlan] = useState<string | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  /**
   * /billing/plans'in TAM sirasi (dusukten yuksege; deneme ve teklifle satilan plan dahil).
   * Musterinin planinin ALTINDAKI planlari ayirmak icin: "Planını yükselt" basligi altinda
   * Profesyonel musterisine Baslangic "Bu plana geç" diye sunulmaz. Web plan tablosu
   * tutmaz; sira sunucunun listesinden okunur.
   */
  const [planOrder, setPlanOrder] = useState<string[]>([]);
  /**
   * Satin alma acik mi — PayTR test modunda kapali (lib/checkout-availability.ts).
   * Eskiden butonlar her durumda acikti; tiklayan musteri API'nin 403 metnini hata
   * bildirimi olarak goruyordu. pageCheckout: /plans (anonim karar); accountCheckout:
   * /current (bu hesap; test modunda yonetici acik). Asil kapi API'de (assertCheckoutOpen).
   */
  const [pageCheckout, setPageCheckout] = useState<unknown>(null);
  const [accountCheckout, setAccountCheckout] = useState<unknown>(null);
  /**
   * Hesabin su anki plani (ayni /current cevabindan). Pencere satistaki butun planlari
   * listeler; musterinin ZATEN bulundugu plan "Şu anki planın" diye isaretlenir ve dugmesi
   * kapanir — eskiden Baslangic musterisine Baslangic "Bu plana geç" diye sunuluyordu.
   */
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);

  // Fiyat kartlariyla AYNI kaynak. contactSales planlari (Kurumsal) modalda
  // gosterilmez: kart ile satin alinamiyorlar, satis ekibinden geciyorlar.
  useEffect(() => {
    if (!open) return;
    api.getPlans('tr')
      .then((r) => {
        const all = (r?.plans ?? []) as Plan[];
        setPlanOrder(all.map((p) => p.id));
        setPlans(all.filter((p) => p.id !== 'trial' && !p.contactSales));
        setPageCheckout(r?.checkout ?? null);
      })
      .catch(() => { /* fiyat gosterilmez, modal yine acilir */ });
  }, [open]);

  // Hesaba ozel satin alma durumu (fiyat sayfasi ve panel abonelik sayfasiyla ayni uc)
  const sessionUserId = session?.user?.id;
  useEffect(() => {
    if (!open) return;
    if (!sessionUserId) { setAccountCheckout(null); setCurrentPlanId(null); return; }
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
    fetch(`${apiBase}/api/billing/users/${sessionUserId}/current`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        setAccountCheckout(d?.checkout ?? null);
        setCurrentPlanId(typeof d?.plan?.id === 'string' ? d.plan.id : null);
      })
      .catch(() => { setAccountCheckout(null); setCurrentPlanId(null); });
  }, [open, sessionUserId]);

  const purchase = purchaseState({ page: pageCheckout, account: accountCheckout });

  // Modal açılınca user'ın mevcut plan'ını cek (degisim algılama icin)
  useEffect(() => {
    if (!open) return;
    const userId = (session?.user as any)?.id;
    if (!userId) return;
    api.getUserQuota(userId).then((q) => {
      // limit'i original'a kaydet — degistiyse plan yukseldi demek
      setOriginalPlan(String(q.articles.limit));
    }).catch(() => { /* noop */ });
  }, [open, session]);

  // Iframe acildiktan sonra her 4 saniyede bir plan degisti mi diye poll et
  useEffect(() => {
    if (!iframeUrl || !originalPlan) return;
    const userId = (session?.user as any)?.id;
    if (!userId) return;
    setPolling(true);
    const interval = setInterval(async () => {
      try {
        const q = await api.getUserQuota(userId);
        if (String(q.articles.limit) !== originalPlan) {
          // Plan degisti → odeme tamamlandi
          clearInterval(interval);
          setPolling(false);
          // 11.11.2026: Baslangic paketinde makale uretimi yok (limit 0, api plans.ts) —
          // "Aylık 0 makale hakkın oldu" denmez
          toast.success(q.articles.limit > 0 ? `Plan yükseltildi! Aylık ${q.articles.limit} makale hakkın oldu.` : 'Plan yükseltildi!');
          setIframeUrl(null);
          // Ozellik haklari onbellekte tutuluyor; yukseltmeden sonra
          // temizlenmezse kullanici sert yenileme (F5) yapana kadar odedigi
          // ozelligi hala kilitli gorur.
          invalidateEntitlements();
          onSuccess?.();
          onClose();
        }
      } catch { /* noop */ }
    }, 4000);
    return () => clearInterval(interval);
  }, [iframeUrl, originalPlan, session]);

  const subscribe = async (planId: string) => {
    if (!purchase.open) return; // butonlar zaten kilitli; API de 403 verir
    if (!sozlesmeOnayi) {
      toast.error('Önce Ön Bilgilendirme Formu’nu ve Mesafeli Satış Sözleşmesi’ni okuyup onayla.');
      return;
    }
    if (!session?.user?.id) {
      toast.error('Oturum süresi dolmuş, lütfen tekrar giriş yap');
      return;
    }
    setLoadingPlan(planId);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL ?? '';
      const res = await fetch(`${apiBase}/api/billing/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          userId: session.user.id,
          planId,
          cycle,
          userEmail: session.user.email,
          userName: session.user.name ?? session.user.email,
          sozlesmeOnayi,
        }),
      });
      const data = await res.json();
      // Otomatik yenileme açık: imzalı kart formu → kendi ödeme sayfamız
      if (data.mode === 'direct') {
        try { sessionStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify(data)); } catch { /* noop */ }
        window.location.href = '/billing/checkout';
        return;
      }
      if (data.iframeUrl) {
        setIframeUrl(data.iframeUrl);
        // Basari sayfasi bu odemenin faturasini siparis numarasiyla bulur (lib/payment-status.ts)
        if (data.merchantOid) {
          try { localStorage.setItem(PENDING_MERCHANT_OID_KEY, data.merchantOid); } catch { /* noop */ }
        }
        toast.info('Ödeme penceresi açıldı');
      } else {
        toast.error(data.message ?? 'Ödeme başlatılamadı');
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoadingPlan(null);
    }
  };

  if (!open) return null;

  // Siniri kaldiran planin listedeki yeri; listede yoksa (bilinmiyor) isaret cizilmez
  const liftIndex = liftedBy ? plans.findIndex((p) => p.id === liftedBy) : -1;
  // Musterinin planinin sunucu sirasindaki yeri. Listede olmayan plan (satistan kalkan
  // Ajans) kartla alinan planlarin hepsinin ustundedir: hicbiri yukseltme degildir.
  const currentRank = currentPlanId === null ? -1 : planOrder.indexOf(currentPlanId);
  const currentUnlisted = currentPlanId !== null && planOrder.length > 0 && currentRank < 0;

  /*
   * Radix Dialog (ui/dialog.tsx). NEDEN: pencere el yapimi `fixed inset-0` bir div'di; baska
   * bir diyalogun ICINDEN acildiginda (video penceresindeki kilitli onizleme, uygulama
   * ekleme penceresinde plan siniri) acik diyalog govdeyi tiklamaya kapattigi icin pencere
   * arkada kaliyor, tiklanamiyordu (bagimsiz inceleme 15.11.2026). Radix katmanlari yigar:
   * en son acilan ustte ve tiklanabilir; odak kilidi, Esc ve kaydirma kilidi de buradan.
   */
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        size="lg"
        className="max-w-3xl"
        // Odeme ekrani acikken disari tiklamak pencereyi (ve odeme takibini) kapatmasin
        onInteractOutside={(e) => { if (iframeUrl) e.preventDefault(); }}
      >
        {/* Iframe acildiysa odeme ekrani */}
        {iframeUrl ? (
          <div className="flex flex-col h-[85vh]">
            <div className="flex items-center justify-between p-4 pr-12 border-b">
              <div>
                <DialogTitle className="text-panel-3">Güvenli Ödeme · PayTR</DialogTitle>
                <DialogDescription className="text-xs">{polling ? 'Ödeme bekleniyor… ekran otomatik kapanacak.' : 'Ödemeni PayTR ekranında tamamla.'}</DialogDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => { setIframeUrl(null); }}>
                <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden /> Plan seçimine dön
              </Button>
            </div>
            <iframe src={iframeUrl} className="flex-1 w-full border-0" title="PayTR Ödeme" />
          </div>
        ) : (
          <div className="p-6 sm:p-8">
            <div className="mb-4 pr-8">
              <DialogTitle>Planını yükselt</DialogTitle>
              <DialogDescription className="mt-1 max-w-xl">
                {reason || 'Planları karşılaştır; sana uyanı seç.'}
              </DialogDescription>
            </div>

            {/* Cycle toggle */}
            <div className="flex justify-center mb-6">
              <div className="inline-flex rounded-md border border-border p-1">
                <button
                  type="button"
                  onClick={() => setCycle('monthly')}
                  className={cn(
                    'px-5 py-1.5 rounded text-sm font-medium transition-colors',
                    cycle === 'monthly' ? 'bg-foreground text-background' : 'text-muted-foreground',
                  )}
                >
                  Aylık
                </button>
                <button
                  type="button"
                  onClick={() => setCycle('annual')}
                  className={cn(
                    'px-5 py-1.5 rounded text-sm font-medium transition-colors flex items-center gap-1.5',
                    cycle === 'annual' ? 'bg-foreground text-background' : 'text-muted-foreground',
                  )}
                >
                  {/* Yillik = 10 ay fiyati (plans.ts annual_try = monthly_try * 10), indirim ~%17:
                      eski "-20%" yanlisti; fiyat sayfasi ve Kullanim Sartlari ile ayni ifade */}
                  Yıllık <span className={cn('font-mono text-vitrin-rail', cycle === 'annual' ? 'opacity-70' : 'text-brand-vivid')}>%17 indirim</span>
                </button>
              </div>
            </div>

            {/* Satin alma kapali (PayTR test modu): planlar gorunur, butonlar kilitli, nedeni
                API'nin metniyle burada (fiyat sayfasi ve abonelik sayfasiyla ayni) */}
            {!purchase.open && (
              <div
                id="upgrade-purchase-closed"
                role="status"
                className="mb-4 flex items-start gap-3 rounded-md border border-warning/30 bg-warning/5 p-4 text-sm"
              >
                <AlertCircle className="h-5 w-5 mt-0.5 shrink-0 text-warning" aria-hidden />
                <p>
                  {purchase.message}{' '}
                  <a href={`mailto:${PURCHASE_CONTACT_EMAIL}`} className="font-medium underline underline-offset-2">
                    {PURCHASE_CONTACT_EMAIL}
                  </a>
                </p>
              </div>
            )}

            {/* Plans grid */}
            <div className={cn('grid grid-cols-1 gap-3', plans.length >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
              {plans.map((p, i) => {
                // Bu plan musterinin carptigi siniri kaldirir mi (bilinmiyorsa null: isaret yok)
                const lifts = liftIndex < 0 ? null : i >= liftIndex;
                const isCurrent = currentPlanId !== null && p.id === currentPlanId;
                // Musterinin planinin altindaki plan yukseltme degildir: dugmesi kapali
                const below = !isCurrent && (currentUnlisted || (currentRank >= 0 && planOrder.indexOf(p.id) < currentRank));
                const notUpgrade = isCurrent || below;
                // Fiyat sabit TL, KDV dahil (api plans.ts monthly_try; 24.12.2026); yillikta aylik esdeger
                const price = cycle === 'monthly' ? p.monthly : Math.round(p.annual / 12);
                return (
                  <div
                    key={p.id}
                    className={cn(
                      'rounded-lg border p-4 flex flex-col transition-colors',
                      // Dar ekranda kartlar alt alta: musterinin zaten bulundugu plan sona iner,
                      // siniri kaldiran plan kaydirmadan gorunur
                      notUpgrade && 'order-last md:order-none',
                      // Vurgu: sinir biliniyorsa onu kaldiran EN DUSUK plan; bilinmiyorsa "en popüler"
                      (liftIndex >= 0 ? i === liftIndex : p.popular) ? 'border-foreground/40 bg-muted/40' : 'hover:border-foreground/30',
                    )}
                  >
                    {notUpgrade ? (
                      <div className="v-rail mb-2 self-start">{isCurrent ? 'Şu anki planın' : 'Planının altında'}</div>
                    ) : lifts !== null ? (
                      <div className={cn('v-rail mb-2 inline-flex items-center gap-1.5 self-start', lifts ? 'text-success' : 'text-muted-foreground')}>
                        {lifts ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Minus className="h-3.5 w-3.5" aria-hidden />}
                        {lifts ? 'Bu sınırı kaldırır' : 'Bu sınırı kaldırmaz'}
                      </div>
                    ) : p.popular ? (
                      <div className="v-rail mb-2 self-start">En popüler</div>
                    ) : null}
                    <h3 className="text-panel-2">{p.name}</h3>
                    <div className="mt-2">
                      <span className="text-metric-lg tabular-nums">{formatTry(price, bicimDili())}</span>
                      <span className="text-sm text-muted-foreground">/ay</span>
                    </div>
                    {cycle === 'annual' && (
                      <p className="font-mono text-vitrin-rail text-muted-foreground mt-0.5">Yıllık ödeme · {formatTry(p.annual, bicimDili())}/yıl</p>
                    )}
                    <ul className="mt-3 space-y-1.5 text-xs flex-1">
                      {(p.features ?? []).slice(0, 6).map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    <Button
                      className="mt-4 w-full"
                      onClick={() => subscribe(p.id)}
                      disabled={loadingPlan === p.id || !purchase.open || notUpgrade}
                      aria-describedby={purchase.open ? undefined : 'upgrade-purchase-closed'}
                      // Turuncu tek dugmede: siniri kaldiran en dusuk plan (bilinmiyorsa en populer)
                      variant={(liftIndex >= 0 ? i === liftIndex : p.popular) ? 'default' : 'outline'}
                    >
                      {loadingPlan === p.id ? 'Hazırlanıyor…' : isCurrent ? 'Şu anki planın' : below ? 'Planının altında' : 'Bu plana geç'}
                    </Button>
                  </div>
                );
              })}
            </div>

            {/* "KDV dahil": sahip karari 24.12.2026 (fiyatlar sabit TL, KDV dahil — api plans.ts) */}
            {/* Odeme oncesi sozlesme onayi (24.12.2026; components/sozlesme-onayi.tsx) */}
            <SozlesmeOnayi checked={sozlesmeOnayi} onChange={setSozlesmeOnayi} locale={bicimDili() === 'en-GB' ? 'en' : 'tr'} className="mx-auto mt-5 max-w-2xl" />
            <p className="text-center text-xs text-muted-foreground mt-4">
              Fiyatlar Türk lirası, KDV dahil. Kartla ödeme açıkken ödeme lisanslı bir ödeme kuruluşu aracılığıyla alınır. Aboneliği istediğin zaman iptal edebilirsin; erişimin dönem sonuna kadar sürer.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
