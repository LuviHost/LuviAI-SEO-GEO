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
