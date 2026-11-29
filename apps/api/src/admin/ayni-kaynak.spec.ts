import { describe, expect, it } from 'vitest';
import { AYNI_KAYNAK_BASLANGIC, ayniKaynakSiteleri } from './ayni-kaynak.js';

const sonra = (dk: number) => new Date(AYNI_KAYNAK_BASLANGIC.getTime() + dk * 60_000);
const once = (dk: number) => new Date(AYNI_KAYNAK_BASLANGIC.getTime() - dk * 60_000);

describe('ayniKaynakSiteleri — gizlilik metni guncellemesinden sonraki denemeler (30.11.2026)', () => {
  it('ayni IP ozetinden test edilen diger siteler; kendi alan adi ve tekrarlar yok', () => {
    const m = ayniKaynakSiteleri([
      { id: 'a', domain: 'ajans-musteri1.com', ip: 'h1', createdAt: sonra(1) },
      { id: 'b', domain: 'www.ajans-musteri2.com', ip: 'h1', createdAt: sonra(2) },
      { id: 'c', domain: 'ajans-musteri1.com', ip: 'h1', createdAt: sonra(3) },
      { id: 'd', domain: 'baska.com', ip: 'h2', createdAt: sonra(4) },
    ]);
    expect(m.get('a')).toEqual(['www.ajans-musteri2.com']);
    expect(m.get('b')).toEqual(['ajans-musteri1.com']);
    expect(m.get('c')).toEqual(['www.ajans-musteri2.com']);
    expect(m.get('d')).toEqual([]);
  });

  it('yururluk oncesi deneme gruplanmaz ve sonrakilerin listesine de girmez', () => {
    const m = ayniKaynakSiteleri([
      { id: 'eski', domain: 'eski.com', ip: 'h1', createdAt: once(5) },
      { id: 'yeni', domain: 'yeni.com', ip: 'h1', createdAt: sonra(5) },
    ]);
    expect(m.get('eski')).toEqual([]);
    expect(m.get('yeni')).toEqual([]);
  });

  it('IP ozeti olmayan deneme (mobil, eski kayit) gruplanmaz; sonuc IP ozeti tasimaz', () => {
    const m = ayniKaynakSiteleri([
      { id: 'x', domain: 'x.com', ip: null, createdAt: sonra(1) },
      { id: 'y', domain: 'y.com', ip: 'h9', createdAt: sonra(2) },
    ]);
    expect(m.get('x')).toEqual([]);
    expect(JSON.stringify([...m.entries()])).not.toContain('h9');
  });
});
