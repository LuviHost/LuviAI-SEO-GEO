import { load } from 'cheerio';
import { normalizeText } from '../common/text-normalize.js';

/**
 * Sayfanin basligi, meta etiketleri ve gorunen metin parcalari — TEK geciste, DOM KURMADAN.
 *
 * NEDEN cheerio'ya butun sayfa verilmiyor: ucretsiz test anonimdir, okunacak sayfayi isteyen secer; kotu
 * niyetli sayfayi DOM'a cevirmek API'yi uzun sure mesgul edebilir (27.12.2026). Burada her karakter en cok
 * birkac kez okunur. cheerio yalniz DUZ parcalara dokunur: tek <meta> etiketi ve etiketsiz metindeki
 * HTML kodlari (&#x27;).
 */
export interface PageParts {
  title: string;
  /** `name` ya da `property` degeri bu olan ilk DOLU meta'nin icerigi; yoksa bos */
  meta: (name: string) => string;
  /** Etiketler arasindaki gorunen metin. Ayri ogelerdeki metin birlesmez ("Kahve" + "Dünyası" iki kutudaysa iki parca) */
  texts: string[];
}

/** Metni sayfada gorunmeyen ogeler. Kapanisi yoksa sayfanin kalani da gorunmez sayilir (tarayici da oyle okur) */
const HIDDEN = new Set(['title', 'script', 'style', 'noscript', 'template', 'svg', 'iframe', 'textarea']);
const MAX_TAG = 5_000;
const MAX_METAS = 200;
const MAX_TITLE = 1_000;
/** Okunan gorunen metin tavani; tipik ana sayfa 5-50 bin karakter */
const MAX_TEXT = 300_000;

const clean = (s: string | undefined): string => normalizeText(s ?? '').replace(/\s+/g, ' ').trim();

/** Etiketin bittigi yer. Tirnak icindeki ">" bitis degildir; tirnak kapanmiyorsa ilk ">" */
function tagEnd(html: string, from: number): number {
  let quote = '';
  const limit = Math.min(html.length, from + MAX_TAG);
  for (let i = from; i < limit; i++) {
    const c = html[i];
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return i;
  }
  return html.indexOf('>', from);
}

export function pageParts(html: string): PageParts {
  let title = '';
  let size = 0;
  const metas: string[] = [];
  const raw: string[] = [];
  let i = 0;
  while (i < html.length && size < MAX_TEXT) {
    const lt = html.indexOf('<', i);
    const text = html.slice(i, lt === -1 ? html.length : lt);
    if (text) { raw.push(text); size += text.length; }
    if (lt === -1) break;
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end === -1) break;
      i = end + 3;
      continue;
    }
    // "3 < 5": etiket degil
    if (!/[a-z/!?]/i.test(html.charAt(lt + 1))) { i = lt + 1; continue; }
    const end = tagEnd(html, lt + 1);
    if (end === -1) break;
    i = end + 1;
    const name = /^[a-z][a-z0-9:-]*/i.exec(html.slice(lt + 1, lt + 40))?.[0].toLowerCase() ?? '';
    if (name === 'meta' && metas.length < MAX_METAS && i - lt <= MAX_TAG) metas.push(html.slice(lt, i));
    if (!HIDDEN.has(name)) continue;
    const close = new RegExp(`</${name}(?![a-z0-9])`, 'gi');
    close.lastIndex = i;
    const at = close.exec(html)?.index ?? html.length;
    if (name === 'title') title ||= clean(load(html.slice(i, Math.min(at, i + MAX_TITLE))).text());
    i = at;
  }
  return {
    title,
    meta: (wanted) => {
      for (const tag of metas) {
        if (!tag.toLowerCase().includes(wanted)) continue;
        const el = load(tag)('meta');
        if (![el.attr('property'), el.attr('name')].some((v) => v?.trim().toLowerCase() === wanted)) continue;
        const value = clean(el.attr('content'));
        if (value) return value;
      }
      return '';
    },
    // Parca icindeki satir sonu bosluktur; parcalar satir sonuyla birlestirilip kodlar bir kerede cozulur
    texts: load(raw.map((t) => t.replace(/\s+/g, ' ')).join('\n')).text().split('\n').map(clean).filter(Boolean),
  };
}
