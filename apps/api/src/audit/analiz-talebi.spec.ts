import { describe, it, expect, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { ANALIZ_TALEP_IP_GUNLUK, PublicCitationController } from './public-citation.controller.js';
import { PublicCheckAttemptService } from './public-check-attempt.service.js';
import { attemptNotification } from './public-check-attempt.js';

/**
 * /ucretsiz-analiz (01.12.2026, sahip: "olcum baslatma, sadece veri al; analiz sonucunu
 * paylasacagiz de"): talep OLCUM YAPMAZ, yalniz kayit + yonetici bildirimi.
 * Vitest dekorator metadata'si uretmedigi icin denetleyici elle kurulur.
 */

function istek(ip = '1.2.3.4', ua = 'Mozilla/5.0 (Macintosh)') {
  return { headers: { 'user-agent': ua }, ip, socket: { remoteAddress: ip } } as never;
}

function kur() {
  const citation = {
    check: vi.fn(),
    onKontrol: vi.fn(async (d: unknown) => ({ domain: String(d), brand: 'Ornek', title: 'Ornek', okundu: true })),
    hostOf: vi.fn((d: unknown) => ({ host: String(d).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '') })),
    ipHash: vi.fn(() => 'ozet'),
  };
  const attempts = { record: vi.fn(), talepYaz: vi.fn(async () => undefined), yarimYaz: vi.fn(async () => undefined) };
  const ctrl = new PublicCitationController(citation as never, {} as never, {} as never, {} as never, attempts as never);
  return { ctrl, citation, attempts };
}

describe('POST analiz-talebi', () => {
  it('kayit yazilir, OLCUM YAPILMAZ', async () => {
    const { ctrl, citation, attempts } = kur();
    const r = await ctrl.analizTalebi(istek(), { domain: 'https://www.ornek.com/x', email: 'Ali@Ornek.com', pazarlamaIzni: true, kaynak: 'kobipratik', marka: 'Ornek' });
    expect(r).toEqual({ ok: true, domain: 'ornek.com' });
    expect(citation.check).not.toHaveBeenCalled();
    expect(attempts.talepYaz).toHaveBeenCalledWith(expect.objectContaining({
      domain: 'ornek.com', email: 'ali@ornek.com', pazarlamaIzni: true, kaynak: 'kobipratik', ipHash: 'ozet',
    }));
  });

  it('gecersiz e-posta 400, kayit yok', async () => {
    const { ctrl, attempts } = kur();
    await expect(ctrl.analizTalebi(istek(), { domain: 'ornek.com', email: 'yok' })).rejects.toMatchObject({ status: 400 });
    expect(attempts.talepYaz).not.toHaveBeenCalled();
  });

  it('kaynak yalniz guvenli kisa metin; pazarlama izni yalniz true ise', async () => {
    const { ctrl, attempts } = kur();
    await ctrl.analizTalebi(istek(), { domain: 'ornek.com', email: 'a@b.co', pazarlamaIzni: 'evet', kaynak: '<script>' });
    expect(attempts.talepYaz).toHaveBeenCalledWith(expect.objectContaining({ kaynak: null, pazarlamaIzni: false }));
  });

  it('bot UA 403', async () => {
    const { ctrl } = kur();
    await expect(ctrl.analizTalebi(istek('1.1.1.1', 'python-requests/2.31'), { domain: 'ornek.com', email: 'a@b.co' })).rejects.toMatchObject({ status: 403 });
  });

  it(`ayni IP gunde en fazla ${ANALIZ_TALEP_IP_GUNLUK} talep`, async () => {
    const { ctrl } = kur();
    for (let i = 0; i < ANALIZ_TALEP_IP_GUNLUK; i++) {
      await ctrl.analizTalebi(istek('9.9.9.9'), { domain: `s${i}.com`, email: 'a@b.co' });
    }
    await expect(ctrl.analizTalebi(istek('9.9.9.9'), { domain: 'son.com', email: 'a@b.co' })).rejects.toMatchObject({ status: 429 });
  });

  it('kayit yazilamazsa ziyaretci "aldik" gormez (500)', async () => {
    const { ctrl, attempts } = kur();
    attempts.talepYaz.mockRejectedValueOnce(new Error('db down'));
    const p = ctrl.analizTalebi(istek(), { domain: 'ornek.com', email: 'a@b.co' });
    await expect(p).rejects.toBeInstanceOf(HttpException);
    await expect(p).rejects.not.toMatchObject({ message: expect.stringContaining('db down') });
  });
});

describe('POST analiz-talebi/on-kontrol', () => {
  it('yalniz sayfa okunur; olcum yok', async () => {
    const { ctrl, citation } = kur();
    const r = await ctrl.analizOnKontrolu(istek(), { domain: 'ornek.com' });
    expect(r.domain).toBe('ornek.com');
    expect(citation.onKontrol).toHaveBeenCalledWith('ornek.com');
    expect(citation.check).not.toHaveBeenCalled();
  });

  it('tarama "yarim kaldi" olarak yazilir (kaynakla); olcum yok', async () => {
    const { ctrl, attempts, citation } = kur();
    await ctrl.analizOnKontrolu(istek(), { domain: 'ornek.com', kaynak: 'KobiPratik' });
    expect(attempts.yarimYaz).toHaveBeenCalledWith({ domain: 'ornek.com', ipHash: 'ozet', kaynak: 'kobipratik' });
    expect(citation.check).not.toHaveBeenCalled();
  });

  it('alan adi cozulemezse yarim kayit yazilmaz', async () => {
    const { ctrl, attempts, citation } = kur();
    citation.onKontrol.mockRejectedValueOnce(new HttpException('Siteye ulaşılamadı', 400));
    await expect(ctrl.analizOnKontrolu(istek(), { domain: 'yok.invalid' })).rejects.toMatchObject({ status: 400 });
    expect(attempts.yarimYaz).not.toHaveBeenCalled();
  });
});

describe('PublicCheckAttemptService.talepYaz', () => {
  it('requested olarak yazar ve yoneticiye panel + e-posta bildirimi gider', async () => {
    const prisma = {
      publicCheckAttempt: { create: vi.fn(async () => ({ id: 'k1' })), update: vi.fn(async () => ({})), findFirst: vi.fn(async () => null) },
      user: { findFirst: vi.fn(async () => ({ id: 'admin' })) },
    };
    const notifications = { create: vi.fn(async () => ({})) };
    const svc = new PublicCheckAttemptService(prisma as never, notifications as never);
    await svc.talepYaz({ domain: 'ornek.com', ipHash: 'ozet', email: 'a@b.co', pazarlamaIzni: false, kaynak: 'kobipratik' });
    expect(prisma.publicCheckAttempt.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ domain: 'ornek.com', outcome: 'requested', email: 'a@b.co', detail: 'kaynak: kobipratik' }),
    }));
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Analiz talebi: ornek.com', channels: ['inapp', 'email'] }));
  });

  it('kayit hatasi cagirana yansir (ziyaretci yanlis "aldik" gormesin)', async () => {
    const prisma = { publicCheckAttempt: { create: vi.fn(async () => { throw new Error('db'); }), findFirst: vi.fn(async () => null) }, user: { findFirst: vi.fn() } };
    const svc = new PublicCheckAttemptService(prisma as never, { create: vi.fn() } as never);
    await expect(svc.talepYaz({ domain: 'ornek.com', ipHash: '', email: 'a@b.co', pazarlamaIzni: false })).rejects.toThrow('db');
  });
});

describe('PublicCheckAttemptService.yarimYaz / yarim satirin talebe donmesi', () => {
  function kurSvc(yarim: { id: string } | null = null) {
    const prisma = {
      publicCheckAttempt: {
        create: vi.fn(async () => ({ id: 'yeni' })),
        update: vi.fn(async () => ({ id: 'y1' })),
        findFirst: vi.fn(async () => yarim),
      },
      user: { findFirst: vi.fn(async () => ({ id: 'admin' })) },
    };
    const notifications = { create: vi.fn(async () => ({})) };
    return { prisma, notifications, svc: new PublicCheckAttemptService(prisma as never, notifications as never) };
  }

  it('scanned olarak yazar, BILDIRIM GITMEZ', async () => {
    const { svc, prisma, notifications } = kurSvc();
    await svc.yarimYaz({ domain: 'ornek.com', ipHash: 'ozet', kaynak: 'kobipratik' });
    expect(prisma.publicCheckAttempt.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ domain: 'ornek.com', outcome: 'scanned', ip: 'ozet', detail: 'kaynak: kobipratik' }),
    }));
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('ayni site + ayni IP 24 saatte bir kez yazilir', async () => {
    const { svc, prisma } = kurSvc({ id: 'y1' });
    await svc.yarimYaz({ domain: 'ornek.com', ipHash: 'ozet' });
    expect(prisma.publicCheckAttempt.create).not.toHaveBeenCalled();
  });

  it('kayit hatasi yutulur (tarama ziyaretciye yine sonuc verir)', async () => {
    const { svc, prisma } = kurSvc();
    prisma.publicCheckAttempt.create.mockRejectedValueOnce(new Error('db'));
    await expect(svc.yarimYaz({ domain: 'ornek.com', ipHash: 'ozet' })).resolves.toBeUndefined();
  });

  it('e-posta gelince yarim satir talebe doner, yeni satir acilmaz', async () => {
    const { svc, prisma, notifications } = kurSvc({ id: 'y1' });
    await svc.talepYaz({ domain: 'ornek.com', ipHash: 'ozet', email: 'a@b.co', pazarlamaIzni: true, kaynak: 'kobipratik' });
    expect(prisma.publicCheckAttempt.create).not.toHaveBeenCalled();
    expect(prisma.publicCheckAttempt.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'y1' },
      data: expect.objectContaining({ outcome: 'requested', email: 'a@b.co', pazarlamaIzni: true }),
    }));
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Analiz talebi: ornek.com' }));
  });

  it('IP ozeti yoksa eslestirme yapilmaz (baskasinin satiri ele gecirilmez)', async () => {
    const { svc, prisma } = kurSvc({ id: 'y1' });
    await svc.talepYaz({ domain: 'ornek.com', ipHash: '', email: 'a@b.co', pazarlamaIzni: false });
    expect(prisma.publicCheckAttempt.findFirst).not.toHaveBeenCalled();
    expect(prisma.publicCheckAttempt.create).toHaveBeenCalled();
  });
});

describe('attemptNotification — scanned', () => {
  it('olcum yapilmadigini ve e-posta birakilmadigini soyler', () => {
    const n = attemptNotification({ domain: 'ornek.com', outcome: 'scanned' });
    expect(n.title).toBe('Ücretsiz test: ornek.com (yarım kaldı)');
    expect(n.note).toContain('e-posta bırakılmadı');
  });
});

describe('attemptNotification — requested', () => {
  it('olcum yapilmadigini soyler', () => {
    const n = attemptNotification({ domain: 'ornek.com', outcome: 'requested' });
    expect(n.title).toBe('Ücretsiz test: ornek.com (analiz talebi)');
    expect(n.note).toContain('ölçüm yapılmadı');
  });
});
