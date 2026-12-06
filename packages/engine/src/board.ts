import type { ColorGroup, Tile, TileType } from './types';
import { POS_CHANCE, POS_FREE, POS_GO_TO_JAIL, POS_JAIL, POS_PROFIT, POS_START, POS_TAX } from './constants';

/**
 * Tabuleiro de 40 casas — layout fiel ao Banco Imobiliário Estrela (1989/1992),
 * com os valores dos arquivos `Arquivos/*.txt` do repo de referência
 * (AmandaAzevedo/Banco-Imobiliario). Valores em milhares de dólares.
 *
 * Grupos de cor:
 * roxo(1,3,4) ciano(6,8,9) lilas(11,13,14) laranja(17,19) vermelho(21,23)
 * amarelo(26,28,29) verde(31,33,34,36) turquesa(38,39)
 * companhias em 5,7,15,25,32,35
 */

type StreetSeed = [
  pos: number,
  name: string,
  price: number,
  rent: number,
  r1: number,
  r2: number,
  r3: number,
  r4: number,
  hotel: number,
  housePrice: number,
  color: ColorGroup,
];

const STREETS: StreetSeed[] = [
  [1, 'Leblon', 100, 6, 30, 90, 270, 400, 500, 50, 'roxo'],
  [3, 'Av. Presidente Vargas', 60, 2, 10, 30, 90, 160, 250, 50, 'roxo'],
  [4, 'Av. Nossa Senhora de Copacabana', 60, 2, 10, 30, 90, 160, 250, 50, 'roxo'],
  [6, 'Av. Brigadeiro Faria Lima', 240, 20, 100, 300, 750, 925, 1100, 150, 'ciano'],
  [8, 'Av. Rebouças', 220, 18, 90, 250, 700, 875, 1050, 150, 'ciano'],
  [9, 'Av. 9 de Julho', 220, 18, 90, 250, 700, 875, 1050, 150, 'ciano'],
  [11, 'Av. Europa', 200, 16, 80, 220, 600, 800, 1000, 100, 'lilas'],
  [13, 'Rua Augusta', 180, 14, 70, 200, 550, 750, 950, 100, 'lilas'],
  [14, 'Av. Pacaembu', 180, 14, 70, 200, 550, 750, 950, 100, 'lilas'],
  [17, 'Interlagos', 350, 35, 175, 500, 1100, 1300, 1500, 200, 'laranja'],
  [19, 'Morumbi', 400, 50, 200, 600, 1400, 1700, 2000, 200, 'laranja'],
  [21, 'Flamengo', 120, 8, 40, 100, 300, 450, 600, 50, 'vermelho'],
  [23, 'Botafogo', 100, 6, 30, 90, 270, 400, 500, 50, 'vermelho'],
  [26, 'Av. Brasil', 160, 12, 60, 180, 500, 700, 900, 100, 'amarelo'],
  [28, 'Av. Paulista', 140, 10, 50, 150, 450, 625, 750, 100, 'amarelo'],
  [29, 'Jardim Europa', 140, 12, 60, 180, 500, 700, 900, 100, 'amarelo'],
  [31, 'Copacabana', 260, 22, 110, 330, 800, 975, 1150, 150, 'verde'],
  [33, 'Av. Vieira Souto', 320, 28, 150, 450, 1000, 1200, 1400, 200, 'verde'],
  [34, 'Av. Atlântica', 300, 26, 130, 390, 900, 1100, 1275, 200, 'verde'],
  [36, 'Ipanema', 300, 26, 130, 390, 900, 1100, 1275, 200, 'verde'],
  [38, 'Jardim Paulista', 280, 24, 120, 360, 850, 1025, 1200, 150, 'turquesa'],
  [39, 'Brooklin', 260, 22, 110, 330, 800, 975, 1150, 150, 'turquesa'],
];

type CompanySeed = [pos: number, name: string, price: number, multiplier: number];

const COMPANIES: CompanySeed[] = [
  [5, 'Companhia Ferroviária', 200, 50],
  [7, 'Companhia de Viação', 200, 50],
  [15, 'Companhia de Táxi', 150, 40],
  [25, 'Companhia de Navegação', 150, 40],
  [32, 'Companhia de Aviação', 200, 50],
  [35, 'Companhia de Táxi Aéreo', 200, 50],
];

function buildBoard(): Tile[] {
  const tiles: Tile[] = new Array(40);

  for (let i = 0; i < 40; i++) {
    tiles[i] = { id: i, type: 'street', name: '' };
  }

  tiles[POS_START] = { id: POS_START, type: 'start', name: 'Ponto de Partida' };
  tiles[POS_JAIL] = { id: POS_JAIL, type: 'jail_visit', name: 'Preso — Só de Visita' };
  tiles[POS_PROFIT] = { id: POS_PROFIT, type: 'profit', name: 'Lucros e Dividendos' };
  tiles[POS_FREE] = { id: POS_FREE, type: 'free', name: 'Parada Livre' };
  tiles[POS_TAX] = { id: POS_TAX, type: 'tax', name: 'Imposto de Renda' };
  tiles[POS_GO_TO_JAIL] = { id: POS_GO_TO_JAIL, type: 'go_to_jail', name: 'Vá para a Cadeia' };
  for (const pos of POS_CHANCE) {
    tiles[pos] = { id: pos, type: 'chance', name: 'Sorte ou Revés' };
  }

  for (const [pos, name, price, rent, r1, r2, r3, r4, hotel, housePrice, color] of STREETS) {
    tiles[pos] = {
      id: pos,
      type: 'street',
      name,
      price,
      rent,
      rents: [rent, r1, r2, r3, r4, hotel],
      housePrice,
      color,
    };
  }

  for (const [pos, name, price, multiplier] of COMPANIES) {
    tiles[pos] = { id: pos, type: 'company', name, price, multiplier };
  }

  return tiles;
}

/** Tabuleiro estático e imutável (40 casas). */
export const BOARD: readonly Tile[] = buildBoard();

export function getTile(id: number): Tile {
  const tile = BOARD[id];
  if (!tile) throw new Error(`Casa inválida: ${id}`);
  return tile;
}

/** Todos os grupos de cor presentes no tabuleiro. */
export const ALL_COLORS: ColorGroup[] = [
  ...new Set(BOARD.map((t) => t.color).filter((c): c is ColorGroup => c !== undefined)),
];

/** IDs das propriedades de um grupo de cor. */
export function tilesOfColor(color: ColorGroup): number[] {
  return BOARD.filter((t) => t.color === color).map((t) => t.id);
}

/** IDs de todas as companhias. */
export function companyTileIds(): number[] {
  return BOARD.filter((t) => t.type === 'company').map((t) => t.id);
}

/** IDs de todas as propriedades ("títulos de posse"). */
export function propertyTileIds(): number[] {
  return BOARD.filter((t) => t.type === 'street' || t.type === 'company').map((t) => t.id);
}

export type { TileType };