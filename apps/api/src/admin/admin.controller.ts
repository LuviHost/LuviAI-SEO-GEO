import { BadRequestException, Body, Controller, ForbiddenException, Get, Logger, NotFoundException, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AdminService } from './admin.service.js';
import { EmailService, type EmailTemplate } from '../email/email.service.js';
import { AiCitationService } from '../audit/ai-citation.service.js';
import { JobQueueService } from '../jobs/job-queue.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuotaService } from '../billing/quota.service.js';
import { SessionOnly } from '../auth/session-only.decorator.js';
import { EmailTestDto, SetUserLimitsDto, SetUserPlanDto } from './admin.dto.js';
import { cancelSiteJobs } from '../jobs/site-job-cancel.js';
import { yoneticiSatiri } from '../audit/public-seo-analysis.js';

function assertAdmin(req: Request) {
  const user = (req as any).user;
  if (!user) throw new ForbiddenException('Auth required');
  if (user.role !== 'ADMIN') throw new ForbiddenException('Admin only');
  return user;
}

const cancelLog = new Logger('SiteJobCancel');

/**
 * MUTASYONLAR YALNIZ PANEL OTURUMUYLA: kuyruk islemleri (yeniden dene, one al,
 * sil, durdur, surdur), test e-postasi ve harcama sayaci sifirlama
 * @SessionOnly — API anahtari 403 alir. NEDEN: /admin yolu anahtar kapsam
 * haritasinda yok (api-keys.service ROUTE_RESOURCE); AuthGuard bilinmeyen
 * kaynakta HERHANGI bir ':write' anahtarini yeterli sayiyordu. Yonetici
 * hesabinin sizan bir anahtari tum musterilerin islerini silebilir, kuyrugu
 * durdurabilir, harcama tavanini sifirlayabilir ya da RanksUp adina e-posta
 * gonderebilirdi. Ayar yazimi (PUT /admin/settings/:key) ayni kuralla
 * settings.controller'da. Okuma uclari degismedi. Web paneli oturumla cagirir;
 * SDK ve MCP bu uclari kullanmiyor.
 */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly email: EmailService,
    private readonly aiCitation: AiCitationService,
    private readonly jobQueue: JobQueueService,
    private readonly prisma: PrismaService,
    private readonly quota: QuotaService,
  ) {}

  // ──────────────────────────────────────────────────────────────────────
  // Queue Monitoring (BullMQ)
  // ──────────────────────────────────────────────────────────────────────

  @Get('queue/stats')
  async queueStats(@Req() req: Request) {
    assertAdmin(req);
    const [counts, paused] = await Promise.all([
      this.jobQueue.getQueueCounts(),
      this.jobQueue.getQueueIsPaused(),
    ]);
    return { counts, paused };
  }

  @Get('queue/jobs')
  async queueJobs(@Req() req: Request, @Query('state') state?: string, @Query('limit') limit?: string) {
    assertAdmin(req);
    const validStates = ['waiting', 'active', 'delayed', 'completed', 'failed', 'paused'] as const;
    const s = validStates.includes(state as any) ? (state as typeof validStates[number]) : 'delayed';
    const lim = Math.min(200, Math.max(1, parseInt(limit ?? '50', 10) || 50));
    return this.jobQueue.listJobs(s, lim);
  }

  @SessionOnly()
  @Post('queue/jobs/:jobId/retry')
  async queueRetryJob(@Req() req: Request, @Param('jobId') jobId: string) {
    assertAdmin(req);
    const ok = await this.jobQueue.retryJob(jobId);
    return { ok };
  }

  @SessionOnly()
  @Post('queue/jobs/:jobId/promote')
  async queuePromoteJob(@Req() req: Request, @Param('jobId') jobId: string) {
    assertAdmin(req);
    const ok = await this.jobQueue.promoteJob(jobId);
    return { ok };
  }

  @SessionOnly()
  @Post('queue/jobs/:jobId/remove')
  async queueRemoveJob(@Req() req: Request, @Param('jobId') jobId: string) {
    assertAdmin(req);
    const ok = await this.jobQueue.removeJob(jobId);
    return { ok };
  }

  @SessionOnly()
  @Post('queue/pause')
  async queuePause(@Req() req: Request) {
    assertAdmin(req);
    await this.jobQueue.pauseQueue();
    return { ok: true, paused: true };
  }

  @SessionOnly()
  @Post('queue/resume')
  async queueResume(@Req() req: Request) {
    assertAdmin(req);
    await this.jobQueue.resumeQueue();
    return { ok: true, paused: false };
  }

  /**
   * GET /admin/ai-costs
   * Bugunku AI provider harcama + cap durumu (citation tracking icin).
   */
  @Get('ai-costs')
  async aiCosts(@Req() req: Request) {
    assertAdmin(req);
    return this.aiCitation.getTodayCosts();
  }

  @Get('overview')
  overview(@Req() req: Request) {
    assertAdmin(req);
    return this.admin.getOverview();
  }

  @Get('users')
  users(@Req() req: Request) {
    assertAdmin(req);
    return this.admin.listTenants();
  }

  @Get('tenants')
  tenants(@Req() req: Request) {
    assertAdmin(req);
    return this.admin.listTenants();
  }

  @Get('invoices')
  invoices(@Req() req: Request, @Query('status') status?: string) {
    assertAdmin(req);
    return this.admin.listInvoices({ status });
  }

  @Get('sites')
  sites(@Req() req: Request) {
    assertAdmin(req);
    return this.admin.listSites();
  }

  /**
   * POST /admin/sites/:siteId/cancel-jobs — sitenin arka plan islerini durdurur
   * (yanlislikla baslatilan tarama / olcum). Kuyruktaki isler silinir, calisan
   * kurulum zinciri bir sonraki adim sinirinda durur; kurulumun takvime yazdigi
   * uretilmemis yazilar silinir. Harcanan kisim geri gelmez. Kural ve sinirlar:
   * jobs/site-job-cancel.ts. Panel listesi sonra "Vazgecildi" gosterir.
   */
  @SessionOnly()
  @Post('sites/:siteId/cancel-jobs')
  async cancelJobs(@Req() req: Request, @Param('siteId') siteId: string) {
    const admin = assertAdmin(req);
    const site = await this.prisma.site.findUnique({ where: { id: siteId }, select: { id: true } });
    if (!site) throw new NotFoundException('Site bulunamadi');
    const result = await cancelSiteJobs(
      { prisma: this.prisma as any, removeJob: (id) => this.jobQueue.removeJob(id), log: cancelLog },
      siteId,
    );
    cancelLog.log(`[${siteId}] Durdur: yonetici ${admin.id}`);
    return { ok: true, ...result };
  }

  @Get('jobs/failed')
  failedJobs(@Req() req: Request) {
    assertAdmin(req);
    return this.admin.getFailedJobs();
  }

  /**
   * GET /admin/citation-leads/:id/report — kayitli ucretsiz test olcumunun raporu (HTML).
   * Sahip 16.11.2026: "ücretsiz tarayan kişilerin raporlarını görebilirsem onlara yazabilirim".
   * Yeni olcum YAPMAZ; yonetici bildirim e-postasindaki raporun aynisi, kayittan cizilir.
   */
  @Get('citation-leads/:id/report')
  citationLeadReport(@Req() req: Request, @Param('id') id: string) {
    assertAdmin(req);
    return this.admin.citationLeadReport(id);
  }

  /**
   * GET /admin/seo-analyses — ucretsiz SEO analizleri (ranksup.ai/seo-analizi), en yeni once.
   * Sahip 25.11.2026: denemeler /admin/leads'te gorunsun. Ham IP yok (ipHash'in basi).
   */
  @Get('seo-analyses')
  async seoAnalyses(@Req() req: Request, @Query('limit') limit?: string) {
    assertAdmin(req);
    const n = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const [rows, total] = await Promise.all([
      this.prisma.publicSeoAnalysis.findMany({ orderBy: { createdAt: 'desc' }, take: n }),
      this.prisma.publicSeoAnalysis.count(),
    ]);
    return { items: rows.map(yoneticiSatiri), total };
  }

  /** Anonim AI görünürlük testleri (lead listesi) */
  @Get('citation-leads')
  citationLeads(
    @Req() req: Request,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('search') search?: string,
  ) {
    assertAdmin(req);
    return this.admin.listCitationLeads({
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
      search,
    });
  }

  /**
   * POST /admin/email-test
   * body: { to: 'foo@bar.com', template?: 'welcome_day0' | ..., name?: string }
   * Resend'in canli ortamda gercekten mail gonderdigini dogrulamak icin.
   * RESEND_API_KEY yoksa "log only" moda duser, "ok:true" doner ama gercek
   * mail atmaz — donus body'sinde uyari verilir.
   */
  @SessionOnly()
  @Post('email-test')
  async emailTest(
    @Req() req: Request,
    @Body() body: EmailTestDto,
  ) {
    assertAdmin(req);
    const to = typeof body?.to === 'string' ? body.to.trim() : '';
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      throw new BadRequestException('Gecerli bir email adresi gerekli (to alani)');
    }
    const template = (body.template ?? 'welcome_day0') as EmailTemplate;
    const result = await this.email.send({
      to,
      template,
      data: {
        name: body.name ?? 'Test Kullanicisi',
        // first_article_published icin demo veri
        title: 'Test Makalesi: WordPress Hosting Nasil Secilir?',
        publicUrl: 'https://ranksup.ai',
        wordCount: 1500,
        faqs: 5,
        editorScore: 56,
        // weekly_report icin
        articlesPublished: 3,
        totalClicks: 124,
        totalImpressions: 4530,
        avgPosition: '8.2',
        // weekly_report AI gorunurluk bolumu (audit/weekly-ai-summary.ts WeeklyAiSummary) — ornek
        aiSites: [{
          siteId: 'ornek', siteName: 'Örnek Site', runAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
          daysSinceRun: 2, stale: false, score: 34, scoreDelta: 5, methodChanged: false,
          appearance: { visible: 12, total: 40, pct: 30 },
          sentiment: { positive: 5, neutral: 3, negative: 0 },
          sovPct: 18.5,
          questions: { won: 6, lost: 4, lostSample: ['Muhasebe programı önerir misin?', 'E-fatura için en iyi yazılım hangisi?'] },
          changes: { improved: 2, declined: 1 },
          articles: { published: 2, updated: 1 },
          panelUrl: 'https://ranksup.ai/dashboard',
        }],
      },
    });
    return {
      ...result,
      mode: process.env.RESEND_API_KEY ? 'resend' : 'log-only',
      template,
      to,
    };
  }

  /**
   * GET /admin/users-spend-status
   * 2026-05 Premium Pricing — Spend cap monitoring dashboard.
   * Tüm kullanıcıların aylık AI cost durumu, plan cap'leri ve risk seviyeleri.
   */
  @Get('users-spend-status')
  async usersSpendStatus(@Req() req: Request) {
    assertAdmin(req);

    const users = await this.prisma.user.findMany({
      where: { subscriptionStatus: { in: ['ACTIVE', 'TRIAL', 'PAST_DUE'] } as any },
      select: {
        id: true, email: true, name: true, plan: true,
        subscriptionStatus: true,
        articlesUsedThisMonth: true,
        videosUsedThisMonth: true,
        aiCostThisMonthUsd: true,
        articlesQuotaResetAt: true,
        grandfatheredUntil: true,
        legacyMonthlyPriceTry: true,
        createdAt: true,
      } as any,
      orderBy: { aiCostThisMonthUsd: 'desc' } as any,
      take: 200,
    });

    // Tavan, kullanim ve yuzde DAYATMANIN hesabindan (QuotaService.checkAiCostBudget):
    // eskiden burada elle yazilmis bir SPEND_CAP_USD kopyasi vardi; tavan
    // degisince bu sayfa "engelli" olmayan kullaniciyi engelli (ya da tersi)
    // gosterirdi. Okunamayan satir (liste ile okuma arasinda silinen kullanici)
    // listeden duser.
    const budgets = await Promise.all(users.map((u: any) => this.quota.checkAiCostBudget(u.id).catch(() => null)));
    const enriched = users.flatMap((u: any, i: number) => {
      const budget = budgets[i];
      if (!budget) return [];
      const { cap, used, pct } = budget;
      const risk = budget.hardBlock ? 'blocked' : budget.warn ? 'warn' : pct >= 50 ? 'normal' : 'low';
      return [{
        id: u.id,
        email: u.email,
        name: u.name,
        plan: u.plan,
        subscriptionStatus: u.subscriptionStatus,
        articlesUsedThisMonth: u.articlesUsedThisMonth,
        videosUsedThisMonth: u.videosUsedThisMonth ?? 0,
        aiCostUsd: used,
        capUsd: cap,
        capPct: pct,
        risk,
        isGrandfathered: !!u.grandfatheredUntil,
        legacyMonthlyPriceTry: u.legacyMonthlyPriceTry,
        createdAt: u.createdAt,
      }];
    });

    const summary = {
      totalUsers: enriched.length,
      blockedCount: enriched.filter((u) => u.risk === 'blocked').length,
      warnCount: enriched.filter((u) => u.risk === 'warn').length,
      grandfatheredCount: enriched.filter((u) => u.isGrandfathered).length,
      totalMonthlyCostUsd: enriched.reduce((s, u) => s + u.aiCostUsd, 0),
      totalMonthlyCapUsd: enriched.reduce((s, u) => s + u.capUsd, 0),
    };

    return { summary, users: enriched };
  }

  /**
   * POST /admin/users/:userId/reset-spend
   * Spend cap'i manuel sıfırla (kullanıcı destek talebi sonrası, vs.).
   */
  /**
   * POST /admin/users/:userId/plan — plani elle ata (havale / EFT, is ortagi). Fatura olusturmaz;
   * TRIAL atamak plani kapatir. Kurallar: plan-assignment.ts.
   */
  @SessionOnly()
  @Post('users/:userId/plan')
  async setUserPlan(@Req() req: Request, @Param('userId') userId: string, @Body() body: SetUserPlanDto) {
    const admin = assertAdmin(req);
    return this.admin.setUserPlan(userId, body.plan, admin.id);
  }

  /** GET /admin/users/:userId/limits — planin asistanlari (acik/kapali) ve soru tavani */
  @Get('users/:userId/limits')
  async userLimits(@Req() req: Request, @Param('userId') userId: string) {
    assertAdmin(req);
    return this.admin.getUserLimits(userId);
  }

  /** POST /admin/users/:userId/limits — asistan kapatma ve soru tavani (account-limits.ts) */
  @SessionOnly()
  @Post('users/:userId/limits')
  async setUserLimits(@Req() req: Request, @Param('userId') userId: string, @Body() body: SetUserLimitsDto) {
    const admin = assertAdmin(req);
    return this.admin.setUserLimits(userId, body, admin.id);
  }

  @SessionOnly()
  @Post('users/:userId/reset-spend')
  async resetSpend(@Req() req: Request, @Param('userId') userId: string) {
    assertAdmin(req);
    await this.prisma.user.update({
      where: { id: userId },
      data: { aiCostThisMonthUsd: 0 } as any,
    });
    return { ok: true, message: 'Spend cap sıfırlandı' };
  }
}
