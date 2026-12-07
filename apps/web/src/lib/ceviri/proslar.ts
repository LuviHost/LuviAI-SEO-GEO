import type { Cevirici } from './cekirdek';

/** Kullanicinin okudugu HTML nitelikleri */
const NITELIKLER = ['title', 'placeholder', 'aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription', 'alt', 'label'] as const;
const BILESEN_NITELIKLERI = ['aria-label', 'aria-description', 'aria-valuetext', 'placeholder', 'title'] as const;
/** Icerigi metin degil kod / ham veri olan etiketler */
const ATLA = new Set<unknown>(['script', 'style', 'code', 'pre', 'textarea']);

/**
 * Bir JSX ogesinin metnini cevirir; degisiklik yoksa AYNI props nesnesini dondurur.
 * Bilesene verilen metin (`<Kart baslik="...">`) burada degil, o bilesen onu bir HTML
 * etiketine yazarken cevrilir. `translate="no"` olan ogeye dokunulmaz.
 */
export function prosCevir(c: Cevirici, type: unknown, props: any, sabitDizi: boolean): any {
  if (!props || ATLA.has(type) || props.translate === 'no') return props;
  let yeni: any = null;
  const yaz = (k: string, v: unknown) => { (yeni ??= { ...props })[k] = v; };

  const ch = props.children;
  if (typeof ch === 'string') {
    const t = c.metin(ch);
    if (t !== null) {
      yaz('children', t);
      // <option>finans</option>: value yazilmamissa tarayici METNI gonderir; sunucuya Turkce deger gitmeli
      if (type === 'option' && props.value === undefined) yaz('value', ch);
    }
  } else if (Array.isArray(ch) && sabitDizi) {
    const t = c.cocuklar(ch);
    if (t) yaz('children', t);
  } else if (Array.isArray(ch) && ch.some((x) => typeof x === 'string')) {
    yaz('children', ch.map((x: unknown) => (typeof x === 'string' ? c.metin(x) ?? x : x)));
  }

  // Bilesende yalniz erisilebilirlik adi ve ipucu: kutuphane bileseni (Radix, motion) bunu kendi JSX'iyle yazar, buradan gecmez
  for (const k of typeof type === 'string' ? NITELIKLER : BILESEN_NITELIKLERI) {
    const v = props[k];
    if (typeof v !== 'string') continue;
    const t = c.metin(v);
    if (t !== null) yaz(k, t);
  }
  if (typeof type !== 'string' && typeof props.name === 'string' && props.dataKey !== undefined) {
    // Grafik serisi (recharts): ad, kutuphanenin kendi JSX'iyle cizilir, buradan gecmez
    const t = c.metin(props.name);
    if (t !== null) yaz('name', t);
  }
  return yeni ?? props;
}
