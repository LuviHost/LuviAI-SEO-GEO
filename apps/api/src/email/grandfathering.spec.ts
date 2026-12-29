import { describe, it, expect } from 'vitest';
import { eskiFiyatBilgisi } from './grandfathering.js';
import { BASE_PLANS } from '../billing/plans.js';
import { EmailService } from './email.service.js';

/**
 * 28.10.2026: e-posta "yeni fiyat"i sabit TL tablosundan aliyordu (PRO 4999 TL ≈ gercegin 1/3'u)
 * ve her plana Profesyonel ozelliklerini yaziyordu. Kaynak artik plans.ts.
 */
describe('eskiFiyatBilgisi', () => {
  it('yeni fiyat plans.ts sabit TL fiyatidir (24.12.2026; oncesinde USD)', () => {
    for (const id of ['STARTER', 'PRO', 'AGENCY', 'ENTERPRISE']) {
      expect(eskiFiyatBilgisi(id)!.yeniFiyatTry).toBe(BASE_PLANS.find((p) => p.id === id.toLowerCase())!.monthly_try);
    }
    expect(eskiFiyatBilgisi('PRO')!.yeniFiyatTry).toBe(17_999);
  });

  it('ozellikler plana gore: Baslangic planina Video/Apple Search Ads yazilmaz', () => {
    expect(eskiFiyatBilgisi('STARTER')!.ozellikler.join(' ')).not.toMatch(/Video|Apple Search Ads/);
    expect(eskiFiyatBilgisi('PRO')!.ozellikler.join(' ')).toMatch(/Video/);
    expect(eskiFiyatBilgisi('PRO')!.ozellikler.join(' ')).toMatch(/Apple Search Ads/);
  });

  // 11.11.2026 (uc paket): Baslangic'ta makale uretimi yok — "daha yuksek makale kotasi" yazilamaz
  it('makale kotasi maddesi yalniz makale hakki olan plana yazilir (Baslangic: yok)', () => {
    for (const p of BASE_PLANS) {
      if (p.monthly_try <= 0) continue;
      const metin = eskiFiyatBilgisi(p.id.toUpperCase())!.ozellikler.join(' ');
      if (p.articlesPerMonth > 0) expect(metin, p.id).toContain('Daha yüksek aylık makale kotası');
      else expect(metin, p.id).not.toMatch(/makale/i);
    }
    expect(BASE_PLANS.find((p) => p.id === 'starter')!.articlesPerMonth).toBe(0);
    expect(eskiFiyatBilgisi('STARTER')!.ozellikler.join(' ')).not.toMatch(/makale/i);
    expect(eskiFiyatBilgisi('STARTER')!.planAdi).toBe('Başlangıç');
  });

  // "Takılan sayfa kurtarma" eskiden her ucretli plana yaziliyordu; ozellik Profesyonel ve ustunde
  it('takilan sayfa kurtarma yalniz ozelligi olan plana yazilir; AI gorunurluk takibi her ucretli planda', async () => {
    const { BASE_PLANS, planHasFeature } = await import('../billing/plans.js');
    for (const p of BASE_PLANS.filter((x) => x.monthly_try > 0)) {
      const metin = eskiFiyatBilgisi(p.id.toUpperCase())!.ozellikler.join(' | ');
      expect(metin, p.id).toContain('AI görünürlük takibi');
      expect(/Takılan sayfa/.test(metin), p.id).toBe(planHasFeature(p.id, 'stuckPages'));
    }
    expect(eskiFiyatBilgisi('STARTER')!.ozellikler.join(' ')).not.toContain('Takılan sayfa');
  });

  it('ucretli plan degilse null (e-posta gitmez)', () => {
    expect(eskiFiyatBilgisi('TRIAL')).toBeNull();
    expect(eskiFiyatBilgisi('BILINMEYEN')).toBeNull();
    expect(eskiFiyatBilgisi(null)).toBeNull();
  });
});

describe('grandfathering sablonlari', () => {
  const svc = new EmailService({ emailLog: { create: async () => {} } } as never);
  const render = (t: string, d: Record<string, any>) => (svc as any).renderTemplate(t, d) as { subject: string; html: string };

  it('uyari: sabit TL yeni fiyat (KDV dahil), plana ozel ozellikler; dolar ve kur notu yok', () => {
    const b = eskiFiyatBilgisi('PRO')!;
    const { html } = render('grandfathering_expiring', {
      name: 'Ada', expiryDateText: '28 Kasım 2026', legacyPriceTry: 2999,
      newPriceTry: b.yeniFiyatTry, planName: b.planAdi, features: b.ozellikler,
    });
    expect(html).toContain('₺17.999');
    expect(html).toContain('₺2.999');
    expect(html).toContain('KDV dahil');
    expect(html).toContain('RanksUp Video');
    expect(html).not.toMatch(/TCMB|ABD doları|\$\d/);
  });

  it('gecti: sabit TL yeni fiyat; dolar ve kur notu yok', () => {
    // Plan adi ve fiyat plans.ts'ten (24.12.2026: Başlangıç 4.999 TL)
    const b = eskiFiyatBilgisi('STARTER')!;
    expect(b).toMatchObject({ planAdi: 'Başlangıç', yeniFiyatTry: 4_999 });
    const { html } = render('grandfathering_expired', { name: 'Ada', legacyPriceTry: 2999, newPriceTry: b.yeniFiyatTry, planName: b.planAdi });
    expect(html).toContain('₺4.999');
    expect(html).not.toMatch(/TCMB|\$\d/);
  });
});
