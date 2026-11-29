/**
 * Makale hakki bitince uretim dugmeleri kilitli: karar saf, sayilar API'nin
 * articleQuota alanindan; okunamayan / tutarsiz sayi kilit DEGIL (asil kapi sunucuda).
 * Calistirma: cd apps/web && ../api/node_modules/.bin/vitest run --root . src/lib
 */
import { describe, expect, it } from 'vitest';
// plans.ts'in importu yok — API'nin tek kaynagi dogrudan okunur (ranksup-md.spec.mts ile ayni yol)
import { findPlan } from '../../../api/src/billing/plans';
import { GENERATION_LOCK_COPY, generationLock } from './article-allowance';
import { PLAN_LOCK_COPY, UPGRADE_HREF } from './plan-lock';

describe('generationLock — hak bitti, dugme kilitli', () => {
  it('deneme hakki bitti (/me/dashboard plan enum): deneme metni, yukseltme baglantisi', () => {
    const l = generationLock({ limit: 2, remaining: 0, used: 2 }, 'TRIAL');
    expect(l).toEqual({
      locked: true,
      reason: 'trial_used',
      label: 'Planını yükselt',
      href: '/pricing',
      // 11.11.2026 paket yapisi: makale uretimi yalniz Profesyonel ve ustunde — "planını yükselt"
      // Baslangic'i da kapsardi (sunucunun deneme 403'u de "Profesyonel plana geç" der)
      hint: 'Ücretsiz denemedeki 2 makale hakkını kullandın. Yeni makale üretmek için Büyüme planına geç.',
      // Yukseltme yolu sunucudan gelir (hesap durumu verilmedi): uydurulmaz (plan-limit.spec.mts)
      offer: null,
    });
    // Ayni kaynak: kilitli takvim yazisinin dugmesiyle ayni etiket ve hedef
    expect(l.label).toBe(PLAN_LOCK_COPY.cta);
    expect(l.href).toBe(UPGRADE_HREF);
  });

  it('deneme: /billing/users/:id/current plan TANIMI ({ id: "trial" }) da deneme sayilir', () => {
    const l = generationLock({ limit: 2, remaining: 0, used: 2 }, { id: 'trial', name: 'Deneme' });
    expect(l.locked).toBe(true);
    expect(l.reason).toBe('trial_used');
  });

  it('denemede "ay basinda yenilenir" denmez (deneme hakki omur boyu)', () => {
    const l = generationLock({ limit: 2, remaining: 0, used: 2 }, 'TRIAL');
    expect(l.hint).not.toMatch(/yenilenir|ayın başında/);
  });

  // Ornek plan PRO (40 makale): 11.11.2026'dan beri Baslangic (STARTER) makale uretmez, "makale
  // yazabilen ucretli plan" ornegi olamaz.
  it('ucretli planin aylik hakki bitti: aylik metin, ay basinda yenilenir + yukselt', () => {
    const l = generationLock({ limit: 40, remaining: 0, used: 40 }, 'PRO');
    expect(l.locked).toBe(true);
    expect(l.reason).toBe('monthly_used');
    expect(l.hint).toBe(GENERATION_LOCK_COPY.monthly(40));
    expect(l.hint).toContain('Bu ayki 40 makale hakkını kullandın');
    expect(l.hint).toContain('gelecek ayın başında yenilenir');
    expect(l.label).toBe('Planını yükselt');
    expect(l.href).toBe('/pricing');
    // Plan tanimi bicimi de ayni sonucu verir
    expect(generationLock({ limit: 40, remaining: 0, used: 40 }, { id: 'pro' }).reason).toBe('monthly_used');
  });

  it('plan okunamadi ama hak bitti: kilitli, yenilenme iddiasi olmayan genel metin', () => {
    for (const plan of [null, undefined, '', {}]) {
      const l = generationLock({ limit: 2, remaining: 0, used: 2 }, plan);
      expect(l.locked, String(plan)).toBe(true);
      expect(l.reason).toBe('allowance_used');
      expect(l.hint).not.toMatch(/yenilenir/);
    }
  });

  it('kullanilan limiti asmis (sayac ust sinirda degil): yine kilitli', () => {
    expect(generationLock({ limit: 2, remaining: 0, used: 3 }, 'TRIAL').locked).toBe(true);
  });
});

describe('generationLock — acik kalir', () => {
  it('kalan hak varsa acik (son hak dahil)', () => {
    for (const q of [{ limit: 2, remaining: 1, used: 1 }, { limit: 2, remaining: 2, used: 0 }, { limit: 15, remaining: 1, used: 14 }]) {
      const l = generationLock(q, 'TRIAL');
      expect(l.locked, JSON.stringify(q)).toBe(false);
      expect(l.reason).toBeNull();
      expect(l.hint).toBeNull();
    }
    expect(generationLock({ limit: 40, remaining: 3, used: 37 }, 'PRO').locked).toBe(false);
  });

  it('kota yok / okunamadi (eski API, sunucu null, ag hatasi): acik — fail open', () => {
    for (const q of [null, undefined, {}, 'x', 0, []]) {
      expect(generationLock(q, 'TRIAL').locked, JSON.stringify(q)).toBe(false);
    }
  });

  it('bicim disi sayi: acik', () => {
    for (const q of [
      { limit: '2', remaining: 0, used: 2 },
      { limit: 2, remaining: '0', used: 2 },
      { limit: 2, remaining: 0 },
      { limit: 2, remaining: -1, used: 3 },
      { limit: 2, remaining: NaN, used: 2 },
      { limit: Infinity, remaining: 0, used: 2 },
    ]) {
      expect(generationLock(q, 'TRIAL').locked, JSON.stringify(q)).toBe(false);
    }
  });

  // 11.11.2026 (uc paket): Baslangic paketinin makale limiti 0 (api plans.ts articlesPerMonth 0).
  // Sunucu kurali: deneme disi plan + limit 0 → 403 "Makale üretimi bu pakette yok. Makale üretmek
  // için Profesyonel plana geç." (quota.service articleQuotaError). Dugme ayni kuralla ONCEDEN
  // kilitlenir. Eskiden bu durumda kilit yoktu: Baslangic musterisi acik "Üret" dugmesine basip
  // hata okuyordu.
  it('limit 0, deneme disi plan (Baslangic: makale uretimi yok): dugme kilitli, sunucunun 403 cumlesiyle; yukseltme baglantisi', () => {
    const baslangic = findPlan('starter')!;
    expect(baslangic.articlesPerMonth).toBe(0);
    for (const plan of ['STARTER', { id: 'starter', name: baslangic.name_tr }]) {
      const l = generationLock({ limit: baslangic.articlesPerMonth, remaining: 0, used: 0 }, plan);
      expect(l, JSON.stringify(plan)).toEqual({
        locked: true, reason: 'no_article_plan', label: PLAN_LOCK_COPY.cta, href: UPGRADE_HREF,
        hint: GENERATION_LOCK_COPY.noArticles, offer: null,
      });
    }
    // Sunucunun cumlesiyle birebir ayni; plan adi makale ureten en dusuk satistaki plan
    expect(GENERATION_LOCK_COPY.noArticles).toBe(`Makale üretimi bu pakette yok. Makale üretmek için ${findPlan('growth')!.name_tr} planına geç.`);
    // Sayac sifir olmasa da (gecis donemi) hak 0 → kilitli; sunucu da boyle reddeder
    expect(generationLock({ limit: 0, remaining: 0, used: 5 }, 'STARTER').reason).toBe('no_article_plan');
    // Adi taninmayan ama deneme olmayan plan: sunucu limit 0 dediyse uretim yine 403 → ayni kilit
    expect(generationLock({ limit: 0, remaining: 0, used: 5 }, 'MYSTERY').reason).toBe('no_article_plan');
  });

  it('limit 0 ama plan deneme ya da okunamadi: bozuk veri — kilit gosterilmez, karar sunucunun', () => {
    expect(generationLock({ limit: 0, remaining: 0, used: 0 }, 'TRIAL').locked).toBe(false);
    expect(generationLock({ limit: 0, remaining: 0, used: 0 }, { id: 'trial' }).locked).toBe(false);
    expect(generationLock({ limit: 0, remaining: 0, used: 0 }, null).locked).toBe(false);
    expect(generationLock({ limit: 0, remaining: 0, used: 0 }, '').locked).toBe(false);
    // Kalan hak > 0 gorunuyorsa (tutarsiz) kilit yok
    expect(generationLock({ limit: 0, remaining: 3, used: 0 }, 'STARTER').locked).toBe(false);
  });

  it('tutarsiz sayilar (kalan 0 ama kullanilan limitin altinda): kilit yok, karar sunucunun', () => {
    expect(generationLock({ limit: 40, remaining: 0, used: 3 }, 'PRO').locked).toBe(false);
  });

  it('acik durumda da etiket ve hedef tanimli (cagiran kosulsuz okuyabilir)', () => {
    const l = generationLock(null, null);
    expect(l).toEqual({ locked: false, reason: null, label: 'Planını yükselt', href: '/pricing', hint: null, offer: null });
  });
});

describe('generationLock — denemede "Uret" icin yayin hedefi (sunucu generation-readiness)', () => {
  const href = '/sites/s1/publish-targets';
  const notReady = { requiresSource: true, ready: false, message: 'Önce bağla (sunucu metni)' };

  it('hedef yok: "Önce yayın hedefini bağla" → yayin hedefleri sayfasi, sunucunun metniyle', () => {
    const l = generationLock({ limit: 2, remaining: 2, used: 0 }, 'TRIAL', { readiness: notReady, publishTargetsHref: href });
    expect(l).toEqual({ locked: true, reason: 'source_required', label: 'Önce yayın hedefini bağla', href, hint: 'Önce bağla (sunucu metni)', offer: null });
  });

  it('hedef bagli ya da ucretli plan (sart yok): acik', () => {
    expect(generationLock({ limit: 2, remaining: 2, used: 0 }, 'TRIAL', { readiness: { requiresSource: true, ready: true, message: null }, publishTargetsHref: href }).locked).toBe(false);
    expect(generationLock({ limit: 40, remaining: 40, used: 0 }, 'PRO', { readiness: { requiresSource: false, ready: true, message: null }, publishTargetsHref: href }).locked).toBe(false);
  });

  it('hak bittiyse once yukseltme kilidi (hedef baglamak bitmis hakki geri getirmez)', () => {
    expect(generationLock({ limit: 2, remaining: 0, used: 2 }, 'TRIAL', { readiness: notReady, publishTargetsHref: href }).reason).toBe('trial_used');
  });

  it('readiness okunamadi (eski API / ag hatasi) ya da site bilinmiyor: kilit gosterilmez, sunucu korur', () => {
    expect(generationLock({ limit: 2, remaining: 2, used: 0 }, 'TRIAL', { readiness: null, publishTargetsHref: href }).locked).toBe(false);
    expect(generationLock({ limit: 2, remaining: 2, used: 0 }, 'TRIAL', { readiness: notReady, publishTargetsHref: null }).locked).toBe(false);
  });
});
