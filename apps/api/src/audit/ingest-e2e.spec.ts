import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

/**
 * Ingest limiti testte kucultuluyor — bkz. tracker.controller.ts
 * INGEST_RATE_LIMIT. Uretim degeri 300; burada 50 ile AYNI davranis
 * yuzlerce istek atmadan olculuyor: eski hali 400 ardisik HTTP istegi
 * atiyordu ve makine mesgulken once 60sn sonra 120sn tavanini asip testi
 * dusurdu (iki kez yasandi).
 *
 * 5 denendi ve DOSYADAKI DIGER testleri dusurdu — onlar da ayni uc'a istek
 * atiyor ve limiti tuketiyorlardi. 50, diger testlerin toplam istegi ile
 * throttle testinin maliyeti arasindaki dogru denge.
 */
const TEST_LIMIT = 50;
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { LiveCrawlerService } from './live-crawler.service.js';
import { AiReferrerService } from './ai-referrer.service.js';
import { PersonaChatService } from './persona-chat.service.js';
import { WebhookNotifierService } from './webhook-notifier.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import { AuthGuard } from '../auth/auth.guard.js';
import {
  computeIngestSignature,
  INGEST_SIGNATURE_HEADER,
  INGEST_TIMESTAMP_HEADER,
  INGEST_TIMESTAMP_TOLERANCE_MS,
} from './ingest-auth.js';

/**
 * INGEST ZINCIRI — HTTP UCTAN UCA.
 *
 * NEDEN VAR: ingest-auth.spec.ts imza fonksiyonlarini saf birim olarak sinar,
 * ama ZINCIRI sinamaz. Imza dogru hesaplansa bile su uc kablodan biri koparsa
 * TUM ingest sessizce 401'e duser ve mevcut birim testleri yine yesil kalir:
 *
 *   1) rawBody: main.ts'te NestFactory.create(AppModule, { rawBody: true })
 *      olmazsa req.rawBody undefined kalir, controller bos string imzalar.
 *   2) header adlari: express basliklari KUCUK HARFE cevirir; controller
 *      headers[INGEST_SIGNATURE_HEADER] ile okur. Sabit buyuk harfli olsaydi
 *      lookup daima undefined donerdi.
 *   3) @SkipThrottle({ default: false }) + @Throttle override: sinif
 *      seviyesindeki @SkipThrottle() ingest ucunu de muaf birakirdi.
 *
 * Bu dosya gercek Nest HTTP yiginini (global AuthGuard + ThrottlerGuard +
 * ValidationPipe + 'api' prefix) ayaga kaldirir; yalnizca Prisma ve yan etki
 * servisleri sahtedir. DB'ye BAGLANMAZ.
 */

// ── Sabitler ────────────────────────────────────────────────────────────────
const SITE_ID = 'site_e2e_1';
const SECRET = 'luvi_ing_0123456789abcdef0123456789abcdef0123456789abcdef';
const ROUTE = '/api/tracker/events';

/**
 * design:paramtypes shim.
 *
 * NEDEN: apps/api'de vitest yapilandirmasi yok, yani testler esbuild ile
 * derleniyor ve esbuild `emitDecoratorMetadata` DESTEKLEMIYOR. Bu yuzden
 * kaynak siniflarda constructor tip metadatasi olusmuyor ve Nest'in DI'si
 * bagimliliklari cozemiyor ("Nest can't resolve dependencies"). Burada
 * tsc'nin uretecegi metadatanin AYNISINI elle yaziyoruz — uretim davranisi
 * degismiyor, yalnizca test kosucusunun eksigi kapatiliyor.
 *
 * Bagimlilik SIRASI kaynaktaki constructor ile birebir ayni olmak zorunda;
 * degisirse mock'lar yanlis parametreye enjekte olur ve testler patlar (ki
 * bu da istenen uyaridir).
 */
function shimParamTypes(target: unknown, deps: unknown[]): void {
  if (!Reflect.getMetadata('design:paramtypes', target as object)) {
    Reflect.defineMetadata('design:paramtypes', deps, target as object);
  }
}

/**
 * Controller DINAMIK import ediliyor.
 *
 * NEDEN: @Throttle dekoratoru sinif TANIMLANIRKEN calisiyor ve limiti
 * process.env.INGEST_RATE_LIMIT'ten okuyor. ESM'de importlar hoist edildigi
 * icin dosya basindaki bir env atamasi GEC kalirdi — dekorator zaten
 * calismis olurdu. Bu yuzden env once set edilip modul sonra yukleniyor.
 */
process.env.INGEST_RATE_LIMIT = String(TEST_LIMIT);
const { TrackerController } = await import('./tracker.controller.js');
shimParamTypes(TrackerController, [AiReferrerService, PersonaChatService, LiveCrawlerService]);
shimParamTypes(LiveCrawlerService, [PrismaService, NotificationsService, WebhookNotifierService]);
shimParamTypes(AuthGuard, [PrismaService, Reflector, ApiKeysService]);

// ── Sahte Prisma — gercek DB'ye hicbir baglanti yok ─────────────────────────
function makePrismaMock() {
  return {
    site: {
      findUnique: vi.fn(async () => ({
        id: SITE_ID,
        userId: 'user_1',
        name: 'E2E Site',
        ingestSecret: SECRET,
        // Canli Tarayici Ajans planinda; alt planda olay kabul edilir ama kaydedilmez
        user: { plan: 'AGENCY', role: 'USER' },
      })),
    },
    crawlerHitEvent: {
      count: vi.fn(async () => 0),
      createMany: vi.fn(async (args: any) => ({ count: args?.data?.length ?? 0 })),
    },
    // Gunluk toplamlar fire-and-forget cagriliyor; tanimsiz kalirsa
    // yalnizca warn loglar ama gurultu yapmasin diye sahtelendi.
    aiCrawlerHit: { upsert: vi.fn(async () => ({})) },
    kvStore: { create: vi.fn(async () => ({})) },
  };
}

type PrismaMock = ReturnType<typeof makePrismaMock>;

async function createIngestApp(): Promise<{ app: INestApplication; prisma: PrismaMock }> {
  const prisma = makePrismaMock();

  const moduleRef = await Test.createTestingModule({
    // Global throttler varsayilani KASITLI olarak cok dusuk (2/dk): ingest ucu
    // kendi @Throttle({ limit: 300 }) override'ini uygulamazsa ucuncu istek
    // 429 doner ve test patlar.
    imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])],
    controllers: [TrackerController],
    providers: [
      LiveCrawlerService,
      { provide: PrismaService, useValue: prisma },
      { provide: NotificationsService, useValue: { create: vi.fn(async () => ({})) } },
      { provide: WebhookNotifierService, useValue: { notify: vi.fn(async () => ({})) } },
      { provide: AiReferrerService, useValue: { record: vi.fn(async () => ({})) } },
      { provide: PersonaChatService, useValue: { buildWidgetJs: vi.fn(() => '') } },
      { provide: ApiKeysService, useValue: { validate: vi.fn(async () => null) } },
      // Uretimdeki global guard'lar — @Public() gercekten calisiyor mu,
      // throttle override gercekten uygulaniyor mu buradan gorulur.
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: APP_GUARD, useClass: ThrottlerGuard },
    ],
  }).compile();

  // main.ts ile AYNI uygulama ayarlari: rawBody, ValidationPipe, 'api' prefix.
  const app = moduleRef.createNestApplication({ rawBody: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.setGlobalPrefix('api');
  await app.init();

  return { app, prisma };
}

/** Ham govdeyi imzalayip basliklarla birlikte gonder. */
function signedPost(
  app: INestApplication,
  rawBody: string,
  opts: { secret?: string; timestamp?: number; signature?: string } = {},
) {
  const ts = opts.timestamp ?? Date.now();
  const signature =
    opts.signature ?? computeIngestSignature(opts.secret ?? SECRET, ts, rawBody);

  return request(app.getHttpServer())
    .post(ROUTE)
    .set('Content-Type', 'application/json')
    // Basliklar BILEREK karisik harfli gonderiliyor: controller sabitleri
    // kucuk harfli, express de kucuk harfe cevirir. Bu esleme koparsa
    // dogru imzali istekler bile 401 olurdu.
    .set('X-RanksUp-Signature', signature)
    .set('X-RanksUp-Timestamp', String(ts))
    .send(rawBody);
}

describe('POST /api/tracker/events — ingest zinciri (HTTP)', () => {
  let app: INestApplication;
  let prisma: PrismaMock;

  beforeAll(async () => {
    ({ app, prisma } = await createIngestApp());
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    prisma.crawlerHitEvent.createMany.mockClear();
    prisma.crawlerHitEvent.count.mockClear();
    prisma.site.findUnique.mockClear();
  });

  it('dogru imzali istek kabul edilir ve event servise ULASIR', async () => {
    const rawBody = JSON.stringify({
      site: SITE_ID,
      source: 'worker',
      events: [{ ua: 'Mozilla/5.0 (compatible; GPTBot/1.1; +https://openai.com/gptbot)', path: '/blog/geo', status: 200 }],
    });

    const res = await signedPost(app, rawBody);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ accepted: 1, skipped: 0 });

    // Zincirin sonu: satir gercekten yazma cagrisina ulasti mi?
    expect(prisma.crawlerHitEvent.createMany).toHaveBeenCalledTimes(1);
    const written = prisma.crawlerHitEvent.createMany.mock.calls[0][0].data;
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      siteId: SITE_ID,
      bot: 'GPTBot',
      path: '/blog/geo',
      status: 200,
      source: 'worker',
      isCiteFetch: false,
    });
  });

  it('imzasiz istek 401 doner ve hicbir sey yazilmaz', async () => {
    const rawBody = JSON.stringify({
      site: SITE_ID,
      events: [{ ua: 'GPTBot/1.1', path: '/', status: 200 }],
    });

    const res = await request(app.getHttpServer())
      .post(ROUTE)
      .set('Content-Type', 'application/json')
      .send(rawBody);

    expect(res.status).toBe(401);
    expect(prisma.crawlerHitEvent.createMany).not.toHaveBeenCalled();
  });

  it('yanlis imza 401 doner', async () => {
    const rawBody = JSON.stringify({
      site: SITE_ID,
      events: [{ ua: 'GPTBot/1.1', path: '/', status: 200 }],
    });

    // Baska bir sirla uretilmis, bicimi tamamen gecerli bir imza.
    const res = await signedPost(app, rawBody, { secret: SECRET + 'x' });

    expect(res.status).toBe(401);
    expect(prisma.crawlerHitEvent.createMany).not.toHaveBeenCalled();
  });

  it('eski zaman damgasi 401 doner (replay penceresi disi)', async () => {
    const rawBody = JSON.stringify({
      site: SITE_ID,
      events: [{ ua: 'GPTBot/1.1', path: '/', status: 200 }],
    });

    // Imza bu eski damgayla DOGRU hesaplaniyor; reddin tek sebebi pencere.
    const stale = Date.now() - INGEST_TIMESTAMP_TOLERANCE_MS - 60_000;
    const res = await signedPost(app, rawBody, { timestamp: stale });

    expect(res.status).toBe(401);
    expect(prisma.crawlerHitEvent.createMany).not.toHaveBeenCalled();
  });

  it('imzalandiktan sonra govde degistirilirse 401 (ham govde uzerinden dogrulama)', async () => {
    const signedBody = JSON.stringify({
      site: SITE_ID,
      events: [{ ua: 'GPTBot/1.1', path: '/fiyatlar', status: 200 }],
    });
    const tamperedBody = JSON.stringify({
      site: SITE_ID,
      events: [{ ua: 'GPTBot/1.1', path: '/fiyatlar', status: 500 }],
    });

    const ts = Date.now();
    const res = await request(app.getHttpServer())
      .post(ROUTE)
      .set('Content-Type', 'application/json')
      .set('X-RanksUp-Signature', computeIngestSignature(SECRET, ts, signedBody))
      .set('X-RanksUp-Timestamp', String(ts))
      .send(tamperedBody);

    expect(res.status).toBe(401);
    expect(prisma.crawlerHitEvent.createMany).not.toHaveBeenCalled();
  });

  it('HAM metin imzalanir — bosluk/anahtar sirasi farkli govde de gecerli sayilir', async () => {
    // Bu test 5. testin AYNASI: orada degisen govde reddedilmeli, burada ise
    // JSON.stringify'in URETMEYECEGI bir metin (girintili, anahtarlari ters
    // sirali) kabul edilmeli. Dogrulama parse edilmis nesneyi yeniden
    // serilestirseydi imza tutmaz ve bu istek 401 olurdu.
    const rawBody = `{\n  "events" : [ { "bot": "ChatGPT-User", "path": "/urun/geo", "status": 200 } ],\n  "source":"wp",\n  "site":"${SITE_ID}"\n}`;
    expect(rawBody).not.toBe(JSON.stringify(JSON.parse(rawBody)));

    const res = await signedPost(app, rawBody);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ accepted: 1, skipped: 0 });
    const written = prisma.crawlerHitEvent.createMany.mock.calls[0][0].data;
    expect(written[0]).toMatchObject({ bot: 'ChatGPT-User', path: '/urun/geo', source: 'wp', isCiteFetch: true });
  });

  it('OAI-SearchBot arama dizini tarayicisi: canli atif sinyali DEGIL; OAI-AdsBot taninir ve atif degil (OpenAI bot sayfasi, 02.12.2026)', async () => {
    const rawBody = JSON.stringify({ events: [
      { bot: 'OAI-SearchBot', path: '/urun/geo', status: 200 },
      { ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-AdsBot/1.0; +https://openai.com/adsbot', path: '/kampanya', status: 200 },
    ], source: 'wp', site: SITE_ID });
    const res = await signedPost(app, rawBody);
    expect(res.status).toBe(201);
    const written = prisma.crawlerHitEvent.createMany.mock.calls[0][0].data;
    expect(written.find((w: any) => w.bot === 'OAI-SearchBot')).toMatchObject({ isCiteFetch: false });
    expect(written.find((w: any) => w.bot === 'OAI-AdsBot')).toMatchObject({ isCiteFetch: false });
  });

  it('bilinmeyen site 404 doner (imza dogrulamasindan once site lookup)', async () => {
    prisma.site.findUnique.mockResolvedValueOnce(null as any);
    const rawBody = JSON.stringify({ site: 'yok', events: [{ ua: 'GPTBot/1.1' }] });

    const res = await signedPost(app, rawBody);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/tracker/events — throttle override', () => {
  let app: INestApplication;

  beforeAll(async () => {
    // Global varsayilan 2 istek/dk; ingest ucu kendi override'ini uygular.
    ({ app } = await createIngestApp());
  });

  afterAll(async () => {
    await app?.close();
  });

  it('sinif seviyesindeki @SkipThrottle ingest ucunu muaf BIRAKMAZ, ama override limiti yukseltir', async () => {
    const rawBody = JSON.stringify({
      site: SITE_ID,
      events: [{ ua: 'GPTBot/1.1', path: '/', status: 200 }],
    });
    const server = app.getHttpServer();

    // 1) Global limit (2) asilsa bile ingest ucu 429 vermemeli — override etkin.
    for (let i = 0; i < 5; i++) {
      const res = await request(server)
        .post(ROUTE)
        .set('Content-Type', 'application/json')
        .send(rawBody);
      expect(res.status).toBe(401); // imzasiz; ama throttle'a takilmadi
    }

    // 2) SkipThrottle({ default: false }) gercekten muafiyeti kaldirdi mi:
    //    limit dolunca 429 gelmeli. Gelmezse uc tamamen limitsizdir ve
    //    imzasiz istekle ucuz CPU/DB tuketimi vektoru acik kalir.
    //
    // LIMIT TESTTE KUCULTULDU (INGEST_RATE_LIMIT=5, asagida beforeAll'da).
    // Uretim limiti 300 ve sabitken bu test her kosumda 400 ardisik HTTP
    // istegi atmak zorundaydi; makine mesgulken toplam sure once 60sn sonra
    // 120sn tavanini asip testi dusurdu. Once paralel partiler denendi ve
    // ECONNRESET verdi (uc 429 dondurunce soket kapaniyor). Dogru cozum
    // istek SAYISINI dusurmek: olculen davranis ayni, maliyet 400 -> ~8.
    let sawTooMany = false;
    for (let i = 0; i < TEST_LIMIT + 5 && !sawTooMany; i++) {
      const res = await request(server)
        .post(ROUTE)
        .set('Content-Type', 'application/json')
        .send(rawBody);
      if (res.status === 429) sawTooMany = true;
    }
    expect(sawTooMany, 'ingest ucu tamamen limitsiz — imzasiz istekle CPU tuketilebilir').toBe(true);
  }, 30_000);
});

describe('POST /api/tracker/events — imzali istekler site bazli sayilir (IP tavanina takilmaz)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await createIngestApp());
  });

  afterAll(async () => {
    delete process.env.INGEST_SITE_RATE_LIMIT;
    await app?.close();
  });

  /*
   * Vaka (02.11.2026): Worker'lar paylasimli Cloudflare cikis IP'lerinden yollar;
   * IP basina tavan (uretimde 300/dk) patlamada gercek bot isabetlerini 429 ile
   * dusuruyordu (Cloudflare'e gore ~3,5 kat eksik sayim). Artik ayni IP'den gelen
   * dogru imzali istekler IP tavaninin (testte 50) USTUNE cikabilir; tavan site
   * basinadir ve dolunca 429 + Retry-After doner (Worker bekleyip yeniden dener).
   */
  it('ayni IP\'den IP tavanini asan imzali istekler kabul edilir; site tavani dolunca 429 + Retry-After', async () => {
    const SITE_LIMIT = TEST_LIMIT + 10;
    process.env.INGEST_SITE_RATE_LIMIT = String(SITE_LIMIT);
    const rawBody = JSON.stringify({
      site: SITE_ID,
      source: 'worker',
      events: [{ ua: 'GPTBot/1.2', path: '/', status: 200, ip: '132.196.86.5' }],
    });
    // Dakika siniri test ortasina denk gelirse kova sifirlanir: 429'a kadar gonder,
    // ilk 429'dan once en az SITE_LIMIT (> IP tavani) basari gorulmeli.
    let ok = 0;
    let over: request.Response | null = null;
    for (let i = 0; i < SITE_LIMIT * 2 + 2 && !over; i++) {
      const res = await signedPost(app, rawBody);
      if (res.status === 429) over = res;
      else {
        expect(res.status, `istek ${i + 1}`).toBe(201);
        ok++;
      }
    }
    expect(ok).toBeGreaterThanOrEqual(SITE_LIMIT);
    expect(over?.status).toBe(429);
    expect(Number(over!.headers['retry-after'])).toBeGreaterThan(0);

    // Imzasiz istek hala IP kovasinda: site tavani dolu olsa da 401 (imza once), IP kovasi ayri
    const unsigned = await request(app.getHttpServer()).post(ROUTE).set('Content-Type', 'application/json').send(rawBody);
    expect(unsigned.status).toBe(401);
  }, 60_000);
});
