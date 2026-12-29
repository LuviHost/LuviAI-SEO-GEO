'use client';

import { useCallback, useEffect, useRef } from 'react';
import { JETON_HATA_ONEKI, jetonIste, type TurnstileApi } from './turnstile-jeton';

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
 * Hata olunca ne denendigi ve sureler: turnstile-jeton.ts.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const BETIK = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const BETIK_SINIR_MS = 10_000;

const pencere = () => window as unknown as { turnstile?: TurnstileApi };

let betikSozu: Promise<TurnstileApi | null> | null = null;

function betikEkle(): Promise<TurnstileApi | null> {
  return new Promise((coz) => {
    const s = document.createElement('script');
    const bitir = () => {
      clearTimeout(sure);
      const t = pencere().turnstile ?? null;
      if (!t) s.remove();
      coz(t);
    };
    const sure = setTimeout(bitir, BETIK_SINIR_MS);
    s.src = BETIK;
    s.async = true;
    s.onload = bitir;
    s.onerror = bitir;
    document.head.appendChild(s);
  });
}

function betigiYukle(): Promise<TurnstileApi | null> {
  const hazir = pencere().turnstile;
  if (hazir) return Promise.resolve(hazir);
  betikSozu ??= (async () => {
    // Bir anlik ag kopmasi ziyaretciyi reddettirmesin
    const t = (await betikEkle()) ?? (await betikEkle());
    // Inmediyse (ag, reklam engelleyici) sonraki istekte yeniden yuklenebilsin
    if (!t) betikSozu = null;
    return t;
  })();
  return betikSozu;
}

/** @param islem Cloudflare panelinde formlari ayirt eden ad (harf, rakam, tire; en fazla 32) */
export function useTurnstile(islem: string, dil: 'tr' | 'en' = 'tr') {
  const kutuRef = useRef<HTMLDivElement | null>(null);
  const birakRef = useRef<(() => void) | null>(null);

  useEffect(() => () => birakRef.current?.(), []);

  const isit = useCallback(() => { if (SITE_KEY) void betigiYukle(); }, []);

  /**
   * Taze jeton. Alinamazsa `hata:<neden>` doner ve jeton yerine sunucuya gider: karari sunucu verir,
   * nedeni loga yazar. Site anahtari yoksa undefined.
   */
  const jetonAl = useCallback(async (): Promise<string | undefined> => {
    if (!SITE_KEY) return undefined;
    const api = await betigiYukle();
    if (!api) return `${JETON_HATA_ONEKI}betik`;
    const kutu = kutuRef.current;
    if (!kutu) return `${JETON_HATA_ONEKI}kutu`;
    birakRef.current?.();
    const { sonuc, birak } = jetonIste(api, kutu, { sitekey: SITE_KEY, islem, dil });
    birakRef.current = birak;
    const s = await sonuc;
    return 'jeton' in s ? s.jeton : `${JETON_HATA_ONEKI}${s.hata}`;
  }, [islem, dil]);

  return { kutuRef, jetonAl, isit };
}

/** Dogrulama kutusunun yeri: kapaliyken yer kaplamaz */
export const TURNSTILE_KUTU_SINIFI = 'w-full max-w-[34rem] data-[acik]:mt-3';
