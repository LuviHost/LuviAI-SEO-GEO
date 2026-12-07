/**
 * Ingilizce sozluk. Anahtar = koddaki Turkce metin.
 * panel / sunucu: scripts/ceviri-cikar.mjs'in cikardigi anahtarlar (eksikler: --eksik).
 * ek: kodda parcalardan kurulan cumleler (Turkce ekli degisken, ic ice sablon) — once denenir, ustune yazar.
 * cevrilmez.json BILEREK import edilmez: kod, ad, ornek veri ve LLM istemleri — yalniz cikarici "eksik"
 * saymasin diye durur; tarayiciya giden dosyaya girmemeli.
 */
import ek from './ek.json';
import panel from './panel.json';
import sunucu from './sunucu.json';

const sozluk: Record<string, string> = { ...ek, ...sunucu, ...panel, ...ek };
export default sozluk;
