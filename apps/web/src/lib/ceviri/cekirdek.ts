/**
 * Panel cevirisinin cekirdegi — saf, React'siz, testli (cekirdek.spec.mts).
 *
 * Panel Turkce yazilir. Ingilizce secilince metin ekrana giderken (jsx-runtime.ts) burada
 * cevrilir; anahtar Turkce metnin kendisidir. Boylece sunucudan gelen metinler de ayni
 * yoldan gecer ve Turkce panelin kodu degismez. Sozlukte olmayan metin Turkce kalir.
 *
 * Sablon: "{0} sayfa takılı" — {n} koddaki degisken ya da JSX ogesi (baglanti, kalin yazi).
 * Cevirideki siralari serbesttir: Turkce "{0} için {1} bul" → "Find {1} for {0}".
 * Tekil/cogul: "{0} {0|page|pages}" — yakalanan sayi 1 ise ilki.
 */

/** JSX'te metin olmayan cocuklarin (oge, null) yer tutucusu: ozel kullanim alani */
const OGE_ILK = 0xe000;
const OGE_SON = 0xf8ff;
const OGE = /[-]/;
const OGE_TUM = /([-])/;
const HARF = /\p{L}/u;

type Desen = { re: RegExp; gevsek: RegExp | null; sabitler: string[]; ceviri: string; agirlik: number; dar: boolean };

export type Cevirici = {
  /** Cevrilmis metin; karsiligi yoksa null */
  metin: (s: string) => string | null;
  /** JSX cocuklari; degisiklik yoksa null */
  cocuklar: (c: readonly unknown[]) => unknown[] | null;
};

const kacir = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const duz = (s: string) => s.replace(/[ \t\r\n]+/g, ' ').trim();
const kelimeler = (s: string) => s.toLocaleLowerCase('tr').match(/\p{L}{2,}/gu) ?? [];

/** Sayi, isaret, para birimi ya da JSX ogesi */
const SAYI_YA_DA_OGE = /^[\d.,:%+\-−–—~≈<>≤≥/\s$₺€()\ue000-\uf8ff]*$/;
/** Bundan az harfli sablon ("{0} gün") serbest metne uymasin: degisken sayi, oge ya da sozlukte olan bir metin olmali */
const KISA = 7;
/** Degiskene bitisik kisa sablon ("Listede{0}") icin ayni kural: "Listede olmayan siteler…" cumlesine uymasin */
const BITISIK = 16;

const AYLAR: Record<string, string> = {
  Ocak: 'January', Şubat: 'February', Mart: 'March', Nisan: 'April', Mayıs: 'May', Haziran: 'June',
  Temmuz: 'July', Ağustos: 'August', Eylül: 'September', Ekim: 'October', Kasım: 'November', Aralık: 'December',
  Oca: 'Jan', Şub: 'Feb', Mar: 'Mar', Nis: 'Apr', May: 'May', Haz: 'Jun', Tem: 'Jul', Ağu: 'Aug', Eyl: 'Sep', Eki: 'Oct', Kas: 'Nov', Ara: 'Dec',
};
/** Sunucunun ve saf yardimcilarin yazdigi Turkce tarih: "6 Aralık 2026 14:30", "1–5 Ara", "6 Aralık'tan" */
const TARIH = new RegExp(`^((?:\\d{1,2}[–-])?\\d{1,2}) (${Object.keys(AYLAR).join('|')})( \\d{4})?(?:['’]\\p{L}+)?((?:,? | saat )\\d{2}[:.]\\d{2})?$`, 'u');

/**
 * Kodda birlestirilmis metnin ayraclari, disaridan ice: once "A · B", sonra cumle, ";", "—", ":", en son ",".
 * Sira onemli: "bulunan: e-posta, telefon — para, sağlık sitelerinde…" once virgulden bolunurse sozlukteki
 * virgullu cumleler dagilir.
 */
const AYRACLAR = [/(\s[·•|]\s|\n|^(?:→ )?\[|\]\s)/, /((?<=[.!?…])\s+(?=[\p{Lu}\d"“‘(]))/u, /(;\s)/, /(\s[—–→]\s)/, /(:\s)/, /(,\s)/];
const CUMLE = 1;

/** "5g", "12dk" — sablon olamayacak kadar kisa */
const BIRIM: Record<string, string> = { g: 'd', sa: 'h', dk: 'm', sn: 's' };

export function ceviriciKur(sozluk: Record<string, string>): Cevirici {
  const tam = new Map<string, string>();
  const dizin = new Map<string, Desen[]>();
  const gecen = new Map<string, number>();
  const sablonlar: Array<[string, string]> = [];

  // Cumleye eklenen parca ("; en büyük kazanç…", ", site haritası dizini") bolununce basindaki isaret ayracta kalir
  const BAS = /^[;,:—–·]\s+/;
  const ekler = Object.entries(sozluk).filter(([tr, en]) => en && BAS.test(tr) && !sozluk[tr.replace(BAS, '')]).map(([tr, en]) => [tr.replace(BAS, ''), en.replace(BAS, '')] as const);
  for (const [tr, en] of [...Object.entries(sozluk), ...ekler]) {
    if (!en) continue;
    if (/\{\d+\}/.test(tr)) {
      sablonlar.push([tr, en]);
      for (const w of new Set(kelimeler(tr.replace(/\{\d+\}/g, ' ')))) gecen.set(w, (gecen.get(w) ?? 0) + 1);
    } else tam.set(tr, en);
  }
  const dizinsiz: Desen[] = [];
  for (const [tr, en] of sablonlar) {
    const sabit = tr.replace(/\{\d+\}/g, ' ');
    const agirlik = (sabit.match(/\p{L}/gu) ?? []).length;
    // Harfsiz / tek harfli sablon ("{0} x {1}") her metne uyar; alinmaz
    if (agirlik < 2) continue;
    const parcalar = tr.split(/(\{\d+\})/);
    const kaynak = parcalar.map((p) => (/^\{\d+\}$/.test(p) ? '([\\s\\S]*?)' : kacir(p).replace(/ +/g, '\\s*'))).join('');
    // Yan yana iki degisken ve ardindan sabit metin ("{0} {1} planına dahildir"): ikisi de dolu,
    // ikincisi son kelime sayilir. Uymazsa (degiskenlerden biri bos) gevsek kalip denenir.
    const cift = (i: number) => parcalar[i] === ' ' && i > 1 && /\p{L}/u.test(parcalar[i + 2] ?? '');
    const siki = parcalar.map((p, i) => {
      if (/^\{\d+\}$/.test(p)) return cift(i + 1) ? '([\\s\\S]+)' : cift(i - 1) ? '([\\s\\S]+?)' : '([\\s\\S]*?)';
      return cift(i) ? '\\s+' : kacir(p).replace(/ +/g, '\\s*');
    }).join('');
    const desen: Desen = {
      re: new RegExp(`^${siki}$`, 'u'),
      gevsek: siki === kaynak ? null : new RegExp(`^${kaynak}$`, 'u'),
      sabitler: parcalar.filter((p) => !/^\{\d+\}$/.test(p)).map((p) => p.trim()).filter(Boolean),
      ceviri: en,
      agirlik,
      dar: agirlik < KISA || (agirlik < BITISIK && /\p{L}\{\d+\}|\{\d+\}\p{L}/u.test(tr)),
    };
    // En seyrek kelimeye gore dizinle: aranan metinde o kelime yoksa desen hic denenmez.
    // Degiskene bitisik kelime ("sayfa{0}") metinde baska kelimeyle kaynasabilir; dizine girmez.
    const ws = kelimeler(tr.replace(/[\p{L}]*\{\d+\}[\p{L}]*/gu, ' '));
    if (ws.length === 0) { dizinsiz.push(desen); continue; }
    const anahtar = ws.reduce((a, b) => ((gecen.get(b) ?? 0) < (gecen.get(a) ?? 0) ? b : a));
    const l = dizin.get(anahtar);
    if (l) l.push(desen); else dizin.set(anahtar, [desen]);
  }

  /** Sabit parcalar metinde sirayla var mi — regex'ten once ucuz eleme */
  const sirayla = (s: string, sabitler: string[]) => {
    let i = 0;
    for (const p of sabitler) { const j = s.indexOf(p, i); if (j < 0) return false; i = j + p.length; }
    return true;
  };

  const onbellek = new Map<string, string | null>();

  function doldur(ceviri: string, yakalanan: string[], derinlik: number): string {
    return ceviri.replace(/\{(\d+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, n, tekil, cogul) => {
      const ham = yakalanan[Number(n)] ?? '';
      if (tekil !== undefined) return /^\s*1\s*$/.test(ham) ? tekil : cogul;
      return ara(ham, derinlik + 1) ?? ham;
    });
  }

  function ara(s: string, derinlik: number): string | null {
    const govde = duz(s);
    if (!govde || !HARF.test(govde.replace(/[-]/g, '')) || derinlik > 9 || govde.length > 4000) return null;
    let sonuc = onbellek.get(govde);
    if (sonuc === undefined) {
      sonuc = bul(govde, derinlik);
      if (onbellek.size > 20_000) onbellek.clear();
      onbellek.set(govde, sonuc);
    }
    if (sonuc === null) return null;
    // Cevredeki bosluk korunur: JSX'te "{n} sayfa" → [n, " sayfa"]
    return (/^\s*/.exec(s)![0]) + sonuc + (/\s*$/.exec(s)![0]);
  }

  function bul(s: string, derinlik: number): string | null {
    const t = tam.get(s);
    if (t !== undefined) return t;
    const g = TARIH.exec(s);
    if (g) return `${g[1]} ${AYLAR[g[2]!]}${g[3] ?? ''}${(g[4] ?? '').replace(' saat ', ' ').replace('.', ':')}`;
    const b = /^(\d+)(g|sa|dk|sn)$/.exec(s);
    if (b) return `${b[1]}${BIRIM[b[2]!]}`;
    const aday: Desen[] = [...dizinsiz];
    for (const w of new Set(kelimeler(s))) { const l = dizin.get(w); if (l) aday.push(...l); }
    const boy = (d: Desen) => d.sabitler.reduce((n, p) => n + p.length, 0);
    aday.sort((a, b) => b.agirlik - a.agirlik || boy(b) - boy(a));
    const uygun = aday.filter((d) => sirayla(s, d.sabitler));
    for (const kalip of ['re', 'gevsek'] as const) {
      for (const d of uygun) {
        const m = d[kalip]?.exec(s);
        if (!m) continue;
        const y = m.slice(1);
        if (d.dar && !y.every((x) => SAYI_YA_DA_OGE.test(x) || ara(x, derinlik + 1) !== null)) continue;
        // "App Store için kayıtlı yorum yok; Google Play için kayıtlı yorum yok": sablon iki kez geciyor, tek eslesme sayilmaz
        if (y.some((x) => d.sabitler.some((p) => p.length > 8 && x.includes(p)))) {
          const bolunmus = parcala(s, derinlik);
          if (bolunmus !== null) return bolunmus;
          continue;
        }
        // Tekil/cogul yazilan degisken sayidir; onune baska metin yapismissa ("Rekabet: 1 rakip tanımlı") once o ayrilir
        if ([...d.ceviri.matchAll(/\{(\d+)\|/g)].some((k) => !SAYI_YA_DA_OGE.test(y[Number(k[1])] ?? '') && y[Number(k[1])]!.length > 12)) continue;
        return doldur(d.ceviri, y, derinlik);
      }
    }
    return parcala(s, derinlik);
  }

  /** Kodda birlestirilmis metin ("A · B", "Cumle. Cumle.") — parcalar ayri ayri aranir */
  function parcala(s: string, derinlik: number): string | null {
    for (const [sira, ayrac] of AYRACLAR.entries()) {
      const p = s.split(ayrac);
      if (p.length < 3) continue;
      let cevrilen = 0;
      let kalan = 0;
      const out: string[] = [];
      for (let i = 0; i < p.length;) {
        // Sozlukteki metin birden cok cumle olabilir: once en uzun ardisik grup (yalniz cumlede; digerlerinde tek parca)
        let son = i;
        let y: string | null = null;
        if (sira === CUMLE && p.length <= 21) for (let j = p.length - 1; j > i; j -= 2) {
          if (i === 0 && j === p.length - 1) continue;
          const t = tam.get(p.slice(i, j + 1).join(''));
          if (t !== undefined) { y = t; son = j; break; }
        }
        const parca = p.slice(i, son + 1).join('');
        y ??= ara(parca, derinlik + 1);
        const harf = (parca.match(/\p{L}/gu) ?? []).length;
        if (y !== null) cevrilen += harf; else kalan += harf;
        out.push(y ?? parca, p[son + 1] ?? '');
        i = son + 2;
      }
      // Musterinin kendi metni ("KOBİ rehberi: Makale") tek kelimesi sozlukte diye yarim cevrilmesin
      if (cevrilen > 0 && cevrilen >= kalan) return out.join('');
    }
    return null;
  }

  /** Turkcede isaret onde: "%12,5" → "12.5%". Adreslerdeki %20 gibi kacislara dokunmaz (onunde bosluk, parantez ya da basi arar). */
  const yuzde = (s: string) => s.replace(/(^|[\s(+−–~≈-])%(\d+(?:[.,]\d+)?|[\ue000-\uf8ff])(?![\d\p{L}])/gu, (_, on, n) => `${on}${n.replace(',', '.')}%`);
  const tamam = (s: string, t: string | null): string | null => {
    const y = yuzde(t ?? s);
    return y === s ? null : y;
  };

  const metin = (s: string) => (OGE.test(s) ? null : tamam(s, ara(s, 0)));

  function cocuklar(c: readonly unknown[]): unknown[] | null {
    if (!c.some((x) => typeof x === 'string' && (HARF.test(x) || x.includes('%')))) return null;
    if (c.length > OGE_SON - OGE_ILK || c.some((x) => typeof x === 'string' && OGE.test(x))) return null;
    const ogeler: unknown[] = [];
    const seri = c.map((x) => {
      if (typeof x === 'string') return x;
      if (typeof x === 'number') return String(x);
      ogeler.push(x);
      return String.fromCharCode(OGE_ILK + ogeler.length - 1);
    }).join('');
    const y = tamam(seri, ara(seri, 0));
    if (y !== null) {
      const kullanilan = new Set<number>();
      const out: unknown[] = [];
      for (const p of y.split(OGE_TUM)) {
        if (!p) continue;
        if (!OGE.test(p)) { out.push(p); continue; }
        const i = p.charCodeAt(0) - OGE_ILK;
        if (kullanilan.has(i)) continue;
        kullanilan.add(i);
        out.push(ogeler[i]);
      }
      // Ceviri bir ogeyi (baglanti, ikon) dusurduyse ekrandan kaybolmasin: parca parca cevir
      if (ogeler.every((o, i) => kullanilan.has(i) || o === null || o === undefined || typeof o === 'boolean')) return out;
    }
    let oldu = false;
    const tek = c.map((x) => { if (typeof x !== 'string') return x; const t = ara(x, 0); if (t === null) return x; oldu = true; return t; });
    return oldu ? tek : null;
  }

  return { metin, cocuklar };
}
