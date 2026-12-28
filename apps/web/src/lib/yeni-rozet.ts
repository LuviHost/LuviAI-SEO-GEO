/**
 * "Yeni" rozeti — panelde yeni ya da yenilenen bir ozelligin kartinda SURELI etiket.
 * Kalici "Yeni" etiketi anlamini yitirir; her rozet bir bitis tarihiyle yazilir
 * (YYYY-MM-DD, o gun dahil gorunur, ertesi gun kendiliginden kalkar).
 * Next importu yok — spec dosyasi bunu dogrudan calistirir.
 */
export function yeniMi(bitis: string, simdi: Date = new Date()): boolean {
  const t = Date.parse(`${bitis}T23:59:59+03:00`);
  return Number.isFinite(t) && simdi.getTime() <= t;
}

/** 02.12.2026 Google AI duyurusu (bildirim + kart rozetleri) — iki hafta */
export const GOOGLE_AI_ARALIK_2026_BITIS = '2026-12-16';

/** 28.12.2026: Google'in AI verisi API'den kendiliginden geliyor (Analitik menusu + Google AI sekmesi + karti) — uc hafta */
export const GOOGLE_AI_OTOMATIK_BITIS = '2027-01-18';

/** Oncelik 3 (02.12.2026 tasarimi): Google markali sinifi + gorselle arama kartlari — 6 Ocak 2027'ye kadar */
export const OCAK_2027_BITIS = '2027-01-06';
