import { propertyTileIds, type GameState } from '@bi/engine';
import type { GameRoomStateType } from './state';

/**
 * Copia um GameState do engine para o state sincronizado do Colyseus.
 * Chamado após cada ação aplicada (turno atual, propriedades, dinheiro,
 * fase etc.). Campos estáveis (nome/cor/isBot do jogador) são mantidos
 * pelo lobby e não são tocados aqui.
 */
export function syncGameState(state: GameRoomStateType, game: GameState): void {
  state.phase = game.phase;

  for (let i = 0; i < game.players.length; i++) {
    const gp = game.players[i];
    const sp = state.players[i];
    if (!gp || !sp) continue;
    sp.cash = gp.cash;
    sp.position = gp.position;
    sp.inJail = gp.inJail;
    sp.jailTurns = gp.jailTurns;
    sp.jailCards = gp.jailCards;
    sp.bankrupt = gp.bankrupt;
  }

  state.turn.playerId = game.turn.playerId;
  state.turn.round = game.turn.round;
  state.turn.stage = game.turn.stage;
  state.turn.doublesCount = game.turn.doublesCount;
  state.turn.pendingExtraRoll = game.turn.pendingExtraRoll;
  state.turn.jailAttempt = game.turn.jailAttempt;

  for (const id of propertyTileIds()) {
    state.ownership[id] = game.ownership[id] ?? -1;
    state.buildings[id] = game.buildings[id] ?? 0;
    state.mortgages[id] = game.mortgages[id] ?? false;
  }

  state.bank.houses = game.bank.houses;
  state.bank.hotels = game.bank.hotels;
  state.winnerId = game.winnerId ?? -1;
  state.endReason = game.endReason ?? '';
  state.turnCount = game.turnCount;
}

/**
 * Sincroniza as opções da partida (lobby) para o state.
 * Usado no lobby e no início da partida.
 */
export function syncOptions(
  state: GameRoomStateType,
  opts: { startingCash: number; matchSeconds: number; turnSeconds: number; victoryModes: string[] },
): void {
  state.startingCash = opts.startingCash;
  state.matchSeconds = opts.matchSeconds;
  state.turnSeconds = opts.turnSeconds;
  const arr = state.victoryModes;
  arr.length = 0;
  for (const mode of opts.victoryModes) arr.push(mode);
}