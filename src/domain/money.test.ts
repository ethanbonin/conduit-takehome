import { describe, it, expect } from 'vitest';
import { type Cents, addCents, fromCents, subCents, toCents, zeroCents } from './money.js';

describe('zeroCents', () => {
  it('equals 0', () => {
    expect(zeroCents).toBe(0);
  });
});

describe('toCents', () => {
  const cases: Array<[number, number]> = [
    [0, 0],
    [1, 100],
    [1.23, 123],
    [19.99, 1999],
    [0.1, 10],
    [0.1 + 0.2, 30],
    [-1.23, -123],
    [-0.01, -1],
  ];

  for (const [usd, expected] of cases) {
    it(`converts ${usd} → ${expected}`, () => {
      const result = toCents(usd);
      // Use Object.is so -0 is distinguished from 0.
      expect(Object.is(result, expected)).toBe(true);
    });
  }

  it('normalizes -0 to 0', () => {
    const result = toCents(-0);
    expect(Object.is(result, 0)).toBe(true);
  });

  it('rejects NaN', () => {
    expect(() => toCents(Number.NaN)).toThrow(RangeError);
  });

  it('rejects Infinity', () => {
    expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('rejects -Infinity', () => {
    expect(() => toCents(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
  });

  it('rejects results that would exceed MAX_SAFE_INTEGER', () => {
    expect(() => toCents(1e16)).toThrow(RangeError);
  });
});

describe('fromCents', () => {
  it('round-trips through toCents', () => {
    expect(fromCents(toCents(1.23))).toBe(1.23);
    expect(fromCents(toCents(0))).toBe(0);
    expect(fromCents(toCents(-5.25))).toBe(-5.25);
  });

  it('converts zeroCents to 0', () => {
    expect(fromCents(zeroCents)).toBe(0);
  });
});

describe('addCents', () => {
  it('adds positives', () => {
    expect(addCents(toCents(1), toCents(2))).toBe(300);
  });

  it('adds a negative', () => {
    expect(addCents(toCents(1), toCents(-0.5))).toBe(50);
  });

  it('normalizes -0 + 0 to 0', () => {
    const negZero = toCents(-0);
    expect(Object.is(addCents(negZero, zeroCents), 0)).toBe(true);
  });
});

describe('subCents', () => {
  it('subtracts and produces a negative when b > a', () => {
    expect(subCents(toCents(1), toCents(3))).toBe(-200);
  });

  it('subtracts to zero is normalized', () => {
    expect(Object.is(subCents(toCents(5), toCents(5)), 0)).toBe(true);
  });

  it('chains with addCents', () => {
    const a: Cents = toCents(10);
    const b: Cents = toCents(3);
    const c: Cents = toCents(2);
    expect(addCents(subCents(a, b), c)).toBe(900);
  });
});
