'use client';

import NumberFlow, { type Format } from '@number-flow/react';
import { bicimDili, panelMetni } from '@/lib/ceviri/durum';

/**
 * Sayi animasyonu — @number-flow/react sarmalayicisi.
 * Eski elle yazilmis CountUp kopyalarinin (4 adet, ikisi DOM selector'a yaziyordu)
 * yerine TEK bilesen. prefers-reduced-motion'i NumberFlow kendisi tanir.
 * Yerellestirme: panelin dili (Intl); on ek ve son ek kutuphanede cizildigi icin burada cevrilir.
 */
export function NumberTicker({
  value,
  format,
  prefix,
  suffix,
  className,
}: {
  value: number;
  /** Intl.NumberFormat secenekleri — orn. { maximumFractionDigits: 1 } */
  format?: Format;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const dil = bicimDili();
  return (
    <NumberFlow
      value={value}
      format={format}
      prefix={prefix === '%' && dil !== 'tr-TR' ? undefined : prefix && panelMetni(prefix)}
      suffix={prefix === '%' && dil !== 'tr-TR' ? `%${suffix ? panelMetni(suffix) : ''}` : suffix && panelMetni(suffix)}
      locales={dil}
      className={className}
    />
  );
}
