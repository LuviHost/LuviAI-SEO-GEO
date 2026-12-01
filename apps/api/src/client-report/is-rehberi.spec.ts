import { describe, it, expect } from 'vitest';
import { AKSIYON_METINLERI, AKSIYON_TIP_METINLERI } from './client-report-texts.js';
import { KONTROL_REHBERI, TIP_REHBERI, isRehberi } from './is-rehberi.js';

/**
 * Yapilacaklar rehberi — dis ekibe (ajans, gelistirici) iletilen metin.
 * Rapor dil kurallari burada da gecerli: "siz" dili, kaynaklar https,
 * rapora aksiyon olarak giren her baslik icin bir rehber var.
 */
const SEN_EMRI = /(?<!\p{L})(ekle|kaldır|ayarla|yayınla|yükle|kontrol et|emin ol)(?!\p{L})/u;
const tumu = [...Object.entries(TIP_REHBERI), ...Object.entries(KONTROL_REHBERI)];

describe('is-rehberi', () => {
  it('rapora aksiyon olarak giren her kontrol ve tipin rehberi var (llms.txt bilerek yok)', () => {
    for (const k of Object.keys(AKSIYON_METINLERI).filter((k) => k !== 'llms_txt')) {
      expect(isRehberi(k, undefined), k).not.toBeNull();
    }
    for (const t of Object.keys(AKSIYON_TIP_METINLERI)) {
      expect(isRehberi('', t), t).not.toBeNull();
    }
    expect(isRehberi('llms_txt', 'llms_missing')).toBeNull();
  });

  it('tipe ozel rehber kontrolun genel rehberinden once gelir', () => {
    expect(isRehberi('robots_txt', 'robots_ai_search_blocked')).toBe(TIP_REHBERI.robots_ai_search_blocked);
    expect(isRehberi('robots_txt', 'bilinmeyen')).toBe(KONTROL_REHBERI.robots_txt);
  });

  it('adimlar "siz" dilinde; kaynaklar https ve adli', () => {
    for (const [anahtar, r] of tumu) {
      expect(r.adimlar.length, anahtar).toBeGreaterThan(0);
      for (const a of r.adimlar) expect(a, `${anahtar}: ${a}`).not.toMatch(SEN_EMRI);
      for (const k of r.kaynaklar) {
        expect(k.url, anahtar).toMatch(/^https:\/\/[^\s]+$/);
        expect(k.ad.length, anahtar).toBeGreaterThan(5);
      }
    }
  });

  it('kanitsiz vaat yok: yapisal veri "AI icin" diye satilmaz, tarih yalniz gercek degisiklikte', () => {
    const schema = TIP_REHBERI.schema_low_coverage.adimlar.join(' ');
    expect(schema).toContain('zengin sonuç');
    expect(schema).toContain('etkisi kontrollü bir testte görülmedi');
    expect(KONTROL_REHBERI.geo_freshness.adimlar.join(' ')).toContain('yalnız içerik gerçekten değiştiğinde');
  });
});
