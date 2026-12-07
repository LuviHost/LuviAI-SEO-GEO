'use client';

import { useEffect, useState } from 'react';
import { bicimDili } from '@/lib/ceviri/durum';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import {
  CheckCircle2, AlertCircle, Clock, XCircle, ArrowUpRight, Receipt, TrendingUp, Crown,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { SectionHeader } from '@/components/ui/section-header';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/empty-state';
import { cn } from '@/lib/utils';
import { billingArticleUsage } from '@/lib/article-quota';
import { PURCHASE_CONTACT_EMAIL, purchaseState } from '@/lib/checkout-availability';
import { DeleteAccountSection } from './delete-account-section';

/**
 * Abonelik & faturalama — panelin sakin diliyle (Ekim 2026).
 *
 * FIYAT: plan.monthly USD'dir (billing.service toDefinition: monthly = monthly_usd).
 * Eskiden "₺{monthly} KDV dahil" yaziyordu — Pro'da $349, ekranda "₺349" demekti.
 * Artik: eski fiyati korunan kullaniciya legacyMonthlyPriceTry (TL), digerlerine USD +
 * "TL tutari odeme anindaki kurla hesaplanir" (plans.ts sozlesmesi).
 *
 * IPTAL: paytr.cancelSubscription durumu CANCELED yapar; plan odenen donemin sonunda
 * (periodEnd = son odenen fatura + dongu) QuotaService.expireCanceledSubscriptions ile
 * TRIAL'a duser. Iade otomatik degil.
 *
 * KULLANIM: /current'in articleQuota alanindan, PLANA gore (lib/article-quota.ts
 * billingArticleUsage). Deneme hakki omur boyudur, "bu ay / aylik kota" denmez.
 */

export default function BillingPage() {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const [current, setCurrent] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [loadError, setLoadError] = useState(false);


  useEffect(() => {
    if (status === 'loading') return;
    if (!userId) { setLoading(false); return; }
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
    // /quota artik okunmuyor: icerik kullanimi /current'in articleQuota alanindan (gercek
    // sayac). /quota'nin limit - remaining farki sayac limiti astiginda yanlis kullanim veriyordu.
    Promise.all([
      fetch(`${apiBase}/api/billing/users/${userId}/current`, { credentials: 'include' }).then((r) => r.json()),
      fetch(`${apiBase}/api/billing/users/${userId}/invoices`, { credentials: 'include' }).then((r) => r.json()),
    ])
      .then(([c, i]) => {
        setCurrent(c);
        setInvoices(Array.isArray(i) ? i : []);
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [userId, status]);

  const cancel = async () => {
    if (!userId) return;
    setCancelling(true);
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
    try {
      const res = await fetch(`${apiBase}/api/billing/users/${userId}/cancel`, {
        method: 'POST',
        credentials: 'include',
      });
      // Eskiden yanit kontrol edilmeden "iptal edildi" deniyordu
      if (!res.ok) throw new Error(`İptal tamamlanamadı (${res.status}). Tekrar dene ya da destek ekibine yaz.`);
      toast.success('Aboneliğin iptal edildi');
      location.reload();
    } catch (err: any) {
      toast.error(err.message);
      setCancelling(false);
    }
  };

  const header = <PageHeader title="Abonelik ve faturalar" description="Planını, içerik kullanımını ve faturalarını gör." />;

  if (loading) {
    return (
      <div className="space-y-6">
        {header}
        <Skeleton className="h-56 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
      </div>
    );
  }

  if (!current || loadError) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={AlertCircle}
          accent="rose"
          title="Abonelik bilgisi alınamadı"
          description="Bağlantı kesilmiş ya da oturumun sona ermiş olabilir. Sayfayı yenile; sorun sürerse yeniden giriş yap."
          primary={{ label: 'Sayfayı yenile', onClick: () => location.reload() }}
        />
        {/* Abonelik bilgisi gelmese de hesap silme erişilebilir kalmalı */}
        {userId && <DeleteAccountSection />}
      </div>
    );
  }

  const plan = current.plan;
  // Deneme plani (suresi dolmus ya da dusen abonelik dahil) omur boyu hak; ucretli plan aylik kota
  const usage = billingArticleUsage(current);
  const isActive = current.status === 'ACTIVE';
  const isTrial = current.status === 'TRIAL';
  const legacyTry = Number(current.legacyMonthlyPriceTry ?? 0);
  const isCanceled = current.status === 'CANCELED';
  const periodEnd = current.periodEnd ? new Date(current.periodEnd) : null;
  // Geçmişte kalmış dönem sonu "bitiyor" diye gösterilmez (otomatik yenileme yok; aktif
  // abonelikte dönem dolmuş olabilir). İptalde geçmiş tarih = bu gece düşer.
  const periodEndFuture = periodEnd !== null && periodEnd.getTime() > Date.now();
  const autoRenew = !!current.autoRenew;
  const failCount = Number(current.renewalFailCount ?? 0);
  const isPastDue = current.status === 'PAST_DUE';
  // Kartı kayıtlı olmayan abone: dönem sonuna 3 gün kala ya da geçtiyse elle yenilemeli
  const needsManualRenewal = (isActive || isPastDue) && !autoRenew && !current.renewalExempt && periodEnd !== null
    && periodEnd.getTime() - Date.now() < 3 * 86_400_000;
  const periodEndAnyText = periodEnd
    ? periodEnd.toLocaleDateString(bicimDili(), { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  const periodEndText = periodEndFuture
    ? periodEnd!.toLocaleDateString(bicimDili(), { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  const usd = Number(plan?.monthly ?? 0);
  // Satin alma acik mi — /current checkout alani (PayTR test modunda yalniz yonetici acik)
  const purchase = purchaseState({ account: current.checkout });

  return (
    <div className="space-y-6">
      {header}

      {/* Plan */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-border text-muted-foreground" aria-hidden>
              <Crown className="h-5 w-5" />
            </span>
            <div>
              <p className="v-rail">Mevcut planın</p>
              <h2 className="mt-1 text-metric-lg">{plan?.name ?? 'Ücretsiz'}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={current.status} />
                {isTrial && current.trialEndsAt && (
                  <span className="text-label text-muted-foreground">
                    Deneme {new Date(current.trialEndsAt).toLocaleDateString(bicimDili())} tarihinde bitiyor
                  </span>
                )}
                {isActive && autoRenew && periodEndText && (
                  <span className="text-label text-muted-foreground">Otomatik yenileme açık · sonraki ödeme {periodEndText}</span>
                )}
                {isActive && !autoRenew && periodEndText && (
                  <span className="text-label text-muted-foreground">Ödenen dönem {periodEndText} tarihinde bitiyor</span>
                )}
              </div>
            </div>
          </div>

          {(legacyTry > 0 || usd > 0) && (
            <div className="sm:text-right">
              <p className="text-metric-lg tabular-nums">
                {legacyTry > 0 ? `₺${legacyTry.toLocaleString(bicimDili())}` : `$${usd.toLocaleString('en-US')}`}
                <span className="ml-1 text-sm font-normal tracking-normal text-muted-foreground">/ ay</span>
              </p>
              <p className="mt-1 text-label font-normal text-muted-foreground">
                {legacyTry > 0 ? 'Eski fiyatın korunuyor' : 'TL tutarı ödeme anındaki kurla hesaplanır'}
              </p>
            </div>
          )}
        </div>

        {isPastDue && failCount > 0 && (
          <p className="mt-5 rounded-md border border-danger/30 bg-danger/5 px-4 py-3 text-sm">
            Yenileme ödemesi kayıtlı kartından alınamadı ({failCount}/3 deneme). Yarın tekrar deneyeceğiz;
            3 denemede de alınamazsa hesabın deneme düzeyine geçer. Kartını değiştirmek için{' '}
            <Link href="/pricing" className="font-medium underline underline-offset-2">aboneliği yeniden başlat</Link>.
          </p>
        )}

        {needsManualRenewal && !(isPastDue && failCount > 0) && (
          <p className="mt-5 rounded-md border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
            Ödenen dönemin {periodEndFuture ? <><strong className="font-medium">{periodEndAnyText}</strong> tarihinde bitiyor</> : 'sona erdi'} ve kayıtlı kartın yok.
            Yenilemezsen hesabın 7 gün içinde deneme düzeyine geçer.{' '}
            <Link href="/pricing" className="font-medium underline underline-offset-2">Aboneliği yenile</Link>
            {/* Otomatik yenileme vaadi yalniz ozellik acikken (API /current recurringEnabled,
                PAYTR_RECURRING_ENABLED). Kapaliyken kart kaydedilemez; yenileme elle yapilir
                ve renewal-policy donem sonundan 3 gun once hatirlatma e-postasi gonderir. */}
            {current.recurringEnabled === true
              ? <>{' '}— kartını kaydedersen sonraki dönemler otomatik yenilenir.</>
              : <>{' '}— otomatik yenileme şu an kapalı; her dönem sonunda abonelik sayfasından yenilersin; dönem bitmeden hatırlatma e-postası gelir.</>}
          </p>
        )}

        {isCanceled && (
          <p className="mt-5 rounded-md border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
            {periodEndText
              ? <>Aboneliğin iptal edildi. <strong className="font-medium">{periodEndText}</strong> tarihine kadar tüm özelliklerin açık; sonra hesabın deneme düzeyine geçer.</>
              : <>Aboneliğin iptal edildi; hesabın bu gece deneme düzeyine geçecek.</>}
            {' '}Fikrini değiştirirsen planı yeniden satın alabilirsin.
          </p>
        )}

        {/* Kullanim — plana gore etiket (lib/article-quota.ts billingArticleUsage) */}
        <div className="mt-6 space-y-2 border-t border-border pt-5">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{usage.label}</span>
            <span className="tabular-nums font-medium">{usage.value}</span>
          </div>
          {usage.pct !== null && (
            <div
              className="h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={usage.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={usage.ariaLabel}
            >
              <div
                className={cn(
                  'h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700',
                  usage.pct > 90 ? 'bg-danger' : usage.pct > 70 ? 'bg-warning' : 'bg-foreground',
                )}
                style={{ width: `${usage.pct}%` }}
              />
            </div>
          )}
          {usage.note && (
            <p className={cn('inline-flex items-center gap-1.5 text-label', usage.note.tone === 'warning' ? 'text-warning' : 'text-muted-foreground')}>
              {usage.note.tone === 'warning' && <AlertCircle className="h-3.5 w-3.5" aria-hidden />}
              {usage.note.text}
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/pricing"><TrendingUp className="h-4 w-4" aria-hidden /> Planları karşılaştır</Link>
          </Button>
          {(isActive || isPastDue) && (
            <Button variant="ghost" className="text-danger hover:bg-danger/10 hover:text-danger" onClick={() => setShowCancelDialog(true)}>
              Aboneliği iptal et
            </Button>
          )}
        </div>

        {/* Satin alma kapali (PayTR test modu): plan karsilastirma acik kalir, fiyat
            sayfasindaki satin alma butonlari ayni metinle kilitli. Asil kapi API'de. */}
        {!purchase.open && (
          <p role="status" className="mt-4 rounded-md border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
            {purchase.message}{' '}
            <a href={`mailto:${PURCHASE_CONTACT_EMAIL}`} className="font-medium underline underline-offset-2">
              {PURCHASE_CONTACT_EMAIL}
            </a>
          </p>
        )}
      </Card>

      {/* Faturalar */}
      <section className="space-y-3">
        <SectionHeader title="Fatura geçmişi" description={invoices.length > 0 ? `${invoices.length} kayıt` : undefined} />
        {invoices.length === 0 ? (
          <EmptyState icon={Receipt} title="Henüz fatura yok" description="Bir plan satın aldığında faturaların burada listelenir." />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b text-left font-mono text-vitrin-rail text-muted-foreground">
                    <th className="px-5 py-2.5 font-normal">Tarih</th>
                    <th className="px-5 py-2.5 font-normal">Açıklama</th>
                    <th className="px-5 py-2.5 text-right font-normal">Tutar</th>
                    <th className="px-5 py-2.5 font-normal">Durum</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-5 py-3 tabular-nums text-muted-foreground">{new Date(inv.createdAt).toLocaleDateString(bicimDili())}</td>
                      <td className="px-5 py-3">{inv.description}</td>
                      <td className="px-5 py-3 text-right font-medium tabular-nums">₺{Number(inv.amount).toLocaleString(bicimDili())}</td>
                      <td className="px-5 py-3">
                        <InvoiceStatusBadge
                          status={inv.status === 'PENDING' && Date.now() - new Date(inv.createdAt).getTime() > 86_400_000 ? 'ABANDONED' : inv.status}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </section>

      <CancelDialog
        open={showCancelDialog}
        onCancel={() => setShowCancelDialog(false)}
        onConfirm={cancel}
        loading={cancelling}
        plan={plan?.name}
        periodEndText={periodEndText}
      />

      {/* Hesap silme: uygulama içi silme zorunluluğu (Apple 5.1.1(v)) + KVKK silme hakkı */}
      <DeleteAccountSection />
    </div>
  );
}

const STATUS: Record<string, { label: string; tone: 'success' | 'brand' | 'secondary' | 'danger' | 'warning'; icon: React.ComponentType<{ className?: string }> }> = {
  ACTIVE: { label: 'Aktif', tone: 'success', icon: CheckCircle2 },
  TRIAL: { label: 'Deneme', tone: 'brand', icon: Clock },
  CANCELED: { label: 'İptal edildi', tone: 'secondary', icon: XCircle },
  EXPIRED: { label: 'Süresi doldu', tone: 'danger', icon: AlertCircle },
  PAST_DUE: { label: 'Ödeme gecikti', tone: 'warning', icon: Clock },
};

function StatusBadge({ status }: { status: string }) {
  const m = STATUS[status] ?? { label: status, tone: 'secondary' as const, icon: AlertCircle };
  const Icon = m.icon;
  return <Badge variant={m.tone} className="gap-1"><Icon className="h-3 w-3" aria-hidden />{m.label}</Badge>;
}

const INVOICE_STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'secondary'; icon: React.ComponentType<{ className?: string }> }> = {
  PAID: { label: 'Ödendi', tone: 'success', icon: CheckCircle2 },
  PENDING: { label: 'Bekliyor', tone: 'warning', icon: Clock },
  FAILED: { label: 'Başarısız', tone: 'danger', icon: XCircle },
  REFUNDED: { label: 'İade edildi', tone: 'secondary', icon: ArrowUpRight },
  // 1 günden eski PENDING: ödeme sayfası açılmış ama tamamlanmamış (tahsilat yok)
  ABANDONED: { label: 'Tamamlanmadı', tone: 'secondary', icon: XCircle },
};

function InvoiceStatusBadge({ status }: { status: string }) {
  const m = INVOICE_STATUS[status] ?? { label: status, tone: 'secondary' as const, icon: AlertCircle };
  const Icon = m.icon;
  return <Badge variant={m.tone} className="gap-1"><Icon className="h-3 w-3" aria-hidden />{m.label}</Badge>;
}

function CancelDialog({
  open, onCancel, onConfirm, loading, plan, periodEndText,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  loading: boolean;
  plan?: string;
  periodEndText?: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !loading) onCancel(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Abonelik iptal edilsin mi?</DialogTitle>
          <DialogDescription>
            {plan ? <><strong className="font-medium">{plan}</strong> aboneliğini iptal etmek üzeresin.</> : 'Aboneliğini iptal etmek üzeresin.'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li>
              {periodEndText
                ? <>Ödediğin dönemin sonuna, <strong className="font-medium text-foreground">{periodEndText}</strong> tarihine kadar tüm özelliklerin açık kalır.</>
                : 'Ödenmiş dönemin sona ermiş görünüyor; iptal edersen hesabın bu gece deneme düzeyine geçer.'}
            </li>
            <li>Otomatik yenileme kapanır; kartından başka ödeme alınmaz.</li>
            <li>Dönem bitince hesabın deneme düzeyine geçer; sana onay e-postası gönderilir.</li>
            <li>Sitelerin, içeriklerin ve raporların silinmez.</li>
            <li>Ücret iadesi için destek ekibine yazman gerekir.</li>
          </ul>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={loading}>Vazgeç</Button>
          <Button variant="destructive" onClick={onConfirm} disabled={loading}>
            {loading ? 'İptal ediliyor…' : 'Aboneliği iptal et'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
