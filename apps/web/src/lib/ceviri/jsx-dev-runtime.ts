/** jsx-runtime.ts'in gelistirme karsiligi (next dev) */
import { Fragment, jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime';
import { etkinCevirici } from './durum';
import { prosCevir } from './proslar';

export { Fragment };
export type { JSX } from 'react/jsx-runtime';

export const jsxDEV = (type: any, props: any, key: any, isStatic: boolean, source: any, self: any) => {
  const c = etkinCevirici();
  return (reactJsxDEV as any)(type, c ? prosCevir(c, type, props, isStatic) : props, key, isStatic, source, self);
};
