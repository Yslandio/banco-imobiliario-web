import { describe, expect, it } from 'vitest';
import { nextRandom, randomInt, rollDie, shuffle } from '../src/rng';

describe('rng determinístico', () => {
  it('mesma semente produz a mesma sequência', () => {
    const a = { rngState: 42 };
    const b = { rngState: 42 };
    const seqA = Array.from({ length: 20 }, () => nextRandom(a));
    const seqB = Array.from({ length: 20 }, () => nextRandom(b));
    expect(seqA).toEqual(seqB);
  });

  it('sementes diferentes produzem sequências diferentes', () => {
    const a = { rngState: 1 };
    const b = { rngState: 2 };
    const seqA = Array.from({ length: 10 }, () => nextRandom(a));
    const seqB = Array.from({ length: 10 }, () => nextRandom(b));
    expect(seqA).not.toEqual(seqB);
  });

  it('nextRandom está em [0, 1)', () => {
    const s = { rngState: 7 };
    for (let i = 0; i < 1000; i++) {
      const v = nextRandom(s);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('rollDie sempre em 1..6 e cobre todos os valores', () => {
    const s = { rngState: 123 };
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const d = rollDie(s);
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(6);
      seen.add(d);
    }
    expect(seen.size).toBe(6);
  });

  it('randomInt respeita limites (inclusive)', () => {
    const s = { rngState: 99 };
    for (let i = 0; i < 500; i++) {
      const v = randomInt(s, 3, 8);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(8);
    }
  });

  it('shuffle é determinístico e preserva os elementos', () => {
    const base = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const a = shuffle({ rngState: 5 }, [...base]);
    const b = shuffle({ rngState: 5 }, [...base]);
    const c = shuffle({ rngState: 6 }, [...base]);
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(base);
    expect(a).not.toEqual(c); // com alta probabilidade
  });
});
