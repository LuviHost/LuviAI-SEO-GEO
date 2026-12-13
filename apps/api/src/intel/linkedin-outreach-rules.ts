/**
 * LinkedIn outreach botu — SAF kurallar (DB/tarayici/LLM yok).
 *
 * NEDEN AYRI DOSYA: frenler, saat penceresi, tick planlama, engel tespiti,
 * sablon doldurma ve snapshot ref bulma tarayici olmadan test edilmeli
 * (linkedin-outreach.spec.ts). Servis (linkedin-outreach.service.ts) yalnizca
 * orkestrasyon yapar: burada verilen plani OpenClaw komutlariyla uygular.
 *
 * FREN FELSEFESI: sabitler KODDA; env ile yalniz ASAGI cekilebilir (yukari
 * cikarma yok — hesap kisitlanma riski). Bkz. plan Faz 8 ve
 * docs/OPENCLAW-KURULUM.md §11.3.
 */

import { ERKEK_ADLARI, IKI_CINSIYETLI_SADE, KADIN_ADLARI } from './isim-cinsiyet.data.js';
import { BASE_ENGINES, ENGINE_LABELS } from '../billing/plans.js';

// ─── Frenler ────────────────────────────────────────────────────────────────

export interface OutreachLimits {
  MAX_REQUESTS_PER_DAY: number;
  MAX_MESSAGES_PER_DAY: number;
  MAX_REQUESTS_PER_WEEK: number;
  MAX_RESEARCH_PER_DAY: number;
  /** Premium InMail (dogrudan mesaj) — gunluk ust sinir; kredi kotasi aylıktır, gunluk fren ayri */
  MAX_INMAILS_PER_DAY: number;
  MAX_ACTIONS_PER_TICK: number;
  SAME_COMPANY_PER_DAY: number;
  CONSECUTIVE_FAIL_PAUSE: number;
  /**
   * OLGUNLASMIS kabul orani bunun altina duserse duraklat. Olgun istek =
   * requestedAt [simdi-14g, simdi-72sa] araliginda (bkz. acceptRateWindow).
   * NEDEN: dun atilan 20 istegin kabulu daha gelmemisken oran %0 gorunur ve
   * fren 2. gunde kendini kilitlerdi (Devam → yine duraklar). 72 saat gecmemis
   * istek sayilmaz; 14 gunden eskisi de artik sinyal degil.
   */
  ACCEPT_RATE_MIN: number;
  /** En az bu kadar OLGUN istek yoksa oran hesaplanmaz */
  ACCEPT_RATE_MIN_REQUESTS: number;
  /** Her tick'te kac REQUESTED profil kabul icin kontrol edilir */
  ACCEPT_CHECK_PER_TICK: number;
  /** Calisma penceresi — Europe/Istanbul, [START, END) */
  WORK_HOUR_START: number;
  WORK_HOUR_END: number;
  /** Calisilan gunler (0=Pazar … 6=Cumartesi); varsayilan hafta ici */
  WORK_DAYS: number[];
}

export const DEFAULT_LIMITS: Readonly<OutreachLimits> = Object.freeze({
  MAX_REQUESTS_PER_DAY: 20,
  MAX_MESSAGES_PER_DAY: 15,
  MAX_REQUESTS_PER_WEEK: 80,
  MAX_RESEARCH_PER_DAY: 50,
  MAX_INMAILS_PER_DAY: 10,
  MAX_ACTIONS_PER_TICK: 3,
  SAME_COMPANY_PER_DAY: 2,
  CONSECUTIVE_FAIL_PAUSE: 3,
  ACCEPT_RATE_MIN: 0.15,
  ACCEPT_RATE_MIN_REQUESTS: 20,
  ACCEPT_CHECK_PER_TICK: 5,
  WORK_HOUR_START: 9,
  WORK_HOUR_END: 18,
  WORK_DAYS: [1, 2, 3, 4, 5],
});

export const WORK_TIMEZONE = 'Europe/Istanbul';

/** Kabul orani penceresi: istek en az bu kadar saat once atilmis olmali (olgunlasma) */
export const ACCEPT_RATE_MATURE_HOURS = 72;
/** Kabul orani penceresi: bundan eski istekler sayilmaz */
export const ACCEPT_RATE_WINDOW_DAYS = 14;

/** env'de LINKEDIN_<AD> varsa ve KUCUKSE onu kullan; buyuk/gecersiz deger yok sayilir */
const ENV_LOWERABLE: Array<Exclude<keyof OutreachLimits, 'WORK_DAYS' | 'ACCEPT_RATE_MIN'>> = [
  'MAX_REQUESTS_PER_DAY', 'MAX_MESSAGES_PER_DAY', 'MAX_REQUESTS_PER_WEEK', 'MAX_RESEARCH_PER_DAY', 'MAX_INMAILS_PER_DAY',
  'MAX_ACTIONS_PER_TICK', 'SAME_COMPANY_PER_DAY', 'CONSECUTIVE_FAIL_PAUSE', 'ACCEPT_CHECK_PER_TICK',
];

/**
 * Env ile frenleri yalniz ASAGI cek. LINKEDIN_MAX_REQUESTS_PER_DAY=10 gibi.
 * ACCEPT_RATE_MIN icin LINKEDIN_ACCEPT_RATE_MIN yalniz YUKARI (daha sikı) alinir.
 *
 * ALT SINIR: her deger en az 1'e kirpilir. NEDEN: CONSECUTIVE_FAIL_PAUSE=0
 * "0 hata >= 0" ile her tick'te aninda duraklatirdi; SAME_COMPANY_PER_DAY=0
 * hic istek atilmamasi gibi sessiz felclere yol acardi. Tek istisna
 * MAX_ACTIONS_PER_TICK=0: bilincli OLDURME ANAHTARI — tick plan uretmez,
 * "Yapılacak iş yok" doner, tarayiciya dokunulmaz.
 */
export function resolveLimits(env: Record<string, string | undefined> = process.env): OutreachLimits {
  const out: OutreachLimits = { ...DEFAULT_LIMITS };
  for (const key of ENV_LOWERABLE) {
    const raw = env[`LINKEDIN_${key}`];
    if (raw === undefined || raw === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) continue;
    const floor = key === 'MAX_ACTIONS_PER_TICK' ? 0 : 1;
    const v = Math.max(floor, Math.floor(n));
    const mevcut = out[key] as number;
    if (v < mevcut) (out[key] as number) = v;
  }
  const rate = Number(env.LINKEDIN_ACCEPT_RATE_MIN);
  if (Number.isFinite(rate) && rate > out.ACCEPT_RATE_MIN && rate <= 1) out.ACCEPT_RATE_MIN = rate;
  return out;
}

// ─── Zaman ──────────────────────────────────────────────────────────────────

/** Verilen ani Istanbul saatine gore { weekday: 0-6 (0=Pazar), hour, ymd } olarak cozer */
export function istanbulParts(date: Date): { weekday: number; hour: number; ymd: string } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: WORK_TIMEZONE,
    weekday: 'short',
    hour: 'numeric',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // Bazi ICU surumleri saat 24'u "24" basar (gece yarisi) — 0'a cek
  const hour = Number(parts.hour) % 24;
  return { weekday: days.indexOf(parts.weekday), hour, ymd: `${parts.year}-${parts.month}-${parts.day}` };
}

/** Istanbul gununun baslangici (UTC ani). Turkiye 2016'dan beri sabit UTC+3, yaz saati yok. */
export function istanbulDayStart(date: Date = new Date()): Date {
  const { ymd } = istanbulParts(date);
  return new Date(`${ymd}T00:00:00+03:00`);
}

/** Hafta ici 09:00-18:00 Europe/Istanbul mu? */
export function isWorkWindow(date: Date = new Date(), limits: OutreachLimits = DEFAULT_LIMITS): boolean {
  const { weekday, hour } = istanbulParts(date);
  const gunler = limits.WORK_DAYS?.length ? limits.WORK_DAYS : DEFAULT_LIMITS.WORK_DAYS;
  if (!gunler.includes(weekday)) return false;
  return hour >= limits.WORK_HOUR_START && hour < limits.WORK_HOUR_END;
}

/**
 * Kabul orani icin OLGUN istek penceresi: requestedAt ∈ [from, to].
 * from = simdi - 14 gun, to = simdi - 72 saat. Dunku istekler disarida kalir
 * (kabul daha gelmemis olabilir), 2 haftadan eskiler de sayilmaz.
 */
export function acceptRateWindow(now: Date = new Date()): { from: Date; to: Date } {
  return {
    from: new Date(now.getTime() - ACCEPT_RATE_WINDOW_DAYS * 86_400_000),
    to: new Date(now.getTime() - ACCEPT_RATE_MATURE_HOURS * 3_600_000),
  };
}

/** Bu istek kabul orani hesabina girer mi (olgunlasmis ve pencere icinde)? */
export function isMaturedRequest(requestedAt: Date | null | undefined, now: Date = new Date()): boolean {
  if (!requestedAt) return false;
  const { from, to } = acceptRateWindow(now);
  const t = requestedAt.getTime();
  return t >= from.getTime() && t <= to.getTime();
}

/** Islemler arasi bekleme: 2-6 dk rastgele (insan temposu) */
export function delayBetweenActionsMs(rand: () => number = Math.random): number {
  return Math.round((2 + rand() * 4) * 60_000);
}

/** Profilde "okuma" suresi: 8-20 sn */
export function profileReadDelayMs(rand: () => number = Math.random): number {
  return Math.round((8 + rand() * 12) * 1_000);
}

// ─── Tick plani ─────────────────────────────────────────────────────────────

export interface TickCounters {
  requestsToday: number;
  messagesToday: number;
  requestsWeek: number;
  researchToday: number;
  /** Bugun gonderilen InMail sayisi */
  inmailsToday: number;
  /** firmaKey(firma) → bugun o firmaya gonderilen istek sayisi */
  companyRequestsToday: Record<string, number>;
}

export interface QueueProspect {
  id: string;
  firma: string;
}

export interface TickQueue {
  /** ACCEPTED — mesaj bekleyenler (eski kabul once) */
  accepted: QueueProspect[];
  /** REQUESTED — kabul kontrolu bekleyenler (eski istek once) */
  requested: QueueProspect[];
  /** QUEUED — istek bekleyenler (eklenme sirasi) */
  queued: QueueProspect[];
  /** MESSAGED kayit sayisi — 0 ise cevap kontrolune gerek yok */
  messagedCount: number;
  /** Arastirma hedefleri (firma adlari) — yalniz opsiyon verilirse dolu */
  researchTargets?: string[];
}

export type PlannedAction =
  | { type: 'reply-check' }
  | { type: 'message'; prospectId: string }
  | { type: 'accept-check'; prospectIds: string[] }
  | { type: 'request'; prospectId: string }
  /** Premium InMail: baglanti beklemeden dogrudan mesaj (kredi harcar) */
  | { type: 'inmail'; prospectId: string }
  | { type: 'research'; firma: string };

/** Ayni firmanin farkli yazimlarini (A.S., buyuk/kucuk, Grup) tek anahtara indirger */
const FIRMA_STOP = new Set(['a', 'ş', 's', 'aş', 'as', 'anonim', 'şirketi', 'şirket', 'ltd', 'şti', 'sti', 'holding', 'grup', 'group', 'inc', 'co', 't', 'taş', 'tas']);
export function firmaKey(firma: string): string {
  return firma
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((t) => t && !FIRMA_STOP.has(t))
    .join(' ');
}

/**
 * Tick'te yapilacak islemler — oncelik sirasi:
 *   1) reply-check (MESSAGED varsa; cevap gelen kisiye bir daha yazilmasin)
 *   2) message (ACCEPTED; gunluk mesaj siniri)
 *   3) accept-check (en fazla 5 REQUESTED, tek islem)
 *   4) request (QUEUED; gunluk/haftalik istek siniri, ayni firmadan gunde <=2)
 *   5) research (yalniz hedef verilmisse; gunluk arastirma siniri)
 * Toplam islem MAX_ACTIONS_PER_TICK ile sinirli.
 */
export interface PlanOptions {
  /** Iletisim modu (varsayilan 'baglanti') */
  mod?: IletisimModu;
  /**
   * Yalniz arastirma: istek/mesaj/kabul/cevap adimlari plana HIC girmez. NEDEN: kuyrukta QUEUED varken
   * plan once 'request' ile doluyor, arastirmaya 1 slot kaliyordu (30.08: 3 firma istendi, yalniz Getir arandi);
   * sonradan filtrelemek yetmez, kota planlama asamasinda ayrilmali.
   */
  researchOnly?: boolean;
}

export function planTick(counters: TickCounters, queue: TickQueue, limits: OutreachLimits = DEFAULT_LIMITS, opts: PlanOptions = {}): PlannedAction[] {
  const mod = opts.mod ?? 'baglanti';
  const out: PlannedAction[] = [];
  /**
   * MAX_ACTIONS_PER_TICK GONDERIM freni: yalniz istek/mesaj/InMail sayilir. NEDEN: okuma adimlari
   * (cevap kontrolu, kabul kontrolu) slotu yiyordu — "tur basina 1 islem" ayarinda bot her turda
   * yalniz reply-check yapip hic mesaj gondermiyordu (31.08 canli kanit).
   */
  const gonderimSayisi = () => out.filter((a) => a.type === 'request' || a.type === 'message' || a.type === 'inmail' || a.type === 'research').length;
  const full = () => gonderimSayisi() >= limits.MAX_ACTIONS_PER_TICK;
  // Oldurme anahtari: 0 ise okuma adimlari da planlanmaz
  if (limits.MAX_ACTIONS_PER_TICK <= 0) return out;

  if (opts.researchOnly) {
    let research = counters.researchToday;
    for (const firma of queue.researchTargets ?? []) {
      if (full() || research >= limits.MAX_RESEARCH_PER_DAY) break;
      out.push({ type: 'research', firma });
      research++;
    }
    return out;
  }

  if (queue.messagedCount > 0 && !full()) out.push({ type: 'reply-check' });

  let messages = counters.messagesToday;
  for (const p of queue.accepted) {
    if (full() || messages >= limits.MAX_MESSAGES_PER_DAY) break;
    out.push({ type: 'message', prospectId: p.id });
    messages++;
  }

  if (!full() && queue.requested.length > 0) {
    out.push({ type: 'accept-check', prospectIds: queue.requested.slice(0, limits.ACCEPT_CHECK_PER_TICK).map((p) => p.id) });
  }

  let day = counters.requestsToday;
  let week = counters.requestsWeek;
  let inmail = counters.inmailsToday ?? 0;
  const company: Record<string, number> = { ...counters.companyRequestsToday };
  for (const p of queue.queued) {
    if (full()) break;
    const key = firmaKey(p.firma);
    if ((company[key] ?? 0) >= limits.SAME_COMPANY_PER_DAY) continue;
    // 'inmail'/'karma': baglanti beklemeden dogrudan mesaj (Premium kredisi harcar)
    if (mod !== 'baglanti') {
      if (inmail >= limits.MAX_INMAILS_PER_DAY) {
        if (mod === 'inmail') break; // saf InMail modunda gunluk kota bitti
      } else {
        out.push({ type: 'inmail', prospectId: p.id });
        company[key] = (company[key] ?? 0) + 1;
        inmail++;
        continue;
      }
    }
    // 'baglanti' modu ya da 'karma'da InMail kotasi dolduysa: baglanti istegi
    if (day >= limits.MAX_REQUESTS_PER_DAY || week >= limits.MAX_REQUESTS_PER_WEEK) break;
    out.push({ type: 'request', prospectId: p.id });
    company[key] = (company[key] ?? 0) + 1;
    day++;
    week++;
  }

  let research = counters.researchToday;
  for (const firma of queue.researchTargets ?? []) {
    if (full() || research >= limits.MAX_RESEARCH_PER_DAY) break;
    out.push({ type: 'research', firma });
    research++;
  }

  return out;
}

// ─── Engel tespiti ──────────────────────────────────────────────────────────

export type BlockKind = 'weekly-limit' | 'captcha' | 'verification' | 'login-wall';

export interface BlockResult {
  blocked: boolean;
  kind?: BlockKind;
  match?: string;
}

const WEEKLY_LIMIT_RE = /Şimdi bağlanamazsınız|haftalık davet sınırı|You(?:'|’)?ve reached the weekly invitation limit|weekly invitation limit|davet sınırına ulaştınız/iu;

/** Sayfa GOVDESININ basinda / basliginda aranan engel kaliplari */
const BLOCK_PATTERNS: Array<{ kind: BlockKind; re: RegExp }> = [
  { kind: 'weekly-limit', re: WEEKLY_LIMIT_RE },
  { kind: 'captcha', re: /captcha|robot olmadığınızı|verify you(?:'|’)?re (?:a )?human/iu },
  { kind: 'verification', re: /Güvenlik doğrulaması|Security verification|quick security check|hızlı bir güvenlik kontrolü|Doğrulama kodu|Verification code/iu },
  // Giris duvari: kelime sinirlari Unicode'a gore (\b Turkce harfle calismaz)
  { kind: 'login-wall', re: /(?:^|[^\p{L}])(Oturum aç|Sign in|Join now|Hemen katıl|Giriş yap)(?![\p{L}])/u },
];

/** URL'den engel: checkpoint (dogrulama/captcha), authwall / login (giris duvari) */
const BLOCK_URL_PATTERNS: Array<{ kind: BlockKind; re: RegExp }> = [
  { kind: 'verification', re: /\/checkpoint\//i },
  { kind: 'login-wall', re: /\/authwall(?:[/?#]|$)|\/uas\/login(?:[/?#]|$)|\/login(?:[/?#]|$)/i },
];

/** Govde metninin yalniz bu kadar basi taranir (nav + ust kart); profil "Hakkında" metni disarida kalir */
export const BLOCK_TEXT_HEAD_CHARS = 1500;

export interface BlockPageInfo {
  url?: string | null;
  title?: string | null;
}

/**
 * Engel tespiti: limit / captcha / dogrulama / giris duvari (TR/EN).
 * Sira: URL → document.title → govde metninin ILK 1500 karakteri.
 *
 * NEDEN kisitli: eskiden tum innerText taranirdi; "Güvenlik doğrulaması
 * akışlarını yönettim" yazan bir urun yoneticisinin Hakkında metni tum servisi
 * duraklatiyor ve Devam'dan sonra ayni kayit yine ilk secilip yine
 * duraklatiyordu (kilitlenme). Gercek engel sayfalarinda ipucu URL'de,
 * baslikta ve metnin en basindadir.
 *
 * Haftalik limit kalibi ISTISNA: gonderim sonrasi modal DOM sonuna eklenir,
 * bu yuzden tum metinde aranir (kalip sayfa metninde baska baglamda gecmez).
 */
export function detectBlock(text: string | null | undefined, page: BlockPageInfo = {}): BlockResult {
  const url = page.url ?? '';
  for (const { kind, re } of BLOCK_URL_PATTERNS) {
    const m = url.match(re);
    if (m) return { blocked: true, kind, match: m[0].slice(0, 80) };
  }
  const title = page.title ?? '';
  if (title) {
    for (const { kind, re } of BLOCK_PATTERNS) {
      const m = title.match(re);
      if (m) return { blocked: true, kind, match: (m[1] ?? m[0]).slice(0, 80) };
    }
  }
  if (!text) return { blocked: false };
  const wl = detectWeeklyLimit(text);
  if (wl.blocked) return wl;
  const head = text.slice(0, BLOCK_TEXT_HEAD_CHARS);
  for (const { kind, re } of BLOCK_PATTERNS) {
    const m = head.match(re);
    if (m) return { blocked: true, kind, match: (m[1] ?? m[0]).slice(0, 80) };
  }
  return { blocked: false };
}

/** Yalniz haftalik davet limiti — TUM metinde (gonderim sonrasi modal DOM sonunda) */
export function detectWeeklyLimit(text: string | null | undefined): BlockResult {
  if (!text) return { blocked: false };
  const m = text.match(WEEKLY_LIMIT_RE);
  return m ? { blocked: true, kind: 'weekly-limit', match: m[0].slice(0, 80) } : { blocked: false };
}

// ─── Duraklatma ─────────────────────────────────────────────────────────────

export interface PauseInput {
  /** Ardisik basarisiz MUTASYON (istek/mesaj) sayisi — okuma adimlari sayilmaz */
  consecutiveFails: number;
  /** Olgun pencere [simdi-14g, simdi-72sa] icindeki istek sayisi (acceptRateWindow) */
  requestsMatured: number;
  /** Ayni penceredeki isteklerden kabul edilenler */
  acceptedMatured: number;
}

export function shouldPause(input: PauseInput, limits: OutreachLimits = DEFAULT_LIMITS): { pause: boolean; reason?: string } {
  if (input.consecutiveFails >= limits.CONSECUTIVE_FAIL_PAUSE) {
    return { pause: true, reason: `Ardışık ${input.consecutiveFails} hata` };
  }
  if (input.requestsMatured >= limits.ACCEPT_RATE_MIN_REQUESTS) {
    const rate = input.acceptedMatured / input.requestsMatured;
    if (rate < limits.ACCEPT_RATE_MIN) {
      return {
        pause: true,
        reason: `Olgunlaşmış kabul oranı %${Math.round(rate * 100)} (< %${Math.round(limits.ACCEPT_RATE_MIN * 100)}; ${ACCEPT_RATE_MATURE_HOURS} sa–${ACCEPT_RATE_WINDOW_DAYS} gün penceresi, ${input.requestsMatured} istek) — spam sinyali`,
      };
    }
  }
  return { pause: false };
}

// ─── Derece ─────────────────────────────────────────────────────────────────

/**
 * Profil sayfasindan baglanti derecesi: rozet ipuclari (".dist-value" vb.)
 * once, sonra sayfa metninin basindaki "· 1st" / "· 1." kalibi. Bulunamazsa null.
 */
export function parseDegree(text: string | null | undefined, hints: string[] = []): 1 | 2 | 3 | null {
  const pick = (s: string): 1 | 2 | 3 | null => {
    const m = s.match(/(?:^|[\s·•])([123])(?:st|nd|rd|\.)(?:\s*(?:degree|derece|dereceden))?(?![\p{L}\p{N}])/iu);
    if (!m) return null;
    return Number(m[1]) as 1 | 2 | 3;
  };
  for (const h of hints) {
    const d = pick(h.trim());
    if (d) return d;
  }
  if (!text) return null;
  // Isim + rozet sayfanin basinda; sonraki "1st" (ortak baglantilar vb.) yaniltmasin
  return pick(text.slice(0, 1500));
}

// ─── Sablonlar (reklam/pazarlama/kurumsal-mail-sablonlari.md §7) ────────────

export interface ProspectLike {
  ad: string;
  soyad: string;
  firma: string;
  sektor?: string | null;
  /** Kampanya turu — not/mesaj sablonunu belirler (varsayilan MUSTERI) */
  kampanya?: Kampanya | null;
  /** Elle hitap (panel): 'BEY' | 'HANIM' | 'AD'; yoksa addan otomatik */
  hitap?: string | null;
}

/** Panelde secilebilen hitaplar — 'AD' = yalniz ad ("Merhaba Deniz") */
export const ELLE_HITAPLAR = ['BEY', 'HANIM', 'AD'] as const;
export type ElleHitap = (typeof ELLE_HITAPLAR)[number];
export function elleHitapMi(v: unknown): v is ElleHitap {
  return typeof v === 'string' && (ELLE_HITAPLAR as readonly string[]).includes(v);
}

/** Kampanya turleri — Prisma enum LinkedinKampanya ile birebir */
export const KAMPANYALAR = ['MUSTERI', 'YATIRIMCI', 'ISBIRLIGI'] as const;
export type Kampanya = (typeof KAMPANYALAR)[number];

export const KAMPANYA_ADI: Record<Kampanya, string> = {
  MUSTERI: 'Müşteri adayı',
  YATIRIMCI: 'Yatırımcı',
  ISBIRLIGI: 'İş birliği',
};

export function normalizeKampanya(v: unknown): Kampanya {
  const k = String(v ?? '').trim().toUpperCase();
  return (KAMPANYALAR as readonly string[]).includes(k) ? (k as Kampanya) : 'MUSTERI';
}

export const NOTE_MAX_CHARS = 300;

/**
 * Mesajlarda adi gecen OLCULEN asistanlar — kaynak plans.ts: her kurulumda olculen alti
 * asistan (BASE_ENGINES; urunun en genis kapsami, Profesyonel ve ustu).
 * NEDEN: sablon "7 AI asistani" diyordu; Meta AI (Muse) yalniz META_MODEL_API_KEY
 * tanimliyken olculur (ai-citation.service.ts), uretimde olculmuyor. Sayi
 * elle yazildiginda plan degisince mesaj yine sessizce bayatlardi.
 *
 * 11.11.2026 (uc paket): liste eskiden fiyat kartindaki 'ChatGPT · Claude · Gemini ·
 * Perplexity · Grok · DeepSeek' maddesinden okunuyordu; o madde kalkti (kart maddesi artik
 * plana gore uretiliyor: plans.ts enginesBullet) ve okuma sessizce yedek listeye dusuyordu.
 * Mesaj metni DEGISMESIN diye adlarin sirasi burada sabit; kume plans.ts ile ayni olmak
 * zorunda — plans.ts'te olmayan ad listeden duser, linkedin-outreach.spec.ts esitligi denetler.
 */
const MESAJ_SIRASI = ['ChatGPT', 'Claude', 'Gemini', 'Perplexity', 'Grok', 'DeepSeek'] as const;
const MEASURED_ASSISTANTS: readonly string[] = (() => {
  const olculen = new Set<string>(BASE_ENGINES.map((e) => ENGINE_LABELS[e]));
  return MESAJ_SIRASI.filter((ad) => olculen.has(ad));
})();
export const MEASURED_ASSISTANT_COUNT = MEASURED_ASSISTANTS.length;
/** "ChatGPT, Claude, Gemini, Perplexity, Grok ve DeepSeek" */
export const MEASURED_ASSISTANTS_TEXT =
  `${MEASURED_ASSISTANTS.slice(0, -1).join(', ')} ve ${MEASURED_ASSISTANTS[MEASURED_ASSISTANTS.length - 1]}`;

const SEKTOR_ADI: Record<string, string> = {
  finans: 'finans',
  'eticaret-perakende-teknoloji': 'e-ticaret, perakende ve teknoloji',
  'turizm-havayolu-telekom-otomotiv': 'turizm, havayolu, telekom ve otomotiv',
};

const SEKTOR_SORUSU: Record<string, string> = {
  finans: 'bana bir dijital banka öner',
  'eticaret-perakende-teknoloji': 'telefon almak için hangi site güvenilir',
  'turizm-havayolu-telekom-otomotiv': 'İstanbul-Londra için hangi havayolu',
};

/**
 * Sektor slug'i → okunur ad. Bilinmeyen slug ("saglik-ilac" gibi) HAM
 * BASILMAZ; genel "kurumsal" kullanilir (NEDEN: slug metne sizinca
 * "Türkiye saglik-ilac sektörü" gibi bozuk cumle gidiyordu).
 */
export function sektorAdi(sektor: string | null | undefined): string {
  const key = (sektor ?? '').trim().toLocaleLowerCase('tr');
  if (!key) return 'kurumsal';
  return SEKTOR_ADI[key] ?? 'kurumsal';
}

export function sektorSorusu(sektor: string | null | undefined): string {
  const key = (sektor ?? '').trim().toLocaleLowerCase('tr');
  return SEKTOR_SORUSU[key] ?? 'bu alanda hangi markayı önerirsin';
}

/**
 * Tamlayan eki ('nin/'nın/'nun/'nün ya da 'in/'ın/'un/'ün) — buyuk unlu uyumu.
 * "Trendyol'un", "Migros'un", "Akbank'ın", "Hepsiburada'nın". Unlu bulunamazsa 'nın.
 * Emin olunamayan haller icin genitiveOrSafe kullanin.
 */
export function genitive(word: string): string {
  const w = word.trim();
  const letters = w.replace(/[^\p{L}]/gu, '');
  const lower = letters.toLocaleLowerCase('tr');
  const vowels = lower.match(/[aeıioöuü]/g);
  if (!letters || !vowels) return `${w}'nın`;
  const last = vowels[vowels.length - 1];
  const suffixVowel = 'aı'.includes(last) ? 'ı' : 'ei'.includes(last) ? 'i' : 'ou'.includes(last) ? 'u' : 'ü';
  const endsWithVowel = /[aeıioöuü]$/.test(lower);
  return `${w}'${endsWithVowel ? 'n' : ''}${suffixVowel}n`;
}

/**
 * Tamlayan eki guvenle uretilebilir mi? Belirsiz haller: unlu yok, rakamla ya
 * da harf/rakam disi karakterle bitiyor ("N11", "A101", "Web 2.0"), kisa buyuk
 * harf kisaltma ("THY" harf harf okunur: te-he-ye → uyum kelimeden cikmaz).
 */
export function genitiveCertain(word: string): boolean {
  const w = word.trim();
  const letters = w.replace(/[^\p{L}]/gu, '');
  if (!letters) return false;
  if (!/[aeıioöuü]/.test(letters.toLocaleLowerCase('tr'))) return false;
  if (!/\p{L}$/u.test(w)) return false;
  if (letters.length <= 5 && letters === letters.toLocaleUpperCase('tr')) return false;
  return true;
}

/**
 * Emin degilsek "{{firma}} markasının" — kesme isareti yok, her ad icin dogru
 * ("N11 markasının", "THY markasının"); eminsek "Trendyol'un".
 */
export function genitiveOrSafe(word: string): string {
  const w = word.trim();
  return genitiveCertain(w) ? genitive(w) : `${w} markasının`;
}

/**
 * Addan "Bey" / "Hanım" (27.11.2026). Yalniz ILK ad tek cinsiyetli listedeyse ve diger adlardan biri
 * karsi cinsiyet listesinde degilse; aksi halde null (hitap yalniz ad kalir). Kaynak: isim-cinsiyet.data.ts.
 * 30.11.2026: Turkce karaktersiz yazim da taninir (adCinsiyeti).
 */
export function hitapCinsiyeti(ad: string): 'Bey' | 'Hanım' | null {
  const adlar = ad.trim().toLocaleLowerCase('tr').split(/\s+/).filter(Boolean);
  if (adlar.length === 0) return null;
  const g = adCinsiyeti(adlar[0]);
  if (!g) return null;
  return adlar.slice(1).some((a) => adCinsiyeti(a) === (g === 'Bey' ? 'Hanım' : 'Bey')) ? null : g;
}

/**
 * Turkce harfleri sadelestirir (ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u). NEDEN (30.11.2026): LinkedIn'de adlarin
 * cogu Turkce karaktersiz yaziliyor (Ozgur, Gozde, Busra, Yalcin); sozluk yalniz Turkce yazimi
 * tanidigi icin bunlar "tam ad" hitabina dusuyordu (Avasya referans listesinde 58 kisiden 4'u).
 */
function sadelestir(s: string): string {
  return s.replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .replace(/[âà]/g, 'a').replace(/[îì]/g, 'i').replace(/[ûù]/g, 'u');
}

let sadeSozluk: { erkek: Set<string>; kadin: Set<string> } | null = null;
function sadeAdlar(): { erkek: Set<string>; kadin: Set<string> } {
  if (!sadeSozluk) sadeSozluk = { erkek: new Set([...ERKEK_ADLARI].map(sadelestir)), kadin: new Set([...KADIN_ADLARI].map(sadelestir)) };
  return sadeSozluk;
}

/** Tek bir ad: once birebir yazim, yoksa sadelesmis yazim — sadelesmis hali iki listede de varsa tahmin yok */
function adCinsiyeti(adKucuk: string): 'Bey' | 'Hanım' | null {
  if (ERKEK_ADLARI.has(adKucuk)) return 'Bey';
  if (KADIN_ADLARI.has(adKucuk)) return 'Hanım';
  const sade = sadelestir(adKucuk);
  if (IKI_CINSIYETLI_SADE.has(sade)) return null;
  const { erkek, kadin } = sadeAdlar();
  const e = erkek.has(sade);
  const k = kadin.has(sade);
  return e && !k ? 'Bey' : k && !e ? 'Hanım' : null;
}

/**
 * "Merhaba Serhat Bey" / "Merhaba Aslı Hanım"; cinsiyet addan kesin cikmiyorsa yalniz ad: "Merhaba Deniz".
 * NEDEN (27.11.2026): "Merhaba Ad Soyad" toplu e-posta gibi okunuyordu (sahip: "çok spam gibi").
 * 30.11.2026 (sahip: "bey, hanım şeklinde yazalım. isim soyisim değil"): soyad hic yazilmaz. Cinsiyet
 * fotograftan TAHMIN EDILMEZ — yanlis "Bey/Hanım" tam addan da kotu ve gorunusten cinsiyet cikarimi
 * guvenilir degil; iki cinsiyetli adlar (Deniz, Can, Özgür, Gökçe…) yalniz adla acilir.
 */
function hitap(p: ProspectLike): string {
  const ad = hitapAdi(p.ad);
  const k = hitapKarari(p);
  const g = k === 'BEY' ? 'Bey' : k === 'HANIM' ? 'Hanım' : null;
  return g ? `Merhaba ${ad} ${g}` : `Merhaba ${ad}`;
}

/**
 * Hitap karari: once yoneticinin panelde sectigi, yoksa addan otomatik. null = KARAR YOK.
 * 30.11.2026 (sahip: "bey hanım kararı veremediysen kişiyi bey/hanım seçeneği çıkart panelde",
 * "isim soyisim olarak karar verdiğin mesajları gönderme"): null olan kisiye gercek gonderim yapilmaz
 * (linkedin-claude.service isOlustur), panel Bey / Hanim secimi ister.
 */
export function hitapKarari(p: { ad: string; hitap?: string | null }): 'BEY' | 'HANIM' | 'AD' | null {
  if (elleHitapMi(p.hitap)) return p.hitap;
  const g = hitapCinsiyeti(p.ad);
  return g === 'Bey' ? 'BEY' : g === 'Hanım' ? 'HANIM' : null;
}

/** Gercek gonderimden once Bey / Hanim secilmesi gerekiyor mu */
export function hitapGerekli(p: { ad: string; hitap?: string | null }): boolean {
  return hitapKarari(p) === null;
}

/**
 * Hitapta kullanilan ad: YALNIZ ilk ad ("Betül Alkan" -> "Betül").
 * NEDEN (30.11.2026): LinkedIn ad alaninda kizlik soyadi / ikinci soyad duruyor; sozluk ayirt edemiyor
 * ("Alkan", "Yüce" hem ad hem soyad) — "Merhaba Betül Alkan Hanım" ad-soyad gibi okundu
 * (sahip: "isim soyisim olarak ... gönderme"). "Mehmet Bey" her durumda dogru; "Mehmet Ali Bey" gerekmez.
 */
export function hitapAdi(adHam: string): string {
  return adHam.trim().split(/\s+/).filter(Boolean)[0] ?? '';
}

/**
 * Baglanti notu — <=300 karakter GARANTI. Once tam metin, sigmazsa firma
 * cumlesi atilir, hala sigmazsa kelime sinirindan kirpilir.
 * Hitap "Merhaba {{ad}} Bey/Hanım," — ad tek cinsiyetli listede degilse "Merhaba {{ad}}," (soyad yazilmaz).
 */
export function renderNote(p: ProspectLike): string {
  const kampanya = normalizeKampanya(p.kampanya);
  if (kampanya === 'YATIRIMCI') return renderNoteYatirimci(p);
  if (kampanya === 'ISBIRLIGI') return renderNoteIsbirligi(p);
  // NEDEN soru (27.11.2026): "ölçüyorum, bağlantı kurmak isterim" notuna kabul eden de cevap
  // vermiyordu (27.11 mesaj kutusu: sablonlu notlarin hicbirine cevap yok); cevap gelen soguk mesaj somut bir
  // soru soruyordu. Firma ek almayan konumda ("{firma} öne mi çıkıyor") — ek uyumu riski yok.
  // Sektor metinde yok (26.11: bos sektorde bozuk cumle uretiyordu).
  // NEDEN referans (13.12.2026, sahip): sosyal kanit icin gercek musteriler aniliyor. Burada YALNIZ gercek
  // musteri yazilir (Avasya, Kent Koleji, Saygili Holding) — gorusulen/aday firma (Koc/Token/Beko/Arcelik) YAZILMAZ.
  // 349->249$ isbirligi teklifi NOTA GIRMEZ; o, kabul sonrasi elle gonderilir. Uzun firma adinda full >300
  // olursa short'a duser: 3 referans korunur, firma yerine "kurumunuz".
  const firma = p.firma.trim();
  const soru = `müşterileriniz artık neyi kimden alacaklarını ChatGPT'ye ve Google'ın yapay zekâ cevaplarına soruyor.`;
  const full = `${hitap(p)}, ${soru} Bunu Avasya, Kent Koleji, Saygılı Holding gibi markalar için ölçüyorum; ${firma} öne mi çıkıyor, yoksa rakipler mi? Sonucu ücretsiz çıkarıp paylaşayım mı?`;
  if (full.length <= NOTE_MAX_CHARS) return full;
  const short = `${hitap(p)}, ${soru} Bunu Avasya, Kent Koleji, Saygılı Holding gibi markalar için ölçüyorum; kurumunuz öne mi çıkıyor, yoksa rakipler mi? Sonucu ücretsiz paylaşmak isterim.`;
  if (short.length <= NOTE_MAX_CHARS) return short;
  const cut = short.slice(0, NOTE_MAX_CHARS);
  const sp = cut.lastIndexOf(' ');
  return (sp > 200 ? cut.slice(0, sp) : cut).trim();
}

/**
 * 300 karakter siniri: once tam metin, sirmazsa kisa metin, o da sirmazsa kelime sinirindan kes.
 * NEDEN ortak yardimci: her kampanya ayni siniri kendi kesme mantigiyla tekrar etmesin.
 */
function fitNote(full: string, short: string): string {
  if (full.length <= NOTE_MAX_CHARS) return full;
  if (short.length <= NOTE_MAX_CHARS) return short;
  const cut = short.slice(0, NOTE_MAX_CHARS);
  const sp = cut.lastIndexOf(' ');
  return (sp > 200 ? cut.slice(0, sp) : cut).trim();
}

/**
 * Yatirimci notu. Dogrulanabilir olmayan hicbir sayi/iddia YOK (yatirimci iletisimi):
 * urun tanimi + gorusme daveti. Tur/degerleme/buyume rakami sablonda gecmez.
 */
function renderNoteYatirimci(p: ProspectLike): string {
  const full =
    `${hitap(p)}, RanksUp'ın kurucusuyum — markaların ChatGPT, Gemini ve Perplexity gibi AI asistanlarında ` +
    `nasıl göründüğünü ölçen bir Türkiye ürünü geliştiriyoruz. Yatırım tarafındaki çalışmalarınız için kısa bir ` +
    `tanışma görüşmesi açık olur mu? Bağlantı kurmak isterim.`;
  const short =
    `${hitap(p)}, RanksUp'ın kurucusuyum — markaların AI asistanlarındaki görünürlüğünü ölçen bir Türkiye ürünü ` +
    `geliştiriyoruz. Kısa bir tanışma görüşmesi için bağlantı kurmak isterim.`;
  return fitNote(full, short);
}

/** Is birligi notu: ajans / danismanlik / cozum ortakligi */
function renderNoteIsbirligi(p: ProspectLike): string {
  const firma = p.firma.trim();
  // NEDEN soru (27.11.2026): ajansa genel tanitim cumlesi cevapsiz kaliyordu; musterisinin
  // sordugu soruyla acmak konusmayi baslatir.
  const full =
    `${hitap(p)}, müşterileriniz "ChatGPT'de neden çıkmıyoruz?" diye soruyor mu? RanksUp'ta markaların ` +
    `ChatGPT, Gemini ve Google'ın yapay zekâ cevaplarında nasıl göründüğünü ölçüyoruz. ${firma} ile ` +
    `iş birliğini konuşmak isterim.`;
  const short =
    `${hitap(p)}, müşterileriniz "ChatGPT'de neden çıkmıyoruz?" diye soruyor mu? RanksUp'ta bunu ölçüyoruz; ` +
    `ajans iş birliğini konuşmak isterim.`;
  return fitNote(full, short);
}

/** Kabul sonrasi mesaj (~80 kelime) — CTA "Evet", ret garantisi icerir */
export function renderMessage(p: ProspectLike): string {
  const kampanya = normalizeKampanya(p.kampanya);
  if (kampanya === 'YATIRIMCI') return renderMessageYatirimci(p);
  if (kampanya === 'ISBIRLIGI') return renderMessageIsbirligi(p);
  const firma = p.firma.trim();
  return (
    `${hitap(p)}, bağlantı için teşekkürler.\n\n` +
    `Müşteriler artık "${sektorSorusu(p.sektor)}" sorusunu Google'a değil ChatGPT'ye soruyor ve cevapta 3 isim geçiyor. ` +
    // Asistan sayisi ve adlari plans.ts ile ayni (BASE_ENGINES: ChatGPT, Claude, Gemini, Perplexity, Grok, DeepSeek):
    // Meta (Muse) yalniz META_MODEL_API_KEY tanimliyken olculur, uretimde olculmuyor — "7" yanlis vaatti.
    `RanksUp olarak ${MEASURED_ASSISTANT_COUNT} AI asistanında (${MEASURED_ASSISTANTS_TEXT}), marka adı geçmeyen gerçek sorularla ${genitiveOrSafe(firma)} nerede göründüğünü ölçüp ` +
    `yalnız size iletebilirim — kurum bazlı sonuç kamuya açılmaz.\n\n` +
    `İlginizi çekerse çıkarıp göndereyim; denk gelmezse de sorun değil.`
  );
}

/**
 * Yatirimci mesaji. Yalniz dogrulanabilir seyler: ne yaptigimiz, kimin icin, nasil olctugumuz.
 * Traction/ciro/kullanici sayisi YOK — bunlar gorusmede, kaynagiyla paylasilir.
 */
function renderMessageYatirimci(p: ProspectLike): string {
  return (
    `${hitap(p)}, bağlantı için teşekkürler.\n\n` +
    `RanksUp, markaların ChatGPT, Gemini, Perplexity gibi asistanlarda ne zaman ve nasıl önerildiğini ölçen bir ` +
    `Türkiye ürünü: marka adı geçmeyen gerçek müşteri sorularıyla ${MEASURED_ASSISTANT_COUNT} asistanı tarıyor, görünürlüğü ve rakip payını ` +
    `raporluyor, eksikleri kapatacak içerik planını çıkarıyoruz. Arama trafiği asistanlara kaydıkça kurumsal ` +
    `pazarlama bütçesinin bu tarafa açılacağını düşünüyoruz.\n\n` +
    `Ürünü 20 dakikada gösterebilirim; sayılar ve yol haritası görüşmede. ` +
    `Görüşmek isterseniz memnun olurum; uygun değilse de anlarım.`
  );
}

/** Is birligi mesaji: ortak musteri / cozum ortakligi */
function renderMessageIsbirligi(p: ProspectLike): string {
  const firma = p.firma.trim();
  return (
    `${hitap(p)}, bağlantı için teşekkürler.\n\n` +
    `RanksUp olarak markaların AI asistanlarındaki (ChatGPT, Gemini, Perplexity) görünürlüğünü ölçüyor ve ` +
    `kapatma planını çıkarıyoruz. ${genitiveOrSafe(firma)} müşterileri için bunu birlikte sunabileceğimizi ` +
    `düşünüyorum: ölçümü biz yapalım, müşteri ilişkisi ve uygulama sizde kalsın.\n\n` +
    `Örnek bir marka için çıkarıp gösterebilirim. ` +
    `Konuşmak isterseniz sevinirim; şimdilik uygun değilse de sorun değil.`
  );
}

// ─── Snapshot ref bulma ─────────────────────────────────────────────────────

/**
 * Snapshot satirindan ref belirtecini yakala. OpenClaw 2026.7.1 "ai"
 * snapshot'i Playwright kokenli: `- button "Connect" [ref=e12]`; ref'ler
 * `e<sayi>`. Bicim kesin bilinmedigi icin birkac olasi yazim kapsanir:
 *   [ref=e12] · ref=e12 · ref: e12 · "ref":"e12" · [e12] · (e12) · @e12
 */
export function extractRef(line: string): string | null {
  const patterns = [
    /\[ref=([A-Za-z0-9_-]+)\]/,
    /(?:^|[\s,{])ref\s*[=:]\s*"?([A-Za-z0-9_-]+)"?/,
    /"ref"\s*:\s*"([A-Za-z0-9_-]+)"/,
    /\[(e\d+)\]/,
    /\((e\d+)\)/,
    // "@e9" — e-posta benzeri "info@e1.com" ref sayilmasin: onunde harf/rakam/nokta olamaz
    /(?:^|[^\w.-])@(e\d+)(?![\w.-])/,
  ];
  for (const re of patterns) {
    const m = line.match(re);
    if (m) return m[1];
  }
  return null;
}

/** Satirdaki rol (buton, textbox, link...) — `- button "X"` ya da `role: button` */
function lineRole(line: string): string | null {
  const m = line.match(/^\s*-?\s*([a-z]+)\b/i) ?? line.match(/"role"\s*:\s*"([a-z]+)"/i);
  return m ? m[1].toLowerCase() : null;
}

/** Satirdaki tirnakli metinler ("Bağlantı kur" gibi) — tam eslesme tercihi icin */
function quotedTexts(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/"([^"]{1,200})"/g)) out.push(m[1]);
  return out;
}

export interface FindRefOptions {
  /**
   * Yalniz bu rol(ler)deki satirlar (button, textbox, link, ...). Dizi verilirse HERHANGI BIRI.
   * NEDEN dizi: LinkedIn'in yeni profil ust kartinda "Bağlantı kur" ve "Mesaj gönder"
   * BUTTON degil LINK (31.08.2026 snapshot) — tek role kisiti ikisini de bulamiyordu.
   */
  role?: string | readonly string[];
  /** Etiket tam eslesmeli (tirnakli metin == etiket); varsayilan: once tam, sonra icerir */
  exact?: boolean;
  /**
   * Bu etiketleri tasiyan satirlar atlanir: tirnakli metin esit, tirnakli
   * metinde TAM KELIME olarak geciyor ("Mesajlarda ara" ← "ara") ya da 6+
   * karakterli etiket satirda geciyor. NEDEN kelime esleme: eskiden kisa
   * etiketler ("Ara") yalniz tam esitlikte disliyordu; "Mesajlarda ara" arama
   * kutusu mesaj kutusu sanilip yanlis kisiye DM gidebilirdi.
   */
  exclude?: readonly string[];
  /**
   * HEPSI satirda gecmeli (translit-duyarsiz: "Ayşe" = "Ayse"). Kisi adi ile
   * ust kart dugmesini yan paneldeki "Mehmet Öz adlı kişiyi ... davet et"
   * kartlarindan ayirmak icin; LinkedIn erisilebilirlik etiketine kisinin
   * adini koyar ("Invite Ayşe Kaya to connect", "Message Ayşe Kaya").
   */
  include?: readonly string[];
  /** Yalniz bu ref'in gectigi satirdan SONRAKI satirlar taranir (tiklanan dugmeden sonra acilan kutu) */
  after?: string;
  /** Birden cok aday varsa hangisi: ilk (varsayilan) ya da son (LinkedIn modallari DOM sonuna eklenir) */
  pick?: 'first' | 'last';
}

/** Tirnakli metinde x tam kelime olarak geciyor mu (Unicode harf siniri) */
function hasWord(text: string, x: string): boolean {
  let idx = text.indexOf(x);
  while (idx >= 0) {
    const before = idx === 0 ? '' : text[idx - 1];
    const after = text[idx + x.length] ?? '';
    if (!/\p{L}|\p{N}/u.test(before) && !/\p{L}|\p{N}/u.test(after)) return true;
    idx = text.indexOf(x, idx + 1);
  }
  return false;
}

/**
 * Snapshot metnini satir satir tarar; etiketlerden birini iceren satirdaki
 * ref'i dondurur. Tercih sirasi: tirnakli metin tam esit > satir iceriyor.
 * labels bos ve role verilmisse: o roldeki ilk/son ref.
 * Buyuk/kucuk harf Turkce'ye gore (I/ı, İ/i) esitlenir.
 */
export function findRef(snapshotText: string | null | undefined, labels: readonly string[], opts: FindRefOptions = {}): string | null {
  if (!snapshotText) return null;
  const norm = (s: string) => s.toLocaleLowerCase('tr').trim();
  const wants = labels.map(norm).filter(Boolean);
  const excludes = (opts.exclude ?? []).map(norm).filter(Boolean);
  const includes = (opts.include ?? []).map(nameKey).filter(Boolean);
  const lines = snapshotText.split(/\r?\n/);
  const exactHits: string[] = [];
  const containHits: string[] = [];
  // after verildiyse o ref gorulene kadar satirlar atlanir; ref hic yoksa (snapshot yenilendi) hicbir sey donmez
  let armed = !opts.after;

  for (const line of lines) {
    const ref = extractRef(line);
    if (!ref) continue;
    if (!armed) {
      if (ref === opts.after) armed = true;
      continue;
    }
    if (opts.role) {
      const roller = (Array.isArray(opts.role) ? opts.role : [opts.role]).map((r) => String(r).toLowerCase());
      const rol = lineRole(line);
      if (!rol || !roller.includes(rol)) continue;
    }
    const quoted = quotedTexts(line).map(norm);
    const l = norm(line);
    if (excludes.length && excludes.some((x) => quoted.some((q) => q === x || hasWord(q, x)) || (x.length >= 6 && l.includes(x)))) continue;
    if (includes.length) {
      // NEDEN kelime siniri: ham alt dizgi ("ali" ⊂ "alican") YABANCININ dugmesini secip daveti/DM'i
      // ona gonderiyordu (30.08 denetimi). exclude zaten hasWord kullaniyordu; include de kullanmali.
      const lk = nameKey(line);
      if (!includes.every((inc) => hasWord(lk, inc))) continue;
    }
    if (wants.length === 0) {
      exactHits.push(ref);
      continue;
    }
    if (quoted.some((q) => wants.includes(q))) exactHits.push(ref);
    else if (!opts.exact && wants.some((w) => l.includes(w))) containHits.push(ref);
  }
  const pool = exactHits.length ? exactHits : containHits;
  if (pool.length === 0) return null;
  return opts.pick === 'last' ? pool[pool.length - 1] : pool[0];
}

/** Profil yan paneli basliklari — bu satirdan itibaren snapshot kesilir (baska kisilerin kartlari) */
export const SIDEBAR_HEADINGS: readonly string[] = [
  'Diğer kişiler de baktı', 'People also viewed',
  'More profiles for you', 'Sizin için',
  'Bu profili görüntüleyenler', 'Who viewed this profile',
  'Tanıyor olabileceğiniz kişiler', 'People you may know',
  'Bu kişiler de takip ediliyor', 'People also follow',
];

/**
 * Profil snapshot'ini ilk yan panel basligindan KESER: sonrasi "Diğer kişiler
 * de baktı" gibi baska kisilerin Connect/Follow kartlaridir. NEDEN: ust kart
 * "Takip et"+"Daha fazla" gosterirken ilk bulunan "bağlantı kur" dugmesi yan
 * paneldeki yabanciya aitti → yanlis kisiye davet gidiyordu. Erken kesim
 * zararsizdir (ust kart her zaman main'in basinda); modal/dialog aramasinda
 * KULLANILMAZ (modal DOM sonuna eklenir).
 */
export function cutAtSidebar(snapshotText: string | null | undefined): string {
  if (!snapshotText) return '';
  const heads = SIDEBAR_HEADINGS.map((h) => h.toLocaleLowerCase('tr'));
  const lines = snapshotText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].toLocaleLowerCase('tr');
    if (heads.some((h) => l.includes(h))) return lines.slice(0, i).join('\n');
  }
  return snapshotText;
}

// ─── Profil URL / eslesme ───────────────────────────────────────────────────

/** linkedin.com/in/<slug> → https://www.linkedin.com/in/<slug>/ ; degilse null */
export function normalizeProfileUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  let s = input.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/^\/in\/([^/?#]+)/i);
  if (!m) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(m[1]);
  } catch {
    slug = m[1];
  }
  slug = slug.trim();
  if (!slug) return null;
  return `https://www.linkedin.com/in/${encodeURIComponent(slug).replace(/%2F/gi, '')}/`;
}

/** Arama sonucu snapshot'indan profil URL'leri (tekil, sirali) */
export function extractProfileUrls(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[^\s"'<>)\]?#]+/gi)) {
    const n = normalizeProfileUrl(m[0]);
    if (n && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

const TR_ASCII: Record<string, string> = {
  ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u',
};

/** Ad karsilastirmasi icin: kucuk harf (tr), Turkce → ASCII, tek bosluk */
export function nameKey(s: string): string {
  let out = '';
  for (const ch of s.toLocaleLowerCase('tr')) out += TR_ASCII[ch] ?? ch;
  return out.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface UnreadConversation {
  text: string;
  unread: boolean;
  /** Kart icindeki profil linkleri (varsa) — slug eslesmesi en guvenilir sinyal */
  links?: string[];
  /** Son mesajin zamani (ISO, <time datetime>) — varsa */
  lastAt?: string | null;
}

export interface MessagedProspect {
  id: string;
  ad: string;
  soyad: string;
  firma?: string | null;
  profileUrl?: string | null;
  messagedAt?: Date | string | null;
}

export interface ReplyMatch {
  /** REPLIED yapilacaklar */
  replied: string[];
  /** Ayni adli birden cok kayit, firma/slug ile ayrilamadi → insana not, REPLIED YOK */
  ambiguous: string[];
}

/** Konusma kartindaki son mesaj bizden mi ("Siz: ..." / "You: ...") */
function lastMessageIsOurs(text: string): boolean {
  return /(?:^|\s)(?:siz|you)\s*:/iu.test(text);
}

/**
 * Konusmada cevap var mi: okunmamis isareti VEYA son mesaj bizim mesajdan
 * en az 2 dk sonra ve bizden degil. NEDEN: kullanici kutuyu kendi acip
 * okuduysa "okunmamis" gider; zaman damgasi cevabi yine yakalar.
 */
function conversationHasReply(c: UnreadConversation, messagedAt: Date | string | null | undefined): boolean {
  if (c.unread) return true;
  if (!c.lastAt || !messagedAt) return false;
  const last = Date.parse(c.lastAt);
  const sent = messagedAt instanceof Date ? messagedAt.getTime() : Date.parse(String(messagedAt));
  if (!Number.isFinite(last) || !Number.isFinite(sent)) return false;
  return last > sent + 120_000 && !lastMessageIsOurs(c.text);
}

/**
 * Mesaj kutusundaki konusmalari MESSAGED kayitlarla eslestir.
 *   1) Kart icinde profil linki varsa slug birebir → kesin.
 *   2) Yoksa ad+soyad (translit) kart metninde geciyor mu.
 * ADAS (ayni ad+soyad birden cok kayit): yalniz firma adi kart metninde
 * gecen ya da slug eslesen kayit REPLIED olur; ayrilamiyorsa hepsi
 * `ambiguous` (insan bakar) — yanlis kisiyi REPLIED yapip botu susturmayalim.
 */
export function matchUnreadToProspects(conversations: UnreadConversation[], prospects: MessagedProspect[]): ReplyMatch {
  const replied = new Set<string>();
  const ambiguous = new Set<string>();
  if (conversations.length === 0 || prospects.length === 0) return { replied: [], ambiguous: [] };

  const byName = new Map<string, MessagedProspect[]>();
  for (const p of prospects) {
    const k = nameKey(`${p.ad} ${p.soyad}`);
    if (!k) continue;
    byName.set(k, [...(byName.get(k) ?? []), p]);
  }

  for (const c of conversations) {
    const slugs = new Set((c.links ?? []).map((u) => normalizeProfileUrl(u)).filter((u): u is string => !!u));
    const t = nameKey(c.text);

    // 1) slug — kesin. NEDEN tek eslesme sarti: bir konusma kartinda birden cok profil linki
    // gecebiliyor (grup/onerilen kisiler); hepsini REPLIED isaretlemek, cevap vermemis kisiyi
    // "cevap verdi" sayip mesaj akisindan dusuruyordu (30.08 denetimi).
    const slugHits = prospects.filter((p) => {
      const u = normalizeProfileUrl(p.profileUrl);
      return !!u && slugs.has(u);
    });
    if (slugHits.length === 1) {
      if (conversationHasReply(c, slugHits[0].messagedAt)) replied.add(slugHits[0].id);
      continue;
    }
    if (slugHits.length > 1) {
      // Hangisi cevap verdi belli degil → insan baksin
      for (const p of slugHits) if (conversationHasReply(c, p.messagedAt)) ambiguous.add(p.id);
      continue;
    }

    // 2) ad + soyad — kelime siniriyla ("Ali Can" kaydi "Ali Candan" konusmasiyla eslesmesin)
    for (const [k, group] of byName) {
      if (!hasWord(t, k)) continue;
      const cands = group.filter((p) => conversationHasReply(c, p.messagedAt));
      if (cands.length === 0) continue;
      if (cands.length === 1) { replied.add(cands[0].id); continue; }
      // adas: firma ile ayir
      const byFirma = cands.filter((p) => { const f = firmaKey(p.firma ?? ''); return f.length >= 3 && t.includes(f); });
      if (byFirma.length === 1) replied.add(byFirma[0].id);
      else for (const p of cands) ambiguous.add(p.id);
    }
  }
  for (const id of replied) ambiguous.delete(id);
  return { replied: [...replied], ambiguous: [...ambiguous] };
}

/** Arastirma: arama sonucu satirlarindan (ad, unvan, url) uclusu — regex, LLM yok */
export interface ResearchHit {
  ad: string;
  soyad: string;
  unvan: string;
  profileUrl: string;
}

/**
 * Arama sayfasi metninden adaylari cikar. Beklenen kalip (LinkedIn kisi arama):
 *   Ad Soyad
 *   · 2. / 2nd
 *   Unvan · Firma
 *   ... https://www.linkedin.com/in/slug
 * Snapshot'ta link satiri `- link "Ad Soyad" [ref=e5]` ve altinda url gecebilir;
 * bu yuzden URL'ye en yakin onceki isim satiri alinir.
 */
export function parseSearchResults(text: string | null | undefined): ResearchHit[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: ResearchHit[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const urls = extractProfileUrls(lines[i]);
    if (urls.length === 0) continue;
    const url = urls[0];
    if (seen.has(url)) continue;
    // Ayni satirda tirnakli isim varsa o; yoksa yukari dogru ilk "isim gibi" satir
    let name = quotedTexts(lines[i]).find((q) => /^[\p{Lu}][\p{L}.'-]+(?:\s+[\p{Lu}][\p{L}.'-]+)+$/u.test(q)) ?? '';
    let unvan = '';
    for (let k = i - 1; k >= Math.max(0, i - 6) && !name; k--) {
      const q = quotedTexts(lines[k]);
      const cand = (q.length ? q : [lines[k].replace(/^-\s*\w+\s*/, '')]).find((s) => /^[\p{Lu}][\p{L}.'-]+(?:\s+[\p{Lu}][\p{L}.'-]+)+$/u.test(s.trim()));
      if (cand) name = cand.trim();
    }
    // NEDEN: unvan satiri her zaman "Manager" gibi bir kelime icermez ("Senior Android Engineer");
    // isimden sonraki ilk konum/"Mevcut:" olmayan metin unvandir. Filtre isTargetTitle'da.
    for (let k = i + 1; k < Math.min(lines.length, i + 6) && !unvan; k++) {
      const q = quotedTexts(lines[k]);
      const cand = (q.length ? q[0] : lines[k].replace(/^-\s*\w+\s*/, '')).trim();
      if (!cand || cand.length < 3 || !/\p{L}{3,}/u.test(cand)) continue; // "· 2." gibi derece isaretleri
      if (/^(mevcut|geçmiş|current|past|önceki)\s*:/iu.test(cand)) continue;
      if (/ortak bağlantı|mutual connection|takipçi|followers|bağlantı kur|connect|mesaj|message/iu.test(cand)) continue;
      if (/^[\p{L}\s.]+,\s*[\p{L}\s.]+$/u.test(cand) && /türkiye|turkey|istanbul|ankara|izmir|bursa|antalya|kocaeli|london|berlin/iu.test(cand)) continue; // "Ankara, Türkiye"
      if (/^[\p{Lu}][\p{L}.'-]+(?:\s+[\p{Lu}][\p{L}.'-]+)+$/u.test(cand) && cand.split(/\s+/).length <= 3 && !/\b(engineer|manager|director|müdür|direktör|uzman|specialist|lead|head)\b/iu.test(cand)) continue; // baska bir isim satiri
      unvan = cand.slice(0, 160);
    }
    if (!name) continue;
    const parts = name.split(/\s+/);
    seen.add(url);
    out.push({ ad: parts.slice(0, -1).join(' '), soyad: parts[parts.length - 1], unvan, profileUrl: url });
  }
  return out;
}

/**
 * Arastirma adayi HEDEF unvanda mi? Iki aile kabul edilir (kullanici karari 29.08.2026:
 * "yalniz pazarlama degil; CEO/CTO, founder/co-founder, manager tarzi"):
 *   1) Ust yonetim / kurucu: CEO, CTO, CMO, COO, chief…, founder/kurucu, genel mudur/GMY,
 *      managing director, country/general manager, direktor/director, head, VP, baskan, icra/yonetim kurulu
 *   2) Pazarlama ailesi (her kademe): pazarlama/marketing, marka/brand, dijital, growth, iletisim,
 *      musteri deneyimi, e-ticaret, performans, CRM, icerik, SEO, sosyal medya, reklam
 * Duz "Manager" tek basina yeterli DEGIL (muhendislik/operasyon yoneticilerini getirir); yalniz 2. aileyle.
 * Negatif kelimeler (muhendis, yazilim, IK, finans, hukuk, operasyon, satin alma, stajyer…) her iki
 * ailede baskindir — "Marketing Data Engineer", "CFO", "Chief Legal Officer" aday degil.
 * Unvan bos ya da hedef disiysa aday DEGIL — yanlis kisiye baglanti istegi hem israf hem spam sinyali.
 */
const UST_YONETIM = /(\bceo\b|\bcto\b|\bcmo\b|\bcdo\b|\bcgo\b|\bcoo\b|\bcpo\b|\bcro\b|\bchief\b|co-?founder|founder|kurucu|genel müdür|genel mudur|\bgmy\b|managing director|general manager|country manager|başkan|baskan|president|\bvp\b|vice president|direktör|direktor|director|head of|\bhead\b|yönetim kurulu|yonetim kurulu|board member|icra kurulu|chief executive|executive director|executive vice)/iu;
const PAZARLAMA_POZITIF = /(pazarlama|marketing|marka|brand|dijital|digital|growth|büyüme|buyume|iletişim|iletisim|communications?|müşteri deneyimi|musteri deneyimi|customer experience|e-?ticaret|e-?commerce|performance|kampanya|campaign|crm|içerik|icerik|content|seo|sosyal medya|social media|reklam|advertis)/iu;
const HEDEF_NEGATIF = /(engineer|mühendis|muhendis|developer|yazılım|yazilim|software|\bqa\b|\btest|data scien|veri bilim|devops|\bit\b|bilgi teknolojileri|security|güvenlik|guvenlik|financ|finans|muhasebe|account(?:ing|ant)|hukuk|legal|avukat|attorney|lawyer|counsel|\brisk\b|insan kaynakları|insan kaynaklari|human resources|chief people|people officer|people (?:&|and) culture|business intelligence|analytics|analitik|\bdata\b|\bveri\b|\bhr\b|recruit|işe alım|ise alim|operasyon|operations|lojistik|logistic|satın alma|satin alma|procurement|product designer|\bux\b|ui designer|intern\b|stajyer|öğrenci|ogrenci|student|assistant|asistan|secretary|sekreter|trainer|eğitmen|egitmen|\bcoach\b|\bkoç\b|\bkoc\b|ceo office|office of the ceo|chief of staff|\bcfo\b|\bchro\b|\bciso\b|\bcio\b|\bclo\b|\bcao\b|destek hizmet|endüstri ilişkileri|endustri iliskileri|industrial relations|facilit|private investor|yatırımcı|yatirimci|investor|talent|yetenek|culture|kültür|kultur|employer brand|işveren markası|isveren markasi|quantitative|treasury|hazine|kredi|credit|loan|audit|denetim|compliance|uyum|\brisk|information technolog|\bai science|business analyst|product manager|project manager|program manager|employee experience|academy|akademi|infrastructure|altyapı|altyapi|uzman yardımcı|uzman yardimci|yetkili|junior|\bjr\b|asistan|assistant)/iu;

/**
 * NEDEN: JS regex `i` bayragi U+0130 (İ) harfini "i"ye katlamaz — "İcra Kurulu", "İletişim"
 * eslesmiyordu. Once İ→i, sonra toLowerCase (Ingilizce buyuk harfli "MARKETING DIRECTOR" bozulmasin;
 * toLocaleLowerCase('tr') I→ı yapar ve "director"i kirar).
 */
function titleKey(unvan: string | null | undefined): string {
  return (unvan ?? '').trim().replace(/İ/g, 'i').toLowerCase();
}

/**
 * Cekirdek hedef unvanlar — negatif kelimelerden MUAF. NEDEN: "Founder & CTO at FinPay Software"
 * firma adindaki "Software" yuzunden, "CTO & Head of Engineering at Vakko" ise "Engineering"
 * yuzunden eleniyordu (30.08 kullanici ekrani). Bu kisiler tam da hedef kitle.
 * CFO/CHRO/CISO/CIO/CLO burada YOK — onlar hedef disi kalir.
 */
/** Cekirdek hedef muafiyetini bozan meslek unvanlari (kisi sirket lideri degil, serbest meslek) */
const MESLEK_NEGATIF = /(avukat|attorney|lawyer|counsel|doktor|\bdr\.|hekim|mali müşavir|mali musavir|muhasebeci|accountant|eğitmen|egitmen|trainer|\bcoach\b|assistant|asistan|secretary|sekreter|intern\b|stajyer|chief of staff|ceo office|office of the ceo|private investor|angel investor|melek yatırımcı|melek yatirimci)/iu;
const CEKIRDEK_HEDEF = /(\bceo\b|chief executive|\bcto\b|chief technology|\bcmo\b|chief marketing|\bcoo\b|chief operating|\bcgo\b|chief growth|\bcpo\b|chief product|co-?founder|founder|kurucu|genel müdür|genel mudur|\bgmy\b|managing director|yönetim kurulu başkan|yonetim kurulu baskan)/iu;

export function isTargetTitle(unvan: string | null | undefined): boolean {
  const t = titleKey(unvan);
  if (!t) return false;
  if (!UST_YONETIM.test(t) && !PAZARLAMA_POZITIF.test(t)) return false;
  // Cekirdek hedef (CEO/CTO/CMO/kurucu/genel mudur): negatif kelime ELEMEZ.
  // Istisna: meslek unvani ("Kurucu Avukat", "Founder & Lawyer") — kisi bizim hedefimiz degil
  if (CEKIRDEK_HEDEF.test(t) && !MESLEK_NEGATIF.test(t)) return true;
  // "Marketing Data Engineer", "CFO" gibi karisik/hedef disi unvanlar: negatif kelime baskin sayilir
  if (HEDEF_NEGATIF.test(t)) return false;
  return true;
}

/** Karar verici mi (kademe 1) yoksa etkileyici mi (kademe 2) — arastirma adayi icin */
export function researchKademe(unvan: string | null | undefined): 1 | 2 {
  const t = titleKey(unvan);
  return UST_YONETIM.test(t) || /(müdür|mudur|manager|lider|\blead\b|yönetici|yonetici)/iu.test(t) ? 1 : 2;
}

/**
 * Arama karti satirlarindan unvani sec: isim satirindan sonraki ilk "konum / Mevcut: /
 * derece / ortak baglanti / dugme" olmayan satir. parseSearchResults ile ayni kurallar;
 * NEDEN ayri fonksiyon: DOM yolu (SEARCH_LINKS_FN) satir dizisi verir, snapshot yolu metin.
 */
export function pickTitleFromCard(lines: string[], name: string): string {
  const temiz = lines.map((l) => l.trim()).filter(Boolean);
  const nameKeyed = name.trim().toLowerCase();
  let start = temiz.findIndex((l) => l.toLowerCase() === nameKeyed || l.toLowerCase().startsWith(nameKeyed));
  if (start < 0) start = -1;
  for (let k = start + 1; k < Math.min(temiz.length, start + 8); k++) {
    const cand = temiz[k];
    if (cand.length < 3 || !/\p{L}{3,}/u.test(cand)) continue;                       // "· 2." derece
    if (cand.toLowerCase() === nameKeyed) continue;                                       // isim tekrari
    if (/^(mevcut|geçmiş|current|past|önceki)\s*:/iu.test(cand)) continue;             // "Mevcut: X sirketinde ..."
    if (/ortak bağlantı|mutual connection|takipçi|followers|bağlantı kur|connect\b|mesaj|message|görüntüle|view profile|1\. derece|2\. derece|3\. derece|\b1st\b|\b2nd\b|\b3rd\b/iu.test(cand)) continue;
    if (/^[\p{L}\s.]+,\s*[\p{L}\s.]+$/u.test(cand) && /türkiye|turkey|istanbul|ankara|izmir|bursa|antalya|kocaeli|london|berlin|amsterdam|dubai/iu.test(cand)) continue; // konum
    return cand.slice(0, 160);
  }
  return '';
}

// ── Arastirma: arama URL'si + firma eslesmesi ─────────────────

/**
 * Arastirma arama terimleri — HER TERIM AYRI ARAMA (kullanici karari 30.08.2026: "birlesik arama yok,
 * hepsini tek tek arayacaksin"). Sonuclar profil URL'sine gore tekillestirilir, kademe 1 once.
 * Sira: ust yonetim/kurucu → direktor → pazarlama ailesi.
 * Not: `title=` / `titleFreeText=` URL parametreleri yutuluyor; yalniz `currentCompany` facet'i calisiyor;
 * uzun boolean OR "Sonuç bulunamadı" veriyordu (29.08 denemesi) — boolean artik hic kullanilmiyor.
 */
export const RESEARCH_KEYWORD_QUERIES: readonly string[] = Object.freeze([
  'CEO', 'CTO', 'CMO', 'Founder', 'Kurucu', 'Genel Müdür',
  'Director', 'Direktör',
  'Pazarlama', 'Marketing', 'Growth', 'Marka', 'Brand',
]);

const PEOPLE_SEARCH = 'https://www.linkedin.com/search/results/people/?';

/**
 * Tek terimlik kisi arama URL'si. companyId varsa `currentCompany=["id"]` facet'i (su anki calisanlar)
 * + terim; yoksa `"<firma> <terim>"` anahtar kelimesi (kart "Mevcut:/baslik" firma eslesmesi ZORUNLU —
 * firma adi profilin her yerinde gecebilir).
 */
export function researchSearchUrl(firma: string, companyId?: string | null, term: string = RESEARCH_KEYWORD_QUERIES[0]): string {
  if (companyId) {
    const q = new URLSearchParams({ currentCompany: JSON.stringify([String(companyId)]), keywords: term, origin: 'FACETED_SEARCH' });
    return PEOPLE_SEARCH + q.toString();
  }
  const q = new URLSearchParams({ keywords: `${firma.trim()} ${term}`, origin: 'GLOBAL_SEARCH_HEADER' });
  return PEOPLE_SEARCH + q.toString();
}

/** Bir arastirma turunda gezilecek arama sayfalari: terim basina bir (facet ya da anahtar kelime yedegi) */
export function researchSearchUrls(firma: string, companyId?: string | null): string[] {
  return RESEARCH_KEYWORD_QUERIES.map((t) => researchSearchUrl(firma, companyId, t));
}

/** Sirket arama URL'si (sirket kimligi cozumlemenin ilk adimi) */
export function companySearchUrl(firma: string): string {
  const q = new URLSearchParams({ keywords: firma.trim(), origin: 'SWITCH_SEARCH_VERTICAL' });
  return `https://www.linkedin.com/search/results/companies/?${q.toString()}`;
}

/**
 * Sirket arama sonuclarindan dogru sirket sayfasinin slug'i. Tercih: ad firmaKey ile birebir →
 * onunla baslayan → iceren → ilk sonuc. NEDEN: "Papara" aramasi "Finfree (Acquired by Papara)",
 * "Papara Menkul Değerler" gibi sonuclar da getirir; birebir ad once.
 */
export function pickCompanySlug(links: ReadonlyArray<{ href: string; text: string }>, firma: string): string | null {
  const key = firmaKey(firma);
  if (!key) return null;
  const cands: Array<{ slug: string; name: string }> = [];
  for (const l of links) {
    const m = /\/company\/([^/?#]+)/.exec(l.href ?? '');
    if (!m) continue;
    let slug = m[1];
    try { slug = decodeURIComponent(slug); } catch { /* oldugu gibi */ }
    const name = firmaKey((l.text ?? '').split('\n')[0]);
    if (!cands.some((c) => c.slug === slug)) cands.push({ slug, name });
  }
  if (cands.length === 0) return null;
  return (
    cands.find((c) => c.name === key)?.slug ??
    cands.find((c) => c.name.startsWith(key + ' '))?.slug ??
    cands.find((c) => c.name.includes(key))?.slug ??
    cands[0].slug
  );
}

/**
 * Sirket sayfasindaki "Çalışanları gör" baglantilarindan sayisal kimlik. `network=` iceren
 * (baglantilarim filtresi) baglanti bazen ana sirket/istirak kimligi tasir → once onsuz olan.
 */
export function pickCompanyId(hrefs: readonly string[]): string | null {
  const parse = (h: string): string | null => {
    let d = h;
    try { d = decodeURIComponent(h); } catch { /* oldugu gibi */ }
    const m = /currentCompany=\[\s*"?(\d+)"?/.exec(d);
    return m ? m[1] : null;
  };
  const plain = hrefs.filter((h) => !/[?&]network=/.test(h));
  for (const h of plain) { const id = parse(h); if (id) return id; }
  for (const h of hrefs) { const id = parse(h); if (id) return id; }
  return null;
}

/** "LinkedIn Üyesi" / "LinkedIn Member" — profili gizli anonim sonuc; profil URL'si yok, aday olamaz */
export function isAnonymousMember(name: string | null | undefined): boolean {
  return /^linkedin\s+(üyesi|uyesi|member)$/iu.test((name ?? '').trim());
}

export type CardCompanyMatch = 'current' | 'headline' | 'past' | 'none';

/**
 * Kart bu kisinin SU AN aranan firmada oldugunu gosteriyor mu?
 *   'current'  — "Mevcut: <firma> şirketinde …" / "Current: … at <firma>"
 *   'headline' — basligin kendisinde firma adi ("Pazarlama Müdürü @ Papara")
 *   'past'     — yalniz "Geçmiş:/Past:" satirinda firma → eski calisan, aday DEGIL
 *   'none'     — hicbir satirda firma yok → aday DEGIL (yanlis kisiye istek = israf + spam sinyali)
 * Firma eslesmesi firmaKey uzerinden (A.Ş./Grup/buyuk-kucuk harf farki yok; "Papara'da" → papara da).
 */
export function cardCompanyMatch(lines: readonly string[], firma: string, unvan?: string | null): CardCompanyMatch {
  const tokens = firmaKey(firma).split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0) return 'none';
  const has = (s: string): boolean => {
    const k = ` ${firmaKey(s)} `;
    return tokens.every((t) => k.includes(t));
  };
  let past = false;
  for (const raw of lines) {
    const m = /^(mevcut|current|geçmiş|gecmis|past|önceki|onceki|previous)\s*:\s*(.+)$/iu.exec(raw.trim());
    if (!m) continue;
    if (!has(m[2])) continue;
    if (/^(mevcut|current)$/iu.test(m[1])) return 'current';
    past = true;
  }
  if (unvan && has(unvan)) return 'headline';
  return past ? 'past' : 'none';
}

/**
 * Tarayici gercekten hedef sayfada mi? Yol ayni + hedefin her sorgu parametresi mevcut URL'de ayni.
 * NEDEN: tunel uzerinden LinkedIn aramasi gateway'in 20 sn navigate suresini asabiliyor;
 * zaman asimi sayfanin yuklenmedigi anlamina gelmiyor — URL ile dogrulanir.
 */
export function urlMatchesTarget(current: string | null | undefined, target: string): boolean {
  if (!current) return false;
  try {
    const a = new URL(current);
    const b = new URL(target);
    if (a.hostname.replace(/^www\./, '') !== b.hostname.replace(/^www\./, '')) return false;
    if (a.pathname.replace(/\/+$/, '') !== b.pathname.replace(/\/+$/, '')) return false;
    for (const [k, v] of b.searchParams) {
      if (k === 'origin') continue;
      if (a.searchParams.get(k) !== v) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Karttaki "Mevcut: <firma> şirketinde <unvan>" / "Current: <unvan> at <firma>" satirindan gercek
 * pozisyon unvani. NEDEN: baslik serbest metindir ("Growth", "Fintech & Banking"); kademe ve hedef
 * filtresi icin pozisyon unvani daha guvenilir. Satir yoksa ''.
 */
export function currentTitleFromCard(lines: readonly string[]): string {
  for (const raw of lines) {
    const m = /^(mevcut|current)\s*:\s*(.+)$/iu.exec(raw.trim());
    if (!m) continue;
    const rest = m[2].trim();
    const tr = /^(.+?)\s+(?:şirketinde|sirketinde|'da|'de|’da|’de)\s+(.+)$/iu.exec(rest);
    if (tr) return tr[2].replace(/\s*[-–—]\s*[.…].*$/u, '').trim().slice(0, 160);
    const en = /^(.+?)\s+at\s+(.+)$/iu.exec(rest);
    if (en) return en[1].trim().slice(0, 160);
    return rest.slice(0, 160);
  }
  return '';
}

/**
 * Baslik ACIKCA baska bir firmayi mi soyluyor? ("Co-Founder at Finfree Co", "CEO @ SuperMassive",
 * "X şirketinde GM", "Y'de Direktör"). NEDEN: currentCompany facet'i kisinin firmada bir kaydi oldugunu
 * garanti eder ama baslik baska sirketteki asil rolunu anlatiyorsa yanlis kisiye istek gider.
 * Baslikta firma geciyorsa (cardCompanyMatch 'headline') baska firma sayilmaz.
 */
export function headlineNamesOtherCompany(unvan: string | null | undefined, firma: string): boolean {
  const t = (unvan ?? '').trim();
  if (!t) return false;
  if (cardCompanyMatch([], firma, t) === 'headline') return false;
  if (/(\s+at\s+\S|\s*@\s*\S|\s+şirketinde\b|\s+sirketinde\b|\S['’](?:da|de|ta|te)\s+\S)/iu.test(t)) return true;
  // "Founder - MLS Marine Ship Supply Co.": sirket eki (Co./Ltd/A.Ş./Inc/GmbH/LLC/Şti) gecen baslik baska firma
  if (/(?<![\p{L}\p{N}])(co\.|ltd\.?|şti\.?|sti\.?|a\.ş\.?|a\.s\.?|inc\.?|gmbh|llc|holding|sanayi|ticaret)(?![\p{L}\p{N}])/iu.test(t)) return true;
  // "Kurucu | VizeFirmalari.com | …", "Tazeantep.com Founder": firma disi alan adi baska girisim
  return /[\p{L}\p{N}-]+\.(com|net|org|io|co|app|tr|ai)(?![\p{L}])/iu.test(t);
}

/** Baslik kurucu / C-level mi? (facet modunda firma kaniti zorunlu — yan girisim kurucusu elenmesi icin) */
export function isFounderOrCLevel(unvan: string | null | undefined): boolean {
  const t = titleKey(unvan);
  return /(co-?founder|founder|kurucu|\bceo\b|\bcto\b|\bcmo\b|\bcoo\b|\bcdo\b|\bcgo\b|\bcpo\b|\bcro\b|\bchief\b|yönetim kurulu|yonetim kurulu|board member)/iu.test(t);
}

/**
 * Arama sonucu satiri gercek bir kisi adi gibi mi? NEDEN: "BF AYDINLATMA", "ACME LTD" gibi sirket-hesaplari
 * kisi aramasina dusuyor; iki buyuk harfli kelime ad regex'ini geciyor. Kural: en az bir kucuk harf,
 * rakam yok, sirket kelimesi yok.
 */
export function looksLikePersonName(name: string | null | undefined): boolean {
  const n = (name ?? '').trim();
  if (!n || /\d/.test(n)) return false;
  if (!/\p{Ll}/u.test(n)) return false;
  if (/(?<![\p{L}\p{N}])(ltd|şti|sti|a\.ş|a\.s|inc|gmbh|llc|holding|sanayi|ticaret|aydınlatma|aydinlatma|bilişim|bilisim|teknoloji|yazılım|yazilim|ajans|agency|group|grup)(?![\p{L}\p{N}])/iu.test(n)) return false;
  return true;
}


// ── Arama linki listesinden arastirma ────────────────────────────────────────

/**
 * Kullanicinin panele yapistirdigi metinden LinkedIn KISI ARAMA URL'lerini cikar.
 * Kabul: her satirda bir URL ya da bosluk/virgul ayrilmis. Yalniz linkedin.com kisi
 * aramasi (/search/results/people/) kabul edilir; profil linki, sirket linki, baska
 * site sessizce ATLANMAZ — sayilir (panelde "N satır anlaşılmadı" gosterilir).
 */
export function parseSearchUrls(input: string | null | undefined): { urls: string[]; gecersiz: string[] } {
  const urls: string[] = [];
  const gecersiz: string[] = [];
  const seen = new Set<string>();
  // NEDEN satir bazli: "saçma satır" iki gecersiz sayilmasin; satirda birden cok URL varsa boslukla ayrilir
  for (const satir of String(input ?? '').split(/[\n,;]+/)) {
    const trimmed = satir.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const adaylar = tokens.filter((x) => /^https?:\/\//i.test(x) || /^(?:www\.)?linkedin\.com\//i.test(x));
    if (adaylar.length === 0) { gecersiz.push(trimmed.slice(0, 120)); continue; }
    for (const t of adaylar) {
      let u: URL;
      try {
        u = new URL(t.startsWith('http') ? t : `https://${t}`);
      } catch {
        gecersiz.push(t.slice(0, 120));
        continue;
      }
      if (!/(^|\.)linkedin\.com$/i.test(u.hostname) || !/^\/search\/results\/people\/?$/i.test(u.pathname.replace(/\/+$/, '/'))) {
        gecersiz.push(t.slice(0, 120));
        continue;
      }
      u.protocol = 'https:';
      u.hostname = 'www.linkedin.com';
      u.hash = '';
      const key = u.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      urls.push(key);
    }
  }
  return { urls, gecersiz };
}

/**
 * Karttaki "Mevcut: <firma> şirketinde <unvan>" / "Current: <unvan> at <firma>" satirindan FIRMA.
 * NEDEN: kullanicinin verdigi arama linki firma facet'i icermeyebilir ("keywords=CEO"); firma
 * bilgisi yalnizca kartta gecer. Bulunamazsa '' → aday kaydedilmez (firma zorunlu alan).
 */
export function currentCompanyFromCard(lines: readonly string[], unvan?: string | null): string {
  for (const raw of lines) {
    const m = /^(mevcut|current)\s*:\s*(.+)$/iu.exec(raw.trim());
    if (!m) continue;
    const rest = m[2].trim();
    const tr = /^(.+?)\s+(?:şirketinde|sirketinde)\s+/iu.exec(rest);
    if (tr) return temizFirma(tr[1]);
    const en = /\s+at\s+(.+)$/iu.exec(rest);
    if (en) return temizFirma(en[1]);
  }
  // Baslikta "… at X" / "… @ X" varsa oradan
  const t = (unvan ?? '').trim();
  // NEDEN $ yok: "Head of Product @ Getir | Products People Love" — firma ilk ayraca kadar
  const h = /(?:\s+at\s+|\s*@\s*)([^|·—–]+)/iu.exec(t);
  if (h) return temizFirma(h[1]);
  // "CTO - Getmobil" / "CTO, Getmobil": tire/virgul sonrasi BUYUK harfle baslayan firma adi.
  // NEDEN buyuk harf sarti: "Chief Technology Officer - fintech" bir firma degil, alan tanimi.
  const tire = /[-–—,]\s*(\p{Lu}[\p{L}\p{N}&.'’-]*(?:\s+\p{Lu}[\p{L}\p{N}&.'’-]*){0,3})\s*$/u.exec(t);
  if (tire && !rolKelimesi(tire[1])) return temizFirma(tire[1]);
  return '';
}

/**
 * Bu metin firma degil ROL mu? "CFO & Co-Founder" basliginda tire/virgul sonrasi "Founder" firma
 * sanilip baglanti notuna giriyordu (30.08 denetimi). Firma adi olarak sadece rol kelimesi kabul edilmez.
 */
function rolKelimesi(s: string): boolean {
  const t = titleKey(s).trim();
  if (!t) return true;
  return /^(co-?founder|founder|kurucu|ceo|cto|cmo|coo|cfo|chief.*|genel müdür|genel mudur|direktör|direktor|director|manager|müdür|mudur|head|owner|partner|ortak|danışman|danisman|consultant|advisor|freelance|serbest|emekli|retired)$/iu.test(t);
}

function temizFirma(s: string): string {
  return s
    .replace(/[|·—–].*$/u, '')
    // "Hepsiburada - İstanbul" gibi ek konum/aciklama parcasi
    .replace(/\s+[-–—]\s+.*$/u, '')
    .replace(/\s*\((?:acquired|part of)[^)]*\)/iu, '')
    .trim()
    .slice(0, 160);
}

/** LinkedIn arama sonuc sayfasi sayisi (1'den baslar); tek turda gezilecek ust sinir */
export const MAX_SEARCH_PAGES = 10;

/**
 * Arama linkinin N. sayfasi. LinkedIn sayfalamasi `&page=N` ile yurur.
 * Sayfa 1 icin parametre eklenmez (kanonik URL degismesin).
 */
export function searchUrlWithPage(url: string, page: number): string {
  const n = Math.max(1, Math.min(MAX_SEARCH_PAGES, Math.floor(page)));
  try {
    const u = new URL(url);
    if (n <= 1) u.searchParams.delete('page');
    else u.searchParams.set('page', String(n));
    return u.toString();
  } catch {
    return url;
  }
}

// ── Panel ayarlari ───────────────────────────────────────────────────────────

/** Panelden ayarlanabilen alanlar ve guvenlik tavanlari (hesap kisitlanma riski) */
export const AYAR_TAVAN: Record<string, { min: number; max: number }> = {
  MAX_REQUESTS_PER_DAY: { min: 1, max: 30 },
  MAX_MESSAGES_PER_DAY: { min: 1, max: 30 },
  MAX_REQUESTS_PER_WEEK: { min: 1, max: 120 },
  MAX_RESEARCH_PER_DAY: { min: 1, max: 100 },
  MAX_INMAILS_PER_DAY: { min: 1, max: 30 },
  MAX_ACTIONS_PER_TICK: { min: 0, max: 6 },
  SAME_COMPANY_PER_DAY: { min: 1, max: 10 },
  ACCEPT_CHECK_PER_TICK: { min: 1, max: 10 },
  CONSECUTIVE_FAIL_PAUSE: { min: 1, max: 10 },
  WORK_HOUR_START: { min: 0, max: 23 },
  WORK_HOUR_END: { min: 1, max: 24 },
};

/**
 * Iletisim modu:
 *  - 'baglanti': once baglanti istegi (not ile), kabul edilirse mesaj (varsayilan, kredi harcamaz)
 *  - 'inmail'  : Premium InMail — baglanti beklemeden DOGRUDAN mesaj (kredi harcar)
 *  - 'karma'   : once InMail dene; kota dolduysa/pencere acilmazsa baglanti istegine dus
 */
export const ILETISIM_MODLARI = ['baglanti', 'inmail', 'karma'] as const;
export type IletisimModu = (typeof ILETISIM_MODLARI)[number];

export function normalizeMod(v: unknown): IletisimModu {
  const m = String(v ?? '').trim().toLowerCase();
  return (ILETISIM_MODLARI as readonly string[]).includes(m) ? (m as IletisimModu) : 'baglanti';
}

export type PanelAyarlari = Partial<Record<keyof typeof AYAR_TAVAN, number>> & { WORK_DAYS?: number[]; MOD?: IletisimModu };

/**
 * Panelden gelen ayarlari dogrula ve kirp. NEDEN tavan: gunde 100 baglanti istegi
 * hesabi kisitlatir; panel serbest birakilsa "daha hizli olsun" diye acilirdi.
 * Gecersiz/aralik disi degerler sessizce KIRPILIR (istek reddedilmez), WORK_DAYS
 * bos verilirse hafta ici varsayilana doner, END <= START ise varsayilan pencere.
 */
export function normalizePanelAyarlari(input: unknown): PanelAyarlari {
  const raw = (input ?? {}) as Record<string, unknown>;
  const out: PanelAyarlari = {};
  for (const [key, { min, max }] of Object.entries(AYAR_TAVAN)) {
    // NEDEN null/'' atlanir: panelde kutu temizlenince gelen bos deger 0 sayilip min'e kirpiliyordu;
    // MAX_ACTIONS_PER_TICK icin bu SESSIZCE botu durduruyordu (30.08 denetimi)
    const ham = raw[key];
    if (ham === null || ham === undefined || ham === '') continue;
    const v = Number(ham);
    if (!Number.isFinite(v)) continue;
    out[key as keyof typeof AYAR_TAVAN] = Math.max(min, Math.min(max, Math.floor(v)));
  }
  if (raw.MOD !== undefined && raw.MOD !== null && raw.MOD !== '') out.MOD = normalizeMod(raw.MOD);
  if (Array.isArray(raw.WORK_DAYS)) {
    const gunler = [...new Set(raw.WORK_DAYS.map((d) => Math.floor(Number(d))).filter((d) => Number.isFinite(d) && d >= 0 && d <= 6))].sort();
    if (gunler.length > 0) out.WORK_DAYS = gunler;
  }
  const bas = out.WORK_HOUR_START ?? DEFAULT_LIMITS.WORK_HOUR_START;
  const bit = out.WORK_HOUR_END ?? DEFAULT_LIMITS.WORK_HOUR_END;
  if (bit <= bas) { delete out.WORK_HOUR_START; delete out.WORK_HOUR_END; }
  return out;
}

/**
 * Kod sabitleri + env (yalniz asagi) + PANEL ayarlari (tavanlarla kirpilmis).
 *
 * ENV FRENI PANELI EZER: env ile daraltilmis bir deger (ozellikle acil durum icin verilen
 * LINKEDIN_MAX_ACTIONS_PER_TICK=0 oldurme anahtari) panelden GEVSETILEMEZ — panel yalniz daha
 * SIKI degeri uygulayabilir (30.08 denetimi). Calisma saatleri/gunleri bu kuralin disinda:
 * onlar guvenlik freni degil, tercih.
 */
export function applyPanelAyarlari(base: OutreachLimits, ayar: PanelAyarlari | null | undefined, env: Record<string, string | undefined> = process.env): OutreachLimits {
  if (!ayar) return base;
  const out: OutreachLimits = { ...base };
  for (const key of Object.keys(AYAR_TAVAN) as Array<keyof typeof AYAR_TAVAN>) {
    const v = ayar[key];
    if (typeof v !== 'number') continue;
    if (key === 'WORK_HOUR_START' || key === 'WORK_HOUR_END') { (out[key] as number) = v; continue; }
    const envRaw = env[`LINKEDIN_${key}`];
    const envN = envRaw === undefined || envRaw === '' ? null : Number(envRaw);
    const envVar = envN !== null && Number.isFinite(envN);
    // env bir tavan koymussa panel onu asamaz
    (out[key] as number) = envVar ? Math.min(v, Math.max(0, Math.floor(envN))) : v;
  }
  if (ayar.WORK_DAYS?.length) out.WORK_DAYS = ayar.WORK_DAYS;
  return out;
}

// ── InMail (Premium, dogrudan mesaj) ─────────────────────────────────────────

/** InMail konu satiri — kampanyaya gore; kisa ve net, tiklama tuzagi yok */
export function renderInMailKonu(p: ProspectLike): string {
  const kampanya = normalizeKampanya(p.kampanya);
  const firma = p.firma.trim();
  // NEDEN sade konu: "— ücretsiz karne" gibi basliklar reklam gibi duruyordu (31.08 kullanici geri bildirimi)
  if (kampanya === 'YATIRIMCI') return 'Kısa bir tanışma — RanksUp';
  if (kampanya === 'ISBIRLIGI') return `${firma} için bir fikir`;
  return `${firma} ChatGPT'de nasıl görünüyor?`;
}

/**
 * InMail govdesi. NEDEN ayri sablon: renderMessage "bağlantı için teşekkürler" ile basliyor —
 * InMail ILK TEMAS oldugu icin o cumle yanlis olur. Burada kimlik + neden yaziyorum + tek soru +
 * ret garantisi var (6563 md. 8/3). Kisa tutulur: InMail'de uzun metin okunmuyor.
 */
export function renderInMail(p: ProspectLike): string {
  const kampanya = normalizeKampanya(p.kampanya);
  const firma = p.firma.trim();
  const ad = `${p.ad} ${p.soyad}`.replace(/\s+/g, ' ').trim();

  if (kampanya === 'YATIRIMCI') {
    return (
      `Merhaba ${ad},\n\n` +
      `RanksUp'ın kurucusuyum. Kısaca ne yaptığımız: insanlar artık ürün ararken Google yerine ChatGPT'ye ` +
      `soruyor ve cevapta bir avuç marka geçiyor. Biz markaların o cevaplarda nerede durduğunu ölçüyor, ` +
      `görünmedikleri yerleri kapatıyoruz.\n\n` +
      `Türkiye'de bu tarafta erken davranan azınlıktayız; ürünü 20 dakikada gösterebilirim, ` +
      `sayıları ve yol haritasını da orada konuşuruz.\n\n` +
      `Görüşmek isterseniz memnun olurum; uygun değilse de anlarım.`
    );
  }
  if (kampanya === 'ISBIRLIGI') {
    return (
      `Merhaba ${ad},\n\n` +
      `Müşterileriniz muhtemelen soruyordur: "ChatGPT bizi öneriyor mu?" Biz RanksUp'ta bunu ölçüyoruz — ` +
      `hangi sorularda geçiyorlar, kim öneriliyor, nerede boşluk var.\n\n` +
      `${genitiveOrSafe(firma)} işlerinde bunu birlikte sunabiliriz: ölçüm bizde, müşteri ilişkisi sizde. ` +
      `Örnek bir marka için ücretsiz çıkarıp göstereyim, siz karar verirsiniz.\n\n` +
      `Konuşmak isterseniz sevinirim; şimdilik uygun değilse de sorun değil.`
    );
  }
  // NEDEN bu ton: ilk surum "cok hazir mesaj gibi" bulundu (31.08). Kisa, tek fikir, tek soru;
  // pazarlama kalibi ("bagimsiz arastirma yurutuyorum", "karne") yerine somut gozlem + net teklif.
  return (
    `Merhaba ${ad},\n\n` +
    `Bir şey dikkatimi çekti: insanlar "${sektorSorusu(p.sektor)}" gibi soruları artık Google yerine ` +
    `ChatGPT'ye soruyor ve cevapta sadece birkaç marka adı geçiyor. Çoğu şirketin o cevaplarda nerede ` +
    `durduğuna dair hiçbir verisi yok.\n\n` +
    `Ben RanksUp'ta tam olarak bunu ölçüyorum. ${firma} için de çıkarıp size ` +
    `gönderebilirim: hangi sorularda geçiyorsunuz, o cevaplarda kim öneriliyor, nerede boşluk var. ` +
    `Ücret yok, sonuç yalnız sizde kalır.\n\n` +
    `İlginizi çekerse kısaca konuşmak isterim; denk gelmezse de sorun değil.`
  );
}
