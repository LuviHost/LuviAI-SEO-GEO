/**
 * Dahili trafik isareti (29.11.2026) — ekibin kendi ziyaretleri GA4 raporlarina girmesin.
 *
 * NEDEN: GA4'teki "Internal Traffic" veri filtresi (11.11.2026, ETKIN) traffic_type=internal
 * parametreli trafigi dislar, ama parametreyi yalniz tek bir IP kurali veriyordu; ekip IP'si
 * degisince panel ve vitrin ziyaretleri yeniden sayildi (29.11 GA: 161 oturumun ~134'u
 * accounts.google.com donusu + search.google.com — ekip). Yonetici (role ADMIN) oturum actiginda
 * tarayiciya bu cerez yazilir; GTM'deki "Cookie - ru_internal" degiskeni okur ve Google etiketi
 * GA4'e traffic_type=internal gonderir. Cikis yapinca da kalir: ekip vitrine bakarken de dislanir.
 *
 * Yalniz yonetici tarayicisina yazilir; musteri ve ziyaretci tarayicisina HIC yazilmaz.
 */
export const INTERNAL_TRAFFIC_COOKIE = 'ru_internal';
const MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export function isInternalRole(role: unknown): boolean {
  return role === 'ADMIN';
}

/** document.cookie'ye yazilacak atama; https disinda Secure eklenmez (yerel gelistirme) */
export function internalTrafficCookie(secure: boolean): string {
  return `${INTERNAL_TRAFFIC_COOKIE}=1; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function hasInternalTrafficCookie(cookieString: string): boolean {
  return cookieString.split(';').some((p) => p.trim() === `${INTERNAL_TRAFFIC_COOKIE}=1`);
}
