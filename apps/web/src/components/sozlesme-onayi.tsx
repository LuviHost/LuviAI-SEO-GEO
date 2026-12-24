'use client';

import Link from 'next/link';

/**
 * Odeme oncesi sozlesme onayi (24.12.2026). Mesafeli Sozlesmeler Yonetmeligi: alici on bilgilendirmeyi
 * okuyup onaylamadan sozlesme kurulmaz; elektronik ortamda aninda ifa edilen hizmette cayma hakki
 * yoktur (md. 15/1-g) ve bu, odemeden once aliciya acikca bildirilir. Kutu varsayilan bos; API de
 * onaysiz odemeyi reddeder (paytr.service SOZLESME_ONAYI_GEREKLI) ve onay anini faturaya yazar.
 * Fiyat sayfasi ve plan penceresi ayni bileseni kullanir.
 */
export function SozlesmeOnayi({
  checked,
  onChange,
  locale = 'tr',
  className = '',
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  locale?: 'tr' | 'en';
  className?: string;
}) {
  const link = 'text-brand-vivid underline underline-offset-2';
  return (
    <label className={`flex items-start gap-2.5 text-sm leading-relaxed text-muted-foreground ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[hsl(var(--brand-vivid))]"
      />
      {locale === 'en' ? (
        <span>
          I have read and accept the <Link href="/on-bilgilendirme-formu" target="_blank" className={link}>pre-contract information form</Link> and
          the <Link href="/mesafeli-satis-sozlesmesi" target="_blank" className={link}>distance sales contract</Link> (in Turkish). I agree that the
          service starts as soon as payment is confirmed and that, for this reason, there is no right of withdrawal;
          the <Link href="/iptal-iade" target="_blank" className={link}>cancellation and refund terms</Link> apply.
        </span>
      ) : (
        <span>
          <Link href="/on-bilgilendirme-formu" target="_blank" className={link}>Ön Bilgilendirme Formu</Link>’nu ve{' '}
          <Link href="/mesafeli-satis-sozlesmesi" target="_blank" className={link}>Mesafeli Satış Sözleşmesi</Link>’ni okudum,
          onaylıyorum. Hizmetin ödeme onaylanınca hemen başlamasını kabul ediyorum ve bu nedenle cayma hakkımın
          bulunmadığını biliyorum; <Link href="/iptal-iade" target="_blank" className={link}>iptal ve iade koşulları</Link> geçerlidir.
        </span>
      )}
    </label>
  );
}
