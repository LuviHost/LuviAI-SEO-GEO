import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { AI_IMAGE_XMP, TRAINED_ALGORITHMIC_MEDIA } from './ai-image-metadata.js';

describe('AI gorseli IPTC DigitalSourceType (Google using-gen-ai-content, 02.12.2026)', () => {
  const kaynak = () => sharp({ create: { width: 16, height: 16, channels: 3, background: '#808080' } }).png().toBuffer();

  it('WebP ve JPEG ciktisinda XMP icinde trainedAlgorithmicMedia okunur', async () => {
    const png = await kaynak();
    for (const fmt of ['webp', 'jpeg'] as const) {
      const out = await sharp(png).resize(8, 8)[fmt]({ quality: 85 }).withXmp(AI_IMAGE_XMP).toBuffer();
      const meta = await sharp(out).metadata();
      const xmp = meta.xmp ? meta.xmp.toString('utf8') : '';
      expect(xmp, fmt).toContain('Iptc4xmpExt:DigitalSourceType');
      expect(xmp, fmt).toContain(TRAINED_ALGORITHMIC_MEDIA);
    }
  });
});
