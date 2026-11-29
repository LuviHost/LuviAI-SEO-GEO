import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { OAuthFlowError } from './oauth-state.js';

/**
 * "Slack'e ekle" — musteri RanksUp'i kendi Slack calisma alanina ekler, bir kanal secer;
 * haftalik AI gorunurluk ozeti ve olay bildirimleri o kanala duser (29.11.2026).
 *
 * TEK YONLU: yalniz `incoming-webhook` izni istenir. Slack oauth.v2.access cevabindaki
 * `incoming_webhook.url` sitenin notifyWebhookUrl'ine yazilir (mevcut webhook-notifier
 * kullanir); erisim anahtari (access_token) SAKLANMAZ — kanala mesaj atmak disinda bir
 * isimiz yok. Kaynak: Slack "Sending messages using incoming webhooks" (incoming-webhook
 * izni, kullanici kanal secer, cevapta incoming_webhook {url, channel, channel_id,
 * configuration_url}) ve "Installing with OAuth" (redirect_uri https olmali):
 *   https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks
 *   https://docs.slack.dev/authentication/installing-with-oauth
 *
 * State: GSC/GA ile ayni tek kullanimlik, oturuma bagli nonce (oauth-state.ts, provider 'slack').
 * Anahtarlar (SLACK_CLIENT_ID / SLACK_CLIENT_SECRET) yoksa ozellik kapali: panel dugmeyi
 * gostermez, uclar 400 doner.
 */
export const SLACK_SCOPES = 'incoming-webhook';
const SLACK_AUTHORIZE = 'https://slack.com/oauth/v2/authorize';
const SLACK_TOKEN = 'https://slack.com/api/oauth.v2.access';
const SLACK_TIMEOUT_MS = 10_000;

/** Slack'in verdigi gelen webhook adresi bu kalipta; baska adres kaydedilmez */
export function isSlackWebhookUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 500) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'hooks.slack.com' && u.pathname.startsWith('/services/');
  } catch {
    return false;
  }
}

/** Panelde gosterilen baglanti adi: "#kanal (Calisma alani)" */
export function slackConnectionLabel(channel: unknown, team: unknown): string | null {
  const kanal = typeof channel === 'string' ? channel.trim() : '';
  const alan = typeof team === 'string' ? team.trim() : '';
  if (!kanal && !alan) return null;
  const k = kanal ? (kanal.startsWith('#') || kanal.startsWith('@') ? kanal : `#${kanal}`) : '';
  return (k && alan ? `${k} (${alan})` : k || alan).slice(0, 200);
}

@Injectable()
export class SlackOAuthService {
  private readonly log = new Logger(SlackOAuthService.name);

  constructor(private readonly prisma: PrismaService) {}

  isConfigured(): boolean {
    return !!process.env.SLACK_CLIENT_ID?.trim() && !!process.env.SLACK_CLIENT_SECRET?.trim();
  }

  redirectUri(): string {
    const base = (process.env.API_BASE_URL ?? 'https://ranksup.ai').replace(/\/+$/, '');
    return `${base}/api/auth/slack/callback`;
  }

  buildAuthorizationUrl(state: string): string {
    const q = new URLSearchParams({
      client_id: process.env.SLACK_CLIENT_ID?.trim() ?? '',
      scope: SLACK_SCOPES,
      redirect_uri: this.redirectUri(),
      state,
    });
    return `${SLACK_AUTHORIZE}?${q.toString()}`;
  }

  /**
   * Kodu takas eder, gelen webhook adresini siteye yazar ve kanala bir "baglandi" mesaji atar.
   * Ham Slack cevabi disari cikmaz (OAuthFlowError kodlari).
   */
  async completeConnection(siteId: string, code: string): Promise<{ label: string | null }> {
    let body: any = null;
    try {
      const res = await fetch(SLACK_TOKEN, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.SLACK_CLIENT_ID?.trim() ?? '',
          client_secret: process.env.SLACK_CLIENT_SECRET?.trim() ?? '',
          code,
          redirect_uri: this.redirectUri(),
        }).toString(),
        signal: AbortSignal.timeout(SLACK_TIMEOUT_MS),
      });
      body = await res.json().catch(() => null);
    } catch (err: any) {
      throw new OAuthFlowError('token_exchange_failed', undefined, String(err?.message ?? err).slice(0, 120));
    }
    if (!body?.ok) {
      // Slack hata kodu (invalid_code, bad_redirect_uri...) yalniz loga; sir icermez
      this.log.warn(`Slack oauth.v2.access reddetti: ${String(body?.error ?? 'bilinmiyor').slice(0, 60)}`);
      throw new OAuthFlowError('token_exchange_failed');
    }
    const hook = body.incoming_webhook;
    if (!hook || !isSlackWebhookUrl(hook.url)) throw new OAuthFlowError('scope_not_granted');

    const label = slackConnectionLabel(hook.channel, body.team?.name);
    await this.prisma.site.update({
      where: { id: siteId },
      data: { notifyWebhookUrl: hook.url, notifyWebhookKind: 'slack', notifyWebhookLabel: label },
      select: { id: true },
    });
    await this.welcome(hook.url);
    return { label };
  }

  /** Kanala ilk mesaj — en iyi caba; basarisizlik baglantiyi bozmaz */
  private async welcome(url: string): Promise<void> {
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: '*RanksUp bu kanala bağlandı.* Haftalık AI görünürlük özeti her Pazartesi 09:00\'da buraya gelecek; görünürlükte büyük düşüş ya da yükseliş olursa da haber vereceğiz.',
        }),
        signal: AbortSignal.timeout(SLACK_TIMEOUT_MS),
      });
    } catch (err: any) {
      this.log.warn(`Slack karşılama mesajı gönderilemedi: ${String(err?.message ?? err).slice(0, 120)}`);
    }
  }
}
