/**
 * Tipos centrais do engine.
 *
 * Convenção de dinheiro: todos os valores são inteiros em "milhares de dólares".
 * Ex.: Leblon custa 100 => $100.000. Saldo inicial padrão: 1500 => $1.500.000.
 */

export type ColorGroup =
  | 'roxo'
  | 'ciano'
  | 'lilas'
  | 'laranja'
  | 'vermelho'
  | 'amarelo'
  | 'verde'
  | 'turquesa';

/**
 * Condição de vitória selecionável na tela de setup.
 * - classic: último não-falido (ou maior fortuna no limite de rodadas)
 * - three_groups: quem completar 3 grupos de cor vence na hora
 * - all_companies: quem comprar todas as companhias vence na hora
 */
export type VictoryMode = 'classic' | 'three_groups' | 'all_companies';

export type TileType =
  | 'start' // Ponto de partida (0)
  | 'street' // Propriedade comum
  | 'company' // Companhia de transporte
  | 'chance' // Sorte/Revés (2, 12, 16, 22, 27, 37)
  | 'free' // Parada Livre (20)
  | 'jail_visit' // Prisao — apenas visita (10)
  | 'go_to_jail' // Vá para a cadeia (30)
  | 'tax' // Imposto de Renda (24)
  | 'profit'; // Lucros e Dividendos (18)

export interface Tile {
  id: number; // 0..39
  type: TileType;
  name: string;
  /** Preço de compra (streets e companies). */
  price?: number;
  /** Grupo de cor (apenas streets). */
  color?: ColorGroup;
  /** Aluguel base sem construções (streets). */
  rent?: number;
  /**
   * Aluguis por número de construções (streets).
   * índice 0 = sem casa, 1..4 = casas, 5 = hotel.
   */
  rents?: number[];
  /** Preço de uma casa/hotel (streets). */
  housePrice?: number;
  /** Multiplicador de dados (companies): aluguel = multiplicador × soma dos dados. */
  multiplier?: number;
}

export type CardAction =
  | { kind: 'pay'; amount: number }
  | { kind: 'receive'; amount: number }
  /** Cartão "se livrar da prisão" (habeas corpus) — fica com o jogador. */
  | { kind: 'jail_card' }
  | { kind: 'go_to_jail' }
  | { kind: 'go_to_start' }
  /** "Jogue os dados novamente" — rolagem extra no mesmo turno. */
  | { kind: 'roll_again' }
  /** Tira dados: par => recebe `amount`, ímpar => paga `amount`. */
  | { kind: 'luck_or_reverse'; amount: number };

export interface Card {
  id: number;
  text: string;
  action: CardAction;
}

/** Personalidades de bot (usadas pela camada de apresentação; o engine só replica). */
export type BotPersonality = 'agressivo' | 'comprador' | 'economico';

export interface Player {
  id: number;
  name: string;
  /** Cor do peão (hex ou nome). */
  color: string;
  isBot: boolean;
  /** Personalidade do bot (opcional; ignorada se isBot = false). */
  personality?: BotPersonality;
  cash: number;
  position: number; // 0..39
  inJail: boolean;
  /** Turnos passados na cadeia (0..3). */
  jailTurns: number;
  /** Cartas "se livrar da prisão" em mãos. */
  jailCards: number;
  bankrupt: boolean;
}

export type TurnStage =
  /** Aguardando ROLL (ou decisão de saída da cadeia). */
  | 'roll'
  /**
   * Decisão pós-rolagem:
   * - propriedade sem dono: BUY ou DECLINE;
   * - propriedade de adversário: aluguel já cobrado na pouso — resta a
   *   decisão de BUY_FROM_PLAYER (2× o preço) ou DECLINE.
   */
  | 'decision'
  /** Fim do turno: só ações de gestão + END_TURN. */
  | 'end';

export interface TurnState {
  playerId: number;
  round: number;
  stage: TurnStage;
  /** Duplas consecutivas neste turno (3 => cadeia). */
  doublesCount: number;
  /** Rolagem extra pendente (duplas ou carta "jogue os dados novamente"). */
  pendingExtraRoll: boolean;
  /** Jogador está tentando sair da cadeia nesta rolagem (duplas não dão bônus). */
  jailAttempt: boolean;
  dice?: [number, number];
}

export interface GameConfig {
  /** Semente do gerador determinístico. */
  seed: number;
  startingCash: number;
  /** Pró-labore ao passar/parar no Início. */
  salary: number;
  /** Fiança da cadeia. */
  jailFine: number;
  /**
   * Duração da partida em segundos (relógio real da camada web). Quando
   * esgota, a camada web despacha MATCH_TIMEOUT e a maior fortuna vence.
   * 0 = sem limite de tempo.
   */
  matchSeconds: number;
  /**
   * Condições de vitória selecionadas (múltiplas simultâneas).
   * 'classic' é a base (último de pé); as demais vencem na hora.
   */
  victoryModes: VictoryMode[];
  /**
   * Temporizador opcional por turno (segundos), usado só pela camada web.
   * 0 = desligado. O engine não o aplica (é puro/determinístico).
   */
  turnSeconds: number;
  /** Total de construções do banco. */
  bankHouses: number;
  bankHotels: number;
}

export interface GameState {
  config: GameConfig;
  /** Estado interno do PRNG (não exponha a lógica ao UI). */
  rngState: number;
  players: Player[];
  turn: TurnState;
  /** tileId => playerId ou null (banco). */
  ownership: Record<number, number | null>;
  /** tileId => 0..5 (0 = sem construção, 5 = hotel). */
  buildings: Record<number, number>;
  /** tileId => hipotecado? */
  mortgages: Record<number, boolean>;
  /** Baralho embaralhado (índices de cards). */
  deck: number[];
  discard: number[];
  bank: { houses: number; hotels: number };
  phase: 'playing' | 'finished';
  winnerId?: number;
  endReason?: 'last_player' | 'time_limit' | 'three_groups' | 'all_companies';
  /** Contador de turnos totais (para calcular rodada). */
  turnCount: number;
}

export type GameAction =
  | { type: 'ROLL' }
  | { type: 'BUY' }
  | { type: 'DECLINE' }
  /** Compra a propriedade de adversário em que caiu (2× o preço listado). */
  | { type: 'BUY_FROM_PLAYER' }
  | { type: 'PAY_JAIL_FINE' }
  | { type: 'USE_JAIL_CARD' }
  | { type: 'BUILD'; tileId: number; count?: number }
  | { type: 'SELL_BUILDING'; tileId: number; count?: number }
  | { type: 'MORTGAGE'; tileId: number }
  | { type: 'UNMORTGAGE'; tileId: number }
  | { type: 'DECLARE_BANKRUPTCY'; creditorId?: number }
  | { type: 'END_TURN' }
  /** Relógio da partida zerou (despachado pela camada web): maior fortuna vence. */
  | { type: 'MATCH_TIMEOUT' };

/** Evento emitido pela engine para a fila de animação do UI. */
export type GameEvent =
  | { type: 'turn_started'; playerId: number; round: number }
  | { type: 'dice_rolled'; playerId: number; dice: [number, number]; isDoubles: boolean }
  | { type: 'player_moved'; playerId: number; from: number; to: number; passedStart: boolean }
  | { type: 'salary_collected'; playerId: number; amount: number }
  | {
      type: 'payment';
      fromId: number | null;
      toId: number | null;
      amount: number;
      reason: string;
      /** Casa que motivou o pagamento (ex.: aluguel) — usada pela UI. */
      tileId?: number;
    }
  | { type: 'property_purchased'; playerId: number; tileId: number; price: number }
  | {
      type: 'property_bought_from_player';
      playerId: number;
      tileId: number;
      /** Preço pago ao antigo dono (2× o preço listado). */
      price: number;
      sellerId: number;
      /** Construções demolidas sem compensação (voltaram ao banco). */
      demolished: number;
    }
  | { type: 'purchase_declined'; playerId: number; tileId: number }
  | { type: 'cannot_afford'; playerId: number; tileId: number }
  | { type: 'tile_nothing'; playerId: number; tileId: number }
  | { type: 'card_drawn'; playerId: number; cardId: number; text: string; action: CardAction }
  | { type: 'went_to_jail'; playerId: number }
  | { type: 'jail_left'; playerId: number; method: 'fine' | 'card' | 'doubles' | 'three_turns' }
  | { type: 'jail_still'; playerId: number; jailTurns: number }
  | { type: 'building_built'; playerId: number; tileId: number; count: number; total: number }
  | { type: 'building_sold'; playerId: number; tileId: number; count: number; total: number }
  | { type: 'mortgaged'; playerId: number; tileId: number; amount: number }
  | { type: 'unmortgaged'; playerId: number; tileId: number; amount: number }
  | { type: 'liquidation'; playerId: number; buildingsSold: number; propertiesMortgaged: number }
  | { type: 'bankrupt'; playerId: number; creditorId: number | null }
  | { type: 'turn_ended'; playerId: number }
  | { type: 'game_over'; winnerId: number; reason: 'last_player' | 'time_limit' | 'three_groups' | 'all_companies' };

/** Resultado de applyAction: novo estado + fila de eventos para o UI animar. */
export interface ActionResult {
  state: GameState;
  events: GameEvent[];
}

/**
 * Decisão pendente durante o stage 'decision'. `pendingDecision()` devolve
 * null quando não há decisão (consumido pela UI e pelos bots).
 */
export type PendingDecision =
  | {
      /** Propriedade sem dono: comprar do banco. */
      kind: 'buy';
      tileId: number;
      /** Preço de lista do terreno. */
      price: number;
      /** O jogador atual tem caixa para pagar? */
      afford: boolean;
    }
  | {
      /** Propriedade de adversário: pagar aluguel ou comprar por 2× o preço. */
      kind: 'opponent_property';
      tileId: number;
      /** Preço de lista do terreno. */
      price: number;
      /** Preço de compra do adversário (2× o preço de lista). */
      buyPrice: number;
      /** Aluguel devido ao dono. */
      rent: number;
      /** O jogador atual tem caixa para pagar a compra? */
      afford: boolean;
    };

/** Erro de regra de jogo (ação inválida). */
export class EngineError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}