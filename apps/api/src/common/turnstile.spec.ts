import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicCitationController } from '../audit/public-citation.controller.js';
import { PublicSeoAnalysisController } from '../audit/public-seo-analysis.controller.js';
import { insanDogrulamasiIste, TURNSTILE_FAILED_MESSAGE } from './turnstile.js';

/** Robot kontrolu (26.12.2026, sahip: "robot olmasin gonderen diye kontrol edelim") — uc tarama formu */
const log = { warn: vi.fn() } as any;
const ORJ = process.env.TURNSTILE_SECRET;
let ag: any;

function cevap(success: boolean, kodlar: string[] = []) {
  ag.mockImplementation(async () => new Response(JSON.stringify({ success, 'error-codes': kodlar }), { status: 200 }));
}
const istek = (ip = '203.0.113.7') => ({ headers: { 'user-agent': 'Mozilla/5.0 (Macintosh)' }, ip, socket: { remoteAddress: ip } }) as never;

beforeEach(() => {
  log.warn.mockClear();
  ag = vi.spyOn(globalThis, 'fetch');
  cevap(true);
  process.env.TURNSTILE_SECRET = 'gizli';
});
afterEach(() => {
  ag.mockRestore();
  if (ORJ === undefined) delete process.env.TURNSTILE_SECRET;
  else process.env.TURNSTILE_SECRET = ORJ;
});

describe('insanDogrulamasiIste', () => {
  it('anahtar yoksa kapali: token aranmaz, aga cikilmaz', async () => {
    delete process.env.TURNSTILE_SECRET;
    await expect(insanDogrulamasiIste(undefined, '1.1.1.1', log)).resolves.toBeUndefined();
    expect(ag).not.toHaveBeenCalled();
  });

  it.each([undefined, '', '   ', 42, { a: 1 }])('token yok / bozuk (%s): 403, aga cikilmaz', async (t) => {
    await expect(insanDogrulamasiIste(t, '1.1.1.1', log)).rejects.toMatchObject({ status: 403, message: TURNSTILE_FAILED_MESSAGE });
    expect(ag).not.toHaveBeenCalled();
  });

  // 29.12.2026: ana sayfa testinde haksiz 403 lerin nedeni gorulemiyordu
  it.each([
    ['hata:300010', '300010'],
    ['hata:betik', 'betik'],
    ['hata:', 'bildirilmedi'],
    [undefined, 'bildirilmedi'],
    ['hata:x\n[Nest] sahte satir ' + 'a'.repeat(99), 'xNestsahtesatir' + 'a'.repeat(17)],
  ])('jeton yerine gelen neden (%j) token sayilmaz: 403, aga cikilmaz, loga sade yazilir', async (t, neden) => {
    await expect(insanDogrulamasiIste(t, '1.1.1.1', log)).rejects.toMatchObject({ status: 403 });
    expect(ag).not.toHaveBeenCalled();
    expect(log.warn.mock.calls).toEqual([[`Turnstile jetonu yok: ${neden}`]]);
  });

  it('gecerli token gecer; anahtar, token ve IP Cloudflare e gider', async () => {
    await insanDogrulamasiIste('tok', '1.1.1.1', log);
    const [url, o] = ag.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(Object.fromEntries(new URLSearchParams(String(o.body)))).toEqual({
      secret: 'gizli', response: 'tok', remoteip: '1.1.1.1', idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(ag).toHaveBeenCalledTimes(1);
  });

  it('reddedilen token 403; neden loga yazilir, anahtar yazilmaz', async () => {
    cevap(false, ['invalid-input-secret']);
    await expect(insanDogrulamasiIste('tok', '1.1.1.1', log)).rejects.toMatchObject({ status: 403 });
    expect(log.warn.mock.calls.flat().join(' ')).toContain('invalid-input-secret');
    expect(log.warn.mock.calls.flat().join(' ')).not.toContain('gizli');
    // Cloudflare "hayir" dediyse yeniden sorulmaz
    expect(ag).toHaveBeenCalledTimes(1);
  });

  describe('Cloudflare e ulasilamazsa', () => {
    const json = (govde: unknown, status = 200) => new Response(JSON.stringify(govde), { status });
    const anahtarlar = () => ag.mock.calls.map(([, o]: [string, RequestInit]) => new URLSearchParams(String(o.body)).get('idempotency_key'));
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    // 29.12.2026: gecerli jetonlu ziyaretci, sunucunun istegi 10 sn takildigi icin 403 aldi
    it.each([
      ['takilan istek', () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))],
      ['5xx', async () => new Response('<html>', { status: 502 })],
      ['internal-error', async () => json({ success: false, 'error-codes': ['internal-error'] })],
    ])('%s: ziyaretci reddedilmez, ayni anahtarla yeniden sorulur', async (_ad, ilk) => {
      ag.mockImplementationOnce(ilk);
      const s = insanDogrulamasiIste('tok', '1.1.1.1', log);
      await vi.runAllTimersAsync();
      await expect(s).resolves.toBeUndefined();
      expect(ag).toHaveBeenCalledTimes(2);
      expect(new Set(anahtarlar()).size).toBe(1);
      expect(log.warn.mock.calls.flat().join(' ')).toContain('2. denemede dogruladi');
    });

    it('uc deneme de tutmazsa 403; ham hata istemciye gitmez, loga yazilir', async () => {
      ag.mockRejectedValue(new Error('ECONNRESET'));
      const s = insanDogrulamasiIste('tok', '1.1.1.1', log).catch((e: unknown) => e);
      await vi.runAllTimersAsync();
      expect(await s).toMatchObject({ status: 403, message: TURNSTILE_FAILED_MESSAGE });
      expect(ag).toHaveBeenCalledTimes(3);
      expect(log.warn.mock.calls).toEqual([["Turnstile'a ulasilamadi, 3 deneme: ECONNRESET"]]);
    });
  });
});

describe('tarama formlari robot kontrolu ister', () => {
  function analiz() {
    const citation = {
      onKontrol: vi.fn(async (d: unknown) => ({ domain: String(d), brand: 'Ornek', title: 'Ornek', okundu: true })),
      hostOf: vi.fn((d: unknown) => ({ host: String(d) })),
      ipHash: vi.fn(() => 'ozet'),
    };
    const attempts = { talepYaz: vi.fn(async () => undefined), yarimYaz: vi.fn(async () => undefined) };
    return { ctrl: new PublicCitationController(citation as never, {} as never, {} as never, {} as never, attempts as never), citation, attempts };
  }

  it('/ucretsiz-analiz taramasi: token siz 403, sayfa okunmaz, kayit yazilmaz; tokenla gecer', async () => {
    const t = analiz();
    await expect(t.ctrl.analizOnKontrolu(istek(), { domain: 'ornek.com' })).rejects.toMatchObject({ status: 403 });
    expect(t.citation.onKontrol).not.toHaveBeenCalled();
    expect(t.attempts.yarimYaz).not.toHaveBeenCalled();
    await t.ctrl.analizOnKontrolu(istek(), { domain: 'ornek.com', turnstileToken: 'tok' });
    expect(t.attempts.yarimYaz).toHaveBeenCalledTimes(1);
  });

  it('/ucretsiz-analiz talebi: token siz 403, kayit yok; reddedilenler gunluk hakki yemez', async () => {
    const t = analiz();
    for (let i = 0; i < 10; i++) {
      await expect(t.ctrl.analizTalebi(istek(), { domain: 'ornek.com', email: 'a@b.co' })).rejects.toMatchObject({ status: 403 });
    }
    expect(t.attempts.talepYaz).not.toHaveBeenCalled();
    await expect(t.ctrl.analizTalebi(istek(), { domain: 'ornek.com', email: 'a@b.co', turnstileToken: 'tok' })).resolves.toEqual({ ok: true, domain: 'ornek.com' });
  });

  it('/seo-analizi: token siz 403, tarama baslamaz; tokenla baslar', async () => {
    const svc = { start: vi.fn(async () => ({ id: 'x' })) };
    const ctrl = new PublicSeoAnalysisController(svc as never);
    await expect(ctrl.start(istek(), { domain: 'ornek.com' })).rejects.toMatchObject({ status: 403 });
    expect(svc.start).not.toHaveBeenCalled();
    await ctrl.start(istek(), { domain: 'ornek.com', turnstileToken: 'tok' });
    expect(svc.start).toHaveBeenCalledWith('ornek.com', '203.0.113.7');
  });
});
