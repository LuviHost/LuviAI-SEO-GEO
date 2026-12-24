'use client';

import { CHECKOUT_STORAGE_KEY } from '@/components/direct-checkout-form';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useT, type Locale } from '@/lib/i18n';
import { PageUpdatedLine } from '@/components/page-updated-line';
import { PURCHASE_CONTACT_EMAIL, purchaseState } from '@/lib/checkout-availability';
import { SozlesmeOnayi } from '@/components/sozlesme-onayi';
import { VitrinBand, VitrinHero, VITRIN_LINK } from '@/components/vitrin/vitrin-page';
import { PlanEngineRow } from '@/components/plan-engine-row';
import { PlanFeatureList } from '@/components/plan-feature-list';
import { approxUsdText, formatTry } from '@/lib/plan-price';
import { ArrowUpRight, AlertCircle } from 'lucide-react';

/** /billing/plans yaniti — sunucuda (page.tsx) ve istemcide ayni sekil */
export type PricingData = Awaited<ReturnType<typeof api.getPlans>>;

/**
 * Fiyat sayfasinin etkilesimli kismi. Plan verisi SUNUCUDA (page.tsx, ISR) iki dil
 * icin cekilip `initial` ile gelir: ilk HTML'de fiyat, limit ve maddeler hazir —
 * JS calistirmayan AI tarayicilari fiyati yalniz meta/JSON-LD'den degil sayfadan okur.
 * Istemci yine /billing/plans ister: satin alma durumu (checkout) ISR onbelleginden taze
 * olsun diye; gelen veri ayni sekilde ekrana yazilir. Fiyat sabit TL (lib/plan-price.ts).
 */
export function PricingView({ initial }: { initial: Record<Locale, PricingData | null> }) {
  const { t, locale } = useT();
  const { data: session, status } = useSession();
  const router = useRouter();
  /** Istemcide tazelenen yanit (dile gore); yoksa sunucudan gelen kullanilir */
  const [fresh, setFresh] = useState<Partial<Record<Locale, PricingData>>>({});
  const data = fresh[locale] ?? initial[locale] ?? null;
  const plans = data?.plans ?? [];
  const pageCheckout: unknown = data?.checkout ?? null;
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [loading, setLoading] = useState<string | null>(null);
  // Odeme oncesi sozlesme onayi (components/sozlesme-onayi.tsx); API onaysiz odemeyi reddeder
  const [sozlesmeOnayi, setSozlesmeOnayi] = useState(false);
  /**
   * Satin alma acik mi — PayTR test modunda kapali (lib/checkout-availability.ts).
   * pageCheckout: /plans (anonim karar, metin sayfanin dilinde; yukarida `data`dan);
   * accountCheckout: /current (oturumdaki hesap; test modunda yonetici acik). Asil kapi API'de.
   */
  const [accountCheckout, setAccountCheckout] = useState<unknown>(null);

  // Plan listesi (tazeleme). Sunucu verisi varken hata sessiz gecer —
  // sayfa zaten dolu; yalniz ikisi de yoksa kullaniciya hata gosterilir.
  // NOT: bu fetch 0db5a1c'de video kredi paketi cagrisiyla ayni useEffect'te
  // oldugu icin yanlislikla silinmisti; sayfa o tarihten beri bos grid basiyordu.
  useEffect(() => {
    api.getPlans(locale)
      // Bos ya da bozuk yanit sunucudan gelen dolu veriyi EZMEZ
      .then((res) => {
        if (Array.isArray(res?.plans) && res.plans.length > 0) setFresh((f) => ({ ...f, [locale]: res }));
      })
      .catch(() => { if (!initial[locale]) toast.error(t('common.error')); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  // Hesaba ozel satin alma durumu (yalniz oturum acmis kullanici icin)
  useEffect(() => {
    if (!session?.user?.id) { setAccountCheckout(null); return; }
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
    fetch(`${apiBase}/api/billing/users/${session.user.id}/current`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        setAccountCheckout(d?.checkout ?? null);
      })
      .catch(() => { /* not critical */ });
  }, [session?.user?.id]);


  const purchase = purchaseState({ page: pageCheckout, account: accountCheckout });

  const subscribe = async (planId: string) => {
    if (status === 'loading') return;
    if (!purchase.open) return; // butonlar zaten kilitli; API de 403 verir

    if (!sozlesmeOnayi) {
      toast.error(locale === 'en'
        ? 'Please read and accept the pre-contract information form and the distance sales contract first.'
        : 'Önce Ön Bilgilendirme Formu’nu ve Mesafeli Satış Sözleşmesi’ni okuyup onayla.');
      document.getElementById('sozlesme-onayi')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (!session?.user?.id) {
      toast.message('Devam etmek için giriş yapın');
      router.push(`/signin?callbackUrl=${encodeURIComponent('/pricing')}`);
      return;
    }

    setLoading(planId);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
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
        router.push('/billing/checkout');
        return;
      }
      if (data.iframeUrl) {
        // merchantOid success sayfasi icin saklanir: sayfa bu odemenin faturasini bulup
        // gercek durumu (dogrulaniyor / aktif / tamamlanmadi) gosterir (lib/payment-status.ts).
        // PayTR bildirimi gelmeden faturayi PAID yapan dev-confirm YALNIZ test modundaki
        // yoneticide cagrilir (mayDevConfirm: checkout {open, testMode} + PENDING fatura);
        // sunucu da yalniz ona izin verir (api paytr.service assertCheckoutOpen).
        if (data.merchantOid) {
          try { localStorage.setItem('luviai-pending-merchantOid', data.merchantOid); } catch { /* noop */ }
        }
        toast.success('Yönlendiriliyor...');
        window.location.href = data.iframeUrl;
      } else {
        toast.error(data.message ?? 'Bilinmeyen hata');
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(null);
    }
  };

  const realPlans = plans.filter((p) => p.id !== 'trial');

  // Koyu vitrin (Kasim 2026): iki tonlu baslik, bitisik hucreli plan izgarasi (ana sayfadaki
  // fiyat bolumuyle ayni dil). Yalniz gorunum degisti; odeme akisi ve metinler ayni.
  //
  // UC PAKET (11.11.2026): Baslangic, Profesyonel, Kurumsal — API yalniz satistaki planlari
  // yollar (plans.ts publicPlans). Kart sirasi: ad + tek satir tanim, fiyat (Kurumsal'da
  // fiyat yerine "Özel": teklifle), buton, planin olctugu asistanlarin logolari, maddeler.
  // Buton fiyatin hemen altinda: uzun madde listesinin sonuna inmeden gorunur.
  // Uc blogun yukseklikleri sabit ki uc kartta logolar ve maddeler ayni hizada baslasin.
  return (
    <div>
      <VitrinHero
        rail={locale === 'en' ? '14 days free · No credit card' : '14 gün ücretsiz · Kredi kartı yok'}
        a={locale === 'en' ? 'Clear pricing,' : 'Şeffaf fiyat,'}
        b={locale === 'en' ? 'plans that scale' : 'ölçeklenebilir plan'}
        lead={t('pricing.subtitle')}
      >
        <PageUpdatedLine path="/pricing" className="mt-4 font-mono" />
      </VitrinHero>

      <VitrinBand>
        {/* Sahip karari (12.11.2026): eski fiyat kutusu ve kur dipnotu bu sayfadan kaldirildi.
            Eski fiyat korumasi ve kur hesabi API'de aynen calisir; yalniz burada gosterilmez. */}
        <div className="mb-10">
          <div className="inline-flex rounded-md border border-border p-1" role="group" aria-label={`${t('pricing.monthly')} / ${t('pricing.annual')}`}>
            <button
              type="button"
              aria-pressed={cycle === 'monthly'}
              onClick={() => setCycle('monthly')}
              className={`inline-flex h-9 items-center rounded px-4 text-sm font-medium transition-colors duration-200 ${
                cycle === 'monthly' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('pricing.monthly')}
            </button>
            <button
              type="button"
              aria-pressed={cycle === 'annual'}
              onClick={() => setCycle('annual')}
              className={`inline-flex h-9 items-center gap-2 rounded px-4 text-sm font-medium transition-colors duration-200 ${
                cycle === 'annual' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('pricing.annual')}
              {/* Yillik = 10 ay fiyatina 12 ay (plans.ts annual_try = monthly_try * 10) →
                  indirim %16,7, rozette %17. Ana sayfadaki rozetle AYNI anahtar. */}
              <span className={`font-mono text-vitrin-rail ${cycle === 'annual' ? 'opacity-70' : 'text-brand-vivid'}`}>{t('land.pric.discount_badge')}</span>
            </button>
          </div>
        </div>

        {/* Satin alma kapali (PayTR test modu): butonlar kilitli, nedeni burada.
            Metin API'den (dile gore); Kurumsal'in iletisim butonu etkilenmez. */}
        {!purchase.open && (
          <div
            id="purchase-closed"
            role="status"
            className="mb-8 flex max-w-3xl items-start gap-3 rounded-lg border border-warning/30 bg-warning/5 p-4 text-sm"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
            <p>
              {purchase.message}{' '}
              <a href={`mailto:${PURCHASE_CONTACT_EMAIL}`} className={VITRIN_LINK}>
                {PURCHASE_CONTACT_EMAIL}
              </a>
            </p>
          </div>
        )}

        {/* Odeme oncesi sozlesme onayi (24.12.2026): satin alma kapaliyken de gorunur, alici ne onaylayacagini bilsin */}
        <div id="sozlesme-onayi" className="mb-8 max-w-3xl scroll-mt-24">
          <SozlesmeOnayi checked={sozlesmeOnayi} onChange={setSozlesmeOnayi} locale={locale === 'en' ? 'en' : 'tr'} />
        </div>

        {/* Bitisik hucreler: kartlar arasi bosluk yerine tek ince cizgi */}
        {/* 30.11.2026: dort paket (Baslangic, Buyume, Profesyonel, Kurumsal) — tablette iki, genis ekranda dort sutun */}
        <div className="grid border-l border-t border-border md:grid-cols-2 xl:grid-cols-4">
          {realPlans.map((p) => {
            // Fiyat sabit TL, KDV dahil (api plans.ts monthly_try / annual_try; 24.12.2026).
            // Tahsil edilen tutar budur; kurla degismez.
            const price = cycle === 'annual' ? p.annual : p.monthly;
            const monthlyEq = cycle === 'annual' ? Math.round(p.annual / 12) : p.monthly;
            // Ingilizce sayfada yalniz bilgi amacli "≈ $X" (gunun kuru; kur bayatsa gosterilmez)
            const usdNote = locale === 'en' ? approxUsdText(price, data?.fx) : null;
            const highlighted = p.popular;
            // Donem kisaltmasi sayfanin dilinde (EN kartta "/ay" yaziyordu)
            const per = locale === 'en' ? (cycle === 'annual' ? 'yr' : 'mo') : (cycle === 'annual' ? 'yıl' : 'ay');
            return (
              <div
                key={p.id}
                className={`relative flex flex-col border-b border-r border-border p-6 sm:p-7 ${highlighted ? 'bg-card' : ''}`}
              >
                {/* Onerilen plan: ustte turuncu cizgi + etiket (cerceve, golge, buyutme yerine).
                    Etiket ana sayfadakiyle ayni ("Önerilen"); "en çok tercih edilen" dogrulanmis bir veri degildi. */}
                {highlighted && <span className="absolute inset-x-0 top-0 h-0.5 bg-brand-vivid" aria-hidden />}

                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-xl font-medium tracking-[-0.02em]">{p.name}</h2>
                  {highlighted && <p className="font-mono text-vitrin-rail text-brand-vivid">{t('land.pricing.most_popular')}</p>}
                </div>
                {/* Tek satir tanim (plans.ts tagline) — plan kime, ne icin */}
                <p className="mt-2 min-h-10 text-sm leading-5 text-muted-foreground">{p.tagline}</p>

                {/* Fiyat blogu. contactSales (Kurumsal): liste fiyati GOSTERILMEZ — teklifle. */}
                <div className="mt-6 min-h-28">
                  {p.contactSales ? (
                    <>
                      <p className="text-5xl font-[450] tracking-[-0.05em]">{t('land.pric.enterprise_label')}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {locale === 'en' ? 'Scope and price are agreed in a call.' : 'Kapsam ve fiyat görüşmeyle belirlenir.'}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="flex items-baseline gap-1">
                        <span className="text-5xl font-[450] tracking-[-0.05em] tabular-nums">
                          {formatTry(price, locale === 'en' ? 'en' : 'tr')}
                        </span>
                        <span className="text-sm text-muted-foreground">/{per}</span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {locale === 'en' ? 'VAT included' : 'KDV dahil'}
                        {/* Bilgi notu: tahsilat TL; dolar karsiligi yalniz fikir versin diye */}
                        {usdNote && <span className="tabular-nums"> · {usdNote} for reference, billed in TRY</span>}
                      </p>
                      {cycle === 'annual' && (
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                          {locale === 'en' ? 'Monthly average' : 'Aylık ortalama'} {formatTry(monthlyEq, locale === 'en' ? 'en' : 'tr')}
                        </p>
                      )}
                    </>
                  )}
                </div>

                {/* contactSales planlari kart akisina GIRMEZ: "sozlesmeli kurulum"
                    vaadi varken Kurumsal'i PayTR'ye yollamak celiskiydi. API
                    tarafinda da PURCHASABLE_PLAN_IDS ile reddediliyor. */}
                {p.contactSales ? (
                  <a
                    href={`mailto:destek@luvihost.com?subject=${encodeURIComponent(`${p.name} planı — kurulum görüşmesi`)}`}
                    className="v-btn-line mt-2 w-full"
                  >
                    {t('pricing.cta_contact')}
                    <ArrowUpRight className="h-4 w-4" aria-hidden />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => subscribe(p.id)}
                    disabled={loading === p.id || !purchase.open}
                    aria-describedby={purchase.open ? undefined : 'purchase-closed'}
                    className={`mt-2 w-full disabled:cursor-not-allowed disabled:opacity-55 ${highlighted ? 'v-btn' : 'v-btn-line'}`}
                  >
                    {/* Buton satin almayi baslatir; eski etiket ("2 Makale Ücretsiz Dene") hem bunu
                        soylemiyordu hem de makale uretimi olmayan Baslangic kartinda yanlisti. */}
                    {loading === p.id ? t('common.loading') : (
                      <>
                        {t('land.pric.cta_free')}
                        <ArrowUpRight className="h-4 w-4" aria-hidden />
                      </>
                    )}
                  </button>
                )}

                {/* Bu planin olctugu asistanlar — liste API'den (plan.engines), elle yazilmaz */}
                <PlanEngineRow
                  engines={p.engines}
                  label={locale === 'en' ? 'AI assistants measured' : 'Ölçülen AI asistanları'}
                  className="mt-7 border-t border-border pt-6"
                />

                {/* Maddeler plans.ts'ten geliyor — burada ikinci bir liste TUTULMAZ.
                    Onceki sabit liste her plana ayni 8 satiri basiyordu ve iki
                    maddesi ('TR + EN icerik', prompt run sayilari) hicbir calisan
                    ozellige dayanmiyordu. */}
                {p.inheritsLabel && (
                  <p className="mt-5 text-sm text-muted-foreground">
                    {p.inheritsLabel}
                  </p>
                )}
                <PlanFeatureList features={p.features ?? []} className={p.inheritsLabel ? 'mt-3' : 'mt-5'} />
              </div>
            );
          })}
        </div>

        {/* Dipnot: "çalıştırma" biriminin tanimi ve paketler arasi asistan/makale ayrimi — ana
            sayfadaki fiyat bolumuyle AYNI metin (public-docs.spec.ts denetler). Kart maddeleri
            "ayda en fazla N çalıştırma" der; birimin ne oldugu burada yazili olmali. */}
        <p className="mt-8 max-w-4xl text-sm leading-relaxed text-muted-foreground">{t('land.pric.footer_note')}</p>
        <p className="mt-3 text-sm text-muted-foreground">{t('pricing.security_note')}</p>
      </VitrinBand>
    </div>
  );
}
