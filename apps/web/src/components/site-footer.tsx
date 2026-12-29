'use client';

import Link from 'next/link';
import { Mail, ShieldCheck } from 'lucide-react';
import { BrandWordmark } from '@/components/brand-logo';
import { useT } from '@/lib/i18n';
import { openCookiePreferences } from '@/lib/consent';

// RanksUp'in kendi profilleri (LuviHost'unkiler degil) — layout.tsx sameAs ile ayni
const INSTAGRAM_HANDLE = 'ranksupai';
const LINKEDIN_HANDLE = 'ranksup';
const SUPPORT_EMAIL = 'destek@luvihost.com';

/**
 * Marketing footer — Apple-grade minimal.
 * 12-col grid, italic accent on tagline, refined social icons, generous padding.
 */
export function SiteFooter() {
  const { t, locale } = useT();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border/60 bg-muted mt-auto">
      <div className="container-apple py-16 lg:py-20">
        <div className="grid md:grid-cols-12 gap-10 lg:gap-16">
          {/* Brand column — wider, more breathing room */}
          <div className="md:col-span-5">
            <Link href="/" className="inline-flex items-center">
              {/* Koyu temada "Ranks" beyaz (panel/kenar cubugu ile ayni yontem); sabit koyu renk siyah zeminde okunmuyordu */}
              <span className="dark:hidden"><BrandWordmark size={22} /></span>
              <span className="hidden dark:inline"><BrandWordmark size={22} reversed /></span>
            </Link>
            <p className="mt-5 max-w-[360px] text-[13px] leading-relaxed text-muted-foreground">
              GEO, SEO, ASO ve Apple Search Ads tek panelden.
              Türkiye için yapıldı.
            </p>
            <p className="mt-6 text-[11px] text-muted-foreground">
              Senin yerine pazarlama yapan{' '}
              <span className="font-display italic text-[1.15em] text-muted-foreground normal-case">AI</span>
            </p>
            <div className="flex items-center gap-2 mt-7">
              <a
                href={`https://www.instagram.com/${INSTAGRAM_HANDLE}/`}
                target="_blank" rel="noopener"
                aria-label="Instagram"
                className="h-9 w-9 rounded-full border border-border/60 hover:border-foreground/40 hover:bg-background transition-all duration-300 ease-apple inline-flex items-center justify-center"
              >
                <img src="/brands/instagram.svg" alt="Instagram" width="15" height="15" className="opacity-70" />
              </a>
              <a
                href={`https://www.linkedin.com/company/${LINKEDIN_HANDLE}`}
                target="_blank" rel="noopener"
                aria-label="LinkedIn"
                className="h-9 w-9 rounded-full border border-border/60 hover:border-foreground/40 hover:bg-background transition-all duration-300 ease-apple inline-flex items-center justify-center"
              >
                <img src="/brands/linkedin.svg" alt="LinkedIn" width="15" height="15" className="opacity-70" />
              </a>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                aria-label="Destek e-posta"
                className="h-9 w-9 rounded-full border border-border/60 hover:border-foreground/40 hover:bg-background transition-all duration-300 ease-apple inline-flex items-center justify-center text-muted-foreground"
              >
                <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
              </a>
            </div>
          </div>

          {/* Link columns */}
          <div className="md:col-span-7 grid grid-cols-3 gap-8">
            <div>
              <h4 className="text-eyebrow text-muted-foreground mb-5">Ürün</h4>
              <ul className="space-y-3 text-[13px]">
                <li><Link href="/pricing" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('nav.pricing')}</Link></li>
                <li><Link href="/use-cases" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('nav.use_cases')}</Link></li>
                <li><Link href="/compare" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('nav.compare')}</Link></li>
                <li><Link href="/faq" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('nav.faq')}</Link></li>
                <li><Link href="/rehber" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('nav.guides')}</Link></li>
                <li><Link href="/help" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">Yardım</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="text-eyebrow text-muted-foreground mb-5">Şirket</h4>
              <ul className="space-y-3 text-[13px]">
                <li><Link href="/about" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">Hakkımızda</Link></li>
                <li><Link href="/bot" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">RanksUpBot</Link></li>
                <li><Link href="/iletisim" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">İletişim</Link></li>
                <li><a href="https://luvihost.com" target="_blank" rel="noopener" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">LuviHost ↗</a></li>
              </ul>
            </div>

            <div>
              <h4 className="text-eyebrow text-muted-foreground mb-5">Yasal</h4>
              <ul className="space-y-3 text-[13px]">
                <li><Link href="/privacy" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">Gizlilik</Link></li>
                <li><Link href="/terms" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">Şartlar</Link></li>
                <li><Link href="/kvkk" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">KVKK</Link></li>
                <li><Link href="/on-bilgilendirme-formu" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('land.footer.preinfo')}</Link></li>
                <li><Link href="/mesafeli-satis-sozlesmesi" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('land.footer.distance_sales')}</Link></li>
                <li><Link href="/iptal-iade" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('land.footer.refund')}</Link></li>
                <li><Link href="/islem-rehberi" className="text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple">{t('land.footer.guide')}</Link></li>
                {/* Riza geri alinabilir olmali ve tercih paneline erisim saglanmali (KVKK cerez
                    rehberi 7.3; kaynak listesi lib/consent.ts): yalniz gizlilik sayfasindaki dugme
                    yetmiyordu, cerez bandi artik her pazarlama sayfasinin altindan yeniden acilir
                    (CONSENT_REOPEN_EVENT). Bant EN arayuzde Ingilizce acildigi icin etiket de dile gore. */}
                <li>
                  <button
                    type="button"
                    onClick={() => openCookiePreferences()}
                    className="text-left text-muted-foreground hover:text-foreground transition-colors duration-300 ease-apple"
                  >
                    {locale === 'en' ? 'Cookie preferences' : 'Çerez tercihleri'}
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-border/60">
        <div className="container-apple py-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-[12px] text-muted-foreground">
          <div>
            © {year} RanksUp. Tüm hakları saklıdır.
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3 w-3" /> KVKK uyumlu
            </span>
            <span className="text-muted-foreground">·</span>
            <span>TR sunucu</span>
            <span className="text-muted-foreground">·</span>
            <span>Havale / EFT ile ödeme</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
