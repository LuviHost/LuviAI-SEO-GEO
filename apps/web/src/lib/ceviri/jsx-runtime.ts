/**
 * tsconfig `jsxImportSource` bunu gosterir: butun JSX buradan gecer. Cevirici yokken (Turkce
 * panel, vitrin, sunucu) React'in kendi fonksiyonuna dogrudan gider; varsa ekrana yazilacak
 * metin once cevrilir. Neden burada: metinler ~200 dosyada ve sunucu yanitlarinda; her birini
 * ayri ayri sarmak yerine hepsinin gectigi tek nokta.
 */
import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime';
import { etkinCevirici } from './durum';
import { prosCevir } from './proslar';

export { Fragment };
export type { JSX } from 'react/jsx-runtime';

export const jsx: typeof reactJsx = (type, props, key) => {
  const c = etkinCevirici();
  return reactJsx(type, c ? prosCevir(c, type, props, false) : props, key);
};

export const jsxs: typeof reactJsxs = (type, props, key) => {
  const c = etkinCevirici();
  return reactJsxs(type, c ? prosCevir(c, type, props, true) : props, key);
};
