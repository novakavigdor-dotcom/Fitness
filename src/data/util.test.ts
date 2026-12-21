import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, newInviteCode, parseNum } from './util';

describe('invite codes', () => {
  it('are 10 characters from the 32-letter alphabet', () => {
    for (let i = 0; i < 200; i++) {
      const c = newInviteCode();
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    }
    expect(CODE_ALPHABET).toHaveLength(32);
  });
  it('do not repeat', () => {
    const s = new Set(Array.from({ length: 2000 }, newInviteCode));
    expect(s.size).toBe(2000);
  });
});

describe('number input', () => {
  it('parses numbers and rejects junk', () => {
    expect(parseNum('523')).toBe(523);
    expect(parseNum('12,5')).toBe(12.5);
    expect(parseNum('')).toBeUndefined();
    expect(parseNum('-4')).toBeUndefined();
    expect(parseNum('abc')).toBeUndefined();
  });
});
