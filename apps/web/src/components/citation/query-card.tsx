'use client';

import Link from 'next/link';
import { Check, X, Minus, Lock, ArrowRight, ChevronDown } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { VendorLogo, type VendorName } from '@/components/vendor-logo';
import { groupLockedByPlan, type LockedEngine } from '@/lib/locked-engines';
import { excerptTruncated, isProbeAbsentText, isProbeErrorText } from '@/lib/probe-error-text';
import type { api } from '@/lib/api';

/**
 * Tek sorgu karti — kilitli/acik iki durumu da cizer.
 *
 * NEDEN AYRI DOSYA: landing checker (ai-visibility-checker.tsx) bilerek
 * dokunulmamis halde tutuluyor; teaser gorunumu yalnizca /unlock gibi
 * uye-tarafi ekranlarda kullaniliyor. Landing'i tekrar duzenlemek zorunda
 * kalmamak icin karti ve bagimliliklarini burada bagimsiz tutuyoruz.
 *
 * KILITLI DURUM: soru metni ve kategorisi gorunur, sonuc alani yer tutucu.
 * Buradaki gizleme kozmetiktir — asil kilit sunucuda: kilitli sorgu icin LLM
 * cagrisi hic yapilmaz ve `providers` bos dizi olarak gelir.
 *
 * SAYILAR: "x / y" sunucunun citedCount / totalProviders'i — payda yalniz o
 * soruda gercekten olculen asistanlar. Calismayan saglayici (uretimde Meta
 * Llama) satir olarak gelmez; hata veren saglayici notr kutu olarak cizilir.
 */

type CheckResult = Awaited<ReturnType<typeof api.publicCitationCheck>>;
export type QueryRow = CheckResult['queries'][number];

/**
 * Sunucu her saglayici satirina `measured` yazar (public-citation.service.ts
 * withMeasuredCounts): false = saglayici bu soruda hata verdi, sayilara girmez.
 * Alan yoksa (eski istemci tipi / eski cevap) satir olculmus sayilir.
 */
export type ProviderRow = QueryRow['providers'][number] & { measured?: boolean };
export const isMeasuredRow = (p: ProviderRow): boolean => p.measured !== false;

export const CATEGORY_LABELS: Record<string, { tr: string; en: string }> = {
  DISCOVERY: { tr: 'KEŞİF', en: 'DISCOVERY' },
  COMPARISON: { tr: 'KARŞILAŞTIRMA', en: 'COMPARISON' },
  BRAND: { tr: 'MARKA', en: 'BRAND' },
  PROBLEM: { tr: 'PROBLEM', en: 'PROBLEM' },
  BUYING_INTENT: { tr: 'SATIN ALMA NİYETİ', en: 'BUYING INTENT' },
};

export const PROVIDER_LOGOS: Record<string, VendorName> = {
  anthropic: 'claude-ai',
  gemini: 'gemini',
  openai: 'chatgpt',
  perplexity: 'perplexity',
  xai: 'grok',
  deepseek: 'deepseek',
  // `meta` = Muse (PR #69): engine-logo.tsx ile ayni logo
  meta: 'muse',
  // Google AI Modu / AI Bakisi: Google isareti (engine-logo.tsx ile ayni)
  google_ai_mode: 'google',
  google_ai_overview: 'google',
};

/** Asistanin kisa adi — API etiketi ("Anthropic Claude") dar kutulara sigmaz */
export const PROVIDER_SHORT: Record<string, string> = {
  anthropic: 'Claude',
  gemini: 'Gemini',
  openai: 'ChatGPT',
  perplexity: 'Perplexity',
  xai: 'Grok',
  deepseek: 'DeepSeek',
  meta: 'Meta AI',
  google_ai_mode: 'AI Modu',
  google_ai_overview: 'AI Bakışı',
};

export interface QueryCardLabels {
  show: string;
  hide: string;
  none: string;
  aiAnswer: string;
  truncated: string;
  lockedHint: string;
  /** Kilitli asistanlarin notu, {plan} yer tutuculu ("{plan} planında ölçülür") */
  lockedEngines?: string;
  /** Kilitli asistan grubunun ekran okuyucu adi */
  lockedEnginesAria?: string;
}

export interface QueryCardProps {
  q: QueryRow;
  idx: number;
  brand: string;
  lang: 'tr' | 'en';
  isOpen: boolean;
  onToggle: () => void;
  labels: QueryCardLabels;
  /**
   * Bu testin SORMADIGI, ust planlarin olctugu asistanlar (lib/locked-engines.ts; liste ve
   * plan adi sunucudan). Olculen asistanlarin yaninda kilitli durur. Bir sonuc DEGILDIR:
   * "x / y" sayisina girmez, anildi / anilmadi isareti tasimaz. Verilmezse hic cizilmez.
   */
  lockedEngines?: readonly LockedEngine[];
}

export function QueryCard({ q, idx, brand, lang, isOpen, onToggle, labels, lockedEngines }: QueryCardProps) {
  const catLabel = q.category ? CATEGORY_LABELS[q.category]?.[lang] : undefined;
  // Adi / logosu bilinmeyen saglayici kilitli de olsa cizilmez (bos kutu bir sey anlatmaz)
  const lockedGroups = labels.lockedEngines
    ? groupLockedByPlan((lockedEngines ?? []).filter((e) => PROVIDER_SHORT[e.provider] && PROVIDER_LOGOS[e.provider]))
    : [];

  if (q.locked) {
    return (
      <div className="rounded-lg border bg-card p-4 sm:p-5 relative overflow-hidden">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <span className="inline-grid place-items-center min-w-[28px] h-7 px-2 rounded border border-border font-mono text-vitrin-rail text-muted-foreground">
              {idx + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium leading-relaxed">{q.query}</p>
              {catLabel && (
                <span className="inline-block mt-1.5 font-mono text-vitrin-rail text-muted-foreground border border-border px-1.5 py-0.5 rounded">
                  {catLabel}
                </span>
              )}
            </div>
          </div>
          <Lock className="h-4 w-4 text-muted-foreground/60 shrink-0 mt-1.5" aria-hidden />
        </div>

        {/* Yer tutucu sayisi cevaptan: kilitli satirin totalProviders'i bu olcumde
            calisan asistan sayisi (sabit 7 eskiden olculmeyen Meta'yi da ciziyordu). */}
        <div className="flex items-center gap-3 flex-wrap" aria-label={labels.lockedHint}>
          {Array.from({ length: Math.max(0, Math.min(q.totalProviders, 7)) }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              <div className="w-11 h-11 rounded-md bg-muted/60 ring-1 ring-border animate-pulse motion-reduce:animate-none" />
              <div className="h-2 w-9 rounded bg-muted/60" />
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{labels.lockedHint}</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <span className="inline-grid place-items-center min-w-[28px] h-7 px-2 rounded bg-foreground font-mono text-vitrin-rail text-background">
            {idx + 1}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium leading-relaxed">{q.query}</p>
            {(catLabel || q.brandInQuery) && (
            <span className="inline-flex items-center gap-1.5 mt-1.5">
              {catLabel && (
                <span className="font-mono text-vitrin-rail text-muted-foreground border border-border px-1.5 py-0.5 rounded">
                  {catLabel}
                </span>
              )}
              {q.brandInQuery && (
                <span
                  className="font-mono text-vitrin-rail text-muted-foreground bg-muted px-1.5 py-0.5 rounded"
                  title={lang === 'tr'
                    ? 'Soruda marka adı geçiyor — burada anılmak beklenen sonuç, görünürlük skoruna katılmaz'
                    : 'The query contains the brand name — a mention here is expected and excluded from the visibility score'}
                >
                  {lang === 'tr' ? 'markalı soru' : 'branded query'}
                </span>
              )}
            </span>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          {/* Markali soruda yesil sayi gosterme: 7/7 "basari" gibi okunuyordu,
              oysa soruda adi gecen markanin anilmasi beklenen sonuc. */}
          <div className={q.brandInQuery ? 'text-metric tabular-nums text-muted-foreground' : 'text-metric tabular-nums'}>
            <span className={!q.brandInQuery && q.citedCount > 0 ? 'text-success' : 'text-muted-foreground'}>{q.citedCount}</span>
            <span className="text-muted-foreground"> / {q.totalProviders}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        {(q.providers as ProviderRow[]).map((p) => {
          const logo = PROVIDER_LOGOS[p.provider];
          const short = PROVIDER_SHORT[p.provider] || p.label;
          // Olculemeyen satir (saglayici hatasi) notr: ne "anildi" ne "anilmadi",
          // sayiya da girmez — sunucunun citedCount/totalProviders'i ile ayni kural.
          if (!isMeasuredRow(p)) {
            // Google bu aramada AI cevabi gostermediyse "yanit alinamadi" (hata) degil, "bu soruda yok"
            const yok = isProbeAbsentText(p.excerpt);
            const hint = yok
              ? (lang === 'tr' ? `${short}: bu soruda yok, skor dışı` : `${short}: not shown for this query, not scored`)
              : (lang === 'tr' ? `${short}: bu soruda yanıt alınamadı, ölçüme girmedi` : `${short}: no answer for this query, not counted`);
            return (
              <div key={p.provider} className="flex flex-col items-center gap-1" title={hint}>
                <div className="relative w-11 h-11 rounded-md grid place-items-center bg-muted/30 border border-dashed border-border opacity-60">
                  {logo && <VendorLogo name={logo} size={22} />}
                  <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full grid place-items-center ring-2 ring-background bg-muted text-muted-foreground">
                    <Minus className="h-3 w-3" strokeWidth={3} aria-hidden />
                  </div>
                </div>
                <span className="text-label text-muted-foreground/70">{short}</span>
                <span className="sr-only">{hint}</span>
              </div>
            );
          }
          const ok = p.cited || p.brandMentioned;
          return (
            <div key={p.provider} className="flex flex-col items-center gap-1">
              <div className={`relative w-11 h-11 rounded-md grid place-items-center ${ok ? 'bg-success/10 ring-1 ring-success/50' : 'bg-muted/60 ring-1 ring-border'}`}>
                {logo && <VendorLogo name={logo} size={22} />}
                <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full grid place-items-center ring-2 ring-background ${ok ? 'bg-success text-background' : 'bg-muted text-muted-foreground'}`}>
                  {ok ? <Check className="h-3 w-3" strokeWidth={3} /> : <X className="h-3 w-3" strokeWidth={3} />}
                </div>
              </div>
              <span className="text-label text-muted-foreground">{short}</span>
            </div>
          );
        })}
        {/* Bu testin sormadigi asistanlar: kesikli cerceve + soluk logo + kilit. Anildi /
            anilmadi isareti YOK (olculmedi); not hangi planda olculdugunu soyler. */}
        {lockedGroups.map((g) => (
          <div
            key={g.planName}
            role="group"
            aria-label={labels.lockedEnginesAria}
            // flex-wrap + min-w-0: dar telefonda (360px ve alti) grup karttan tasmasin; kutular
            // ve not grubun icinde alt satira iner (bagimsiz inceleme 15.11.2026)
            className="flex min-w-0 flex-wrap items-center gap-3 border-l border-border pl-3"
          >
            {g.providers.map((provider) => (
              <div key={provider} className="flex flex-col items-center gap-1">
                <div className="relative grid h-11 w-11 place-items-center rounded-md border border-dashed border-border">
                  <span className="opacity-40 grayscale" aria-hidden>
                    <VendorLogo name={PROVIDER_LOGOS[provider]} size={22} alt="" />
                  </span>
                  <div className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-muted text-muted-foreground ring-2 ring-background">
                    <Lock className="h-3 w-3" strokeWidth={2.5} aria-hidden />
                  </div>
                </div>
                <span className="text-label text-muted-foreground/70">{PROVIDER_SHORT[provider]}</span>
              </div>
            ))}
            <p className="max-w-[7rem] text-xs leading-snug text-muted-foreground">
              {(labels.lockedEngines ?? '').replace('{plan}', g.planName)}
            </p>
          </div>
        ))}
      </div>

      <ResponsesToggle providers={q.providers} brand={brand} isOpen={isOpen} onToggle={onToggle} labels={labels} />
    </div>
  );
}

export interface UnlockCtaProps {
  lockedCount: number;
  /** Ucretsiz olculen soru sayisi — metin bunu {open} ile kullanir. */
  unlockedCount?: number;
  domain: string;
  onNavigate?: () => void;
  labels: { title: string; body: string; cta: string; note: string };
}

/**
 * Kilitli sorularin hemen ustunde duran acma karti.
 *
 * Giris sonrasi /unlock'a doner ve kalan sorular uye kademesinde olculur.
 * signin sayfasi callbackUrl'i yalnizca uygulama-ici goreli yol kabul eder
 * (acik yonlendirme engeli), o yuzden tam URL degil goreli yol veriliyor.
 */
export function UnlockCta({ lockedCount, unlockedCount, domain, onNavigate, labels }: UnlockCtaProps) {
  if (lockedCount <= 0) return null;
  // Sayilar metne SABIT yazilmaz: PUBLIC_CITATION_FREE_QUERIES degisince
  // metin sessizce yalan soylerdi. Gercek sonuctan turetiliyor.
  const body = labels.body
    .replace('{open}', String(unlockedCount ?? 0))
    .replace('{locked}', String(lockedCount));
  return (
    <div className="rounded-lg border bg-card p-5 text-center">
      <div className="inline-grid place-items-center w-10 h-10 rounded-md border border-border text-muted-foreground mb-3">
        <Lock className="h-5 w-5" />
      </div>
      <h5 className="text-panel-3 mb-1.5">{labels.title.replace('{n}', String(lockedCount))}</h5>
      <p className="text-xs text-muted-foreground mb-4 leading-relaxed max-w-md mx-auto">{body}</p>
      <Link
        href={`/signin?callbackUrl=${encodeURIComponent(`/unlock?domain=${encodeURIComponent(domain)}`)}`}
        onClick={onNavigate}
        className={buttonVariants()}
      >
        {labels.cta}
        <ArrowRight className="h-4 w-4" />
      </Link>
      <p className="text-xs text-muted-foreground/80 mt-2.5">{labels.note}</p>
    </div>
  );
}

function ResponsesToggle({
  providers,
  brand,
  isOpen,
  onToggle,
  labels,
}: {
  providers: QueryRow['providers'];
  brand: string;
  isOpen: boolean;
  onToggle: () => void;
  labels: QueryCardLabels;
}) {
  // "HATA:" ile isaretli / measured=false satirlar olculemeyen probe'lardir — gosterilmez.
  const withResponse = (providers as ProviderRow[]).filter((p) => isMeasuredRow(p) && p.excerpt && !isProbeErrorText(p.excerpt));
  if (withResponse.length === 0) return null;

  const cited = withResponse.filter((p) => p.cited || p.brandMentioned);
  const others = withResponse.filter((p) => !p.cited && !p.brandMentioned);

  return (
    <div className="mt-4">
      <button
        onClick={onToggle}
        className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
        type="button"
      >
        {isOpen ? labels.hide : labels.show}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {isOpen && (
        <div className="mt-3 space-y-3">
          {cited.length === 0 && <p className="text-xs text-muted-foreground">{labels.none}</p>}
          {[...cited, ...others].map((p) => {
            const ok = p.cited || p.brandMentioned;
            return (
              <div
                key={p.provider}
                className={`rounded-md border p-3 text-xs leading-relaxed ${ok ? 'border-success/25 bg-success/5' : 'border-border bg-muted/40'}`}
              >
                <div className="flex items-center gap-1.5 mb-1.5 font-medium">
                  {PROVIDER_LOGOS[p.provider] && <VendorLogo name={PROVIDER_LOGOS[p.provider]} size={14} />}
                  <span>{PROVIDER_SHORT[p.provider] || p.label}</span>
                  <span className="text-muted-foreground font-normal">· {labels.aiAnswer}</span>
                </div>
                <p className="text-muted-foreground">
                  {highlightBrand(p.excerpt || '', p.brandMatch ?? brand)}
                  {excerptTruncated(p) && <span className="text-muted-foreground/60">{labels.truncated}</span>}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Marka adini cevap metninde vurgular. */
function highlightBrand(text: string, brand: string) {
  if (!brand || brand.length < 3) return text;
  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === brand.toLowerCase() ? (
      <strong key={i} className="text-foreground font-medium">
        {part}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export type { CheckResult };
