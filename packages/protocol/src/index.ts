import {
  DEFAULT_CONFIG,
  propertyTileIds,
  type GameAction,
  type GameConfig,
  type GameEvent,
  type GameState,
  type Player,
} from '@bi/engine';
import type { BotPersonality, VictoryMode } from '@bi/engine';

// ---------------------------------------------------------------------------
// Protocolo de rede do modo online (client <-> servidor Colyseus).
//
// O servidor é autoritativo: roda o engine e espelha o GameState num schema
// sincronizado (ver apps/server/src/state.ts). Este pacote define:
//   1. as mensagens JSON trocadas fora do state sincronizado;
//   2. a interface-espelho do state sincronizado e a conversão
//      espelho -> GameState (usada pelo client para reaproveitar toda a
//      camada de apresentação existente).
// ---------------------------------------------------------------------------

/** Opções de partida definidas pelo host no lobby. */
export interface RoomOptions {
  /** Caixa inicial (inteiros em milhares, como o engine). */
  startingCash: number;
  /** Duração da partida em segundos (0 = sem limite). */
  matchSeconds: number;
  /** Temporizador por turno em segundos (0 = desligado). */
  turnSeconds: number;
  /** Condições de vitória (múltiplas). */
  victoryModes: VictoryMode[];
}

/** Cores dos peões por assento (mesma paleta do client). */
export const PIECE_COLORS = ['#e63946', '#457b9d', '#2a9d8f', '#f4a261'];

/** Padrões do lobby (compatíveis com as preferências do client). */
export const DEFAULT_ROOM_OPTIONS: RoomOptions = {
  startingCash: DEFAULT_CONFIG.startingCash,
  matchSeconds: 0,
  turnSeconds: DEFAULT_CONFIG.turnSeconds,
  victoryModes: ['classic'],
};

// ---------------------------------------------------------------------------
// Mensagens client -> servidor
// ---------------------------------------------------------------------------

export type ClientMessage =
  /** Ação de jogo (o servidor valida turno/regras antes de aplicar). */
  | { type: 'action'; action: GameAction }
  /** Host atualiza as opções da partida (somente no lobby). */
  | { type: 'update_options'; options: Partial<RoomOptions> }
  /** Host adiciona um bot ao lobby. */
  | { type: 'add_bot'; personality: BotPersonality }
  /** Host remove um bot do lobby. */
  | { type: 'remove_bot'; playerId: number }
  /** Host inicia a partida. */
  | { type: 'start' }
  /** Host reinicia com os mesmos jogadores (novo seed). */
  | { type: 'rematch' };

export type ClientMessageType = ClientMessage['type'];

// ---------------------------------------------------------------------------
// Mensagens servidor -> client
// ---------------------------------------------------------------------------

export type ServerMessage =
  /** Confirmação de assento: id do jogador na partida (join/reconnect). */
  | { type: 'session'; playerId: number; reconnected: boolean }
  /** Eventos do engine para a fila de animação do UI. */
  | { type: 'events'; events: GameEvent[] }
  /** Erro amigável (ação inválida, não é seu turno etc.). */
  | { type: 'error'; message: string };

export type ServerMessageType = ServerMessage['type'];

// ---------------------------------------------------------------------------
// Espelho do state sincronizado (shape recebida pelo client via Reflection)
// ---------------------------------------------------------------------------

export interface MirrorPlayer {
  id: number;
  name: string;
  color: string;
  isBot: boolean;
  personality: string;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  jailCards: number;
  bankrupt: boolean;
  /** Conexão atual (para o lobby mostrar quem caiu). */
  connected: boolean;
  /** SessionId do Colyseus (vazio para bots). */
  sessionId: string;
}

export interface MirrorTurn {
  playerId: number;
  round: number;
  stage: string;
  doublesCount: number;
  pendingExtraRoll: boolean;
  jailAttempt: boolean;
}

export interface MirrorBank {
  houses: number;
  hotels: number;
}

/**
 * Shape do state sincronizado do servidor. Os campos sigilosos do engine
 * (seed, rngState, deck, discard) NÃO são sincronizados — a conversão
 * preenche vazios seguros.
 */
export interface RoomStateMirror {
  /** 'waiting' (lobby) | 'playing' | 'finished'. */
  phase: string;
  hostPlayerId: number;
  startingCash: number;
  matchSeconds: number;
  turnSeconds: number;
  victoryModes: string[];
  players: MirrorPlayer[];
  turn: MirrorTurn;
  /** 40 slots; -1 = banco. Só preenchido em tiles de propriedade. */
  ownership: number[];
  /** 40 slots; 0..5 (5 = hotel). */
  buildings: number[];
  /** 40 slots. */
  mortgages: boolean[];
  bank: MirrorBank;
  /** -1 = sem vencedor. */
  winnerId: number;
  /** '' = sem razão. */
  endReason: string;
  turnCount: number;
  /** Segundos restantes do turno atual (-1 = desligado). */
  turnTimeLeft: number;
  /** Segundos restantes da partida (-1 = sem limite). */
  matchTimeLeft: number;
}

// ---------------------------------------------------------------------------
// Conversão espelho -> GameState (client)
// ---------------------------------------------------------------------------

/**
 * Converte o state espelhado do servidor num GameState do engine, para que
 * toda a camada de apresentação (cena 3D, HUD, fila de eventos) funcione
 * sem mudanças. Campos sigilosos (deck/rng/seed) viram placeholders.
 */
export function toGameState(m: RoomStateMirror): GameState {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    seed: 0, // sigiloso: o servidor sorteia e nunca sincroniza
    startingCash: m.startingCash,
    matchSeconds: m.matchSeconds,
    turnSeconds: m.turnSeconds,
    victoryModes: m.victoryModes as VictoryMode[],
  };

  const players: Player[] = m.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    isBot: p.isBot,
    personality: p.personality
      ? (p.personality as Player['personality'])
      : undefined,
    cash: p.cash,
    position: p.position,
    inJail: p.inJail,
    jailTurns: p.jailTurns,
    jailCards: p.jailCards,
    bankrupt: p.bankrupt,
  }));

  const ownership: GameState['ownership'] = {};
  const buildings: GameState['buildings'] = {};
  const mortgages: GameState['mortgages'] = {};
  for (const id of propertyTileIds()) {
    const owner = m.ownership[id] ?? -1;
    ownership[id] = owner < 0 ? null : owner;
    buildings[id] = m.buildings[id] ?? 0;
    mortgages[id] = m.mortgages[id] ?? false;
  }

  return {
    config,
    rngState: 0,
    players,
    turn: {
      playerId: m.turn.playerId,
      round: m.turn.round,
      stage: m.turn.stage as GameState['turn']['stage'],
      doublesCount: m.turn.doublesCount,
      pendingExtraRoll: m.turn.pendingExtraRoll,
      jailAttempt: m.turn.jailAttempt,
    },
    ownership,
    buildings,
    mortgages,
    deck: [],
    discard: [],
    bank: { houses: m.bank.houses, hotels: m.bank.hotels },
    phase: m.phase === 'finished' ? 'finished' : 'playing',
    ...(m.winnerId >= 0 ? { winnerId: m.winnerId } : {}),
    ...(m.endReason ? { endReason: m.endReason as GameState['endReason'] } : {}),
    turnCount: m.turnCount,
  };
}