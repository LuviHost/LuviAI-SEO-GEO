import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Kurucuya giden e-postalarin gizli kopyasi (sahip 30.11.2026: "bana giden tüm mailler ...
 * adresine de gitsin admin olarak"). Adres koda yazilmaz: ayar YONETICI_EPOSTA_KOPYA.
 * Musteriye giden e-postaya ASLA kopya eklenmez.
 */
const resendSend = vi.fn(async (_: any) => ({ data: { id: 're_1' } }));
vi.mock('resend', () => ({ Resend: class { emails = { send: resendSend }; } }));
const { EmailService, kopyaAlicilari } = await import('./email.service.js');

function kur(ayar: string) {
  const prisma = {
    user: { findUnique: vi.fn(async () => ({ deletionRequestedAt: null })), findFirst: vi.fn(async () => ({ email: 'Kurucu@Ornek.com' })) },
    emailLog: { create: vi.fn(async () => ({})) },
    notification: { findFirst: vi.fn(async () => null), create: vi.fn(async () => ({})) },
  };
  const settings = { getString: vi.fn(async () => ayar) };
  return { svc: new EmailService(prisma as never, settings as never), prisma };
}

describe('EmailService — kurucuya giden e-postanin gizli kopyasi', () => {
  let once: string | undefined;
  beforeEach(() => { once = process.env.RESEND_API_KEY; process.env.RESEND_API_KEY = 're_test'; resendSend.mockClear(); });
  afterEach(() => { if (once === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = once; });

  it('ayar metni: ayiricilar, gecersiz adres, kurucunun kendisi ve tekrar ayiklanir', () => {
    expect(kopyaAlicilari('a@x.com, B@x.com;a@x.com  kurucu@ornek.com bozuk', 'kurucu@ornek.com')).toEqual(['a@x.com', 'b@x.com']);
    expect(kopyaAlicilari('', 'k@o.com')).toEqual([]);
  });

  it('kurucuya giden ham ve sablon e-postada BCC eklenir (buyuk/kucuk harf farki onemsiz)', async () => {
    const t = kur('ortak@ornek.com');
    await t.svc.sendRaw({ to: 'kurucu@ornek.com', subject: 'Ücretsiz test', html: '<p>x</p>' });
    expect(resendSend.mock.calls[0][0]).toMatchObject({ to: 'kurucu@ornek.com', bcc: ['ortak@ornek.com'] });
  });

  it('musteriye giden e-postada kopya YOK', async () => {
    const t = kur('ortak@ornek.com');
    await t.svc.sendRaw({ to: 'musteri@firma.com', subject: 'Rapor', html: '<p>x</p>' });
    expect(resendSend.mock.calls[0][0]).not.toHaveProperty('bcc');
  });

  it('ayar bossa ya da okunamazsa kopya yok, e-posta yine gider', async () => {
    const t = kur('');
    await t.svc.sendRaw({ to: 'kurucu@ornek.com', subject: 'x', html: 'x' });
    expect(resendSend.mock.calls[0][0]).not.toHaveProperty('bcc');
    const bozuk = new EmailService(kur('').prisma as never, { getString: vi.fn(async () => { throw new Error('db'); }) } as never);
    const r = await bozuk.sendRaw({ to: 'kurucu@ornek.com', subject: 'x', html: 'x' });
    expect(r.ok).toBe(true);
    expect(resendSend.mock.calls[1][0]).not.toHaveProperty('bcc');
  });

  it('ayar servisi olmadan (testler, eski kurulum) kopya yok', async () => {
    const svc = new EmailService({ emailLog: { create: async () => ({}) } } as never);
    await svc.sendRaw({ to: 'kurucu@ornek.com', subject: 'x', html: 'x' });
    expect(resendSend.mock.calls[0][0]).not.toHaveProperty('bcc');
  });
});
