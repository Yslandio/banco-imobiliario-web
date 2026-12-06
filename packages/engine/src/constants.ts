import type { GameConfig } from './types';

/** Tamanho do tabuleiro. */
export const BOARD_SIZE = 40;

/** Posições especiais. */
export const POS_START = 0;
export const POS_JAIL = 10;
export const POS_PROFIT = 18; // Lucros e Dividendos
export const POS_FREE = 20; // Parada Livre
export const POS_TAX = 24; // Imposto de Renda
export const POS_GO_TO_JAIL = 30;
export const POS_CHANCE = [2, 12, 16, 22, 27, 37];

/** Valores padrão (em milhares de dólares). */
export const DEFAULT_CONFIG: GameConfig = {
  seed: 42,
  /** Fonte: Conta.java do repo de referência (saldo inicial 1500). */
  startingCash: 1500,
  /** Pró-labore ao passar pelo Início. */
  salary: 200,
  /** Fiança clássica da cadeia. */
  jailFine: 50,
  /** 0 = sem limite de tempo (vence o último não-falido). */
  matchSeconds: 0,
  /** Temporizador por turno (consumido só pela camada web): 45s padrão. */
  turnSeconds: 45,
  /** Condições de vitória selecionadas (múltiplas simultâneas). */
  victoryModes: ['classic'],
  bankHouses: 32,
  bankHotels: 12,
};

/** Lucros e Dividendos (posição 18). */
export const PROFIT_AMOUNT = 200;
/** Imposto de Renda (posição 24). */
export const TAX_AMOUNT = 200;

/** Hipoteca: recebe 50% do preço. */
export const MORTGAGE_RATIO = 0.5;
/** Juros para resgate: 20% sobre o valor da hipoteca. */
export const UNMORTGAGE_INTEREST = 0.2;

/** Venda de construções pela metade do preço. */
export const BUILDING_SELL_RATIO = 0.5;

/** Compra de propriedade de adversário: 2× o preço listado (estilo Business Tour). */
export const BUY_FROM_PLAYER_RATIO = 2;

/** Máximo de construções por terreno (5 = hotel). */
export const MAX_BUILDINGS = 5;

/** Triplas de duplas seguidas => cadeia. */
export const MAX_DOUBLES = 3;

/** Turnos máximos na cadeia antes de pagar fiança forçosamente. */
export const MAX_JAIL_TURNS = 3;

/** Número de companhias (para dobrar aluguel quando todas são do mesmo dono). */
export const COMPANY_COUNT = 6;