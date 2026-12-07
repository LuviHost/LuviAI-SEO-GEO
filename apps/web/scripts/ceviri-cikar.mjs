#!/usr/bin/env node
/**
 * Panel metinlerini koddan cikarir — src/lib/ceviri sozlugunun (en/*.json) anahtarlari.
 *
 * Panel Turkce yazilir; Ingilizce secilince metin EKRANA GIDERKEN sozlukten cevrilir
 * (lib/ceviri/cekirdek.ts). Bu yuzden anahtar = koddaki Turkce metnin kendisi; degiskenli
 * yerler {0}, {1} olur:  `${n} sayfa takılı`  →  "{0} sayfa takılı".
 *
 * Kullanim:
 *   node scripts/ceviri-cikar.mjs            → ozet + sozlukte eksik sayisi (eksik varsa cikis 1)
 *   node scripts/ceviri-cikar.mjs --eksik    → eksik anahtarlar (JSON, dosyalariyla)
 *   node scripts/ceviri-cikar.mjs --hepsi    → butun anahtarlar (JSON)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ts = createRequire(import.meta.url)('typescript');
const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(WEB, 'src');
const API = resolve(WEB, '../api/src');
const SOZLUK = join(SRC, 'lib/ceviri/en');

/** Panelde gorunen metin ureten sunucu klasorleri. E-posta, istihbarat, aday (prospect) ve LLM istemleri musteri panelinde cizilmez. */
const API_HARIC = /\/(intel|prospect|email|eposta-kampanya|admin|cli|mcp|llm|gbp|fixtures|landing)\/|prompt|fixture|\.spec\.|\.test\.|agents?\.ts$|public-citation|karne|weekly-ai-summary|monthly-report|(^|\/)main\.ts|mail/;

const yuru = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) { if (!['node_modules', 'dist', '.next'].includes(e)) yuru(p, out); }
    else if (/\.tsx?$/.test(e) && !/\.(spec|test|d)\.tsx?$/.test(e)) out.push(p);
  }
  return out;
};

const coz = (from, spec) => {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  const b = base.replace(/\.js$/, '');
  for (const c of [b, `${b}.tsx`, `${b}.ts`, join(b, 'index.tsx'), join(b, 'index.ts')]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
};

/** Panel girislerinden import zinciriyle ulasilan dosyalar (vitrin ve yonetici sayfalari disarida kalir) */
export function panelDosyalari() {
  const sira = yuru(join(SRC, 'app/(dashboard)'));
  const gorulen = new Set(sira);
  while (sira.length) {
    const f = sira.pop();
    for (const m of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const hedef = coz(f, m[1]);
      if (hedef && /\.tsx?$/.test(hedef) && !gorulen.has(hedef) && !hedef.includes('/lib/ceviri/') && !hedef.endsWith('/lib/i18n.ts')) { gorulen.add(hedef); sira.push(hedef); }
    }
  }
  return [...gorulen].sort();
}

const TR = /[çğıöşüÇĞİÖŞÜ]/;
const duz = (s) => s.replace(/\s+/g, ' ').trim();
const HARF = /\p{L}/u;
/** Teknik deger mi (sinif, yol, anahtar, sabit)? Turkce harf varsa metindir. */
const teknik = (s) =>
  !TR.test(s) && (
    /^[a-z0-9_.:/#?=&%@[\]()*+,;'"|<>{}$!~^\\-]+$/i.test(s) && !/^[A-Z][a-z]{2,}$/.test(s)
    || /(^|\s)(flex|grid|text-|bg-|border|rounded|px-|py-|p-\d|m[trblxy]?-|h-\d|w-\d|w-full|gap-|space-|hover:|md:|sm:|lg:|animate-|inline|absolute|relative|shrink|truncate|font-|opacity|fill-|stroke-)/.test(s)
    || /^(https?:|\/|\.|#|M\d|linear-gradient|radial-gradient|rgba?\(|hsl)/.test(s)
  );
const ATLA_PROP = new Set(['className', 'href', 'src', 'id', 'key', 'type', 'variant', 'size', 'role', 'target', 'rel', 'htmlFor', 'd', 'viewBox', 'fill', 'stroke', 'style', 'dataKey', 'stackId', 'value', 'name', 'method', 'mode', 'route', 'group', 'keywords', 'side', 'align', 'autoComplete', 'inputMode', 'pattern', 'accept', 'lang', 'cls', 'tone', 'color', 'icon']);
const ETIKETLER = new Set(['label', 'title', 'name']);

function jsxMetni(t) {
  // JSX bosluk kurali: satir sonu iceren bosluk silinir, satirlar tek boslukla birlesir
  const lines = t.split(/\r?\n/);
  let son = 0;
  lines.forEach((l, i) => { if (/[^ \t]/.test(l)) son = i; });
  let out = '';
  lines.forEach((l, i) => {
    let s = l.replace(/\t/g, ' ');
    if (i !== 0) s = s.replace(/^ +/, '');
    if (i !== lines.length - 1) s = s.replace(/ +$/, '');
    if (s) { if (i !== son) s += ' '; out += s; }
  });
  return out.replace(/&apos;|&#39;|&rsquo;/g, (m) => (m === '&rsquo;' ? '’' : "'")).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&mdash;/g, '—').replace(/&middot;/g, '·').replace(/&rarr;/g, '→').replace(/&hellip;/g, '…');
}

/** Parcalar (string | null=degisken) → "a {0} b"; yan yana degiskenler tek sayilir */
function sablon(parcalar) {
  let s = '', n = 0, onceki = false;
  for (const p of parcalar) {
    if (p === null) { if (!onceki) s += `{${n++}}`; onceki = true; }
    else if (p !== '') { s += p.replace(/[{}]/g, ''); onceki = false; }
  }
  return s;
}

export function metinler(dosya, api = false) {
  const kod = readFileSync(dosya, 'utf8');
  const sf = ts.createSourceFile(dosya, kod, ts.ScriptTarget.Latest, true, dosya.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = new Map();
  const ekle = (ham, node, zorla = false) => {
    let s = duz(ham);
    if (!s || !HARF.test(s.replace(/\{\d+\}/g, ''))) return;
    // Bastaki / sondaki degiskenin disinda kalan metin tek basina teknikse atla
    if (!zorla && teknik(s.replace(/\{\d+\}/g, ' ').trim())) return;
    if (api && (!TR.test(s) || s.length > 900)) return;
    if (!out.has(s)) out.set(s, sf.getLineAndCharacterOfPosition(node.getStart()).line + 1);
  };
  const metinMi = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);
  const topla = (n) => { // a + 'x' + b
    if (ts.isParenthesizedExpression(n)) return topla(n.expression);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) return [...topla(n.left), ...topla(n.right)];
    if (metinMi(n)) return [n.text];
    if (ts.isTemplateExpression(n)) return [n.head.text, ...n.templateSpans.flatMap((sp) => [null, sp.literal.text])];
    return [null];
  };
  const gez = (n) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) return;
    if (ts.isCallExpression(n)) {
      const ad = n.expression.getText(sf);
      if (/^(console\.|this\.(log|logger)\.|cn$|cva$|require$|track|dynamic$|import$)/.test(ad) || /\.(startsWith|endsWith|includes|split|match|test|replace|replaceAll|indexOf|getItem|setItem|get|has|append|querySelector|addEventListener|removeEventListener)$/.test(ad)) {
        ts.forEachChild(n.expression, gez);
        n.arguments.forEach((a) => { if (!metinMi(a) && !ts.isTemplateExpression(a)) gez(a); });
        return;
      }
    }
    if (ts.isJsxAttribute(n)) {
      const ad = n.name.getText(sf);
      const ozgun = n.parent?.parent;
      const host = ozgun && /^[a-z]/.test(ozgun.tagName?.getText(sf) ?? '');
      if (ATLA_PROP.has(ad) && !(ad === 'name' && !host) && !(ad === 'value' && !host)) { if (n.initializer && ts.isJsxExpression(n.initializer)) { const e = n.initializer.expression; if (e && !metinMi(e) && !ts.isTemplateExpression(e) && ad !== 'className') gez(e); } return; }
      if (n.initializer && ts.isStringLiteral(n.initializer)) { ekle(jsxMetni(n.initializer.text), n); return; }
    }
    if (ts.isPropertyAssignment(n) && ATLA_PROP.has(n.name.getText(sf)) && !ETIKETLER.has(n.name.getText(sf)) && !['value', 'color'].includes(n.name.getText(sf))) {
      if (!metinMi(n.initializer) && !ts.isArrayLiteralExpression(n.initializer)) gez(n.initializer);
      return;
    }
    if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(n.operatorToken.kind)) {
      [n.left, n.right].forEach((x) => { if (!metinMi(x)) gez(x); });
      return;
    }
    if (ts.isCaseClause(n)) { n.statements.forEach(gez); return; }
    if (ts.isElementAccessExpression(n)) { gez(n.expression); if (!metinMi(n.argumentExpression)) gez(n.argumentExpression); return; }
    if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
      const cocuk = n.children.filter((c) => !(ts.isJsxText(c) && jsxMetni(c.text) === '') && !(ts.isJsxExpression(c) && !c.expression));
      const parcalar = cocuk.map((c) => {
        if (ts.isJsxText(c)) return jsxMetni(c.text);
        if (ts.isJsxExpression(c) && c.expression && metinMi(c.expression)) return c.expression.text;
        return null;
      });
      if (cocuk.some((c, i) => ts.isJsxText(c) && HARF.test(parcalar[i]))) ekle(sablon(parcalar), n, true);
      if (ts.isJsxElement(n)) gez(n.openingElement);
      cocuk.forEach((c) => { if (!ts.isJsxText(c)) gez(c); });
      return;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const p = topla(n);
      if (p.some((x) => typeof x === 'string' && HARF.test(x))) ekle(sablon(p), n);
      const ic = (x) => { if (ts.isParenthesizedExpression(x)) return ic(x.expression); if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken) { ic(x.left); ic(x.right); } else if (ts.isTemplateExpression(x)) x.templateSpans.forEach((s) => gez(s.expression)); else if (!metinMi(x)) gez(x); };
      ic(n);
      return;
    }
    if (ts.isTemplateExpression(n)) {
      ekle(sablon([n.head.text, ...n.templateSpans.flatMap((s) => [null, s.literal.text])]), n);
      n.templateSpans.forEach((s) => gez(s.expression));
      return;
    }
    if (ts.isTaggedTemplateExpression(n)) return;
    if (metinMi(n)) {
      if (ts.isPropertyAssignment(n.parent) && n.parent.name === n) return;
      ekle(n.text, n);
      return;
    }
    ts.forEachChild(n, gez);
  };
  gez(sf);
  return out;
}

export function tumMetinler() {
  const hepsi = new Map();
  const isle = (f, api) => {
    for (const [m, satir] of metinler(f, api)) {
      const yer = `${api ? 'api:' : ''}${relative(api ? API : SRC, f)}:${satir}`;
      if (hepsi.has(m)) hepsi.get(m).push(yer); else hepsi.set(m, [yer]);
    }
  };
  for (const f of panelDosyalari()) isle(f, false);
  for (const f of yuru(API)) if (!API_HARIC.test(f.replace(API, ''))) isle(f, true);
  return hepsi;
}

export function sozluk() {
  const out = {};
  if (existsSync(SOZLUK)) for (const f of readdirSync(SOZLUK).filter((x) => x.endsWith('.json'))) Object.assign(out, JSON.parse(readFileSync(join(SOZLUK, f), 'utf8')));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const hepsi = tumMetinler();
  const s = sozluk();
  const eksik = [...hepsi].filter(([m]) => !(m in s));
  if (process.argv.includes('--hepsi')) console.log(JSON.stringify(Object.fromEntries(hepsi), null, 1));
  else if (process.argv.includes('--eksik')) console.log(JSON.stringify(Object.fromEntries(eksik), null, 1));
  else {
    console.log(`panel metni: ${hepsi.size} · sozlukte: ${Object.keys(s).length} · eksik: ${eksik.length}`);
    for (const [m, y] of eksik.slice(0, 30)) console.log(`  - ${y[0]}  ${m.slice(0, 120)}`);
    process.exitCode = eksik.length ? 1 : 0;
  }
}
