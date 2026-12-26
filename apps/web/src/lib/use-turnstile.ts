'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * Robot kontrolu (Cloudflare Turnstile) — herkese acik tarama formlarinin ORTAK parcasi.
 *
 * Cogu ziyaretci hicbir sey gormez (appearance: interaction-only). Cloudflare supheli bulursa
 * `kutuRef` verilen yerde "insan oldugunuzu dogrulayin" kutusu acilir; bu yuzden kutu formun
 * hemen altinda, GORUNEN bir yerde durmali (modal katmanin arkasinda kalirsa tiklanamaz).
 *
 * `size: 'invisible'` KULLANMA: o deger widget'in panel ayaridir; normal anahtarda betik hata
 * verir ve dogrulama kutusu gizli kalir (26.12.2026, Cloudflare test anahtarlariyla goruldu).
 *
 * Betik sayfa acilisinda degil, `isit()` (alana odaklaninca) ya da ilk `jetonAl()` ile iner.
 * Site anahtari yoksa hepsi bos calisir. Jeton tek kullanimliktir: her istekten once yeniden alinir.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const BETIK = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const BETIK_SINIR_MS = 10_000;
/** Kutu acilmadan (arka planda) en fazla bekleme; kutu acilinca ziyaretciye sure taninir */
const SESSIZ_SINIR_MS = 20_000;
const ETKILESIM_SINIR_MS = 120_000;

interface TurnstileApi {
  render: (el: HTMLElement, o: Record<string, unknown>) => string | null | undefined;
  remove: (id: string) => void;
}
const pencere = () => window as unknown as { turnstile?: TurnstileApi };

let betikSozu: Promise<TurnstileApi | null> | null = null;

function betigiYukle(): Promise<TurnstileApi | null> {
  const hazir = pencere().turnstile;
  if (hazir) return Promise.resolve(hazir);
  betikSozu ??= new Promise<TurnstileApi | null>((coz) => {
    const s = document.createElement('script');
    const bitir = () => {
      clearTimeout(sure);
      const t = pencere().turnstile ?? null;
      // Inmediyse (ag, reklam engelleyici) sonraki denemede yeniden yuklenebilsin
      if (!t) { betikSozu = null; s.remove(); }
      coz(t);
    };
    const sure = setTimeout(bitir, BETIK_SINIR_MS);
    s.src = BETIK;
    s.async = true;
    s.onload = bitir;
    s.onerror = bitir;
    document.head.appendChild(s);
  });
  return betikSozu;
}

/** @param islem Cloudflare panelinde formlari ayirt eden ad (harf, rakam, tire; en fazla 32) */
export function useTurnstile(islem: string, dil: 'tr' | 'en' = 'tr') {
  const kutuRef = useRef<HTMLDivElement | null>(null);
  const kaldirRef = useRef<(() => void) | null>(null);

  useEffect(() => () => kaldirRef.current?.(), []);

  const isit = useCallback(() => { if (SITE_KEY) void betigiYukle(); }, []);

  /** Taze jeton; alinamazsa undefined (karari sunucu verir) */
  const jetonAl = useCallback(async (): Promise<string | undefined> => {
    if (!SITE_KEY) return undefined;
    const api = await betigiYukle();
    const kutu = kutuRef.current;
    if (!api || !kutu) return undefined;
    kaldirRef.current?.();
    return new Promise((coz) => {
      let id: string | null | undefined;
      let bitti = false;
      const bitir = (jeton?: string) => {
        if (bitti) return;
        bitti = true;
        clearTimeout(sure);
        delete kutu.dataset.acik;
        try { if (id) api.remove(id); } catch { /* zaten kalkmis */ }
        kaldirRef.current = null;
        coz(jeton);
      };
      let sure = setTimeout(() => bitir(), SESSIZ_SINIR_MS);
      kaldirRef.current = () => bitir();
      try {
        id = api.render(kutu, {
          sitekey: SITE_KEY,
          action: islem,
          language: dil,
          theme: 'dark',
          // Esnek kutu en az 300 px ister; dar telefonda tasmasin
          size: kutu.clientWidth < 300 ? 'compact' : 'flexible',
          appearance: 'interaction-only',
          retry: 'never',
          callback: (t: string) => bitir(t),
          'error-callback': () => { bitir(); return true; },
          'timeout-callback': () => bitir(),
          'unsupported-callback': () => bitir(),
          'before-interactive-callback': () => {
            kutu.dataset.acik = '';
            clearTimeout(sure);
            sure = setTimeout(() => bitir(), ETKILESIM_SINIR_MS);
          },
        });
        if (!id) bitir();
      } catch {
        bitir();
      }
    });
  }, [islem, dil]);

  return { kutuRef, jetonAl, isit };
}

/** Dogrulama kutusunun yeri: kapaliyken yer kaplamaz */
export const TURNSTILE_KUTU_SINIFI = 'w-full max-w-[34rem] data-[acik]:mt-3';
