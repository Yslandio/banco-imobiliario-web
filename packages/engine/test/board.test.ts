import { describe, expect, it } from 'vitest';
import { BOARD, companyTileIds, getTile, propertyTileIds, tilesOfColor } from '../src/board';
import { CARDS, DECK_SIZE } from '../src/cards';
import { POS_CHANCE } from '../src/constants';

describe('tabuleiro', () => {
  it('tem exatamente 40 casas', () => {
    expect(BOARD).toHaveLength(40);
    expect(BOARD.map((t) => t.id)).toEqual(Array.from({ length: 40 }, (_, i) => i));
  });

  it('posições especiais corretas', () => {
    expect(getTile(0).type).toBe('start');
    expect(getTile(10).type).toBe('jail_visit');
    expect(getTile(18).type).toBe('profit');
    expect(getTile(20).type).toBe('free');
    expect(getTile(24).type).toBe('tax');
    expect(getTile(30).type).toBe('go_to_jail');
    for (const pos of POS_CHANCE) {
      expect(getTile(pos).type).toBe('chance');
    }
  });

  it('tem 22 propriedades de rua e 6 companhias', () => {
    const streets = BOARD.filter((t) => t.type === 'street');
    const companies = BOARD.filter((t) => t.type === 'company');
    expect(streets).toHaveLength(22);
    expect(companies).toHaveLength(6);
    expect(companyTileIds()).toEqual([5, 7, 15, 25, 32, 35]);
  });

  it('grupos de cor com os tamanhos clássicos', () => {
    expect(tilesOfColor('roxo')).toEqual([1, 3, 4]);
    expect(tilesOfColor('ciano')).toEqual([6, 8, 9]);
    expect(tilesOfColor('lilas')).toEqual([11, 13, 14]);
    expect(tilesOfColor('laranja')).toEqual([17, 19]);
    expect(tilesOfColor('vermelho')).toEqual([21, 23]);
    expect(tilesOfColor('amarelo')).toEqual([26, 28, 29]);
    expect(tilesOfColor('verde')).toEqual([31, 33, 34, 36]);
    expect(tilesOfColor('turquesa')).toEqual([38, 39]);
  });

  it('ruas têm preço, aluguel e 6 níveis de rent', () => {
    for (const id of propertyTileIds()) {
      const t = getTile(id);
      expect(t.price).toBeGreaterThan(0);
      if (t.type === 'street') {
        expect(t.rents).toHaveLength(6);
        expect(t.housePrice).toBeGreaterThan(0);
        expect(t.color).toBeDefined();
        // rents crescentes
        for (let i = 1; i < t.rents!.length; i++) {
          expect(t.rents![i]!).toBeGreaterThan(t.rents![i - 1]!);
        }
      } else {
        expect(t.multiplier).toBeGreaterThan(0);
      }
    }
  });

  it('companhias: 4 grandes (200/mult 50) e 2 menores (150/mult 40)', () => {
    for (const id of [5, 7, 32, 35]) {
      expect(getTile(id).price).toBe(200);
      expect(getTile(id).multiplier).toBe(50);
    }
    for (const id of [15, 25]) {
      expect(getTile(id).price).toBe(150);
      expect(getTile(id).multiplier).toBe(40);
    }
  });

  it('getTile lança erro para id inválido', () => {
    expect(() => getTile(40)).toThrow();
    expect(() => getTile(-1)).toThrow();
  });
});

describe('baralho de cartas', () => {
  it('tem 31 cartas com ids únicos', () => {
    expect(CARDS).toHaveLength(31);
    expect(DECK_SIZE).toBe(31);
    const ids = CARDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(31);
  });

  it('todas as cartas têm texto e ação válida', () => {
    const validKinds = new Set([
      'pay',
      'receive',
      'jail_card',
      'go_to_jail',
      'go_to_start',
      'roll_again',
      'luck_or_reverse',
    ]);
    for (const c of CARDS) {
      expect(c.text.length).toBeGreaterThan(0);
      expect(validKinds.has(c.action.kind)).toBe(true);
    }
  });

  it('cartas de pagamento têm valor positivo', () => {
    for (const c of CARDS) {
      if (c.action.kind === 'pay' || c.action.kind === 'receive' || c.action.kind === 'luck_or_reverse') {
        expect(c.action.amount).toBeGreaterThan(0);
      }
    }
  });
});
