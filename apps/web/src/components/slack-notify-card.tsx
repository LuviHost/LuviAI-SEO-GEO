'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { MessageSquare, ChevronDown, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { finishOAuthConnect, slackCallbackErrorText } from '@/lib/oauth-connect';
import { siteHref } from '@/lib/site-routes';

/**
 * Slack / Discord bildirim kanali (29.11.2026) — isteğe bağlı.
 *
 * Haftalik AI gorunurluk ozeti (api audit/weekly-ai-summary.cron.ts, Pazartesi 09:00) ve
 * gorunurluk alarmlari bu kanala gider. Iki yol:
 *  - "Slack'e ekle": Slack izin ekraninda kanal secilir, adres sunucuda kaydedilir
 *    (api auth/slack-oauth.service.ts). Anahtarlar tanimli degilse dugme gorunmez.
 *  - Elle: Slack ya da Discord gelen webhook adresi yapistirilir (PATCH /sites/:id/webhook).
 * Adres bir sirdir ve panele HIC donmez; panel yalniz turunu (notifyWebhookKind) ve
 * Slack'e ekle ile kurulduysa kanal adini (notifyWebhookLabel) gosterir.
 */
export function SlackNotifyCard({ site, onRefresh }: { site: any; onRefresh: () => void }) {
  const siteId: string = site.id;
  const kind: string | null = site.notifyWebhookKind ?? null;
  const label: string | null = site.notifyWebhookLabel ?? null;
  const connected = !!kind;
  const search = useSearchParams();

  const [available, setAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<null | 'connect' | 'test' | 'summary' | 'remove' | 'save'>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualUrl, setManualUrl] = useState('');

  useEffect(() => {
    api.slackAvailable().then((r) => setAvailable(!!r?.available)).catch(() => setAvailable(false));
  }, []);

  // Slack'ten donus: ?slack=connected | finish&k=... | error&slackerror=<kod>
  useEffect(() => {
    const state = search.get('slack');
    if (!state) return;
    const temiz = () => window.history.replaceState({}, '', siteHref(siteId, 'connections'));
    if (state === 'connected') {
      toast.success('Slack bağlandı. Seçtiğin kanala bir karşılama mesajı gönderdik.');
      temiz();
      onRefresh();
    } else if (state === 'finish') {
      const key = search.get('k') ?? '';
      temiz();
      finishOAuthConnect('slack', key)
        .then((r) => { if (r) { toast.success('Slack bağlandı. Seçtiğin kanala bir karşılama mesajı gönderdik.'); onRefresh(); } })
        .catch((err: any) => toast.error(err.message));
    } else if (state === 'error') {
      toast.error(slackCallbackErrorText(search.get('slackerror')));
      temiz();
    }
  }, [search, siteId]);

  const connect = async () => {
    setBusy('connect');
    try {
      const { url } = await api.getSlackAuthUrl(siteId);
      window.location.href = url;
    } catch (err: any) {
      toast.error(err.message);
      setBusy(null);
    }
  };

  const run = async (which: 'test' | 'summary') => {
    setBusy(which);
    try {
      const r = which === 'test' ? await api.testNotifyWebhook(siteId) : await api.sendWeeklySummaryNow(siteId);
      if (r?.ok) toast.success(which === 'test' ? 'Deneme mesajı gönderildi.' : 'Haftalık özet kanala gönderildi.');
      else toast.error(r?.error ?? 'Gönderilemedi.');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!confirm('Bildirim kanalı bağlantısını kaldırmak istediğine emin misin? Haftalık özet bu kanala artık gelmez.')) return;
    setBusy('remove');
    try {
      await api.setNotifyWebhook(siteId, '', null);
      toast.success('Bağlantı kaldırıldı.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const saveManual = async () => {
    const url = manualUrl.trim();
    if (!url) return;
    const detected: 'slack' | 'discord' | null = /discord(app)?\.com\/api\/webhooks/i.test(url)
      ? 'discord'
      : /hooks\.slack\.com\//i.test(url) ? 'slack' : null;
    setBusy('save');
    try {
      await api.setNotifyWebhook(siteId, url, detected);
      toast.success('Webhook adresi kaydedildi. "Deneme mesajı" ile kontrol edebilirsin.');
      setManualUrl('');
      setManualOpen(false);
      onRefresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const baglantiMetni = kind === 'discord'
    ? 'Discord kanalına bağlı'
    : label
      ? `Slack: ${label}`
      : 'Slack kanalına bağlı (elle girilen adres)';

  return (
    <Card>
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-border text-muted-foreground">
              <MessageSquare className="h-[18px] w-[18px]" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="text-panel-3">Slack bildirimleri</div>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                İsteğe bağlı. Haftalık AI görünürlük özeti her Pazartesi 09:00&apos;da, görünürlükte büyük değişiklik olduğunda da
                anında seçtiğin kanala gelir. Özet son ölçümünü gösterir; yeni ölçüm yapmaz.
              </p>
              {connected && <p className="mt-2 text-sm font-medium">{baglantiMetni}</p>}
            </div>
          </div>
          {!connected && available && (
            <Button size="sm" onClick={connect} disabled={busy !== null}>
              {busy === 'connect' && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Slack&apos;e ekle
            </Button>
          )}
        </div>

        {connected ? (
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button size="sm" variant="outline" onClick={() => run('summary')} disabled={busy !== null}>
              {busy === 'summary' && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Özeti şimdi gönder
            </Button>
            <Button size="sm" variant="outline" onClick={() => run('test')} disabled={busy !== null}>
              {busy === 'test' && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Deneme mesajı
            </Button>
            <Button size="sm" variant="ghost" onClick={remove} disabled={busy !== null}>
              Bağlantıyı kaldır
            </Button>
          </div>
        ) : (
          <div className="border-t pt-4 text-sm">
            <button
              type="button"
              className="inline-flex items-center text-muted-foreground hover:text-foreground"
              onClick={() => setManualOpen((v) => !v)}
              aria-expanded={manualOpen}
            >
              {available ? 'Ya da webhook adresini elle gir (Slack veya Discord)' : 'Slack ya da Discord webhook adresini gir'}
              <ChevronDown className={cn('ml-1 h-3.5 w-3.5 transition-transform', manualOpen && 'rotate-180')} />
            </button>
            {manualOpen && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Input
                  className="min-w-0 flex-1 basis-72 font-mono text-xs"
                  placeholder="https://hooks.slack.com/services/… ya da https://discord.com/api/webhooks/…"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  aria-label="Webhook adresi"
                />
                <Button size="sm" onClick={saveManual} disabled={busy !== null || !manualUrl.trim()}>
                  {busy === 'save' && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  Kaydet
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
