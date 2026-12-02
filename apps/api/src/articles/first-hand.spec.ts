import { describe, it, expect } from 'vitest';
import { normalizeFirstHand, withFirstHand, readFirstHand, firstHandPromptNote, firstHandQaLine, FIRST_HAND_MAX } from './first-hand.js';

describe('first-hand — site sahibinin ozgun bilgisi', () => {
  it('bos / cok kisa / metin olmayan girdi null; uzunluk sinirlanir', () => {
    expect(normalizeFirstHand('')).toBeNull();
    expect(normalizeFirstHand('  a ')).toBeNull();
    expect(normalizeFirstHand(42)).toBeNull();
    expect(normalizeFirstHand('x'.repeat(FIRST_HAND_MAX + 50))!.length).toBe(FIRST_HAND_MAX);
    expect(normalizeFirstHand('  Kendi testimiz:\r\n\n\n\nbeton zeminde 3 ay  ')).toBe('Kendi testimiz:\n\nbeton zeminde 3 ay');
  });
  it('agentOutputs diger anahtarlari korunur; not yoksa girdi aynen doner', () => {
    const base = { contentPlan: { type: 'guide', source: 'explicit' } };
    expect(withFirstHand(base, null)).toEqual(base);
    expect(withFirstHand(null, null)).toBeNull();
    const out = withFirstHand(base, 'Fiyatimiz 1.200 TL');
    expect(out).toEqual({ ...base, firstHand: { notes: 'Fiyatimiz 1.200 TL' } });
    expect(readFirstHand(out)).toBe('Fiyatimiz 1.200 TL');
    expect(readFirstHand({})).toBeNull();
  });
  it('yonerge ve QA satiri yalniz not varsa uretilir', () => {
    expect(firstHandPromptNote(null)).toBe('');
    expect(firstHandQaLine(null)).toBe('');
    expect(firstHandPromptNote('Kendi testimiz')).toContain('Burada yazmayan bir deneyimi');
    expect(firstHandQaLine('Fiyatimiz 1.200 TL')).toContain('unsourced_claim DEGILDIR');
  });
});
