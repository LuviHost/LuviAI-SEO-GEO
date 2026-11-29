import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { acquireCronLock } from '../common/cron-lock.js';
import { WebhookNotifierService } from './webhook-notifier.service.js';
import {
  loadWeeklyAiSummary,
  weeklySummaryDiscord,
  weeklySummaryPanelUrl,
  weeklySummarySlack,
  weeklySummaryTitle,
} from './weekly-ai-summary.js';

/**
 * Pazartesi 09:00 (Istanbul) — Slack / Discord webhook'u tanimli her aktif siteye haftalik AI
 * gorunurluk ozeti (weekly-ai-summary.ts). Son olcumu gosterir, yeni olcum KOSMAZ (maliyet yok).
 * Hic olcumu olmayan site atlanir. Ayni ozet haftalik rapor e-postasinda da var (email.cron).
 */
@Injectable()
export class WeeklyAiSummaryCron {
  private readonly log = new Logger(WeeklyAiSummaryCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly webhook: WebhookNotifierService,
  ) {}

  @Cron('0 9 * * 1', { timeZone: 'Europe/Istanbul' })
  async run(): Promise<void> {
    // API iki proseste bootstrap ediliyor: kilitsiz her ozet iki kez giderdi (email.cron notu)
    if (!(await acquireCronLock(this.prisma, 'weekly-ai-summary-webhook', 'weekly'))) return;
    const sites = await this.prisma.site.findMany({
      where: { status: 'ACTIVE' as any, notifyWebhookUrl: { not: null } },
      select: { id: true, name: true, brandDisplay: true },
    });
    let sent = 0;
    for (const site of sites) {
      try {
        if (await this.sendForSite(site)) sent++;
      } catch (err: any) {
        this.log.warn(`[${site.id}] Haftalık AI özeti gönderilemedi: ${String(err?.message ?? err).slice(0, 200)}`);
      }
    }
    this.log.log(`Haftalık AI özeti: ${sites.length} webhook'lu site, ${sent} gönderildi`);
  }

  /** Tek site; ozet yoksa (hic olcum yok) ya da webhook reddettiyse false */
  async sendForSite(site: { id: string; name: string; brandDisplay?: string | null }): Promise<boolean> {
    const summary = await loadWeeklyAiSummary(this.prisma as any, site);
    if (!summary) return false;
    const url = weeklySummaryPanelUrl(site.id);
    const res = await this.webhook.notify({
      siteId: site.id,
      siteName: summary.siteName,
      event: 'weekly_summary',
      title: weeklySummaryTitle(summary),
      message: weeklySummarySlack(summary, url),
      discordMessage: weeklySummaryDiscord(summary),
      url,
    });
    if (!res.ok) this.log.warn(`[${site.id}] Haftalık AI özeti webhook hatası: ${res.error ?? 'bilinmiyor'}`);
    return res.ok;
  }
}
