import { Injectable, Logger, BadRequestException, NotFoundException, UnauthorizedException, HttpException, HttpStatus } from '@nestjs/common';
import { Cron, Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WebhookNotifierService } from './webhook-notifier.service.js';
import { acquireCronLock } from '../common/cron-lock.js';
import { CRAWLER_EVENT_RETENTION_DAYS } from './crawler-event-retention.js';
import { isSuccessfulCrawlStatus } from './crawler-analytics.service.js';
import { ownerHasPlanFeature } from '../billing/plan-site-filter.js';
import {
  generateIngestSecret,
  verifyIngestSignature,
  describeIngestFailure,
} from './ingest-auth.js';
import { BotVerifier, sharedBotVerifier } from './bot-verifier.service.js';
import type { BotVerdict } from './bot-verification.js';
import { FixedWindowLimiter, ingestSiteRateLimit } from './ingest-rate-limit.js';
import { parseThrottleValue, readIngestHealth, throttleKey } from './ingest-health.js';

/**
 * Live Crawler — istek bazli, gercek zamanli AI bot ziyaret hatti.
 *
 * Mevcut uc toplama yolunun (API middleware / JS beacon / manuel log) hicbiri
 * musterinin SITESINE gelen botlari canli goremiyordu: middleware yalnizca
 * RanksUp API'sini gorur, JS beacon'i botlar calistirmaz (GPTBot/ClaudeBot
 * JS yurutmez), log yapistirmak manueldir. Bu servis edge'den beslenir:
 *
 *   Cloudflare Worker / WordPress eklentisi / nginx ajani
 *     → POST /api/tracker/events (batch)
 *     → CrawlerHitEvent (ham satir, 60 gun) + AiCrawlerHit (gunluk toplam)
 *
 * CITE SINYALI: ChatGPT-User / Perplexity-User / Claude-User gibi on-demand
 * fetcher UA'lari, GERCEK bir kullanicinin AI sohbeti sirasinda sayfanin
 * canli cekildigini gosterir — "su anda bir cevapta kullanildin". Bunlar
 * isCiteFetch=true isaretlenir, gunun ilkinde bildirim + webhook atilir.
 */

/**
 * UA deseni → kanonik bot adi. Middleware'dekiyle ayni cekirdek + on-demand UA'lar.
 *
 * Google-Extended BILEREK YOK: Google'a gore ayri bir HTTP kullanici ajani
 * yoktur, tarama mevcut Google UA'lariyla yapilir; ad yalniz robots.txt kontrol
 * belirtecidir (https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers,
 * 2026-10-18'de dogrulandi). Kurulum snippet'lerindeki UA deseni de bu listeden
 * uretildigi icin artik onu aramaz; edge ajaninin yolladigi 'Google-Extended'
 * bot adi da normalizeBotName'de reddedilir.
 */
export const LIVE_BOT_REGISTRY: Array<{ name: string; re: RegExp }> = [
  // On-demand fetcher'lar ONCE — "ChatGPT-User" UA'si "GPTBot" desenine de uyabilir
  { name: 'ChatGPT-User', re: /ChatGPT-User/i },
  { name: 'OAI-SearchBot', re: /OAI-SearchBot/i },
  { name: 'Perplexity-User', re: /Perplexity-User/i },
  { name: 'Claude-User', re: /Claude-User/i },
  { name: 'Claude-SearchBot', re: /Claude-SearchBot/i },
  { name: 'Claude-Web', re: /Claude-Web/i },
  { name: 'Meta-ExternalFetcher', re: /Meta-ExternalFetcher/i },
  { name: 'MistralAI-User', re: /MistralAI-User/i },
  // Crawler'lar
  { name: 'GPTBot', re: /GPTBot/i },
  // Reklam acilis sayfasi denetimi; canli atif sinyali DEGIL (OpenAI bot sayfasi (developers.openai.com/api/docs/bots, 02.12.2026): "OAI-AdsBot is used to validate the safety of web pages submitted as ads on ChatGPT")
  { name: 'OAI-AdsBot', re: /OAI-AdsBot/i },
  { name: 'ClaudeBot', re: /ClaudeBot/i },
  { name: 'PerplexityBot', re: /PerplexityBot/i },
  { name: 'GoogleOther', re: /GoogleOther/i },
  { name: 'Googlebot', re: /Googlebot/i },
  { name: 'Bingbot', re: /bingbot/i },
  { name: 'Applebot-Extended', re: /Applebot-Extended/i },
  { name: 'Applebot', re: /Applebot/i },
  { name: 'Bytespider', re: /Bytespider/i },
  { name: 'Amazonbot', re: /Amazonbot/i },
  { name: 'CCBot', re: /CCBot/i },
  { name: 'YouBot', re: /YouBot/i },
  { name: 'cohere-ai', re: /cohere-ai/i },
  { name: 'DuckAssistBot', re: /DuckAssistBot/i },
  { name: 'Meta-ExternalAgent', re: /Meta-ExternalAgent/i },
  { name: 'Diffbot', re: /Diffbot/i },
  { name: 'AI2Bot', re: /AI2Bot/i },
  { name: 'Mistral', re: /Mistral/i },
  { name: 'DeepSeek', re: /DeepSeek/i },
  // SEO araclari — musteri gorumek isteyebilir (GPTtimize Ahrefs'i de gosteriyor)
  { name: 'AhrefsBot', re: /AhrefsBot/i },
  { name: 'SemrushBot', re: /SemrushBot/i },
];

/**
 * On-demand fetcher = canli cite sinyali. OAI-SearchBot BILEREK YOK (02.12.2026):
 * OpenAI onu arama dizini tarayicisi olarak tanimliyor ("used to surface websites in search
 * results"), kullanicinin anlik istegi ChatGPT-User. Claude-SearchBot da bu yuzden listede yok.
 */
const CITE_FETCH_BOTS = new Set([
  'ChatGPT-User', 'Perplexity-User',
  'Claude-User', 'Claude-Web', 'Meta-ExternalFetcher', 'MistralAI-User',
]);

const MAX_BATCH = 500;
const DAILY_EVENT_CAP = 50_000; // site basina/gun — kacak worker DB'yi doldurmasin
const RETENTION_DAYS = CRAWLER_EVENT_RETENTION_DAYS;

export interface IngestEvent {
  ua?: string;
  bot?: string;
  path?: string;
  status?: number;
  ts?: string | number;
  /**
   * Botun IP'si — dogrulama icin (bot-verification.ts). Worker: cf-connecting-ip;
   * WordPress: REMOTE_ADDR; nginx: $remote_addr. Imzali govdenin icinde oldugu
   * icin ucuncu kisi degistiremez. SAKLANMAZ: yalniz siniflandirma sonucu yazilir.
   * Eski kurulumlar gondermez → isabet 'unknown' (dogrulanamadi).
   */
  ip?: string;
  /** WordPress: HTTP_CF_CONNECTING_IP — yalniz ip bir Cloudflare adresiyse kullanilir */
  fwd?: string;
  /** Cloudflare Worker: request.cf.asn */
  asn?: number;
  /** Cloudflare Worker: Cloudflare bu istegi dogrulanmis bot saydi (yalniz true gonderilir) */
  cfVerified?: boolean;
}

/** Ingest govdesinden gelen metin alanini sinirla (IP icin 64 karakter yeter) */
function shortText(v: unknown, max = 64): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
}

/** Ingest istegini imzalayan basliklar + govdenin HAM hali */
export interface IngestAuthContext {
  signature?: string | null;
  timestamp?: string | null;
  /** Yeniden serilestirme (JSON.stringify) imzayi bozar — express'in ham gorduğu gövde */
  rawBody: string;
}

@Injectable()
export class LiveCrawlerService {
  private readonly log = new Logger(LiveCrawlerService.name);
  private readonly verifier: BotVerifier;
  /** Imzali istekler icin site basina dakikalik kova (ingest-rate-limit.ts) */
  private readonly siteLimiter = new FixedWindowLimiter(60_000);
  /** Bu surecte 429 ile dusen imzali istekler — dakikada bir kvStore'a yazilir */
  private readonly throttledPending = new Map<string, { n: number; last: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly webhook: WebhookNotifierService,
    verifier?: BotVerifier,
  ) {
    // Nest DI her zaman verir (audit.module); dogrudan `new` ile kuran testler surec ortak dogrulayicisini kullanir
    this.verifier = verifier ?? sharedBotVerifier();
  }

  // ────────────────────────────────────────────────────────────
  //  INGEST — edge kaynaklarindan batch event
  // ────────────────────────────────────────────────────────────

  resolveBot(ua: string): string | null {
    if (!ua) return null;
    for (const { name, re } of LIVE_BOT_REGISTRY) {
      if (re.test(ua)) return name;
    }
    return null;
  }

  async ingest(
    siteId: string,
    events: IngestEvent[],
    source = 'worker',
    auth?: IngestAuthContext,
  ): Promise<{ accepted: number; skipped: number; reason?: 'plan' }> {
    if (!siteId || !Array.isArray(events) || events.length === 0) {
      throw new BadRequestException('site + events zorunlu');
    }
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { id: true, userId: true, name: true, ingestSecret: true, user: { select: { plan: true, role: true } } },
    });
    if (!site) throw new NotFoundException('Site bulunamadi');

    // IMZA ZORUNLU. Sirri olmayan site de reddedilir (henuz snippet uretmemis
    // demektir) — "sir yoksa serbest gec" davranisi acigi aynen geri getirirdi.
    const verdict = verifyIngestSignature({
      secret: site.ingestSecret,
      signature: auth?.signature,
      timestamp: auth?.timestamp,
      rawBody: auth?.rawBody ?? '',
    });
    if (!verdict.ok) {
      this.log.warn(`[${siteId}] Ingest reddedildi (${source}): ${describeIngestFailure(verdict.reason!)}`);
      throw new UnauthorizedException('Ingest imzasi dogrulanamadi');
    }

    // SITE KOVASI — yalniz imzasi dogrulanan istek buraya gelir; paylasimli
    // Worker cikis IP'leri yuzunden IP basina tavan mesru trafigi kesiyordu
    // (ingest-rate-limit.ts). Dusen istek sayilir ve panelde gorunur.
    if (!this.siteLimiter.take(siteId, ingestSiteRateLimit())) {
      this.recordThrottled(siteId);
      throw new HttpException(
        { statusCode: 429, message: 'Site ingest tavani asildi', retryAfter: this.siteLimiter.retryAfterSeconds() },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // PLAN KAPISI — imzadan SONRA: imzasiz istek plan durumunu ogrenemesin.
    // Sahibin planinda liveCrawler (Ajans) yoksa olaylar KABUL EDILIR AMA
    // KAYDEDILMEZ (accepted:0, reason:'plan'): ne CrawlerHitEvent ne gunluk
    // AiCrawlerHit toplami ne de cite bildirimi.
    // NEDEN 2xx (403 degil): snippet musterinin edge'inde (Cloudflare Worker,
    // WP eklentisi, nginx ajani) her bot ziyaretinde ateslenir. Hata kodu
    // donersek bazi kurulumlar (yeniden deneyen ajanlar, hata loglayan
    // eklentiler) dongu ve log gurultusu uretir; musterinin sitesine fayda
    // yok. Plan yukselince ayni snippet hicbir degisiklik olmadan yeniden
    // kaydetmeye baslar. Gunluk sayim sorgusu da yapilmaz (DB yuku yok).
    if (!ownerHasPlanFeature(site.user, 'liveCrawler')) {
      return { accepted: 0, skipped: events.length, reason: 'plan' };
    }

    // Gunluk tavan — kacak/dongusel worker koruması
    const dayStart = new Date(new Date().toISOString().slice(0, 10));
    const todayCount = await this.prisma.crawlerHitEvent.count({
      where: { siteId, ts: { gte: dayStart } },
    });
    if (todayCount >= DAILY_EVENT_CAP) {
      return { accepted: 0, skipped: events.length };
    }

    const now = Date.now();
    const cleanSource = ['worker', 'wp', 'log', 'beacon'].includes(source) ? source : 'worker';
    const rows: Array<{
      siteId: string; ts: Date; bot: string; path: string;
      status: number; isCiteFetch: boolean; source: string;
      verify: BotVerdict; verifyReason: string; asn: number | null;
    }> = [];
    const verifyInputs: Array<{ bot: string; ip: string | null; fwd: string | null; asn: number | null; cfVerified: boolean }> = [];

    for (const ev of events.slice(0, MAX_BATCH)) {
      const bot = (typeof ev.bot === 'string' && ev.bot.trim())
        ? this.normalizeBotName(ev.bot.trim())
        : this.resolveBot(String(ev.ua ?? ''));
      if (!bot) continue; // AI botu degil — kaydetme

      // Istemci ts'i yalnizca makul pencerede kabul et (saat kaymasi/injection)
      let ts = new Date();
      const raw = typeof ev.ts === 'number' ? ev.ts : Date.parse(String(ev.ts ?? ''));
      if (Number.isFinite(raw) && Math.abs(now - raw) < 10 * 60_000) ts = new Date(raw);

      const status = Number.isFinite(Number(ev.status)) ? Math.trunc(Number(ev.status)) : 200;
      rows.push({
        siteId,
        ts,
        bot,
        path: String(ev.path ?? '/').slice(0, 1000),
        status: Math.min(Math.max(status, 100), 599),
        isCiteFetch: CITE_FETCH_BOTS.has(bot),
        source: cleanSource,
        verify: 'unknown',
        verifyReason: 'no-ip',
        asn: null,
      });
      verifyInputs.push({
        bot,
        ip: shortText(ev.ip),
        fwd: shortText(ev.fwd),
        asn: typeof ev.asn === 'number' ? ev.asn : null,
        cfVerified: ev.cfVerified === true,
      });
    }

    if (rows.length === 0) return { accepted: 0, skipped: events.length };

    // IP dogrulamasi — hata asla ingest'i dusurmez; en kotu durumda 'unknown'
    try {
      const verdicts = await this.verifier.classifyMany(verifyInputs);
      verdicts.forEach((v, i) => {
        const r = rows[i]!;
        r.verify = v.verdict;
        r.verifyReason = v.reason;
        r.asn = v.asn;
      });
    } catch (err: any) {
      this.log.warn(`[${siteId}] Bot dogrulamasi yapilamadi: ${err?.message ?? err}`);
      for (const r of rows) { r.verify = 'unknown'; r.verifyReason = 'list-unavailable'; }
    }

    const room = DAILY_EVENT_CAP - todayCount;
    const toInsert = rows.slice(0, Math.max(0, room));
    await this.prisma.crawlerHitEvent.createMany({ data: toInsert });

    // Gunluk AiCrawlerHit toplamlarini guncelle — mevcut grafikler/KPI bozulmasin
    this.updateDailyAggregates(siteId, toInsert).catch((err) =>
      this.log.warn(`[${siteId}] Gunluk aggregate guncellenemedi: ${err.message}`),
    );

    // Cite sinyali bildirimi (gunde 1, fire-and-forget) — YALNIZ dogrulanmis:
    // "ChatGPT az once sayfani okudu" bildirimi taklit UA'yla tetiklenemesin
    const cites = toInsert.filter((r) => r.isCiteFetch && r.verify === 'verified');
    if (cites.length > 0) {
      this.notifyCiteFetch(site, cites).catch((err) =>
        this.log.warn(`[${siteId}] Cite bildirimi gonderilemedi: ${err.message}`),
      );
    }

    return { accepted: toInsert.length, skipped: events.length - toInsert.length };
  }

  // ────────────────────────────────────────────────────────────
  //  CANLI AKIS — UI 5 sn'de bir ceker
  // ────────────────────────────────────────────────────────────

  async recent(siteId: string, opts: { minutes?: number; limit?: number } = {}) {
    const minutes = Math.min(Math.max(opts.minutes ?? 10, 1), 120);
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const since = new Date(Date.now() - minutes * 60_000);
    const since24h = new Date(Date.now() - 24 * 3600_000);

    const [events, citeLast24h, citeCounts, health] = await Promise.all([
      this.prisma.crawlerHitEvent.findMany({
        where: { siteId, ts: { gte: since } },
        orderBy: { ts: 'desc' },
        take: limit,
        select: { id: true, ts: true, bot: true, path: true, status: true, isCiteFetch: true, source: true, verify: true, verifyReason: true },
      }),
      // Vitrin YALNIZ dogrulanmis cite'lari gosterir: taklit UA "ChatGPT sayfani okudu" dedirtemez
      this.prisma.crawlerHitEvent.findMany({
        where: { siteId, isCiteFetch: true, verify: 'verified', ts: { gte: since24h } },
        orderBy: { ts: 'desc' },
        take: 10,
        select: { ts: true, bot: true, path: true },
      }),
      this.prisma.crawlerHitEvent.groupBy({
        by: ['verify'],
        where: { siteId, isCiteFetch: true, ts: { gte: since24h } },
        _count: { _all: true },
      }),
      readIngestHealth(this.prisma as any, siteId),
    ]);

    // Pencere icindeki bot sayaclari (limit'ten bagimsiz gercek toplam), dogrulama kirilimiyla
    const counts = await this.prisma.crawlerHitEvent.groupBy({
      by: ['bot', 'verify'],
      where: { siteId, ts: { gte: since } },
      _count: { _all: true },
    });
    const bots = new Map<string, { bot: string; hits: number; verified: number; unverified: number; unknown: number }>();
    for (const c of counts) {
      const cur = bots.get(c.bot) ?? { bot: c.bot, hits: 0, verified: 0, unverified: 0, unknown: 0 };
      const n = c._count._all;
      cur.hits += n;
      if (c.verify === 'verified') cur.verified += n;
      else if (c.verify === 'unverified') cur.unverified += n;
      else cur.unknown += n;
      bots.set(c.bot, cur);
    }
    // Siralama dogrulanmis isabete gore: manset gercek ziyaret
    const byBot = [...bots.values()].sort((a, b) => b.verified - a.verified || b.hits - a.hits);
    const total = byBot.reduce((a, b) => a + b.hits, 0);
    const verification = {
      verified: byBot.reduce((a, b) => a + b.verified, 0),
      unverified: byBot.reduce((a, b) => a + b.unverified, 0),
      unknown: byBot.reduce((a, b) => a + b.unknown, 0),
    };
    const citeFetchCounts24h = { verified: 0, unverified: 0, unknown: 0 };
    for (const c of citeCounts) {
      const k = c.verify === 'verified' || c.verify === 'unverified' ? c.verify : 'unknown';
      citeFetchCounts24h[k] += c._count._all;
    }

    // "Worker Connected": son 10 dk icinde herhangi bir event
    const lastEventAt = health.lastEventAt ? new Date(health.lastEventAt) : null;
    const workerConnected = !!lastEventAt && Date.now() - lastEventAt.getTime() < 10 * 60_000;

    return {
      windowMinutes: minutes,
      workerConnected,
      lastEventAt,
      lastEventSource: health.lastEventSource,
      /** UA'si bot olan TUM istekler (dogrulanmis + taklit olabilir + dogrulanamadi) */
      total,
      verification,
      byBot,
      events,
      citeFetches24h: citeLast24h,
      citeFetchCounts24h,
      ingestHealth: health,
    };
  }

  // ────────────────────────────────────────────────────────────
  //  429 SAYACI — site tavanina takilan imzali istekler
  // ────────────────────────────────────────────────────────────

  /** Bellekte biriktirir; dakikada bir kvStore'a yazilir (patlama aninda her 429'da DB'ye yazilmaz) */
  recordThrottled(siteId: string): void {
    const cur = this.throttledPending.get(siteId) ?? { n: 0, last: 0 };
    cur.n++;
    cur.last = Date.now();
    this.throttledPending.set(siteId, cur);
  }

  @Interval(60_000)
  async flushThrottled(): Promise<number> {
    if (this.throttledPending.size === 0) return 0;
    const batch = [...this.throttledPending.entries()];
    this.throttledPending.clear();
    let written = 0;
    for (const [siteId, p] of batch) {
      const day = new Date(p.last).toISOString().slice(0, 10);
      const key = throttleKey(siteId, day);
      try {
        const row = await this.prisma.kvStore.findUnique({ where: { key } });
        const prev = parseThrottleValue(row?.value);
        const value = JSON.stringify({ n: prev.n + p.n, last: new Date(p.last).toISOString() });
        await this.prisma.kvStore.upsert({
          where: { key },
          create: { key, value, expiresAt: new Date(Date.now() + 8 * 86_400_000) },
          update: { value },
        });
        written++;
      } catch (err: any) {
        this.log.warn(`[${siteId}] 429 sayaci yazilamadi: ${err?.message ?? err}`);
      }
    }
    if (written > 0) this.log.warn(`Ingest site tavani: ${batch.reduce((a, [, p]) => a + p.n, 0)} istek 429 ile dustu (${written} site)`);
    return written;
  }

  // ────────────────────────────────────────────────────────────
  //  KURULUM SNIPPET'LERI — Worker / WP / nginx
  // ────────────────────────────────────────────────────────────

  /**
   * Site'nin ingest sirrini dondur; yoksa uret ve kaydet.
   * Snippet uretimi bunu cagirir — kullanici kurulum kodunu ilk gordugunde sir
   * hazir olsun, "once sir uret" diye ayri bir adim olmasin.
   */
  async ensureIngestSecret(siteId: string): Promise<string> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { id: true, ingestSecret: true },
    });
    if (!site) throw new NotFoundException('Site bulunamadi');
    if (site.ingestSecret) return site.ingestSecret;

    // KOSULLU YAZMA — oku-sonra-yaz yarisini kapatir.
    // Snippet ucu bir GET ve kullanici sayfayi acinca otomatik cagriliyor.
    // Duz update ile iki sekme ayni anda acildiginda iki farkli sir uretilip
    // sonuncusu kazaniyordu; ilk sekmedeki snippet'i kuran musteri sessizce
    // 401 aliyordu. updateMany + ingestSecret:null kosulu ile yalnizca ilk
    // yazan kazanir, kaybeden mevcut sirri okur.
    const secret = generateIngestSecret();
    const yazildi = await this.prisma.site.updateMany({
      where: { id: siteId, ingestSecret: null },
      data: { ingestSecret: secret },
    });
    if (yazildi.count === 0) {
      const taze = await this.prisma.site.findUnique({
        where: { id: siteId },
        select: { ingestSecret: true },
      });
      if (taze?.ingestSecret) return taze.ingestSecret;
    }
    this.log.log(`[${siteId}] Ingest sirri uretildi`);
    return secret;
  }

  /**
   * Sirri yenile — eski sir aninda gecersiz olur, yani sahada kurulu her
   * snippet imzasi duser. Sizinti supheli oldugunda dogru davranis budur;
   * kullaniciya snippet'i yeniden kurmasi soylenir.
   */
  async rotateIngestSecret(siteId: string): Promise<{ secret: string; warning: string }> {
    const site = await this.prisma.site.findUnique({ where: { id: siteId }, select: { id: true } });
    if (!site) throw new NotFoundException('Site bulunamadi');

    const secret = generateIngestSecret();
    await this.prisma.site.update({ where: { id: siteId }, data: { ingestSecret: secret } });
    this.log.warn(`[${siteId}] Ingest sirri yenilendi — eski snippet'ler artik reddedilecek`);
    return {
      secret,
      warning: 'Yeni anahtar üretildi. Eski anahtarla imzalanan istekler artık reddediliyor — Worker / WordPress / nginx snippet\'ini yeniden kopyalayıp kurmanız gerekiyor, aksi halde bot ziyaretleri kaydedilmez.',
    };
  }

  async snippets(siteId: string) {
    const secret = await this.ensureIngestSecret(siteId);
    const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? 'https://ranksup.ai').replace(/\/+$/, '');
    const ingest = `${apiBase}/api/tracker/events`;
    const uaPattern = LIVE_BOT_REGISTRY.map((b) => b.re.source).join('|');

    // Sablonlarin hepsi AYNI kanonik metni imzalar: `${timestamp}.${rawBody}`.
    // Govde ONCE string'e cevrilip hem imzada hem istekte AYNI string kullanilir;
    // iki kez serilestirmek (bir imza icin, bir gonderim icin) anahtar sirasi
    // farkindan dolayi imzayi sessizce bozabilir.
    const cloudflareWorker = `// RanksUp Live Crawler — Cloudflare Worker
// Kurulum: Cloudflare Dashboard → Workers & Pages → Create Worker →
// bu kodu yapistir → Deploy → siteni Worker Route ile bagla (ör. example.com/*)
// NOT: RANKSUP_SECRET gizlidir; bu kodu herkese acik bir repoda paylasma.
const RANKSUP_INGEST = '${ingest}';
const SITE_ID = '${siteId}';
const RANKSUP_SECRET = '${secret}';
const AI_BOT = /${uaPattern}/i;
// Surum 2: botun IP'si (dogrulama icin; RanksUp IP'yi saklamaz) + 429/5xx'te yeniden deneme
const RANKSUP_WORKER_VERSION = 2;
const RETRY_STATUS = [429, 500, 502, 503, 504];

async function ranksupSign(payload) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(RANKSUP_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// En fazla 3 deneme; 429/5xx ya da ag hatasinda bekleyip yeniden dener
async function ranksupSend(event) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ts = String(Date.now());
    const body = JSON.stringify({ site: SITE_ID, source: 'worker', v: RANKSUP_WORKER_VERSION, events: [event] });
    const sig = await ranksupSign(ts + '.' + body);
    let res = null;
    try {
      res = await fetch(RANKSUP_INGEST, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'X-RanksUp-Timestamp': ts,
          'X-RanksUp-Signature': 'sha256=' + sig,
        },
        body,
      });
    } catch (e) { res = null; }
    if (res && !RETRY_STATUS.includes(res.status)) return;
    if (attempt === 2) return;
    const retryAfter = res ? Number(res.headers.get('retry-after')) : NaN;
    const wait = retryAfter > 0 && retryAfter <= 5 ? retryAfter * 1000 : 300 * 2 ** attempt + Math.random() * 300;
    await new Promise((r) => setTimeout(r, wait));
  }
}

export default {
  async fetch(request, env, ctx) {
    const response = await fetch(request); // istegi normal isle — sifir gecikme
    const ua = request.headers.get('user-agent') || '';
    if (AI_BOT.test(ua)) {
      const cf = request.cf || {};
      const bm = cf.botManagement || {};
      const event = {
        ua,
        path: new URL(request.url).pathname,
        status: response.status,
        ts: Date.now(),
        // Cloudflare'in yazdigi gercek istemci IP'si — "gercek bot mu" dogrulamasi icin
        ip: request.headers.get('cf-connecting-ip') || '',
        asn: typeof cf.asn === 'number' ? cf.asn : undefined,
        // Bot Management planlarinda Cloudflare'in kendi dogrulamasi (varsa ek sinyal)
        cfVerified: bm.verifiedBot === true || (typeof cf.verifiedBotCategory === 'string' && cf.verifiedBotCategory !== '') ? true : undefined,
      };
      ctx.waitUntil(ranksupSend(event).catch(() => {}));
    }
    return response;
  },
};`;

    const wordpress = `<?php
/**
 * Plugin Name: RanksUp Live Crawler
 * Description: AI bot ziyaretlerini (GPTBot, ClaudeBot, ChatGPT-User...) RanksUp'a anlik bildirir.
 * Version: 1.2
 * 1.2: botun IP'si dogrulama icin gonderilir (RanksUp IP'yi saklamaz).
 */
// NOT: RANKSUP_SECRET gizlidir; bu dosyayi herkese acik bir repoda paylasma.
define('RANKSUP_INGEST', '${ingest}');
define('RANKSUP_SITE', '${siteId}');
define('RANKSUP_SECRET', '${secret}');

add_action('template_redirect', function () {
  $ua = isset($_SERVER['HTTP_USER_AGENT']) ? $_SERVER['HTTP_USER_AGENT'] : '';
  if (!$ua || !preg_match('/${uaPattern.replace(/\//g, '\\/')}/i', $ua)) return;

  $ts   = (string) round(microtime(true) * 1000);
  $body = wp_json_encode(array(
    'site'   => RANKSUP_SITE,
    'source' => 'wp',
    'events' => array(array(
      'ua'     => $ua,
      'path'   => isset($_SERVER['REQUEST_URI']) ? strtok($_SERVER['REQUEST_URI'], '?') : '/',
      'status' => 200,
      'ts'     => (int) $ts,
      // Dogrulama icin botun IP'si. fwd yalniz REMOTE_ADDR bir Cloudflare adresiyse kullanilir
      'ip'     => isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '',
      'fwd'    => isset($_SERVER['HTTP_CF_CONNECTING_IP']) ? $_SERVER['HTTP_CF_CONNECTING_IP'] : '',
    )),
  ));
  $sig = hash_hmac('sha256', $ts . '.' . $body, RANKSUP_SECRET);

  wp_remote_post(RANKSUP_INGEST, array(
    'timeout'  => 2,
    'blocking' => false, // ziyaretciyi bekletme
    'headers'  => array(
      'Content-Type'        => 'application/json',
      'X-RanksUp-Timestamp' => $ts,
      'X-RanksUp-Signature' => 'sha256=' . $sig,
    ),
    'body'     => $body,
  ));
});`;

    const nginx = `#!/usr/bin/env bash
# RanksUp Live Crawler — nginx access log ajani
# Kurulum: sunucuda calistir (systemd service veya screen/tmux icinde)
# Log formati: varsayilan "combined" beklenir.
# NOT: SECRET gizlidir; dosya izinlerini kisitla (chmod 600).
INGEST='${ingest}'
SITE='${siteId}'
SECRET='${secret}'
tail -F /var/log/nginx/access.log | while read -r line; do
  ua=$(echo "$line" | grep -oE '"[^"]*"$' | tr -d '"')
  echo "$ua" | grep -qiE '${uaPattern}' || continue
  # Botun IP'si (combined formatta ilk alan) — dogrulama icin, RanksUp saklamaz
  ip=$(echo "$line" | awk '{print $1}')
  path=$(echo "$line" | awk '{print $7}')
  status=$(echo "$line" | awk '{print $9}')
  # Milisaniye epoch — date +%s%3N BSD/macOS'ta yok, carpim her yerde calisir
  ts=$(( $(date +%s) * 1000 ))
  body="{\\"site\\":\\"$SITE\\",\\"source\\":\\"log\\",\\"events\\":[{\\"ua\\":\\"$ua\\",\\"path\\":\\"$path\\",\\"status\\":$status,\\"ts\\":$ts,\\"ip\\":\\"$ip\\"}]}"
  sig=$(printf '%s' "$ts.$body" | openssl dgst -sha256 -hmac "$SECRET" -r | awk '{print $1}')
  # --retry: 429 ve 5xx'te curl kendisi bekleyip yeniden dener
  curl -s -m 5 --retry 2 --retry-max-time 15 -X POST "$INGEST" -H 'Content-Type: application/json' \\
    -H "X-RanksUp-Timestamp: $ts" \\
    -H "X-RanksUp-Signature: sha256=$sig" \\
    -d "$body" > /dev/null 2>&1 &
done`;

    return { ingestUrl: ingest, ingestSecret: secret, cloudflareWorker, wordpress, nginx };
  }

  // ────────────────────────────────────────────────────────────
  //  BAKIM + YARDIMCILAR
  // ────────────────────────────────────────────────────────────

  /** 60 gunden eski ham event'leri temizle — gunluk 03:40 UTC */
  @Cron('40 3 * * *')
  async purgeOld() {
    if (!(await acquireCronLock(this.prisma, 'crawler-event-purge', 'daily'))) return;
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000);
    const res = await this.prisma.crawlerHitEvent.deleteMany({ where: { ts: { lt: cutoff } } });
    if (res.count > 0) this.log.log(`Crawler event purge: ${res.count} satir silindi (<${cutoff.toISOString().slice(0, 10)})`);
  }

  private normalizeBotName(raw: string): string | null {
    // Edge ajani bot adini kendisi cozduyse yine de registry'e esle —
    // serbest metin bot adi enjeksiyonunu engeller
    const hit = LIVE_BOT_REGISTRY.find((b) => b.name.toLowerCase() === raw.toLowerCase() || b.re.test(raw));
    return hit?.name ?? null;
  }

  /**
   * Gunluk AiCrawlerHit toplamlari. Kovalar log yuklemesiyle AYNI kuralla
   * (isSuccessfulCrawlStatus): basarili = 2xx + 304; 301/302/307/308 yalniz
   * hits'te kalir (ham durum koduyla crawlerHitEvent'te de durur). Eskiden
   * `status < 300` idi: Worker'in ilettigi 304'ler hicbir kovaya girmiyordu
   * (inceleme R16); 1xx ise "basarili" sayiliyordu (ingest 0 ya da negatif
   * durumu 100'e sikistirir — yani durumu bilinmeyen istek basarili gorunurdu).
   */
  private async updateDailyAggregates(
    siteId: string,
    rows: Array<{ bot: string; ts: Date; status: number; path: string; verify?: BotVerdict }>,
  ) {
    type Agg = {
      date: Date; bot: string; hits: number; s2xx: number; s4xx: number; s5xx: number;
      verified: number; unverified: number; u2xx: number; u4xx: number; u5xx: number;
    };
    const byDateBot = new Map<string, Agg>();
    for (const r of rows) {
      const dateKey = r.ts.toISOString().slice(0, 10);
      const key = `${dateKey}|${r.bot}`;
      const cur = byDateBot.get(key) ?? {
        date: new Date(dateKey), bot: r.bot, hits: 0, s2xx: 0, s4xx: 0, s5xx: 0,
        verified: 0, unverified: 0, u2xx: 0, u4xx: 0, u5xx: 0,
      };
      cur.hits++;
      const bucket = isSuccessfulCrawlStatus(r.status) ? '2' : r.status >= 500 ? '5' : r.status >= 400 ? '4' : null;
      if (bucket === '2') cur.s2xx++;
      else if (bucket === '5') cur.s5xx++;
      else if (bucket === '4') cur.s4xx++;
      if (r.verify === 'verified') cur.verified++;
      else if (r.verify === 'unverified') {
        // Taklit olabilecek isteklerin durum kovalari ayri tutulur: hata alarmi bunlari duser
        cur.unverified++;
        if (bucket === '2') cur.u2xx++;
        else if (bucket === '5') cur.u5xx++;
        else if (bucket === '4') cur.u4xx++;
      }
      byDateBot.set(key, cur);
    }
    for (const agg of byDateBot.values()) {
      await this.prisma.aiCrawlerHit.upsert({
        where: { siteId_date_bot: { siteId, date: agg.date, bot: agg.bot } },
        create: {
          siteId, date: agg.date, bot: agg.bot,
          hits: agg.hits, uniqueUrls: 0, topUrls: [],
          status2xx: agg.s2xx, status4xx: agg.s4xx, status5xx: agg.s5xx,
          verifiedHits: agg.verified, unverifiedHits: agg.unverified,
          unverified2xx: agg.u2xx, unverified4xx: agg.u4xx, unverified5xx: agg.u5xx,
        },
        update: {
          hits: { increment: agg.hits },
          status2xx: { increment: agg.s2xx },
          status4xx: { increment: agg.s4xx },
          status5xx: { increment: agg.s5xx },
          verifiedHits: { increment: agg.verified },
          unverifiedHits: { increment: agg.unverified },
          unverified2xx: { increment: agg.u2xx },
          unverified4xx: { increment: agg.u4xx },
          unverified5xx: { increment: agg.u5xx },
        },
      });
    }
  }

  /** Gunun ILK cite-fetch'inde bildirim + webhook (spam yok) */
  private async notifyCiteFetch(
    site: { id: string; userId: string; name: string },
    cites: Array<{ bot: string; path: string }>,
  ) {
    const stamp = new Date().toISOString().slice(0, 10);
    const lockKey = `cite-notif:${site.id}:${stamp}`;
    try {
      await this.prisma.kvStore.create({
        data: { key: lockKey, value: '1', expiresAt: new Date(Date.now() + 3 * 86_400_000) },
      });
    } catch {
      return; // bugun zaten bildirildi
    }

    const first = cites[0]!;
    const label = first.bot.replace('-User', '').replace('OAI-SearchBot', 'ChatGPT Search');
    const title = `🔥 ${label} az önce sayfanı bir cevap için okudu`;
    const body = `${site.name}: ${first.bot} → ${first.path}${cites.length > 1 ? ` (+${cites.length - 1} sayfa daha)` : ''}. Bu, gerçek bir kullanıcının AI sohbetinde içeriğinin canlı çekildiği anlamına gelir.`;

    await this.notifications.create({
      userId: site.userId,
      type: 'SYSTEM',
      title,
      body,
      link: `/sites/${site.id}/crawler-live`,
    });
    this.webhook.notify({
      siteId: site.id,
      siteName: site.name,
      event: 'cite_fetch',
      title,
      message: body,
    }).catch(() => { /* webhook opsiyonel */ });
  }
}
