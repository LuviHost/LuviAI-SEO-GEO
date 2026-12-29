import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AYNI_KAYNAK_BASLANGIC, ayniKaynakSiteleri } from './ayni-kaynak.js';
import { Prisma } from '@prisma/client';
import { planAssignmentData, type AssignablePlan } from './plan-assignment.js';
import { googleBaglantilari } from './google-baglanti.js';
import { accountLimitsView, normalizeAccountLimits } from './account-limits.js';
import { attemptEmailHtml, reportOfResult } from '../audit/public-check-report-email.js';
import { summaryOfResult } from '../audit/public-check-attempt.js';
import { containsBrand } from '../audit/brand-in-query.js';
import { withMeasuredCounts } from '../audit/public-citation.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuotaService } from '../billing/quota.service.js';
import { articleQuotaView, resetAwareArticleLimit } from '../billing/article-quota-view.js';

/** /admin/leads "Denemeler" listesinde donen en yeni kayit sayisi */
const ADMIN_ATTEMPT_LIMIT = 100;
/** Ayni kaynak eslemesi icin okunan en fazla deneme (yururlukten sonrakiler) */
const AYNI_KAYNAK_LIMIT = 5000;
/** "Uye oldu" eslesmesi icin okunan en fazla uye sitesi (bugun onlarca; tavan emniyet icin) */
const MEMBER_SITE_LIMIT = 5000;

/** Test edilen alan adini sitesi olarak ekleyen uye (admin listesi icin) */
export interface LeadMember {
  name: string | null;
  email: string | null;
  plan: string | null;
  status: string | null;
  siteAddedAt: Date;
}

/** Alan adi anahtari: adres ya da host → www'siz, kucuk harf host; cozulemezse '' */
export function hostKey(input: string | null | undefined): string {
  const raw = (input ?? '').trim().toLowerCase();
  if (!raw) return '';
  try {
    return new URL(raw.includes('://') ? raw : `https://${raw}`).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    // BillingModule @Global: uygulamada her zaman var. Opsiyonel cunku testler
    // servisi elle kurar; yoksa ozet kota alanini null doner.
    @Optional() private readonly quota?: QuotaService,
  ) {}

  async getOverview() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const last30Start = new Date(Date.now() - 30 * 86_400_000);

    const [
      users,
      sites,
      articlesPublished,
      failedJobs,
      activeSubs,
      trialUsers,
      paidThisMonthAgg,
      paidLast30Agg,
      newUsersLast30,
      pendingInvoices,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.site.count(),
      this.prisma.article.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.job.count({ where: { status: 'FAILED' } }),
      this.prisma.user.count({ where: { subscriptionStatus: 'ACTIVE' } }),
      this.prisma.user.count({ where: { subscriptionStatus: 'TRIAL' } }),
      this.prisma.invoice.aggregate({
        _sum: { amount: true },
        _count: true,
        where: { status: 'PAID', paidAt: { gte: startOfMonth } },
      }),
      this.prisma.invoice.aggregate({
        _sum: { amount: true },
        where: { status: 'PAID', paidAt: { gte: last30Start } },
      }),
      this.prisma.user.count({ where: { createdAt: { gte: last30Start } } }),
      this.prisma.invoice.count({ where: { status: 'PENDING' } }),
    ]);

    return {
      users,
      sites,
      publishedArticles: articlesPublished,
      failedJobs,
      activeSubs,
      trialUsers,
      pendingInvoices,
      newUsersLast30,
      revenueThisMonth: Number(paidThisMonthAgg._sum.amount ?? 0),
      paymentsThisMonth: paidThisMonthAgg._count,
      revenueLast30: Number(paidLast30Agg._sum.amount ?? 0),
    };
  }

  /** Yoneticinin elle plan atamasi — kurallar plan-assignment.ts; fatura olusturulmaz */
  async setUserPlan(userId: string, plan: AssignablePlan, adminId: string) {
    const before = await this.prisma.user.findUnique({ where: { id: userId }, select: { plan: true } });
    if (!before) throw new NotFoundException('Kullanıcı bulunamadı');
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: planAssignmentData(plan),
      select: { id: true, email: true, plan: true, subscriptionStatus: true, autoRenew: true },
    });
    new Logger('AdminPlan').log(`Plan elle atandi: ${userId} ${before.plan} → ${plan} (yonetici ${adminId})`);
    return user;
  }

  /** Hesap ayarlari gorunumu — account-limits.ts */
  async getUserLimits(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { plan: true, role: true, disabledEngines: true, promptsPerSiteOverride: true },
    });
    if (!u) throw new NotFoundException('Kullanıcı bulunamadı');
    return accountLimitsView(u);
  }

  async setUserLimits(userId: string, input: { disabledEngines: string[]; promptsPerSite: number | null }, adminId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { plan: true, role: true } });
    if (!u) throw new NotFoundException('Kullanıcı bulunamadı');
    const data = normalizeAccountLimits(u.plan, input, u.role);
    const saved = await this.prisma.user.update({
      where: { id: userId },
      data: { disabledEngines: data.disabledEngines ?? Prisma.DbNull, promptsPerSiteOverride: data.promptsPerSiteOverride },
      select: { plan: true, role: true, disabledEngines: true, promptsPerSiteOverride: true },
    });
    new Logger('AdminLimits').log(`Hesap ayari: ${userId} kapali=[${(data.disabledEngines ?? []).join(',')}] soru=${data.promptsPerSiteOverride ?? 'plan'} (yonetici ${adminId})`);
    return accountLimitsView(saved);
  }

  async listTenants() {
    const rows = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { sites: true, jobs: true, invoices: true } },
      },
      take: 200,
    });
    // PayTR kart-saklama anahtari istemciye hicbir uctan donmez (admin dahil)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- alan bilerek ayiklaniyor
    return rows.map(({ paytrUtoken: _gizli, ...u }) => u);
  }

  async listInvoices(opts: { status?: string; limit?: number } = {}) {
    return this.prisma.invoice.findMany({
      where: opts.status ? { status: opts.status as any } : {},
      orderBy: { createdAt: 'desc' },
      take: opts.limit ?? 100,
      include: {
        user: { select: { id: true, email: true, name: true, plan: true } },
      },
    });
  }

  /**
   * Yonetici "Siteler" listesi. Eskiden tum satiri (sifreli GSC/GA anahtarlari, llms-full metni
   * dahil) tarayiciya gonderiyordu; artik yalniz listede kullanilan alanlar + Google baglanti
   * durumu (google-baglanti.ts). Intel sayfasi id/name/url okur.
   */
  async listSites() {
    const rows = await this.prisma.site.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        url: true,
        name: true,
        niche: true,
        language: true,
        status: true,
        createdAt: true,
        gscRefreshToken: true,
        gscConnectedAt: true,
        gscPropertyUrl: true,
        gaRefreshToken: true,
        gaConnectedAt: true,
        gaPropertyId: true,
        user: { select: { id: true, email: true, name: true, plan: true } },
        _count: { select: { articles: true } },
      },
      take: 200,
    });
    return rows.map(({ gscRefreshToken, gscConnectedAt, gscPropertyUrl, gaRefreshToken, gaConnectedAt, gaPropertyId, ...rest }) => ({
      ...rest,
      google: googleBaglantilari({ gscRefreshToken, gscConnectedAt, gscPropertyUrl, gaRefreshToken, gaConnectedAt, gaPropertyId }),
    }));
  }

  getFailedJobs() {
    return this.prisma.job.findMany({
      where: { status: 'FAILED' },
      orderBy: { finishedAt: 'desc' },
      take: 50,
    });
  }

  /**
   * Anonim (üye olmadan yapılan) AI görünürlük testleri — lead/kullanım takibi.
   * public_citation_checks tablosundan listeler + özet istatistik döner.
   */
  /**
   * Kayitli ucretsiz test olcumunun raporu — yonetici bildirim e-postasindaki raporun aynisi
   * (audit/public-check-report-email.ts). Yeni olcum yapmaz, maliyeti yok. Rapor yalniz alan adi
   * ve AI cevaplarini tasir; ziyaretci bilgisi (IP ozeti dahil) yoktur.
   */
  async citationLeadReport(id: string): Promise<{ id: string; domain: string; createdAt: string; html: string }> {
    const k = await this.prisma.publicCitationCheck.findUnique({
      where: { id },
      select: { id: true, domain: true, brand: true, niche: true, customNiche: true, result: true, createdAt: true },
    });
    if (!k) throw new NotFoundException('Ölçüm bulunamadı');
    const sonuc = { ...((k.result ?? {}) as any), brand: (k.result as any)?.brand ?? k.brand, cachedAt: k.createdAt, fromCache: true };
    const rapor = reportOfResult(sonuc);
    const ozet = summaryOfResult({ ...sonuc, niche: k.niche, customNiche: k.customNiche });
    // Olcum tarihi rapora ayrica yazilir (cachedAt → "Ölçüm tarihi")
    const not = 'Kayıtlı ölçümden çizildi; yeni ölçüm yapılmadı.';
    const baseUrl = process.env.WEB_BASE_URL || 'https://ranksup.ai';
    const html = attemptEmailHtml({
      title: `${k.domain} — ücretsiz test raporu`, domain: k.domain, outcome: 'cached', note: not,
      summary: ozet, report: rapor, panelUrl: `${baseUrl}/admin/leads`, baseUrl,
    });
    return { id: k.id, domain: k.domain, createdAt: k.createdAt.toISOString(), html };
  }

  async listCitationLeads(opts: { limit?: number; offset?: number; search?: string } = {}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const offset = Math.max(opts.offset ?? 0, 0);
    const search = opts.search?.trim();

    const where: any = {};
    if (search) {
      where.OR = [
        { domain: { contains: search } },
        { brand: { contains: search } },
      ];
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    // Denemeler (14.11.2026): olcum listesi yalniz TAZE olcumu gosterir; kayitli sonucu goren,
    // sinira takilan ve tamamlanamayan denemeler ayri tablodan gelir (public_check_attempts).
    // Arama alan adina uygulanir; marka o tabloda yok. IP ozetinin KENDISI listeye verilmez.
    // 30.11.2026: gizlilik metni (8. bolum) ve KVKK aydinlatmasi guncellendi — yururluk anindan
    // sonraki denemelerde "ayni kaynaktan test edilen diger siteler" gosterilir (admin/ayni-kaynak.ts);
    // onceki denemeler eski metinle toplandigi icin gruplanmaz.
    const attemptWhere: any = search ? { domain: { contains: search } } : {};
    const [rows, total, today, uniqueDomains, attempts, attemptsToday] = await Promise.all([
      this.prisma.publicCitationCheck.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        select: {
          id: true, domain: true, brand: true, niche: true, customNiche: true,
          source: true, ip: true, totalCalls: true, costUsd: true, createdAt: true, result: true,
        },
      }),
      this.prisma.publicCitationCheck.count({ where }),
      this.prisma.publicCitationCheck.count({ where: { createdAt: { gte: startOfToday } } }),
      this.prisma.publicCitationCheck.groupBy({ by: ['domain'] }).then((g) => g.length),
      // Deneme tablosu okunamazsa (ornek: goc henuz uygulanmadi) olcum listesi yine doner;
      // yoksa butun uc 500 verir ve sayfa "kayit yok" gibi gorunurdu. `attemptsError` sayfaya
      // durumu soyletir.
      this.prisma.publicCheckAttempt.findMany({
        where: attemptWhere,
        orderBy: { createdAt: 'desc' },
        take: ADMIN_ATTEMPT_LIMIT,
        select: { id: true, domain: true, outcome: true, checkId: true, detail: true, notifiedAt: true, email: true, pazarlamaIzni: true, createdAt: true },
      }).catch(() => null),
      this.prisma.publicCheckAttempt.count({ where: { createdAt: { gte: startOfToday } } }).catch(() => null),
    ]);

    // Ayni kaynak: yururlukten sonraki BUTUN denemeler (sayfadakilerle sinirli degil — eslesen site
    // listede gorunmese de sayilir). IP ozeti yalniz burada okunur, yanita girmez.
    const kaynakDenemeleri = await this.prisma.publicCheckAttempt.findMany({
      where: { createdAt: { gte: AYNI_KAYNAK_BASLANGIC }, ip: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: AYNI_KAYNAK_LIMIT,
      select: { id: true, domain: true, ip: true, createdAt: true },
    }).catch(() => [] as Array<{ id: string; domain: string; ip: string | null; createdAt: Date }>);
    const ayniKaynak = ayniKaynakSiteleri(kaynakDenemeleri);

    // "Uye oldu" (14.11.2026, sahip: "kimler taramis gorelim"): test edilen alan adini sonradan
    // sitesi olarak ekleyen uye varsa listede gorunur. Eslesme ALAN ADIYLA yapilir, IP ile degil
    // (gizlilik metni IP ozetini yalniz kotuye kullanim ve sinir icin ayiriyor). Yoneticinin kendi
    // eklediği siteler (demo, aday incelemesi) uye sayilmaz.
    const members = await this.memberSitesByHost().catch(() => new Map<string, LeadMember>());
    const memberOf = (domain: string) => members.get(hostKey(domain)) ?? null;

    const items = rows.map((r) => {
      // Payda yalniz OLCULEN cevaplar (public getHistory ile ayni normalizasyon):
      // calismayan saglayici satiri (eski kayitta Meta Llama) ve HATA satiri
      // totalProviders'a girmez.
      const res = withMeasuredCounts((r.result ?? {}) as any) as any;
      const queries: any[] = Array.isArray(res?.queries) ? res.queries : [];
      // MARKASIZ sorularin toplami — public getHistory ile ayni tanim.
      // Karisik toplam kalsaydi ayni domain admin listesinde baska,
      // gecmis grafiginde baska skor gosterirdi. Eski kayitlarda alan yok;
      // sorgu metninden ayni kuralla yeniden hesaplanir. Host BILEREK
      // verilmez — alani olmayan kayit CITATION_MATCH_VERSION 4 oncesi
      // (yalin kelime kurali); gerekce public getHistory'deki notta.
      const isBranded = (q: any): boolean =>
        typeof q?.brandInQuery === 'boolean' ? q.brandInQuery : containsBrand(q?.query ?? '', r.brand ?? '');
      // Skora giren soru: kilitsiz (teaser'da kilitli soru hic SORULMADI) ve
      // markasiz. Eskiden maxScore = tum sorular x ilk sorunun saglayici
      // sayisiydi: 10 soruluk teaser'da (varsayilan 3 soru olculur) 7 kilitli
      // soru da paydaya girip "3/70" gibi oransiz bir skor gosteriyordu.
      const locked = queries.filter((q) => q?.locked === true);
      const open = queries.filter((q) => q && q.locked !== true);
      const counted = open.filter((q) => !isBranded(q));
      const citedScore = counted.reduce((a: number, q: any) => a + (q.citedCount ?? 0), 0);
      // Soru basina olculen cevap sayisi toplanir (HATA alan saglayici o soruda paydada yok)
      const maxScore = counted.reduce((a: number, q: any) => a + (q.totalProviders ?? 0), 0);
      // "N sorgu x M motor" etiketi: M = bu kontrolde calisan saglayici sayisi.
      // HATA yoksa maxScore = N x M; varsa maxScore daha kucuktur (olculemeyen cevap).
      const totalProviders = counted.reduce(
        (m: number, q: any) => Math.max(m, Array.isArray(q.providers) ? q.providers.length : (q.totalProviders ?? 0)),
        0,
      );
      const queriesCount = counted.length;
      return {
        id: r.id,
        domain: r.domain,
        brand: r.brand,
        niche: r.customNiche || r.niche || null,
        source: r.source,
        ip: r.ip,
        totalCalls: r.totalCalls,
        costUsd: r.costUsd,
        createdAt: r.createdAt,
        citedScore,
        maxScore,
        queriesCount,
        totalProviders,
        /** Skora girmeyen sorular — kilitli (teaser'da sorulmadi) ve markali (anilma totolojik) */
        lockedQueries: locked.length,
        brandedQueries: open.length - counted.length,
        member: memberOf(r.domain),
      };
    });

    return {
      items, total, today, uniqueDomains,
      attempts: (attempts ?? []).map((a) => ({
        ...a,
        member: memberOf(a.domain),
        /** Ayni kaynaktan (ayni IP ozeti) test edilen DIGER siteler; yururluk oncesi bos */
        ayniKaynak: ayniKaynak.get(a.id) ?? [],
      })),
      attemptsToday: attemptsToday ?? 0,
      /** Deneme tablosu okunamadi (goc uygulanmamis olabilir) — sayfa "kayit yok" demesin */
      attemptsError: attempts === null,
    };
  }

  /**
   * Uye siteleri, alan adina gore (www'siz, kucuk harf). Ayni alan adini birden cok uye
   * eklediyse ILK ekleyen doner. Yonetici hesaplarinin siteleri haric.
   */
  private async memberSitesByHost(): Promise<Map<string, LeadMember>> {
    const sites = await this.prisma.site.findMany({
      where: { user: { role: { not: 'ADMIN' } } },
      orderBy: { createdAt: 'asc' },
      take: MEMBER_SITE_LIMIT,
      select: {
        url: true, createdAt: true,
        user: { select: { name: true, email: true, plan: true, subscriptionStatus: true } },
      },
    });
    const out = new Map<string, LeadMember>();
    for (const s of sites) {
      const k = hostKey(s.url);
      if (!k || out.has(k)) continue;
      out.set(k, {
        name: s.user?.name ?? null,
        email: s.user?.email ?? null,
        plan: s.user?.plan ?? null,
        status: s.user?.subscriptionStatus ?? null,
        siteAddedAt: s.createdAt,
      });
    }
    return out;
  }

  /** /api/me — kullanıcının dashboard özeti */
  async getMyDashboard(userId: string) {
    // Kota kontrolu ONCE: ay basi sifirlamasi yalniz kota kontrolunde calisir
    // (article-quota-view.ts). Satir ardindan okunur ki "Bu ay uretilen" gecen
    // ayin sayacini gostermesin; eski mobil surumler de ayni alani okur.
    const articleLimit = await resetAwareArticleLimit(this.quota, userId);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    // ADMIN dashboard KPI'lari listede gorulen tum siteleri yansitir (sites.service list() ile ayni semantik)
    const siteWhere = user?.role === 'ADMIN' ? {} : { userId };
    const articleWhere = user?.role === 'ADMIN' ? {} : { site: { userId } };
    const [sitesCount, articlesPublished, draftCount, lastInvoice] = await Promise.all([
      this.prisma.site.count({ where: siteWhere }),
      this.prisma.article.count({ where: { ...articleWhere, status: 'PUBLISHED' } }),
      this.prisma.article.count({
        where: {
          ...articleWhere,
          status: { in: ['DRAFT', 'GENERATING', 'EDITING', 'REVIZE_NEEDED', 'READY_TO_PUBLISH'] as any },
        },
      }),
      this.prisma.invoice.findFirst({
        where: { userId, status: 'PAID' },
        orderBy: { paidAt: 'desc' },
        select: { paidAt: true, amount: true, description: true },
      }),
    ]);
    return {
      plan: user?.plan,
      subscriptionStatus: user?.subscriptionStatus,
      trialEndsAt: user?.trialEndsAt,
      sitesCount,
      articlesPublished,
      drafts: draftCount,
      articlesUsedThisMonth: user?.articlesUsedThisMonth ?? 0,
      // { limit, remaining, used } — panel "Ucretsiz hak: 1/2 kaldi" bunu basar
      articleQuota: articleQuotaView(articleLimit, user?.articlesUsedThisMonth),
      lastInvoice,
    };
  }
}
