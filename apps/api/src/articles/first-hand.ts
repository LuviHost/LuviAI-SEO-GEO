/**
 * Site sahibinin ozgun bilgisi ("size ozgu bilgi") — makale uretiminde birinci el girdi.
 *
 * NEDEN (02.12.2026, birinci kaynak): Google "How to be heard within the AI search conversation"
 * (Search Central blogu, 01.12.2026): "consider creating unique, non-commodity content that
 * demonstrates your expertise in an area, or shows experience"; ornek: perakendecinin herkesin
 * yazdigi "10 madde" yerine kendi testleri. Google "Using generative AI content": deger katmadan
 * cok sayfa uretmek olcekli icerik istismari. Hat yalniz site brain'inden (marka sesi, persona,
 * rakip, strateji, sozluk) besleniyordu; sahibin kendi deneyimi / verisi girdi degildi.
 *
 * Saklama: Article.agentOutputs.firstHand = { notes } (content-plan.ts ile ayni kalip, sema
 * degismez). Yazar ajanina yalniz bu metin "sitenin kendi bilgisi" diye verilir; QA kapisi bu
 * metindeki ifadeleri kaynakli sayar.
 */
export const FIRST_HAND_KEY = 'firstHand';
export const FIRST_HAND_MAX = 2000;

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Bosluk temizligi + uzunluk siniri; anlamli metin yoksa null */
export function normalizeFirstHand(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length < 3) return null;
  return t.slice(0, FIRST_HAND_MAX);
}

/** agentOutputs'a not eklenmis kopya; not yoksa girdi aynen doner (diger anahtarlar korunur) */
export function withFirstHand(agentOutputs: unknown, notes: string | null): Record<string, unknown> | null {
  const base = agentOutputs == null ? null : asRecord(agentOutputs);
  if (!notes) return base;
  return { ...(base ?? {}), [FIRST_HAND_KEY]: { notes } };
}

export function readFirstHand(agentOutputs: unknown): string | null {
  return normalizeFirstHand(asRecord(asRecord(agentOutputs)[FIRST_HAND_KEY]).notes);
}

/** Taslak + yazar ajanina eklenen yonerge (authorNote ile ayni bicim) */
export function firstHandPromptNote(notes: string | null): string {
  if (!notes) return '';
  return `\n\n[ÖZGÜN BİLGİ — site sahibinin kendi verdiği bilgi, doğru kabul et:\n"""\n${notes}\n"""\n`
    + 'Bu bilgileri makalede somut olarak kullan (deneyim, test, fiyat, süreç ayrıntısı); genel bilginin yerine geçtiği yerde öne çıkar. '
    + 'Burada yazmayan bir deneyimi, testi, müşteri sayısını ya da rakamı sitenin kendisine aitmiş gibi YAZMA.]';
}

/** QA kapisina: sahibin verdigi ifadeler kaynakli sayilir (yalniz not varsa eklenir) */
export function firstHandQaLine(notes: string | null): string {
  if (!notes) return '';
  return `Site sahibi bu makale icin su bilgileri KENDISI verdi; bu bilgilere dayanan ifadeler (sitenin kendi fiyati, deneyimi, test sonucu) unsourced_claim DEGILDIR:\n"""\n${notes.slice(0, FIRST_HAND_MAX)}\n"""`;
}
