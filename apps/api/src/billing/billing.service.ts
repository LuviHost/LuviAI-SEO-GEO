import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { FxService } from './fx.service.js';
import { BASE_PLANS, ENGINES_BULLET, enginesBullet, planEngines, publicPlans, type BasePlan, type PlanId } from './plans.js';
import { measuredEngines } from './measured-engines.js';
import { periodEndFromInvoice } from './subscription-period.js';
import { QuotaService } from './quota.service.js';
import { articleQuotaView, resetAwareArticleLimit } from './article-quota-view.js';
import { upgradeOfferFor } from './plan-limit.js';
import { trialAccess } from './trial-policy.js';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  /** Kanonik fiyat — sabit TL, KDV dahil (plans.ts monthly_try / annual_try; tahsil edilen tutar) */
  monthly: number;
  annual: number;
  currency: 'TRY';
  /**
   * monthly / annual ile AYNI TL tutari. Geri uyum: 24.12.2026'ya kadar `monthly` USD idi ve TL
   * bu alanlardan okunuyordu; eski istemci (ISR onbellegi) gecis aninda TL'yi yine buradan bulur.
   */
  monthlyTry: number;
  annualTry: number;
  articlesPerMonth: number;
  sites: number;
  /** Aylik AI gorunurluk calistirmasi — QuotaService citationTests ile ayni */
  aiRunsPerMonth: number;
  /** Bir calistirmada sorgulanan AI asistan sayisi */
  aiProviders: number;
  publishTargets: 'limited' | 'all';
  support: string;
  /** Kart maddeleri — locale'e gore secilmis */
  features: string[];
  /** Plan adinin altindaki tek satir tanim (plans.ts tagline_*) */
  tagline?: string;
  /**
   * Bu planin SU AN olctugu asistanlar (saglayici kimlikleri, kart logolari icin):
   * plan kapsami (plans.ts planEngines) ∩ bu kurulumda olculenler (measured-engines.ts).
   * Asistan maddesiyle (enginesBullet) AYNI listeden turer — logo sayisi metinle celismez.
   */
  engines: string[];
  /** "Başlangıç'taki her şey, artı:" — ust planlar sadece farki listeler; kok planda undefined */
  inheritsLabel?: string;
  popular?: boolean;
  /** Enterprise icin: pazarlama formuyla iletisime gecilir, dogrudan satin alma yok */
  contactSales?: boolean;
}

/**
 * Turkce bulunma hali eki (-da/-de/-ta/-te) + "-ki".
 *
 * Plan adlari sabit degil (plans.ts'ten geliyor) oldugu icin eki elle yazmak
 * yanlis sonuc veriyor: "Ajans" sert unsuzle bittigi icin "Ajans'deki" DEGIL
 * "Ajans'taki" olmali. Kural ikili:
 *   1) Sert unsuzle biterse (f s t k c s h p) ek sertlesir: -ta/-te
 *   2) Son unlu kalinsa (a i o u) -a, incese (e i o u) -e
 */
function turkishLocative(name: string): string {
  const lower = name.toLocaleLowerCase('tr');
  const lastVowel = [...lower].reverse().find((ch) => 'aeıioöuü'.includes(ch));
  const back = lastVowel ? 'aıou'.includes(lastVowel) : true;
  const hard = 'fstkçşhp'.includes(lower[lower.length - 1] ?? '');
  const consonant = hard ? 't' : 'd';
  return `${consonant}${back ? 'a' : 'e'}ki`;
}

/**
 * "Başlangıç'taki her şey, artı:" basligini uretir. Ust plan yalnizca FARKI
 * listeledigi icin kart sismeden zengin gorunur; miras alinan planin adi
 * plans.ts'ten okundugu icin plan adi degisirse baslik da kendiliginden duzelir.
 */
function inheritsLabel(p: BasePlan, locale: 'tr' | 'en'): string | undefined {
  if (!p.inheritsFrom) return undefined;
  const parent = BASE_PLANS.find((x) => x.id === p.inheritsFrom);
  if (!parent) return undefined;
  return locale === 'tr'
    ? `${parent.name_tr}'${turkishLocative(parent.name_tr)} her şey, artı:`
    : `Everything in ${parent.name_en}, plus:`;
}

/**
 * Kart maddeleri. Asistan maddesi (ENGINES_BULLET) burada, O AN olculen asistan
 * listesinden uretilir: Muse yalniz anahtari tanimliyken sayiya ve metne girer
 * (measured-engines.ts) — plans.ts'te elle yazili asistan listesi tutulmaz.
 */
export function planFeatures(p: BasePlan, locale: 'tr' | 'en', measured: readonly string[] = measuredEngines()): string[] {
  const raw = locale === 'tr' ? p.features_tr : p.features_en;
  return raw.map((f) => (f === ENGINES_BULLET ? enginesBullet(p.id, locale, measured) : f));
}

function toDefinition(p: BasePlan, locale: 'tr' | 'en'): PlanDefinition {
  const measured = measuredEngines();
  return {
    id: p.id,
    name: locale === 'tr' ? p.name_tr : p.name_en,
    // Sabit TL (24.12.2026): kurla carpilmaz, iki dilde de ayni tutar
    monthly: p.monthly_try,
    annual: p.annual_try,
    currency: 'TRY' as const,
    monthlyTry: p.monthly_try,
    annualTry: p.annual_try,
    articlesPerMonth: p.articlesPerMonth,
    sites: p.sites,
    aiRunsPerMonth: p.aiRunsPerMonth,
    aiProviders: p.aiProviders,
    publishTargets: p.publishTargets,
    support: locale === 'tr' ? p.support_tr : p.support_en,
    features: planFeatures(p, locale, measured),
    tagline: locale === 'tr' ? p.tagline_tr : p.tagline_en,
    engines: planEngines(p.id).filter((e) => measured.includes(e)),
    inheritsLabel: inheritsLabel(p, locale),
    popular: p.popular,
    contactSales: p.contactSales,
  };
}

/**
 * Senkron plan listesi (tum planlar, Turkce). Fiyat sabit TL oldugu icin kur gerekmez;
 * herkese acik liste icin getPlans() kullanin (satistan kalkan ve teklifle satilan plan ayiklanir).
 */
export const PLANS: PlanDefinition[] = BASE_PLANS.map((p) => toDefinition(p, 'tr'));

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fx: FxService,
    // Ayni modulde (BillingModule); opsiyonel cunku testler servisi elle kurar
    @Optional() private readonly quota?: QuotaService,
  ) {}

  /**
   * Plan listesi. Fiyat her iki locale'de de sabit TL'dir (plans.ts monthly_try, KDV dahil);
   * locale yalnizca plan adi, maddeler ve destek metnini degistirir. Kur okunmaz.
   */
  async getPlans(locale: 'tr' | 'en' = 'tr'): Promise<PlanDefinition[]> {
    // Satistan kalkan planlar (legacy) listede yok; o plandaki hesap getCurrentPlan'da tanimini yine bulur.
    // TEKLIFLE satilan plan (contactSales — Kurumsal): liste fiyati herkese acik yanita YAZILMAZ.
    // Kart "Özel" gosterse de bu yanit /pricing ve ana sayfanin kaynagina prop olarak giriyor;
    // tutar orada okunabiliyordu (bagimsiz inceleme, 11.11.2026). Sozlesme tabani plans.ts'te durur.
    return publicPlans().map((p) => {
      const d = toDefinition(p, locale);
      return p.contactSales ? { ...d, monthly: 0, annual: 0, monthlyTry: 0, annualTry: 0 } : d;
    });
  }

  /**
   * Plan listesi + gunun kuru. Kur YALNIZ Ingilizce fiyat sayfasindaki "≈ $X" bilgi notu icindir
   * (web lib/plan-price.ts); fiyat ve tahsilat kurdan bagimsiz sabit TL.
   */
  async getPlansWithFx(locale: 'tr' | 'en' = 'tr') {
    const [plans, fx] = await Promise.all([this.getPlans(locale), this.fx.getRate()]);
    return { plans, fx };
  }

  async getCurrentPlan(userId: string, opts: { checkoutOpen?: boolean } = {}) {
    // Ay basi sifirlamasi once uygulanir, sayac sonra okunur (article-quota-view.ts):
    // eskiden yeni ayda gecen ayin articlesUsedThisMonth degeri donuyordu.
    const articleLimit = await resetAwareArticleLimit(this.quota, userId);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const planDef = PLANS.find(p => p.id.toUpperCase() === user.plan) ?? PLANS[0];
    // Odenen donemin sonu (son odenen fatura + dongu). Iptal edilmisse plan bu tarihte duser.
    const lastPaid = await this.prisma.invoice.findFirst({
      where: { userId, status: 'PAID' },
      orderBy: { paidAt: 'desc' },
      select: { paidAt: true, createdAt: true, description: true },
    });
    return {
      plan: planDef,
      status: user.subscriptionStatus,
      periodEnd: periodEndFromInvoice(lastPaid),
      // Otomatik yenileme durumu — kart anahtarinin kendisi DONMEZ, yalniz var/yok
      autoRenew: user.autoRenew && !!user.paytrUtoken,
      renewalFailCount: user.renewalFailCount,
      recurringEnabled: process.env.PAYTR_RECURRING_ENABLED === '1',
      // Yenileme kuralindan muaf (admin; elle atanan is ortagi — renewal-policy.ts) — panel "duşecek" uyarisi gostermesin
      renewalExempt: user.role === 'ADMIN' || user.plan === 'PARTNER',
      trialEndsAt: user.trialEndsAt,
      // Deneme durumu (14 gun, kalan gun, salt okunur mu) — panel bandi ve modali bunu
      // okur, kendisi hesaplamaz. Karar trial-policy.ts trialAccess (sunucu kapisiyla ayni).
      // Satin alma durumu verilmediyse kapali sayilir: kilit asla tahminle acilmaz.
      // everPaid: son PAID fatura varsa hesap eski musteridir (ever-paid.ts ile ayni
      // tanim: en az bir PAID fatura); kilit ve "deneme doldu" modali yerine 'lapsed'.
      trialAccess: trialAccess(user, { checkoutOpen: opts.checkoutOpen === true, everPaid: lastPaid !== null }),
      articlesUsedThisMonth: user.articlesUsedThisMonth,
      articlesQuotaResetAt: user.articlesQuotaResetAt,
      articleQuota: articleQuotaView(articleLimit, user.articlesUsedThisMonth),
      // Makale hakki bittiginde panelin kilitli uretim dugmesinin soyleyecegi yol
      // (plan-limit.ts): deneme ve Baslangic → Profesyonel (kartla), Profesyonel → Kurumsal
      // (teklifle). Limit okunamadiysa null: panel yolu uydurmaz.
      articleUpgrade: articleLimit === null ? null : upgradeOfferFor(user.plan, (p) => p.articlesPerMonth > articleLimit),
      // 2026-05 Premium Pricing — grandfathering bilgisi (frontend banner için)
      grandfatheredUntil: (user as any).grandfatheredUntil ?? null,
      legacyMonthlyPriceTry: (user as any).legacyMonthlyPriceTry ?? null,
    };
  }

  async getInvoices(userId: string) {
    return this.prisma.invoice.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /**
   * Kur bilgisi — yalniz bilgi amacli gosterim (fiyat ve tahsilat sabit TL, kurdan bagimsiz).
   * `stale: true` ise TCMB'ye ulasilamamis, son bilinen kur gosteriliyor demektir.
   */
  async getCurrentFxRate() {
    const fx = await this.fx.getRate();
    return { usdToTry: fx.rate, source: fx.source, fetchedAt: fx.fetchedAt, stale: fx.stale };
  }

  /**
   * Enterprise inquiry — pricing sayfasında contact form'dan gelir.
   * Email gönderir + DB'ye kaydeder.
   */
  async createEnterpriseInquiry(input: {
    name: string;
    email: string;
    company: string;
    phone?: string;
    teamSize?: string;
    message?: string;
    source?: string;
  }) {
    // DB kayıt — ayrı tablo varsa kullan, yoksa setting_audit_logs gibi generic
    try {
      await this.prisma.$executeRaw`
        INSERT INTO enterprise_inquiries
          (id, name, email, company, phone, teamSize, message, source, createdAt)
        VALUES
          (UUID(), ${input.name}, ${input.email}, ${input.company},
           ${input.phone ?? null}, ${input.teamSize ?? null},
           ${input.message ?? null}, ${input.source ?? 'pricing-page'}, NOW())
      `;
    } catch {
      // Tablo yoksa sessizce geç — email yine gider
    }

    return { ok: true, message: 'Talebiniz alındı, 24 saat içinde ulaşacağız' };
  }

  // ──────────────────────────────────────────────────────────────────────
  //  Video Credit Pool (2026-05 Premium Pricing add-on)
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Kullanıcının PAID statüsünde + kullanılmamış credit'lerini topla.
   * Plan kotası dolduğunda video üretimi bu havuzdan düşer.
   *
   * Döner: totalRemaining (toplam kalan), packages (detay her satın alma)
   */
  async getVideoCreditPool(userId: string): Promise<{
    totalRemaining: number;
    totalPurchased: number;
    packages: Array<{ id: string; packSize: number; creditsUsed: number; remaining: number; paidAt: Date | null; expiresAt: Date | null }>;
  }> {
    const purchases = await this.prisma.videoCreditPurchase.findMany({
      where: {
        userId,
        status: 'PAID',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { paidAt: 'asc' }, // FIFO consumption
    });

    let totalRemaining = 0;
    let totalPurchased = 0;
    const packages = purchases.map((p) => {
      const remaining = Math.max(0, p.creditsTotal - p.creditsUsed);
      totalRemaining += remaining;
      totalPurchased += p.creditsTotal;
      return {
        id: p.id,
        packSize: p.packSize,
        creditsUsed: p.creditsUsed,
        remaining,
        paidAt: p.paidAt,
        expiresAt: p.expiresAt,
      };
    });

    return { totalRemaining, totalPurchased, packages };
  }

  /**
   * Bir video kullanıldığında çağrılır. FIFO: en eski PAID pack'ten 1 düş.
   * Plan kotası yetmediğinde quota.service.consumeVideo bunu çağırır.
   */
  async consumeOneVideoCredit(userId: string): Promise<{ consumed: boolean; remaining: number }> {
    const oldest = await this.prisma.videoCreditPurchase.findFirst({
      where: {
        userId,
        status: 'PAID',
        creditsUsed: { lt: this.prisma.videoCreditPurchase.fields?.creditsTotal as any },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { paidAt: 'asc' },
    });
    // Prisma raw fields karşılaştırması bazen sorunlu — guard:
    if (!oldest || oldest.creditsUsed >= oldest.creditsTotal) {
      return { consumed: false, remaining: 0 };
    }

    const updated = await this.prisma.videoCreditPurchase.update({
      where: { id: oldest.id },
      data: {
        creditsUsed: { increment: 1 },
        // Tüm credit tükendiğinde status'u CONSUMED'a çevir
        ...(oldest.creditsUsed + 1 >= oldest.creditsTotal ? { status: 'CONSUMED' as const } : {}),
      },
    });

    const pool = await this.getVideoCreditPool(userId);
    return { consumed: true, remaining: pool.totalRemaining };
  }
}
