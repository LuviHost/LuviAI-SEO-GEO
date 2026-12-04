'use client';

import { useState } from 'react';
import { BrandWordmark } from '@/components/brand-logo';
import type { RaporMarkasi } from '@/lib/musteri-raporu';

/**
 * Raporun basligindaki marka: beyaz etiketli raporda ajansin logosu ve adi, digerlerinde RanksUp
 * yazi logosu. Logo yuklenemezse kirik gorsel basilmaz, yalniz ad kalir (site-favicon ile ayni
 * yaklasim). Referrer gonderilmez: rapor baglantisi (token) logo sunucusuna sizmaz.
 */
export function RaporMarkaLogosu({ marka, size = 20 }: { marka?: RaporMarkasi | null; size?: number }) {
  const [logoYok, setLogoYok] = useState(false);
  if (!marka) return <BrandWordmark size={size} reversed accent="hsl(var(--brand-vivid))" />;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {marka.logoUrl && !logoYok && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={marka.logoUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="w-auto max-w-[10rem] object-contain"
          style={{ height: size + 4 }}
          onError={() => setLogoYok(true)}
          decoding="async"
        />
      )}
      <span className="truncate font-semibold text-foreground" style={{ fontSize: size * 0.8 }}>{marka.ad}</span>
    </span>
  );
}

/** Kapaktaki kucuk kare: ajansin rengi varsa o, yoksa marka rengi */
export function RaporMarkaIsareti({ marka }: { marka?: RaporMarkasi | null }) {
  return marka?.renk
    ? <span className="h-1.5 w-1.5 shrink-0" style={{ backgroundColor: marka.renk }} aria-hidden />
    : <span className="h-1.5 w-1.5 shrink-0 bg-brand" aria-hidden />;
}
