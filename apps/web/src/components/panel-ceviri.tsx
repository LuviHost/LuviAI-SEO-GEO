'use client';

import { Fragment, Suspense, use, useEffect, useLayoutEffect, useState } from 'react';
import { toast } from 'sonner';
import { getLocale, useT, type Locale } from '@/lib/i18n';
import { ceviriciKur, type Cevirici } from '@/lib/ceviri/cekirdek';
import { ceviriciSec, etkinCevirici, panelMetni } from '@/lib/ceviri/durum';

/**
 * Panel dili (kenar cubugundaki TR / EN). Ingilizce secilince sozluk ayri dosya olarak iner,
 * cevirici acilir (lib/ceviri) ve panel bastan cizilir (key). Turkcede hicbir sey yuklenmez.
 * Sozluk inemezse panel Turkce kalir.
 */

let kurulu: Promise<Cevirici> | null = null;
const sozlukYukle = () => (kurulu ??= import('@/lib/ceviri/en').then((m) => ceviriciKur(m.default)).catch((e) => { kurulu = null; throw e; }));

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const cevir = (v: unknown) => (typeof v === 'string' ? panelMetni(v) : v);
let sarili = false;
/** Bildirim ve tarayici onay penceresi JSX'ten gecmez; cagri anindaki dile gore cevrilir (Turkcede metin aynen kalir) */
function jsxDisiniSar() {
  if (sarili) return;
  sarili = true;
  for (const tur of ['success', 'error', 'info', 'warning', 'message', 'loading'] as const) {
    const asil = toast[tur] as (m: any, o?: any) => any;
    (toast as any)[tur] = (m: any, o?: any) =>
      asil(cevir(m), o && { ...o, description: cevir(o.description), ...(o.action?.label ? { action: { ...o.action, label: cevir(o.action.label) } } : {}) });
  }
  for (const ad of ['confirm', 'alert'] as const) {
    const asil = window[ad].bind(window) as (m?: string) => any;
    (window as any)[ad] = (m?: string) => asil(m === undefined ? m : panelMetni(String(m)));
  }
}

/** Ilk cizimden once: secili dil Ingilizceyse sozluk beklenir (panel once Turkce cizilip bastan kurulmasin) */
let hazir: Cevirici | null = null;
let ilk: Promise<void> | null = null;
let ilkBitti = false;
function ilkDiliBekle(): Promise<void> | null {
  if (typeof window === 'undefined' || ilkBitti) return null;
  if (getLocale() !== 'en') { ilkBitti = true; return null; }
  return (ilk ??= sozlukYukle().then((c) => { hazir = c; ceviriciSec(c); }, () => {}).then(() => { ilkBitti = true; }));
}

/**
 * Neden Suspense: sunucu HTML'i Turkce iskelettir ve sozluk inene kadar ekranda o durur; panel
 * sozluk gelince TEK kez kurulur. Once Turkce kurup sonra bastan cizmek veri isteklerini ikiye
 * katliyor ve yonlendirme sayfalarinda Next yonlendiricisini dusuruyordu ("Rendered more hooks").
 */
export function PanelCeviri({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Cizim>{children}</Cizim>
    </Suspense>
  );
}

function Cizim({ children }: { children: React.ReactNode }) {
  const bekle = ilkDiliBekle();
  if (bekle) use(bekle);
  const { locale } = useT();
  const [cizilen, setCizilen] = useState<Locale>(() => (etkinCevirici() ? 'en' : 'tr'));

  useIsoLayout(() => {
    let iptal = false;
    const sec = (c: Cevirici | null) => {
      if (iptal) return;
      ceviriciSec(c);
      document.documentElement.lang = c ? 'en' : 'tr';
      setCizilen(c ? 'en' : 'tr');
    };
    // `locale` ilk baglanmada sunucu degeridir (tr); secili dil dogrudan okunur
    if (getLocale() === 'en') {
      jsxDisiniSar();
      if (hazir) sec(hazir);
      else sozlukYukle().then((c) => { hazir = c; sec(c); }, () => sec(null));
    } else sec(null);
    return () => { iptal = true; };
  }, [locale]);

  // Panelden cikinca (vitrin, odeme) cevirici kapanir: o sayfalarin kendi Ingilizcesi var
  useEffect(() => () => { ceviriciSec(null); ilk = null; ilkBitti = false; }, []);

  // Sekme basligi sunucudan Turkce gelir ve Next onu gec (akisla) ya da her geciste yeniden yazar
  useEffect(() => {
    if (cizilen !== 'en') return;
    let asil = '';
    const yaz = () => { const t = panelMetni(document.title); if (t !== document.title) { asil = document.title; document.title = t; } };
    yaz();
    const g = new MutationObserver(yaz);
    g.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => { g.disconnect(); if (asil) document.title = asil; };
  }, [cizilen]);

  return <Fragment key={cizilen}>{children}</Fragment>;
}
