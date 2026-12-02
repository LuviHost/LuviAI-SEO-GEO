/**
 * Yapay zeka ile uretilen gorsellere IPTC "Digital Source Type" bilgisi.
 *
 * NEDEN (02.12.2026, birinci kaynaklar):
 *  - Google "Using generative AI content" (son guncelleme 01.12.2026): e-ticaret icin
 *    "AI-generated images must contain metadata using the IPTC DigitalSourceType
 *    TrainedAlgorithmicMedia metadata" (Merchant Center politikasi); diger siteler icin
 *    otomatik uretimde "adding image metadata" oneriliyor.
 *  - IPTC Photo Metadata standardi: XMP ozelligi Iptc4xmpExt:DigitalSourceType [URI],
 *    ad alani http://iptc.org/std/Iptc4xmpExt/2008-02-29/.
 *  - IPTC NewsCodes: "Created using Generative AI" =
 *    http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia
 *
 * sharp .withXmp() ile WebP ve JPEG ciktisina yazilir (sharp >= 0.34).
 */
export const IPTC_EXT_NS = 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/';
export const TRAINED_ALGORITHMIC_MEDIA = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';

export const AI_IMAGE_XMP = [
  '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>',
  '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
  '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
  `<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="${IPTC_EXT_NS}">`,
  `<Iptc4xmpExt:DigitalSourceType>${TRAINED_ALGORITHMIC_MEDIA}</Iptc4xmpExt:DigitalSourceType>`,
  '</rdf:Description>',
  '</rdf:RDF>',
  '</x:xmpmeta>',
  '<?xpacket end="w"?>',
].join('');
