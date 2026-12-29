import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { EMAIL_NOT_SENT_STATUSES, EmailService } from './email.service.js';
import { checkoutTestModeOn } from '../billing/checkout-mode.js';
import { hasEverPaid } from '../billing/ever-paid.js';
import { eskiFiyatBilgisi } from './grandfathering.js';
import { acquireCronLock } from '../common/cron-lock.js';
import { weeklySiteSummary } from '../analytics/gsc-aggregate.js';
import { loadWeeklyAiSummary, weeklySummaryPanelUrl } from '../audit/weekly-ai-summary.js';

/**
 * "Deneme süren doldu" e-postasi deneme bittikten sonra en fazla bu kadar gun icinde gider.
 *
 * NEDEN PENCERE (tek gun degil): gorev bir gun calismazsa (dagitim, yeniden baslatma) e-posta
 * kaybolmasin. Bir kez gitmesini e-posta kaydi saglar (EmailCron.trialExpiredDue), pencere degil.
 * Pencerenin disinda kalan hesap (or. bu baglanti canliya alindiginda denemesi haftalar once
 * bitmis olan) gec kalmis bir "süren doldu" e-postasi ALMAZ.
 */
export const TRIAL_EXPIRED_WINDOW_DAYS = 3;

/** Deneme `now`dan once bitti ve bitisinin uzerinden pencere kadar gun gecmedi */
export function trialJustExpired(trialEndsAtMs: number, nowMs: number): boolean {
  const gecen = nowMs - trialEndsAtMs;
  return gecen >= 0 && gecen < TRIAL_EXPIRED_WINDOW_DAYS * 86400000;
}

/**
 * Email otomasyon cron'ları:
 *  - Welcome series (gün 1, 3, 7)
 *  - Trial expiry warnings (gün 11, 13)
 *  - Trial expired (deneme bittikten sonraki ilk calismada, bir kez)
 *  - Weekly reports (Pazartesi 09:00)
 *  - Aylik rapor ayri dosyada: analytics/monthly-report.cron.ts
 *
 * HER CRON KILITLI (common/cron-lock.ts): API ve worker ayni AppModule'u
 * bootstrap ettigi icin @Cron iki proseste birden tetikleniyor; kilitsiz her
 * kullanici her e-postayi IKI KEZ aliyordu.
 */
@Injectable()
export class EmailCron {
  private readonly log = new Logger(EmailCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  /** Her gün 09:00 — welcome series + trial warnings */
  @Cron(CronExpression.EVERY_DAY_AT_9AM)
  async dailyEmails() {
    if (!(await acquireCronLock(this.prisma, 'email-daily', 'daily'))) return;
    const now = Date.now();
    const day = 86400000;

    const users = await this.prisma.user.findMany({
      where: {
        plan: 'TRIAL',
        emailVerified: { not: null },
      },
    });

    let sent = 0;
    for (const u of users) {
      const ageMs = now - u.createdAt.getTime();
      const ageDays = Math.floor(ageMs / day);

      try {
        if (ageDays === 1) {
          await this.email.send({ userId: u.id, to: u.email, template: 'welcome_day1', data: { name: u.name } });
          sent++;
        } else if (ageDays === 3) {
          await this.email.send({ userId: u.id, to: u.email, template: 'welcome_day3', data: { name: u.name } });
          sent++;
        } else if (ageDays === 7) {
          await this.email.send({ userId: u.id, to: u.email, template: 'welcome_day7', data: { name: u.name } });
          sent++;
        }

        // Trial expiry. Metin "deneme bitince ne olur"u dogru soylemeli: hesap ancak satin
        // alma ACIKKEN salt okunur olur (billing/trial-policy.ts trialAccess). PayTR test
        // modunda yalniz yonetici odeyebilir; o zaman kilit yok, metin de kilit demez.
        // Yonetici hicbir modda salt okunur olmaz (trialAccess ve kapi yoneticiyi muaf
        // tutar): eskiden test modunda yoneticiye "salt okunur olur" yaziliyordu.
        if (u.trialEndsAt) {
          const daysLeft = Math.ceil((u.trialEndsAt.getTime() - now) / day);
          const readOnlyAtEnd = u.role !== 'ADMIN' && !checkoutTestModeOn();
          if (daysLeft === 3) {
            await this.email.send({ userId: u.id, to: u.email, template: 'trial_expiry_d11', data: { name: u.name, readOnlyAtEnd } });
            sent++;
          } else if (daysLeft === 1) {
            await this.email.send({ userId: u.id, to: u.email, template: 'trial_expiry_d13', data: { name: u.name, readOnlyAtEnd } });
            sent++;
          } else if (u.role !== 'ADMIN' && trialJustExpired(u.trialEndsAt.getTime(), now) && (await this.trialExpiredDue(u.id))) {
            // Deneme BITTI. Sablon 15.11.2026'ya kadar hic gonderilmiyordu (gonderen kod yoktu).
            // Yonetici deneme kurallarina takilmaz (trialAccess), "süren doldu" e-postasi da almaz.
            // d13 ile cakismaz: sure dolunca daysLeft <= 0 olur.
            await this.email.send({ userId: u.id, to: u.email, template: 'trial_expired', data: { name: u.name, readOnlyAtEnd } });
            sent++;
          }
        }
      } catch (err: any) {
        this.log.error(`Email gönderilemedi (${u.id}): ${err.message}`);
      }
    }

    if (sent > 0) this.log.log(`${sent} daily email gönderildi`);
  }

  /**
   * "Deneme süren doldu" bu hesaba gonderilmeli mi: daha once GITMEDIYSE ve hesap hic odeme
   * yapmadiysa.
   *
   *  - Bir kez: pencere (TRIAL_EXPIRED_WINDOW_DAYS) birkac gun acik; ikinci gun yeniden gitmesin.
   *    Gitmemis sayilan kayitlar (saglayici yok / hata) engel degildir, ertesi gun yeniden denenir.
   *  - Eski musteri: plani TRIAL'a dusmus ama PAID faturasi olan hesap bir deneme hesabi degildir
   *    (billing/ever-paid.ts); ona "deneme süren doldu" denmez.
   *
   * Yalniz denemesi pencere icinde bitmis hesap icin sorulur (gunde birkac hesap).
   */
  private async trialExpiredDue(userId: string): Promise<boolean> {
    const onceki = await this.prisma.emailLog.findFirst({
      where: { userId, template: 'trial_expired', status: { notIn: [...EMAIL_NOT_SENT_STATUSES] } },
      select: { id: true },
    });
    if (onceki) return false;
    return !(await hasEverPaid(this.prisma, userId));
  }

  /** Pazartesi 09:00 — haftalık rapor */
  @Cron('0 9 * * 1')
  async weeklyReports() {
    if (!(await acquireCronLock(this.prisma, 'email-weekly-report', 'weekly'))) return;
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000);
    // Rapor mailindeki karsilastirma ve gunluk grafik: SITENIN SON 7 VERI GUNU
    // ve hemen onceki 7 gun (weeklySiteSummary). GSC ~2-3 gun gecikmeli oldugu
    // icin bugunden geriye 7 gun saymak "bu hafta"yi 4 gune dusuruyordu;
    // 21 gun cekilir ki iki tam hafta gecikmeyle birlikte sigsin.
    const snapshotSince = new Date(Date.now() - 21 * 86400000);

    const users = await this.prisma.user.findMany({
      where: {
        subscriptionStatus: { in: ['ACTIVE', 'TRIAL'] },
        sites: { some: { status: 'ACTIVE' } },
      },
      include: {
        sites: {
          where: { status: 'ACTIVE' },
          include: {
            articles: { where: { publishedAt: { gte: sevenDaysAgo } } },
            analyticsSnapshots: {
              where: { date: { gte: snapshotSince } },
              orderBy: { date: 'asc' },
            },
          },
        },
      },
    });

    let sent = 0;
    for (const u of users) {
      try {
        let totalClicks = 0;
        let totalImpressions = 0;
        let articlesPublished = 0;
        // Pozisyon GOSTERIMLE AGIRLIKLI (gunlerin duz ortalamasi degil)
        let positionWeight = 0;
        let topArticle: any = null;

        // Gunluk tiklama serisi — mailde sutun grafik olarak ciziliyor.
        // Tarih -> toplam; birden fazla site varsa gunler toplaniyor.
        const gunlukTiklama = new Map<string, number>();
        let oncekiHaftaTiklama = 0;
        // Her verili site onceki haftada da en az bu hafta kadar gunle
        // olculduyse karsilastirilir; biri eksikse fark hic verilmez.
        let karsilastirilabilir = true;
        let veriliSite = 0;
        let ilkGun: string | null = null;
        let sonGun: string | null = null;

        for (const site of u.sites) {
          articlesPublished += site.articles.length;
          const hafta = weeklySiteSummary(site.analyticsSnapshots);
          if (hafta && hafta.coveredDays > 0) {
            veriliSite++;
            totalClicks += hafta.clicks;
            totalImpressions += hafta.impressions;
            positionWeight += hafta.position * hafta.impressions;
            oncekiHaftaTiklama += hafta.prevClicks;
            if (!hafta.comparable) karsilastirilabilir = false;
            for (const d of hafta.daily) gunlukTiklama.set(d.date, (gunlukTiklama.get(d.date) ?? 0) + d.clicks);
            if (!ilkGun || hafta.current.from < ilkGun) ilkGun = hafta.current.from;
            if (!sonGun || hafta.current.to > sonGun) sonGun = hafta.current.to;
          }
          for (const a of site.articles) {
            const m = (a.performanceMetrics as any) ?? {};
            if (!topArticle || (m.clicks ?? 0) > (topArticle.clicks ?? 0)) {
              topArticle = { title: a.title, clicks: m.clicks ?? 0 };
            }
          }
        }

        // AI gorunurluk ozeti (weekly-ai-summary.ts): sitenin SON olcumu, yeni olcum kosulmaz.
        // Hic olcumu olmayan site listede yer almaz. Okuma hatasi e-postayi durdurmaz.
        const aiSites: Array<Record<string, unknown>> = [];
        for (const site of u.sites) {
          try {
            const ozet = await loadWeeklyAiSummary(this.prisma as any, site);
            if (ozet) aiSites.push({ ...ozet, panelUrl: weeklySummaryPanelUrl(site.id) });
          } catch (err: any) {
            this.log.warn(`Weekly report AI özeti ${site.id}: ${String(err?.message ?? err).slice(0, 160)}`);
          }
        }

        // Aktivite yoksa email atma
        if (totalImpressions === 0 && articlesPublished === 0 && aiSites.length === 0) continue;

        await this.email.send({
          userId: u.id,
          to: u.email,
          template: 'weekly_report',
          data: {
            name: u.name,
            articlesPublished,
            // Search Console verisi olmayan hesapta tiklama / gosterim "0" degil olculmedi (null):
            // sablon arama kartini hic cizmez (olculemeyen sey 0 gosterilmez)
            totalClicks: veriliSite > 0 ? totalClicks : null,
            totalImpressions: veriliSite > 0 ? totalImpressions : null,
            avgPosition: totalImpressions > 0 ? (positionWeight / totalImpressions).toFixed(1) : null,
            aiSites,
            topArticle,
            // Hangi gunlerin verisi oldugu — "bu hafta" GSC gecikmesiyle kayar
            ...(ilkGun && sonGun ? { dataFrom: ilkGun, dataTo: sonGun } : {}),
            // Onceki hafta HIC (ya da daha az gunle) olculduyse prevClicks
            // GONDERILMEZ; sablon o zaman fark yerine "gecen hafta olcum yok"
            // yaziyor. 0 gondermek "sifirdan buraya geldik" yalanini uretirdi.
            ...(veriliSite > 0 && karsilastirilabilir ? { prevClicks: oncekiHaftaTiklama } : {}),
            clicksSeries: [...gunlukTiklama.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([, n]) => n),
          },
        });
        sent++;
      } catch (err: any) {
        this.log.error(`Weekly report ${u.id}: ${err.message}`);
      }
    }

    this.log.log(`${sent} haftalık rapor gönderildi`);
  }

  /**
   * 2026-05 Premium Pricing — Grandfathering uyari sistemi.
   * Her gün 10:00'da çalışır:
   *  - grandfatheredUntil 30 gün sonra olan: 30 gün uyari email
   *  - grandfatheredUntil bugün geçen: yeni fiyat aktif email + DB temizle
   */
  @Cron('0 10 * * *')
  async grandfatheringNotifications() {
    if (!(await acquireCronLock(this.prisma, 'email-grandfathering', 'daily'))) return;
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 86400000);
    const in29Days = new Date(now.getTime() + 29 * 86400000);

    // ─── 30 gün uyari ──────────────────────────────────────────────
    // grandfatheredUntil 29-30 gün aralığında olanlar (cron günde 1 çalışsa da kaçırma)
    const expiringSoon = await this.prisma.user.findMany({
      where: {
        grandfatheredUntil: { gte: in29Days, lte: in30Days } as any,
        emailVerified: { not: null },
      },
    });

    // Yeni fiyat TEK KAYNAKTAN: plans.ts (sabit TL, KDV dahil — 24.12.2026'dan beri kurla cevrilmez).
    // Eskiden sabit TL tablosu vardi (PRO 4999) — gercek fiyatin ~3'te biri. Bkz. grandfathering.ts
    let warnSent = 0;
    for (const u of expiringSoon) {
      const bilgi = eskiFiyatBilgisi(u.plan);
      if (!bilgi) { this.log.warn(`grandfathering_expiring atlandi ${u.id}: ucretli plan degil (${u.plan})`); continue; }
      const legacyPrice = (u as any).legacyMonthlyPriceTry ?? 0;
      try {
        await this.email.send({
          userId: u.id,
          to: u.email,
          template: 'grandfathering_expiring',
          data: {
            name: u.name,
            expiryDateText: (u as any).grandfatheredUntil?.toLocaleDateString('tr-TR', {
              year: 'numeric', month: 'long', day: 'numeric',
            }) ?? '',
            legacyPriceTry: legacyPrice,
            newPriceTry: bilgi.yeniFiyatTry,
            planName: bilgi.planAdi,
            features: bilgi.ozellikler,
          },
        });
        warnSent++;
      } catch (err: any) {
        this.log.error(`grandfathering_expiring ${u.id}: ${err.message}`);
      }
    }

    // ─── Bugün gracefully expired olanlar ──────────────────────────
    // grandfatheredUntil bugün veya geçmişte + henüz "geçti" olarak işaretlenmemiş
    const justExpired = await this.prisma.user.findMany({
      where: {
        grandfatheredUntil: { lte: now, gt: new Date(now.getTime() - 86400000) } as any,
        emailVerified: { not: null },
      },
    });

    let expiredSent = 0;
    for (const u of justExpired) {
      const bilgi = eskiFiyatBilgisi(u.plan);
      const legacyPrice = (u as any).legacyMonthlyPriceTry ?? 0;
      try {
        // Ucretli plan degilse (or. denemeye dusmus) "yeni fiyat aktif" e-postasi anlamsiz; yalniz kayit temizlenir
        if (bilgi) await this.email.send({
          userId: u.id,
          to: u.email,
          template: 'grandfathering_expired',
          data: {
            name: u.name,
            legacyPriceTry: legacyPrice,
            newPriceTry: bilgi.yeniFiyatTry,
            planName: bilgi.planAdi,
          },
        });
        // Grandfathering bilgisini temizle — yeni fiyat aktif
        await this.prisma.user.update({
          where: { id: u.id },
          data: { grandfatheredUntil: null, legacyMonthlyPriceTry: null } as any,
        });
        if (bilgi) expiredSent++;
      } catch (err: any) {
        this.log.error(`grandfathering_expired ${u.id}: ${err.message}`);
      }
    }

    if (warnSent + expiredSent > 0) {
      this.log.log(`Grandfathering: ${warnSent} uyari + ${expiredSent} expired email gönderildi`);
    }
  }
}
