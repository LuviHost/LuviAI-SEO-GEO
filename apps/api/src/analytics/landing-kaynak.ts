/**
 * /admin/landing "Kaynaklara göre" tablosu — saf hesap (01.12.2026, sahip: "kobipratik'ten
 * gelenleri görebilecek miyim? sitede tarama başlatıp gelen kişileri?").
 *
 * Satır = ziyaretçinin geldiği kaynak (utm_source; landing-track ilk görülen UTM'yi oturuma
 * yapıştırır). Sütunlar TEKİL OTURUM sayar, tıklama değil: aynı kişi taramayı üç kez başlatsa
 * da "taramayı başlatan" 1 artar.
 */

export const KAYNAKSIZ = 'doğrudan / bilinmiyor';

export interface KaynakOlayi {
  type: string;
  path: string | null;
  sessionId: string;
  meta: unknown;
  utm: unknown;
}

export interface KaynakSatiri {
  kaynak: string;
  oturum: number;
  /** /ucretsiz-analiz sayfasını açan oturum */
  analizSayfasi: number;
  /** analiz_tara: taramayı başlatan oturum */
  taramaBaslatan: number;
  /** analiz_talebi: e-posta bırakan oturum */
  epostaBirakan: number;
  kayit: number;
}

const metin = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase().slice(0, 40) : null);

/** Olayın taşıdığı kaynak: utm.source, yoksa formun gönderdiği meta.kaynak */
function olayKaynagi(e: KaynakOlayi): string | null {
  const utm = e.utm && typeof e.utm === 'object' ? (e.utm as Record<string, unknown>) : null;
  const meta = e.meta && typeof e.meta === 'object' ? (e.meta as Record<string, unknown>) : null;
  return metin(utm?.source) ?? metin(meta?.kaynak);
}

export function kaynakTablosu(olaylar: readonly KaynakOlayi[]): KaynakSatiri[] {
  // Oturumun kaynağı: olaylarından herhangi birinde görülen ilk kaynak
  const oturumKaynagi = new Map<string, string>();
  for (const e of olaylar) {
    if (oturumKaynagi.has(e.sessionId)) continue;
    const k = olayKaynagi(e);
    if (k) oturumKaynagi.set(e.sessionId, k);
  }

  const kume = new Map<string, { oturum: Set<string>; analiz: Set<string>; tara: Set<string>; talep: Set<string>; kayit: Set<string> }>();
  const al = (k: string) => {
    let v = kume.get(k);
    if (!v) {
      v = { oturum: new Set(), analiz: new Set(), tara: new Set(), talep: new Set(), kayit: new Set() };
      kume.set(k, v);
    }
    return v;
  };

  for (const e of olaylar) {
    const v = al(oturumKaynagi.get(e.sessionId) ?? KAYNAKSIZ);
    v.oturum.add(e.sessionId);
    if (e.type === 'pageview' && (e.path ?? '').startsWith('/ucretsiz-analiz')) v.analiz.add(e.sessionId);
    if (e.type === 'signup_complete') v.kayit.add(e.sessionId);
    if (e.type === 'cta_click') {
      const cta = e.meta && typeof e.meta === 'object' ? (e.meta as Record<string, unknown>).ctaId : null;
      if (cta === 'analiz_tara') v.tara.add(e.sessionId);
      if (cta === 'analiz_talebi') v.talep.add(e.sessionId);
    }
  }

  return [...kume.entries()]
    .map(([kaynak, v]) => ({
      kaynak,
      oturum: v.oturum.size,
      analizSayfasi: v.analiz.size,
      taramaBaslatan: v.tara.size,
      epostaBirakan: v.talep.size,
      kayit: v.kayit.size,
    }))
    // Kaynaklı satırlar önce (oturuma göre), "doğrudan" en sonda
    .sort((a, b) => Number(a.kaynak === KAYNAKSIZ) - Number(b.kaynak === KAYNAKSIZ) || b.oturum - a.oturum);
}
