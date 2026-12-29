/**
 * "Google üretken AI görünümleri" kartı — panel tarafı saf metin (test: google-ai-surface.spec.mts).
 * Hesap sunucuda: api analytics/google-ai-surface.service.ts + gsc-ai-daily.ts.
 */

import { coverageLabel, type GscCoverage } from './gsc-coverage';

/** Sunucunun canlı Search Console okumasının sonucu */
export type GoogleAiApiState = 'ok' | 'empty' | 'not_connected' | 'auth_error' | 'permission' | 'unavailable';

export interface GoogleAiDay {
  date: string;
  impressions: number;
  /** null: kaynakta tıklama yok (1 Aralık 2026 öncesi CSV dosyaları) */
  clicks: number | null;
}

export interface GoogleAiSeriesResponse {
  /** null = gösterilecek veri yok */
  source: 'gsc_api' | 'csv' | null;
  apiState: GoogleAiApiState;
  series: GoogleAiDay[];
  totals: {
    last28: number;
    prev28: number;
    deltaPct: number | null;
    clicks28: number | null;
    ctr28: number | null;
    coverage: GscCoverage | null;
  };
  /** Yalnız source 'csv' iken: son dosyanın yüklenme anı */
  lastImportAt: string | null;
}

/** cta = Bağlantılar sayfasına düğme */
export interface GoogleAiReason { title: string; body: string; cta: boolean }

/** Google'dan satır gelmediğinde kartta çıkan açıklama */
export const GOOGLE_AI_STATE_TEXT: Readonly<Record<Exclude<GoogleAiApiState, 'ok'>, GoogleAiReason>> = {
  // Kaynak: support.google.com/webmasters/answer/16984139 — rapor çoğunlukla yeterli gösterim
  // olmadığı için boş kalır; mülk üretken AI özelliklerinden çıkarılmış da olabilir.
  empty: {
    title: 'Google bu dönemde yazılı aramalar için AI gösterimi raporlamadı',
    body: 'En sık nedeni, sayfalarının AI Overviews ve AI Mode cevaplarında henüz yeterince görünmemesi. Search Console ayarlarında sitenin üretken AI özelliklerinden çıkarılmadığını da kontrol et.',
    cta: false,
  },
  not_connected: {
    title: 'Search Console bağlı değil',
    body: 'Bağladığında Google’ın AI cevaplarındaki gösterim ve tıklama burada kendiliğinden görünür.',
    cta: true,
  },
  auth_error: {
    title: 'Search Console bağlantısının yetkisi geçersiz',
    body: 'Bağlantıyı kesip yeniden bağla; veri kendiliğinden gelmeye devam eder.',
    cta: true,
  },
  permission: {
    title: 'Seçili Search Console mülkü okunamıyor',
    body: 'Bağlı Google hesabının bu mülkü okuma yetkisi yok. Bağlantılar sayfasından mülkü kontrol et.',
    cta: true,
  },
  unavailable: {
    title: 'Google’ın AI verisi şu an alınamadı',
    body: 'Çoğunlukla geçicidir, birazdan tekrar dene.',
    cta: false,
  },
};

/**
 * Google boş döndü ama elde yüklenmiş dosya var. "Yeterince görünmüyorsun" metni altındaki
 * sayılarla çelişirdi; büyük olasılıkla dosya başka bir mülkün ya da başka bir arama türünün.
 */
export const GOOGLE_AI_FILE_ONLY_TEXT: GoogleAiReason = {
  title: 'Google, bağlı mülk için AI gösterimi göndermedi',
  body: 'Aşağıdaki sayılar elle yüklediğin dosyadan. Dosya başka bir mülkten ya da başka bir arama türünden alınmış olabilir; Bağlantılar sayfasından seçili mülkü kontrol et.',
  cta: true,
};

/** Kartın neyi göstereceği — tek yerde ki aynı anda iki çelişen şey görünmesin */
export interface GoogleAiView {
  /** Google'dan satır gelmediyse nedeni */
  reason: GoogleAiReason | null;
  /** "Tekrar dene" düğmesi: yalnız geçici hatada */
  retry: boolean;
  /** Sayılar + grafik */
  numbers: boolean;
  /** Grafikte tıklama çizgisi */
  clicks: boolean;
  /** Elle dosya yükleme (yedek yol): Google verisi varken çıkmaz */
  upload: boolean;
}

export function googleAiView(d: GoogleAiSeriesResponse): GoogleAiView {
  const numbers = d.series.length > 0;
  return {
    reason: d.apiState === 'ok' ? null : d.apiState === 'empty' && numbers ? GOOGLE_AI_FILE_ONLY_TEXT : GOOGLE_AI_STATE_TEXT[d.apiState],
    retry: d.apiState === 'unavailable',
    numbers,
    clicks: d.series.some((x) => x.clicks !== null),
    upload: d.source !== 'gsc_api',
  };
}

/**
 * Sayıların dönemi. API'de bugüne yakın "Son 28 gün"; dosyada pencere dosyanın son
 * gününden sayılır ve aylar öncesi olabilir, ona "son 28 gün" denmez.
 */
export function googleAiPeriodLabel(d: Pick<GoogleAiSeriesResponse, 'source' | 'totals'>): string {
  const c = d.totals.coverage;
  if (d.source !== 'csv') return coverageLabel(c, 28);
  return c && !c.complete ? `Yüklediğin dosyadaki ${c.coveredDays} gün` : 'Yüklediğin dosyadaki son 28 gün';
}
