import type { NextConfig } from 'next';

const config: NextConfig = {
  /** "X-Powered-By: Next.js" kullanilan catiyi disariya ilan etmesin. */
  poweredByHeader: false,
  /**
   * NEDEN env'den: canli sunucu `.next/standalone/apps/web/server.js` uzerinden calisiyor ve
   * `pnpm build` tam o klasoru silip yeniden yaziyordu — build suren 2-3 dakika boyunca site
   * 500 ve ChunkLoadError veriyordu (01.09.2026'da gercek kullanicida goruldu). Deploy artik
   * NEXT_DIST_DIR=.next-yeni ile ayri dizine build alip bitince yer degistiriyor; calisan
   * surum build boyunca bozulmuyor.
   */
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  output: 'standalone',
  /**
   * apps/video (Remotion) kaynak TSX olarak tuketilir — AiScan kompozisyonu landing'de
   * @remotion/player ile oynatilir. Ayrica build adimi gerekmez; Next derler.
   */
  transpilePackages: ['@luviai/video'],
  /**
   * YEREL ONIZLEME (yalniz `next dev`): PREVIEW_PROD_API=1 iken /api/* istekleri
   * sunucu tarafinda canli API'ye vekillenir — tarayici ayni kokene konustugu
   * icin CORS gerekmez. /api/auth (NextAuth) yerel dosya rotasi oldugu icin
   * vekillenmez. Kimlik: NEXT_PUBLIC_PREVIEW_API_KEY (salt-okunur anahtar,
   * lib/api.ts). Uretim build'inde hic devreye girmez.
   */
  async rewrites() {
    if (process.env.NODE_ENV === 'production' || !process.env.PREVIEW_PROD_API) return [];
    const target = process.env.PREVIEW_API_ORIGIN || 'https://ranksup.ai';
    return { beforeFiles: [], afterFiles: [{ source: '/api/:path*', destination: `${target}/api/:path*` }], fallback: [] };
  },
  /**
   * www → kok alan adi, kalici (308). NEDEN: www.ranksup.ai 200 donuyordu; canonical kok alan adini
   * gosterse de Google /help/ai-visibility, /help/auto-pilot, /help/api-keys, /help/billing ve
   * /signin icin www kopyasini asil secti (Search Console URL denetimi, 11.11.2026). Yalniz
   * Host = www.ranksup.ai: api.ranksup.ai ve ai.luvihost.com etkilenmez. nginx Host'u oldugu gibi
   * iletir (proxy_set_header Host $host); www/api/* nginx'te API'ye gider, buraya gelmez.
   */
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.ranksup.ai' }],
        destination: 'https://ranksup.ai/:path*',
        permanent: true,
      },
      // Ucretsiz Google Isletme karnesi 13.11.2026'da kaldirildi (sahip karari). Dizine girmis
      // adres ve dis baglantilar 404 vermesin diye ana sayfaya kalici yonlenir.
      { source: '/google-isletme-karnesi', destination: '/', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          /**
           * Guvenlik basliklari (17.11.2026 dis SEO denetiminde eksik cikti). Siteyi baska
           * alan adinin cercevelemesi kapali; karne sayfasinin srcDoc iframe'i ve PayTR'nin
           * kendi iframe'i etkilenmez. CSP bilerek script kisitlamiyor: GTM, Clarity ve
           * Next'in satir ici betikleri icin nonce altyapisi yok; yanlis bir script-src
           * odemeyi ve olcumu sessizce kirar. HSTS Cloudflare'den geliyor, burada tekrarlanmaz.
           */
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), usb=(), browsing-topics=()' },
        ],
      },
      /**
       * PayTR donus sayfalari (PAYTR_OK_URL / PAYTR_FAIL_URL, api paytr.service) odeme
       * penceresindeki PayTR iframe'inin ICINDE acilir. 3D Secure sonrasi PayTR yonlendirmeyi
       * kendi alt cercevesinde yaparsa ust zincirde paytr.com olur ve 'self' sayfayi engellerdi
       * (musteri "baglanti reddedildi" gorurdu; plan webhook'la yine acilir). Yalniz bu iki
       * sayfada PayTR ust cerceve olabilir. Next: ayni anahtari ayarlayan sonraki kural
       * oncekini ezer.
       */
      {
        source: '/billing/:result(success|failure)',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://www.paytr.com https://*.paytr.com; base-uri 'self'; object-src 'none'" },
        ],
      },
      /**
       * X-Frame-Options yalniz eski tarayicilar icin (frame-ancestors'in eski esi) ve kaynak
       * listesi alamaz; PayTR donus sayfalarinda HIC gonderilmez, yoksa CSP'deki PayTR izniyle
       * celisirdi. Diger her yolda SAMEORIGIN.
       */
      {
        source: '/:path((?!billing/(?:success|failure)$).*)',
        headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }],
      },
      /**
       * Ajan kesif belgeleri (public/.well-known). Uzantisiz dosyaya Next
       * application/octet-stream verirdi; spesifikasyonlarin istedigi turler:
       *  - RFC 9728 §3.2 korunan kaynak metadatasi: application/json
       *    (https://www.rfc-editor.org/rfc/rfc9728.html#section-3.2). api.ranksup.ai'de
       *    kok yollar bu uygulamaya geliyor; MCP kaynagi /api/mcp oldugu icin belge
       *    /.well-known/oauth-protected-resource/api/mcp yolunda durur.
       *  - AI Catalog: application/ai-catalog+json (SHOULD) — github.com/Agent-Card/ai-catalog
       *    specification/ai-catalog.md "Media Type"
       * Herkese acik, salt-okuma metadata: tarayici tabanli istemciler icin CORS acik.
       */
      /**
       * E-postalarin hareketli ust gorselleri (public/email/v1/isaret-*.gif; api email-layout
       * ustGorsel). Next public/ dosyalarini `max-age=0` ile sunar: her e-posta acilisinda
       * ~300 KB dosya kaynaga yeniden sorulurdu. Dosya adi surumlu (v1; degisirse v2), bu
       * yuzden uzun sureli ve degismez onbellek guvenli.
       */
      {
        source: '/email/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/.well-known/oauth-protected-resource/:path*',
        headers: [
          { key: 'Content-Type', value: 'application/json' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ],
      },
      {
        source: '/.well-known/ai-catalog.json',
        headers: [
          { key: 'Content-Type', value: 'application/ai-catalog+json' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ],
      },
    ];
  },
};
export default config;
