import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  ETKILESIM_SINIR_MS, GORUNUR_SINIR_MS, JETON_HATA_ONEKI, SESSIZ_SINIR_MS, TEKRAR_BEKLEME_MS, jetonIste,
} from './turnstile-jeton';

/** 29.12.2026: ana sayfa testinde ilk hatada vazgecildigi icin gercek ziyaretciler 403 aldi */

/** Cloudflare betiginin yerine gecer; `cizim(n)` n. kutunun ayarlari (geri cagrilari elle tetiklenir) */
function kur(o: { genislik?: number; render?: (ayar: any) => string | null } = {}) {
  const kutu = { dataset: {}, clientWidth: o.genislik ?? 400 } as unknown as HTMLElement;
  const cizimler: any[] = [];
  const api = {
    render: vi.fn((_el: HTMLElement, ayar: any) => {
      cizimler.push(ayar);
      return o.render ? o.render(ayar) : `w${cizimler.length}`;
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  };
  const { sonuc, birak } = jetonIste(api, kutu, { sitekey: 'anahtar', islem: 'test', dil: 'tr' });
  return { kutu, api, sonuc, birak, cizim: (n: number) => cizimler[n - 1], acik: () => 'acik' in kutu.dataset };
}
const bekle = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('jetonIste', () => {
  it('sorunsuz ziyaretci: jeton gelir, kutu hic acilmaz', async () => {
    const t = kur();
    expect(t.cizim(1)).toMatchObject({ sitekey: 'anahtar', action: 'test', language: 'tr', appearance: 'interaction-only', size: 'flexible', retry: 'never' });
    expect(t.acik()).toBe(false);
    t.cizim(1).callback('jeton-1');
    await expect(t.sonuc).resolves.toEqual({ jeton: 'jeton-1' });
    expect(t.api.render).toHaveBeenCalledTimes(1);
    expect(t.api.remove).toHaveBeenCalledWith('w1');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gecici hata: ziyaretci bir sey gormeden bir kez daha denenir', async () => {
    const t = kur();
    expect(t.cizim(1)['error-callback']('300030')).toBe(true);
    expect(t.api.reset).not.toHaveBeenCalled();
    await bekle(TEKRAR_BEKLEME_MS);
    expect(t.api.reset).toHaveBeenCalledWith('w1');
    t.cizim(1).callback('jeton-2');
    await expect(t.sonuc).resolves.toEqual({ jeton: 'jeton-2' });
    expect(t.api.render).toHaveBeenCalledTimes(1);
  });

  it('sessiz deneme iki kez tutmazsa kutu gorunur acilir; jeton gelince kapanir', async () => {
    const t = kur();
    t.cizim(1)['error-callback']('300030');
    await bekle(TEKRAR_BEKLEME_MS);
    t.cizim(1)['error-callback']('300030');
    await bekle(0);
    expect(t.api.remove).toHaveBeenCalledWith('w1');
    expect(t.cizim(2)).toMatchObject({ appearance: 'always' });
    expect(t.acik()).toBe(true);
    t.cizim(2).callback('jeton-3');
    await expect(t.sonuc).resolves.toEqual({ jeton: 'jeton-3' });
    expect(t.acik()).toBe(false);
  });

  it('hic cevap gelmezse kutu gorunur acilir; o da susarsa neden doner', async () => {
    const t = kur();
    await bekle(SESSIZ_SINIR_MS - 1);
    expect(t.api.render).toHaveBeenCalledTimes(1);
    await bekle(1);
    expect(t.cizim(2)).toMatchObject({ appearance: 'always' });
    await bekle(GORUNUR_SINIR_MS);
    await expect(t.sonuc).resolves.toEqual({ hata: 'sure' });
    expect(t.acik()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gorunur kutu iki hatayi daha affeder, ucuncude Cloudflare kodu doner', async () => {
    const t = kur();
    t.cizim(1)['error-callback']('600010');
    await bekle(TEKRAR_BEKLEME_MS);
    t.cizim(1)['error-callback']('600010');
    await bekle(0);
    for (let i = 0; i < 2; i++) {
      t.cizim(2)['error-callback']('600010');
      await bekle(TEKRAR_BEKLEME_MS);
      expect(t.api.reset).toHaveBeenLastCalledWith('w2');
    }
    t.cizim(2)['error-callback']('600010');
    await expect(t.sonuc).resolves.toEqual({ hata: '600010' });
    expect(t.api.reset).toHaveBeenCalledTimes(3);
    expect(t.api.render).toHaveBeenCalledTimes(2);
  });

  it.each(['110200', '200100', '400020'])('yeniden denemekle gecmeyen hata (%s): hemen biter, kutu acilmaz', async (kod) => {
    const t = kur();
    t.cizim(1)['error-callback'](kod);
    await expect(t.sonuc).resolves.toEqual({ hata: kod });
    expect(t.api.reset).not.toHaveBeenCalled();
    expect(t.api.render).toHaveBeenCalledTimes(1);
  });

  it('Cloudflare isaret isterse kutu acilir ve sure uzar; isaretlenmezse ikinci kutu acilmaz', async () => {
    const t = kur();
    t.cizim(1)['before-interactive-callback']();
    expect(t.acik()).toBe(true);
    await bekle(ETKILESIM_SINIR_MS - 1);
    expect(t.acik()).toBe(true);
    await bekle(1);
    await expect(t.sonuc).resolves.toEqual({ hata: 'etkilesim-suresi' });
    expect(t.api.render).toHaveBeenCalledTimes(1);
  });

  it('birakilan istek biter: yeniden denemez, kutu acmaz, sayac birakmaz', async () => {
    const t = kur();
    t.cizim(1)['error-callback']('300030');
    t.birak();
    await expect(t.sonuc).resolves.toEqual({ hata: 'iptal' });
    await bekle(SESSIZ_SINIR_MS + GORUNUR_SINIR_MS);
    expect(t.api.reset).not.toHaveBeenCalled();
    expect(t.api.render).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hata render icinde gelirse kutu geride kalmaz; render patlarsa neden doner', async () => {
    const erken = kur({ render: (a) => { a['error-callback']('110200'); return 'w1'; } });
    await expect(erken.sonuc).resolves.toEqual({ hata: '110200' });
    expect(erken.api.remove).toHaveBeenCalledWith('w1');
    const bozuk = kur({ render: () => { throw new Error('x'); } });
    await expect(bozuk.sonuc).resolves.toEqual({ hata: 'kutu' });
  });

  it('dar ekranda kutu tasmaz', () => {
    expect(kur({ genislik: 280 }).cizim(1).size).toBe('compact');
  });
});

it('neden oneki sunucudakiyle ayni', () => {
  const api = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../api/src/common/turnstile.ts');
  expect(readFileSync(api, 'utf8')).toContain(`const HATA_ONEKI = '${JETON_HATA_ONEKI}'`);
});
