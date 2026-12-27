import { brandNameOf, cleanBrandAliases, containsBrand, ownNameInText, type BrandRef } from './brand-in-query.js';

/**
 * Sitenin KENDI urun / uygulama / kurucu adiyla sorulmus sorular (26.12.2026).
 *
 * NEDEN: burgazli.com (kisisel portfolyo) testinde "KobiPratik uygulaması ne işe yarar?" ve "RanksUp
 * ile yapay zeka SEO aracı nedir?" KEŞİF sorusu diye olculdu. Ikisi de site sahibinin kendi urunu;
 * cevapta "Emir Burgazlı" gecmesi beklenmez, 0/100 gorunurluk olcusu degildi. Ayni sey alt markasi
 * olan firmada da oluyor (kaleminc.com: "Vorte 1000 TR yazar kasa kaça mal olur?"). Sorudaki marka
 * denetimi (containsBrand) yalniz SITENIN adini ariyordu, urun adlarini bilmiyordu.
 *
 * Adlari nis tespiti ayni model cagrisinda listeler (niche-detector `ownNames`); istem zaten bu
 * adlari yasaklar, burasi emniyettir. Kural:
 *  - Site adi gecen soru: eski kural (markali sayilir, skora girmez) — dokunulmaz.
 *  - BRAND sorusu + kendi adi: soru kalir ama MARKALI sayilir (`branded`).
 *  - Diger kategoriler + kendi adi: soru atilir; siradaki markasiz soru onun yerine olculur.
 */
export function withoutOwnNameQuestions<T extends { query: string; category?: string }>(
  questions: readonly T[],
  rawOwnNames: unknown,
  brand: BrandRef,
  host: string,
): { questions: T[]; branded: ReadonlySet<string> } {
  const names = cleanBrandAliases(rawOwnNames, brandNameOf(brand));
  const branded = new Set<string>();
  const kept = questions.filter((q) => {
    if (containsBrand(q.query, brand, host) || ownNameInText(q.query, names) === null) return true;
    if (q.category !== 'BRAND') return false;
    branded.add(q.query);
    return true;
  });
  return { questions: kept, branded };
}
