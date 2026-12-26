/**
 * RanksUp'in kurucusu — TEK KAYNAK (/about metni, kok Organization ve /about JSON-LD'si).
 *
 * `@id` burgazli.com'un kendi semasindaki kimlikle AYNI (burgazli.com/#emir); arama motorlari ve
 * asistanlar iki siteyi ayni kisiye baglasin diye. burgazli.com da RanksUp'i
 * https://ranksup.ai/#organization kimligiyle ve ayni kisiyi kurucu olarak anar.
 */
export const KURUCU = {
  ad: 'Emir Burgazlı',
  sayfa: { tr: 'https://burgazli.com/hakkimda/', en: 'https://burgazli.com/en/about/' },
} as const;

export const KURUCU_JSONLD = {
  '@type': 'Person',
  '@id': 'https://burgazli.com/#emir',
  name: KURUCU.ad,
  alternateName: 'Emirhan Burgazlı',
  url: 'https://burgazli.com/',
  jobTitle: 'RanksUp kurucusu',
  sameAs: ['https://www.linkedin.com/in/eburgazli', 'https://github.com/emirburgazli'],
} as const;
