/**
 * Robot kontrolu jetonu (Cloudflare Turnstile) — React'siz cekirdek; kancasi use-turnstile.ts.
 *
 * NEDEN yeniden deneme (29.12.2026): ilk surum ILK hatada vazgecip istegi jetonsuz gonderiyordu;
 * ana sayfa testinde gercek ziyaretciler 403 aldi. Cloudflare 110600, 110620, 200500, 300xxx ve
 * 600xxx hatalarini "yeniden dene" diye listeler; yolu error-callback icinde reset()
 * (developers.cloudflare.com/turnstile/troubleshooting/client-side-errors ve .../error-codes).
 *
 * SIRA: sessiz deneme (ziyaretci bir sey gormez, bir hata affedilir) → olmazsa kutu GORUNUR acilir;
 * ziyaretci durumu gorur, istenirse isaretler. O da olmazsa neden sunucuya gider (JETON_HATA_ONEKI)
 * ve loga yazilir. Reddetme karari sunucudadir.
 */

export interface TurnstileApi {
  render: (el: HTMLElement, o: Record<string, unknown>) => string | null | undefined;
  reset: (id: string) => void;
  remove: (id: string) => void;
}

export type JetonSonucu = { jeton: string } | { hata: string };

export interface JetonAyari {
  sitekey: string;
  /** Cloudflare panelinde formlari ayirt eden ad */
  islem: string;
  dil: 'tr' | 'en';
}

/** Jeton alinamayinca sunucuya jeton yerine giden neden (api common/turnstile.ts ayni oneki tanir) */
export const JETON_HATA_ONEKI = 'hata:';

/** Kutu acilmadan bekleme; cevap gelmezse kutu gorunur acilir */
export const SESSIZ_SINIR_MS = 12_000;
/** Kutu gorunur ama ziyaretciden henuz bir sey istenmiyor */
export const GORUNUR_SINIR_MS = 30_000;
/** Ziyaretciden kutuyu isaretlemesi istendi */
export const ETKILESIM_SINIR_MS = 120_000;
export const TEKRAR_BEKLEME_MS = 1_500;

const SESSIZ_HATA_HAKKI = 1;
const GORUNUR_HATA_HAKKI = 2;

/** Yeniden denemekle gecmez: anahtar, alan adi, cihaz saati (listede "Retry: No") */
const KALICI = new Set(['110100', '110110', '110200', '200100', '400020', '400021', '400070', 'desteklenmiyor']);
const ETKILESIM_BITTI = 'etkilesim-suresi';

/** Tek kutu: jeton, kalici hata, hata hakkinin bitmesi ya da sure ile sonuclanir */
function dene(
  api: TurnstileApi, kutu: HTMLElement, ayar: JetonAyari, gorunur: boolean, kapatici: (kapat: () => void) => void,
): Promise<JetonSonucu> {
  return new Promise((coz) => {
    let id: string | null | undefined;
    let bitti = false;
    let hatalar = 0;
    let sure: ReturnType<typeof setTimeout> | undefined;
    let tekrar: ReturnType<typeof setTimeout> | undefined;
    const kaldir = () => { try { if (id) api.remove(id); } catch { /* zaten kalkmis */ } };
    const bitir = (s: JetonSonucu) => {
      if (bitti) return;
      bitti = true;
      clearTimeout(sure);
      clearTimeout(tekrar);
      delete kutu.dataset.acik;
      kaldir();
      coz(s);
    };
    const sureKur = (ms: number, neden: string) => {
      clearTimeout(sure);
      sure = setTimeout(() => bitir({ hata: neden }), ms);
    };
    const beklemeyeBasla = () => sureKur(gorunur ? GORUNUR_SINIR_MS : SESSIZ_SINIR_MS, 'sure');

    kapatici(() => bitir({ hata: 'iptal' }));
    if (gorunur) kutu.dataset.acik = '';
    beklemeyeBasla();
    try {
      id = api.render(kutu, {
        sitekey: ayar.sitekey,
        action: ayar.islem,
        language: ayar.dil,
        theme: 'dark',
        // Esnek kutu en az 300 px ister; dar telefonda tasmasin
        size: kutu.clientWidth < 300 ? 'compact' : 'flexible',
        appearance: gorunur ? 'always' : 'interaction-only',
        retry: 'never',
        callback: (jeton: string) => bitir({ jeton }),
        'error-callback': (kod: unknown) => {
          if (bitti) return true;
          const hata = String(kod ?? '') || 'bilinmiyor';
          hatalar += 1;
          if (KALICI.has(hata) || hatalar > (gorunur ? GORUNUR_HATA_HAKKI : SESSIZ_HATA_HAKKI)) {
            bitir({ hata });
            return true;
          }
          clearTimeout(tekrar);
          tekrar = setTimeout(() => {
            beklemeyeBasla();
            try { if (id) api.reset(id); } catch { bitir({ hata }); }
          }, TEKRAR_BEKLEME_MS);
          return true;
        },
        'timeout-callback': () => bitir({ hata: ETKILESIM_BITTI }),
        'unsupported-callback': () => bitir({ hata: 'desteklenmiyor' }),
        'before-interactive-callback': () => {
          kutu.dataset.acik = '';
          sureKur(ETKILESIM_SINIR_MS, ETKILESIM_BITTI);
        },
      });
      if (!id) bitir({ hata: 'kutu' });
      // Hata render icinde, id donmeden geldiyse kutu geride kalmasin
      else if (bitti) kaldir();
    } catch {
      bitir({ hata: 'kutu' });
    }
  });
}

/** Jeton ister. `birak` istegi iptal eder (yeni istek ya da sayfadan ayrilma). */
export function jetonIste(api: TurnstileApi, kutu: HTMLElement, ayar: JetonAyari): { sonuc: Promise<JetonSonucu>; birak: () => void } {
  let birakildi = false;
  let kapat: () => void = () => undefined;
  const kapatici = (k: () => void) => { kapat = k; };
  const calistir = async (): Promise<JetonSonucu> => {
    const s = await dene(api, kutu, ayar, false, kapatici);
    // Kutu zaten acilmis ve ziyaretci isaretlememisse ikinci kez acilmaz
    if ('jeton' in s || birakildi || KALICI.has(s.hata) || s.hata === ETKILESIM_BITTI) return s;
    return dene(api, kutu, ayar, true, kapatici);
  };
  return { sonuc: calistir(), birak: () => { birakildi = true; kapat(); } };
}
