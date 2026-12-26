'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2, AlertCircle, ArrowUpRight, Globe } from 'lucide-react';
import type { api } from '@/lib/api';
import { trackCta } from '@/lib/landing-track';
import { useT } from '@/lib/i18n';
import { TURNSTILE_KUTU_SINIFI, useTurnstile } from '@/lib/use-turnstile';
import { CHECKER_COPY } from './checker-copy';
import { DOMAIN_EVENT } from './answer-sheet';

/**
 * Landing hero'sundaki AI gorunurluk testi — YALNIZ form + istek mantigi.
 *
 * Yukleme/sonuc katmani (sorgu kartlari, rakipler, e-posta takibi, Remotion oynatici)
 * checker-overlay.tsx'te; next/dynamic ile ancak test baslayinca indirilir. Eskiden
 * 900 satirlik tek dosya ilk yuklemede komple geliyordu. Input'a odaklaninca parca
 * onceden isitilir ki sonuc ani beklemesin.
 */

const loadOverlay = () => import('./checker-overlay');
const CheckerOverlay = dynamic(loadOverlay, { ssr: false });

type CheckResult = Awaited<ReturnType<typeof api.publicCitationCheck>>;
type Phase = 'idle' | 'loading' | 'result' | 'error';

export function AiVisibilityChecker({ mode = 'hero', hintId = 'checker-hint', initialDomain }: {
  /** Olcum etiketi (landing-track): landing hero'su, /rehber icindeki test ya da SEO analizi sonucu */
  mode?: 'hero' | 'rehber' | 'seo-analizi';
  /** Formu tarif eden metnin id'si (aria-describedby) */
  hintId?: string;
  /** Alan adi kutusunu doldurur (SEO analizi sonucundan gelen ziyaretci ayni siteyi yeniden yazmasin) */
  initialDomain?: string;
} = {}) {
  const { locale } = useT();
  const c = CHECKER_COPY[locale];
  const [domain, setDomain] = useState(initialDomain ?? '');
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Sonucu acmak icin yazilan e-posta (takip formu bununla dolar) */
  const [kapiEposta, setKapiEposta] = useState('');
  /** Robot kontrolu suruyor: sonuc katmani henuz acilmadi, dugme doner */
  const [dogrulaniyor, setDogrulaniyor] = useState(false);
  const { kutuRef, jetonAl, isit } = useTurnstile('gorunurluk-testi', locale);
  const mesgul = phase === 'loading' || dogrulaniyor;

  const handleStart = async () => {
    if (mesgul) return;
    const cleaned = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    if (!cleaned || !cleaned.includes('.')) {
      setError(c.domainHint);
      setPhase('error');
      return;
    }
    setError(null);
    setPhase('idle');
    // Katman (modal) acilmadan ONCE: dogrulama kutusu gerekirse formun altinda gorunur ve
    // tiklanabilir; katmanin arkasinda kalirsa ziyaretci onu goremez.
    setDogrulaniyor(true);
    const token = await jetonAl();
    setDogrulaniyor(false);
    setPhase('loading');
    // NEDEN olcum: sitenin ANA CTA'si bu (01.09.2026 tespiti)
    trackCta('checker_submit', { mode });
    // api.ts (tum uygulama istemcisi, ~1900 satir) ilk yuklemeye girmesin diye istekte yuklenir
    const { api: client, ApiError } = await import('@/lib/api');
    try {
      const res = await client.publicCitationCheck(cleaned, token);
      setResult(res);
      setPhase('result');
      trackCta('checker_result', { mode, sorular: res?.queries?.length ?? 0 });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : (err as Error)?.message || 'Hata';
      setError(msg);
      setPhase('error');
    }
  };

  const handleReset = () => {
    setPhase('idle');
    setResult(null);
    setError(null);
    setKapiEposta('');
  };

  return (
    <>
      <div className="relative">
        <form
          onSubmit={(e) => { e.preventDefault(); handleStart(); }}
          // Koyu vitrin (ana sayfa ve /rehber — ikisi de ayni sahnede): tek ince cerceve
          // icinde girdi + bitisik duz turuncu dugme
          className="flex h-14 items-stretch overflow-hidden rounded-md border border-white/25 bg-card transition-colors duration-200 focus-within:border-brand-vivid"
        >
          <label className="flex min-w-0 flex-1 items-center gap-3 px-4">
            <Globe className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="sr-only">{c.domainHint}</span>
            <input
              type="text"
              inputMode="url"
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value);
                // Hero'daki ornek cevap karti alan adini canli gostersin
                window.dispatchEvent(new CustomEvent(DOMAIN_EVENT, { detail: e.target.value }));
              }}
              onFocus={() => { void loadOverlay(); void import('@/lib/api'); isit(); }}
              placeholder={c.placeholder}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={hintId}
              disabled={mesgul}
              // Odak halkasi formun cercevesinde (focus-within); girdinin kendi halkasi kapali
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/60 focus-visible:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={mesgul}
            className="v-btn h-auto min-w-[7.5rem] rounded-none px-6 text-base"
          >
            {mesgul ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            ) : (
              <>
                {c.btnStart}
                <ArrowUpRight className="h-4 w-4" aria-hidden />
              </>
            )}
          </button>
        </form>
        <div ref={kutuRef} className={TURNSTILE_KUTU_SINIFI} />

        {phase === 'error' && error && (
          <div role="alert" className="mt-3 flex items-start gap-2 p-3 rounded-lg border border-danger/30 bg-danger/10 text-danger text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>{error}</div>
          </div>
        )}
      </div>

      {(phase === 'loading' || phase === 'result') && (
        <CheckerOverlay
          phase={phase}
          result={result}
          locale={locale}
          c={c}
          onReset={handleReset}
          email={kapiEposta}
          onUnlocked={(full, adres) => {
            setResult(full);
            setKapiEposta(adres);
            trackCta('checker_result_open', { mode, sorular: full?.queries?.length ?? 0 });
          }}
        />
      )}
    </>
  );
}
