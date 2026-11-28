import { describe, it, expect } from 'vitest';
import { entryContentChangedAt, lastContentChangeAt, nextContentChangedAt } from './republish-policy.js';

/**
 * contentChangedAt — kopyanin sitedeki METNININ son degistigi an (29.11.2026).
 *
 * updatedAt her basarili yazimda ilerliyordu: degismemis yaziyi yeniden
 * yayinlamak site haritasi lastmod'unu ve GEO karnesinin tazelik sutununu
 * "bugun degisti" diye ilerletiyordu. Google: "Avoid changing a page's date unless
 * the content has substantially changed" (gen-ai-attribution-factuality) ve lastmod
 * "the last significant update to the page".
 */

const NOW = '2026-11-29T10:00:00.000Z';
const OLD = '2026-03-01T00:00:00.000Z';

describe('nextContentChangedAt', () => {
  it('yeni kopya (created / recreated): simdi', () => {
    expect(nextContentChangedAt({ previous: { contentHash: 'h', contentChangedAt: OLD }, contentHash: 'h', fresh: true, now: NOW })).toBe(NOW);
  });

  it('onceki kayit yok: simdi', () => {
    expect(nextContentChangedAt({ previous: undefined, contentHash: 'h', fresh: false, now: NOW })).toBe(NOW);
  });

  it('iz ayni: onceki contentChangedAt korunur', () => {
    expect(nextContentChangedAt({ previous: { contentHash: 'h', contentChangedAt: OLD, updatedAt: '2026-04-01T00:00:00.000Z' }, contentHash: 'h', fresh: false, now: NOW })).toBe(OLD);
  });

  it('iz ayni, alan yok (eski kayit): onceki updatedAt, o da yoksa publishedAt', () => {
    expect(nextContentChangedAt({ previous: { contentHash: 'h', updatedAt: '2026-04-01T00:00:00.000Z' }, contentHash: 'h', fresh: false, now: NOW })).toBe('2026-04-01T00:00:00.000Z');
    expect(nextContentChangedAt({ previous: { contentHash: 'h', publishedAt: OLD }, contentHash: 'h', fresh: false, now: NOW })).toBe(OLD);
    expect(nextContentChangedAt({ previous: { contentHash: 'h', contentChangedAt: 'bozuk' }, contentHash: 'h', fresh: false, now: NOW })).toBe(NOW);
  });

  it('iz farkli ya da izsiz eski kayit (karsilastirilamaz): simdi', () => {
    expect(nextContentChangedAt({ previous: { contentHash: 'eski', contentChangedAt: OLD }, contentHash: 'yeni', fresh: false, now: NOW })).toBe(NOW);
    expect(nextContentChangedAt({ previous: { contentChangedAt: OLD }, contentHash: 'h', fresh: false, now: NOW })).toBe(NOW);
  });
});

describe('entryContentChangedAt / lastContentChangeAt', () => {
  it('contentChangedAt once, yoksa updatedAt; ikisi de yoksa null', () => {
    expect(entryContentChangedAt({ contentChangedAt: OLD, updatedAt: NOW })?.toISOString()).toBe(OLD);
    expect(entryContentChangedAt({ updatedAt: NOW })?.toISOString()).toBe(NOW);
    expect(entryContentChangedAt({})).toBeNull();
    expect(entryContentChangedAt(null)).toBeNull();
  });

  it('canli kopyalarin en yenisi; cop kutusundaki kopya sayilmaz', () => {
    const list = [
      { targetId: 'a', ok: true, externalUrl: 'https://s.example/a/', contentChangedAt: OLD, updatedAt: NOW },
      { targetId: 'b', ok: true, externalUrl: 'https://s.example/b/', contentChangedAt: '2026-05-01T00:00:00.000Z' },
      { targetId: 'c', ok: true, externalUrl: 'https://s.example/c/', contentChangedAt: '2026-11-01T00:00:00.000Z', trashedAt: '2026-11-02T00:00:00.000Z' },
    ];
    expect(lastContentChangeAt(list)?.toISOString()).toBe('2026-05-01T00:00:00.000Z');
    expect(lastContentChangeAt([])).toBeNull();
  });
});
