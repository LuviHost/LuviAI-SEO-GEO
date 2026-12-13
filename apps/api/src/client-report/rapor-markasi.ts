import type { RaporMarkasi } from './client-report.types.js';

/**
 * Musteri raporunun beyaz etiket markasi (saf).
 *
 * NEDEN (04.12.2026): ajans ekraninda marka adi, logo ve renk kaydediliyordu ama hicbir
 * ciktiya uygulanmiyordu; ajansin musterisine giden rapor "RanksUp ile hazirlandi" diyordu.
 *
 * Kural: once sitenin sahibi, sonra sahibin bagli oldugu ajans (parentAgencyId). Marka yalniz
 *  - beyaz etiket ACIK,
 *  - hesap ajans (AGENCY_OWNER) ya da yonetici (ADMIN) — ayar ekrani da yalniz bu rollere acik
 *    (agency.service.ts updateWhitelabel),
 *  - marka adi dolu
 * ise kullanilir. Yoksa null: rapor RanksUp markasiyla kalir.
 *
 * Logo yalniz https adresiyse ve kullanici adi/parola tasimiyorsa verilir: rapor herkese acik
 * bir sayfada acilir, duz http gorsel karisik icerik uyarisi verir. Renk yalniz #rrggbb.
 */
export interface MarkaKaynagi {
  role: string;
  whitelabelEnabled: boolean;
  whitelabelBrandName: string | null;
  whitelabelLogoUrl: string | null;
  whitelabelPrimaryColor: string | null;
}

const AJANS_ROLLERI: ReadonlySet<string> = new Set(['AGENCY_OWNER', 'ADMIN']);
export const MARKA_AD_TAVAN = 80;

export function guvenliLogoAdresi(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 191) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function guvenliRenk(raw: string | null | undefined): string | null {
  return typeof raw === 'string' && /^#[0-9a-f]{6}$/i.test(raw.trim()) ? raw.trim().toLowerCase() : null;
}

function tekMarka(k: MarkaKaynagi | null | undefined): RaporMarkasi | null {
  if (!k || k.whitelabelEnabled !== true || !AJANS_ROLLERI.has(k.role)) return null;
  const ad = typeof k.whitelabelBrandName === 'string' ? k.whitelabelBrandName.trim().slice(0, MARKA_AD_TAVAN) : '';
  if (!ad) return null;
  return { ad, logoUrl: guvenliLogoAdresi(k.whitelabelLogoUrl), renk: guvenliRenk(k.whitelabelPrimaryColor) };
}

/** sahip: sitenin sahibi; ajans: sahibin parentAgencyId'si ile bulunan hesap (yoksa null) */
export function raporMarkasi(sahip: MarkaKaynagi | null | undefined, ajans: MarkaKaynagi | null | undefined): RaporMarkasi | null {
  return tekMarka(sahip) ?? tekMarka(ajans);
}
