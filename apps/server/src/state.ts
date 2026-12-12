import { schema, t } from '@colyseus/schema';

/**
 * State sincronizado da sala (schema v5, API de builders — sem decorators).
 *
 * espelha o GameState do engine de forma estrutural. Campos sigilosos
 * (seed, rngState, deck, discard) NÃO entram aqui de propósito: o servidor
 * é a fonte única da verdade e esses dados nunca saem da máquina dele.
 *
 * O client recebe este state via "Reflection" (definição enviada no
 * handshake) e converte para o shape do engine com `toGameState()`
 * (pacote @bi/protocol).
 */

export const PlayerState = schema(
  {
    id: t.number(),
    name: t.string(),
    color: t.string(),
    isBot: t.boolean(),
    personality: t.string(),
    cash: t.number(),
    position: t.number(),
    inJail: t.boolean(),
    jailTurns: t.number(),
    jailCards: t.number(),
    bankrupt: t.boolean(),
    /** Conexão atual (o lobby mostra quem caiu). */
    connected: t.boolean(),
    /** SessionId do Colyseus (vazio para bots). */
    sessionId: t.string(),
  },
  'PlayerState',
);

export const TurnState = schema(
  {
    playerId: t.number(),
    round: t.number(),
    stage: t.string(),
    doublesCount: t.number(),
    pendingExtraRoll: t.boolean(),
    jailAttempt: t.boolean(),
  },
  'TurnState',
);

export const BankState = schema(
  {
    houses: t.number(),
    hotels: t.number(),
  },
  'BankState',
);

export const GameRoomState = schema(
  {
    /** 'waiting' (lobby) | 'playing' | 'finished'. */
    phase: t.string(),
    /** Id (assento) do host; -1 enquanto ninguém definiu. */
    hostPlayerId: t.number(),
    // --- opções da partida (definidas pelo host no lobby) ---
    startingCash: t.number(),
    matchSeconds: t.number(),
    turnSeconds: t.number(),
    victoryModes: t.array('string'),
    // --- estado do jogo ---
    players: t.array(PlayerState),
    turn: TurnState,
    /** 40 slots; -1 = banco. Só preenchido em tiles de propriedade. */
    ownership: t.array('int16'),
    /** 40 slots; 0..5 (5 = hotel). */
    buildings: t.array('uint8'),
    /** 40 slots. */
    mortgages: t.array('boolean'),
    bank: BankState,
    /** -1 = sem vencedor. */
    winnerId: t.number(),
    /** '' = sem razão de fim. */
    endReason: t.string(),
    turnCount: t.number(),
    /** Segundos restantes do turno atual (-1 = desligado). */
    turnTimeLeft: t.number(),
    /** Segundos restantes da partida (-1 = sem limite). */
    matchTimeLeft: t.number(),
  },
  'GameRoomState',
);

/** Tipos de instância (o builder devolve classes; usamos InstanceType). */
export type GameRoomStateType = InstanceType<typeof GameRoomState>;
export type PlayerStateType = InstanceType<typeof PlayerState>;
export type TurnStateType = InstanceType<typeof TurnState>;
export type BankStateType = InstanceType<typeof BankState>;