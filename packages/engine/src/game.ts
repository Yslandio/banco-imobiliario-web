import { ALL_COLORS, BOARD, companyTileIds, getTile, propertyTileIds, tilesOfColor } from './board';
import { CARDS } from './cards';
import {
  BOARD_SIZE,
  BUILDING_SELL_RATIO,
  BUY_FROM_PLAYER_RATIO,
  COMPANY_COUNT,
  DEFAULT_CONFIG,
  MAX_BUILDINGS,
  MAX_DOUBLES,
  MAX_JAIL_TURNS,
  MORTGAGE_RATIO,
  POS_JAIL,
  POS_START,
  PROFIT_AMOUNT,
  TAX_AMOUNT,
  UNMORTGAGE_INTEREST,
} from './constants';
import { rollDie, shuffle } from './rng';
import {
  EngineError,
  type ActionResult,
  type BotPersonality,
  type Card,
  type ColorGroup,
  type GameAction,
  type GameConfig,
  type GameEvent,
  type GameState,
  type PendingDecision,
  type Player,
} from './types';

export interface PlayerSetup {
  name: string;
  color: string;
  isBot?: boolean;
  personality?: BotPersonality;
}

function assert(condition: boolean, code: string, message: string): void {
  if (!condition) throw new EngineError(code, message);
}

// ---------------------------------------------------------------------------
// Criação de partida
// ---------------------------------------------------------------------------

/**
 * Cria uma nova partida determinística.
 * @param setup 2 a 4 jogadores.
 * @param config overrides das constantes padrão.
 */
export function createGame(setup: PlayerSetup[], config: Partial<GameConfig> = {}): GameState {
  assert(setup.length >= 2 && setup.length <= 4, 'bad_player_count', 'A partida precisa de 2 a 4 jogadores.');

  const cfg: GameConfig = { ...DEFAULT_CONFIG, ...config };
  const deck = CARDS.map((c) => c.id);

  const players: Player[] = setup.map((s, i) => ({
    id: i,
    name: s.name,
    color: s.color,
    isBot: s.isBot ?? false,
    personality: s.personality,
    cash: cfg.startingCash,
    position: POS_START,
    inJail: false,
    jailTurns: 0,
    jailCards: 0,
    bankrupt: false,
  }));

  const ownership: Record<number, number | null> = {};
  const buildings: Record<number, number> = {};
  const mortgages: Record<number, boolean> = {};
  for (const id of propertyTileIds()) {
    ownership[id] = null;
    buildings[id] = 0;
    mortgages[id] = false;
  }

  const state: GameState = {
    config: cfg,
    rngState: cfg.seed,
    players,
    turn: {
      playerId: 0,
      round: 1,
      stage: 'roll',
      doublesCount: 0,
      pendingExtraRoll: false,
      jailAttempt: false,
    },
    ownership,
    buildings,
    mortgages,
    deck,
    discard: [],
    bank: { houses: cfg.bankHouses, hotels: cfg.bankHotels },
    phase: 'playing',
    turnCount: 0,
  };
  // embaralha o baralho com o PRNG da própria partida (determinístico)
  shuffle(state, state.deck);
  return state;
}

// ---------------------------------------------------------------------------
// Apply action (função principal — pura do ponto de vista do chamador)
// ---------------------------------------------------------------------------

export function applyAction(prev: GameState, action: GameAction): ActionResult {
  const state = structuredClone(prev);
  const events: GameEvent[] = [];

  assert(state.phase === 'playing', 'game_over', 'A partida já terminou.');

  switch (action.type) {
    case 'ROLL':
      handleRoll(state, events);
      break;
    case 'BUY':
      handleBuy(state, events);
      break;
    case 'DECLINE':
      handleDecline(state, events);
      break;
    case 'BUY_FROM_PLAYER':
      handleBuyFromPlayer(state, events);
      break;
    case 'PAY_JAIL_FINE':
      handlePayJailFine(state, events);
      break;
    case 'USE_JAIL_CARD':
      handleUseJailCard(state, events);
      break;
    case 'BUILD':
      handleBuild(state, events, action.tileId, action.count ?? 1);
      break;
    case 'SELL_BUILDING':
      handleSellBuilding(state, events, action.tileId, action.count ?? 1);
      break;
    case 'MORTGAGE':
      handleMortgage(state, events, action.tileId);
      break;
    case 'UNMORTGAGE':
      handleUnmortgage(state, events, action.tileId);
      break;
    case 'DECLARE_BANKRUPTCY':
      declareBankruptcy(state, events, currentPlayer(state), action.creditorId ?? null);
      break;
    case 'END_TURN':
      handleEndTurn(state, events);
      break;
    case 'MATCH_TIMEOUT':
      handleMatchTimeout(state, events);
      break;
    default: {
      const _exhaustive: never = action;
      throw new EngineError('unknown_action', 'Ação desconhecida.');
    }
  }

  return { state, events };
}

// ---------------------------------------------------------------------------
// Helpers básicos
// ---------------------------------------------------------------------------

function currentPlayer(state: GameState): Player {
  const p = state.players[state.turn.playerId];
  if (!p) throw new EngineError('no_player', 'Jogador atual inválido.');
  return p;
}

function playerById(state: GameState, id: number): Player | undefined {
  return state.players[id];
}

function assertMyTurn(state: GameState): Player {
  const p = currentPlayer(state);
  assert(!p.bankrupt, 'player_bankrupt', 'Jogador falido não tem ações.');
  return p;
}

function ownsAllOfColor(state: GameState, playerId: number, color: ColorGroup): boolean {
  return tilesOfColor(color).every((id) => state.ownership[id] === playerId);
}

function ownsAllCompanies(state: GameState, playerId: number): boolean {
  return companyTileIds().every((id) => state.ownership[id] === playerId);
}

/** Patrimônio líquido (para desempate por limite de rodadas). */
export function netWorth(state: GameState, p: Player): number {
  let worth = p.cash;
  for (const id of propertyTileIds()) {
    if (state.ownership[id] !== p.id) continue;
    const tile = getTile(id);
    worth += state.mortgages[id] ? Math.round((tile.price ?? 0) / 2) : tile.price ?? 0;
    worth += (state.buildings[id] ?? 0) * (tile.housePrice ?? 0);
  }
  return worth;
}

// ---------------------------------------------------------------------------
// Pagamentos, liquidação e falência
// ---------------------------------------------------------------------------

/**
 * Cobra `amount` de `payer`. Se o saldo for insuficiente, liquida
 * automaticamente (vende construções → hipotecas) até conseguir pagar.
 * Se não conseguir, declara falência. Retorna true se pagou.
 */
function charge(
  state: GameState,
  events: GameEvent[],
  payer: Player,
  amount: number,
  creditorId: number | null,
  reason: string,
  tileId?: number,
): boolean {
  if (payer.cash < amount) {
    liquidate(state, events, payer, amount);
  }
  if (payer.cash >= amount) {
    payer.cash -= amount;
    if (creditorId != null) {
      const creditor = playerById(state, creditorId);
      if (creditor) creditor.cash += amount;
    }
    events.push({ type: 'payment', fromId: payer.id, toId: creditorId, amount, reason, tileId });
    return true;
  }
  declareBankruptcy(state, events, payer, creditorId);
  return false;
}

/**
 * Liquidação automática em ordem clássica: vender construções (metade do preço),
 * depois hipotecar propriedades, até ter `target` em caixa.
 */
function liquidate(state: GameState, events: GameEvent[], payer: Player, target: number): void {
  let buildingsSold = 0;
  let propertiesMortgaged = 0;

  // 1) Vende construções (sempre do nível máximo do grupo, preservando o equilíbrio)
  let progress = true;
  while (progress && payer.cash < target) {
    progress = false;
    for (const id of propertyTileIds()) {
      if (state.ownership[id] !== payer.id) continue;
      const tile = getTile(id);
      const b = state.buildings[id] ?? 0;
      if (b <= 0 || tile.type !== 'street' || !tile.color) continue;
      const group = tilesOfColor(tile.color);
      const maxInGroup = Math.max(
        ...group.filter((g) => state.ownership[g] === payer.id).map((g) => state.buildings[g] ?? 0),
      );
      if (b !== maxInGroup) continue;
      // hotel exige 4 casas livres no banco para rebaixar
      if (b === MAX_BUILDINGS && state.bank.houses < 4) continue;
      sellOneBuilding(state, events, payer, id, tile.housePrice ?? 0);
      buildingsSold++;
      progress = true;
      if (payer.cash >= target) break;
    }
  }

  // 2) Hipotecas
  for (const id of propertyTileIds()) {
    if (payer.cash >= target) break;
    if (state.ownership[id] !== payer.id) continue;
    if (state.mortgages[id]) continue;
    const tile = getTile(id);
    const groupHasBuildings =
      tile.type === 'company'
        ? false
        : tilesOfColor(tile.color!).some((g) => (state.buildings[g] ?? 0) > 0);
    if (groupHasBuildings) continue; // hipotecar exige grupo sem construções
    const amount = Math.round((tile.price ?? 0) * MORTGAGE_RATIO);
    state.mortgages[id] = true;
    payer.cash += amount;
    propertiesMortgaged++;
    events.push({ type: 'mortgaged', playerId: payer.id, tileId: id, amount });
  }

  if (buildingsSold > 0 || propertiesMortgaged > 0) {
    events.push({ type: 'liquidation', playerId: payer.id, buildingsSold, propertiesMortgaged });
  }
}

function sellOneBuilding(
  state: GameState,
  events: GameEvent[],
  payer: Player,
  tileId: number,
  housePrice: number,
): void {
  const b = state.buildings[tileId] ?? 0;
  if (b <= 0) return;
  if (b === MAX_BUILDINGS) {
    // hotel → 4 casas (devolve o hotel, retira 4 casas do banco)
    state.bank.hotels += 1;
    state.bank.houses -= 4;
    state.buildings[tileId] = b - 1;
  } else {
    state.bank.houses += 1;
    state.buildings[tileId] = b - 1;
  }
  const refund = Math.round(housePrice * BUILDING_SELL_RATIO);
  payer.cash += refund;
  events.push({
    type: 'building_sold',
    playerId: payer.id,
    tileId,
    count: 1,
    total: state.buildings[tileId] ?? 0,
  });
}

function declareBankruptcy(
  state: GameState,
  events: GameEvent[],
  p: Player,
  creditorId: number | null,
): void {
  assert(!p.bankrupt, 'already_bankrupt', 'Jogador já está falido.');

  const creditor = creditorId != null ? playerById(state, creditorId) : undefined;

  for (const id of propertyTileIds()) {
    if (state.ownership[id] !== p.id) continue;
    // construções são demolidas e voltam ao banco SEM compensação: o credor
    // recebe os terrenos "limpos" (hipotecados se estavam hipotecados); sem
    // credor, voltam a ser propriedade do banco (livres para compra).
    const b = state.buildings[id] ?? 0;
    if (b > 0) {
      if (b === MAX_BUILDINGS) {
        // hotel ocupa 1 vaga do banco e 0 casas (as 4 casas voltaram ao banco
        // quando o hotel foi erguido) — apenas devolve a vaga do hotel
        state.bank.hotels += 1;
      } else {
        state.bank.houses += b;
      }
      state.buildings[id] = 0;
    }
    if (creditor) {
      // propriedades transferidas com hipoteca mantida (credor pode resgatar depois)
      state.ownership[id] = creditor.id;
    } else {
      state.ownership[id] = null;
      state.mortgages[id] = false;
    }
  }

  if (creditor) {
    creditor.cash += p.cash;
    creditor.jailCards += p.jailCards;
  }

  p.cash = 0;
  p.jailCards = 0;
  p.inJail = false;
  p.jailTurns = 0;
  p.bankrupt = true;

  // Se o falido era o jogador da vez, seu turno acabou — força o estágio 'end'
  // (a falência pode ocorrer no meio de um 'decision' ou 'roll'). Sem isso a
  // camada web não sabe que precisa encerrar o turno e o jogo trava.
  if (state.turn.playerId === p.id && state.phase === 'playing') {
    state.turn.stage = 'end';
  }

  events.push({ type: 'bankrupt', playerId: p.id, creditorId: creditor?.id ?? null });

  checkExtraVictory(state, events);
  checkVictory(state, events, 'last_player');
}

function checkVictory(state: GameState, events: GameEvent[], reason: 'last_player'): void {
  if (state.phase === 'finished') return;
  const alive = state.players.filter((p) => !p.bankrupt);
  if (reason === 'last_player' && alive.length <= 1) {
    state.phase = 'finished';
    state.endReason = 'last_player';
    state.winnerId = alive[0]?.id;
    events.push({ type: 'game_over', winnerId: state.winnerId ?? -1, reason: 'last_player' });
  }
}

/**
 * Condições de vitória extras selecionadas no setup (múltiplas simultâneas),
 * checadas após cada mudança de posse: 3 grupos de cor completos ou todas as
 * companhias. A primeira ativada encerra a partida imediatamente.
 */
function checkExtraVictory(state: GameState, events: GameEvent[]): void {
  if (state.phase === 'finished') return;
  const modes = state.config.victoryModes;
  if (modes.length === 0) return;

  for (const p of state.players) {
    if (p.bankrupt) continue;
    for (const mode of modes) {
      if (mode === 'classic') continue;
      let triggered = false;
      if (mode === 'three_groups') {
        const groups = ALL_COLORS.filter((c) => ownsAllOfColor(state, p.id, c)).length;
        triggered = groups >= 3;
      } else if (mode === 'all_companies') {
        triggered = ownsAllCompanies(state, p.id);
      }
      if (triggered) {
        state.phase = 'finished';
        state.endReason = mode;
        state.winnerId = p.id;
        events.push({ type: 'game_over', winnerId: p.id, reason: mode });
        return;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Movimento e resolução de casas
// ---------------------------------------------------------------------------

function sendToJail(state: GameState, events: GameEvent[], p: Player): void {
  // regra clássica: o peão vai PARA a casa da prisão (posição 10),
  // sem passar pelo início (sem pró-labore)
  p.position = POS_JAIL;
  p.inJail = true;
  p.jailTurns = 0;
  state.turn.pendingExtraRoll = false;
  state.turn.doublesCount = 0;
  state.turn.jailAttempt = false;
  state.turn.stage = 'end';
  events.push({ type: 'went_to_jail', playerId: p.id });
}

function moveAndResolve(state: GameState, events: GameEvent[], p: Player, steps: number): void {
  const from = p.position;
  const to = (from + steps) % BOARD_SIZE;
  const passedStart = from + steps >= BOARD_SIZE;
  p.position = to;
  events.push({ type: 'player_moved', playerId: p.id, from, to, passedStart });

  if (passedStart) {
    p.cash += state.config.salary;
    events.push({ type: 'salary_collected', playerId: p.id, amount: state.config.salary });
  }

  resolveTile(state, events, p);
}

function resolveTile(state: GameState, events: GameEvent[], p: Player): void {
  const tile = getTile(p.position);

  switch (tile.type) {
    case 'start':
    case 'free':
    case 'jail_visit':
      events.push({ type: 'tile_nothing', playerId: p.id, tileId: tile.id });
      break;

    case 'profit':
      p.cash += PROFIT_AMOUNT;
      events.push({ type: 'payment', fromId: null, toId: p.id, amount: PROFIT_AMOUNT, reason: 'lucros_e_dividendos' });
      break;

    case 'tax':
      charge(state, events, p, TAX_AMOUNT, null, 'imposto_de_renda');
      break;

    case 'go_to_jail':
      sendToJail(state, events, p);
      break;

    case 'chance': {
      const card = drawCard(state, events, p);
      resolveCard(state, events, p, card);
      break;
  }

    case 'street':
    case 'company': {
      const owner = state.ownership[tile.id];
      if (owner == null) {
        if (p.cash >= (tile.price ?? 0)) {
          state.turn.stage = 'decision';
        } else {
          events.push({ type: 'cannot_afford', playerId: p.id, tileId: tile.id });
        }
      } else if (owner === p.id) {
        events.push({ type: 'tile_nothing', playerId: p.id, tileId: tile.id });
      } else {
        const dice = state.turn.dice ?? [1, 1];
        const amount = rentFor(state, tile.id, dice[0] + dice[1]);
        if (amount === 0) {
          // hipotecada: nada a pagar
          events.push({ type: 'tile_nothing', playerId: p.id, tileId: tile.id });
        } else {
          // estilo Business Tour: o aluguel é cobrado automaticamente na
          // pouso; depois o jogador ainda pode comprar o terreno do
          // adversário por 2× o preço listado (construções demolidas).
          charge(state, events, p, amount, owner, 'aluguel', tile.id);
          if (!p.bankrupt && state.phase === 'playing') {
            state.turn.stage = 'decision';
          }
        }
      }
      break;
    }
  }
}

/** Aluguel de uma propriedade. `diceSum` usado só pelas companhias. */
export function rentFor(state: GameState, tileId: number, diceSum: number): number {
  const tile = getTile(tileId);
  if (state.mortgages[tileId]) return 0;
  const owner = state.ownership[tileId];
  if (owner == null) return 0;

  if (tile.type === 'company') {
    const ownsAll = ownsAllCompanies(state, owner);
    return (tile.multiplier ?? 0) * diceSum * (ownsAll ? 2 : 1);
  }

  const b = state.buildings[tileId] ?? 0;
  if (b > 0) return tile.rents?.[b] ?? 0;

  // monopólio do grupo de cor dobra o aluguel base (sem construções)
  const ownsGroup = tile.color ? ownsAllOfColor(state, owner, tile.color) : false;
  return (tile.rents?.[0] ?? 0) * (ownsGroup ? 2 : 1);
}

// ---------------------------------------------------------------------------
// Cartas
// ---------------------------------------------------------------------------

function drawCard(state: GameState, events: GameEvent[], p: Player): Card {
  if (state.deck.length === 0) {
    state.deck = shuffle(state, state.discard);
    state.discard = [];
  }
  const cardId = state.deck.shift()!;
  state.discard.push(cardId);
  const card = CARDS[cardId]!;
  events.push({
    type: 'card_drawn',
    playerId: p.id,
    cardId: card.id,
    text: card.text,
    action: card.action,
  });
  return card;
}

function resolveCard(state: GameState, events: GameEvent[], p: Player, card: Card): void {
  const a = card.action;
  switch (a.kind) {
    case 'pay':
      charge(state, events, p, a.amount, null, 'carta');
      break;
    case 'receive':
      p.cash += a.amount;
      events.push({ type: 'payment', fromId: null, toId: p.id, amount: a.amount, reason: 'carta' });
      break;
    case 'jail_card':
      p.jailCards += 1;
      break;
    case 'go_to_jail':
      sendToJail(state, events, p);
      break;
    case 'go_to_start': {
      const from = p.position;
      p.position = POS_START;
      events.push({ type: 'player_moved', playerId: p.id, from, to: POS_START, passedStart: true });
      p.cash += state.config.salary;
      events.push({ type: 'salary_collected', playerId: p.id, amount: state.config.salary });
      break;
    }
    case 'roll_again':
      state.turn.pendingExtraRoll = true;
      break;
    case 'luck_or_reverse': {
      const d1 = rollDie(state);
      const d2 = rollDie(state);
      events.push({ type: 'dice_rolled', playerId: p.id, dice: [d1, d2], isDoubles: d1 === d2 });
      const sum = d1 + d2;
      if (sum % 2 === 0) {
        p.cash += a.amount;
        events.push({ type: 'payment', fromId: null, toId: p.id, amount: a.amount, reason: 'carta_sorte_par' });
      } else {
        charge(state, events, p, a.amount, null, 'carta_revés_ímpar');
      }
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Ações: rolagem e cadeia
// ---------------------------------------------------------------------------

function handleRoll(state: GameState, events: GameEvent[]): void {
  const p = assertMyTurn(state);
  assert(state.turn.stage === 'roll', 'wrong_stage', 'Agora não é hora de rolar os dados.');

  // consome uma rolagem extra pendente (duplas ou carta "jogue os dados novamente")
  const extraRoll = state.turn.pendingExtraRoll;
  state.turn.pendingExtraRoll = false;

  const d1 = rollDie(state);
  const d2 = rollDie(state);
  const isDoubles = d1 === d2;
  state.turn.dice = [d1, d2];
  events.push({ type: 'dice_rolled', playerId: p.id, dice: [d1, d2], isDoubles });

  if (p.inJail) {
    resolveJailRoll(state, events, p, d1, d2, isDoubles);
    return;
  }

  if (isDoubles) {
    state.turn.doublesCount += 1;
    if (state.turn.doublesCount >= MAX_DOUBLES) {
      sendToJail(state, events, p);
      return;
    }
  }

  moveAndResolve(state, events, p, d1 + d2);

  if (state.phase === 'finished' || p.bankrupt) {
    state.turn.stage = 'end';
    return;
  }

  // rolagem extra merecida: duplas ou carta "jogue os dados novamente"
  const deservedExtra = !p.inJail && (isDoubles || extraRoll || state.turn.pendingExtraRoll);

  if (state.turn.stage === 'decision') {
    // BUY/DECLINE decidem o próximo stage (advanceAfterDecision consome a pendência)
    state.turn.pendingExtraRoll = deservedExtra;
    return;
  }

  state.turn.stage = deservedExtra ? 'roll' : 'end';
}

function resolveJailRoll(
  state: GameState,
  events: GameEvent[],
  p: Player,
  d1: number,
  d2: number,
  isDoubles: boolean,
): void {
  if (isDoubles) {
    p.inJail = false;
    p.jailTurns = 0;
    state.turn.jailAttempt = false;
    events.push({ type: 'jail_left', playerId: p.id, method: 'doubles' });
    moveAndResolve(state, events, p, d1 + d2);
    // sair da cadeia por duplas não dá rolagem extra
    if (state.phase === 'finished' || p.bankrupt) state.turn.stage = 'end';
    else if (state.turn.stage !== 'decision') state.turn.stage = 'end';
    return;
  }

  p.jailTurns += 1;

  if (p.jailTurns >= MAX_JAIL_TURNS) {
    // 3 turnos: paga a fiança à força e anda
    const paid = charge(state, events, p, state.config.jailFine, null, 'fiança_cadeia');
    state.turn.jailAttempt = false;
    // se não conseguiu pagar (ou faliu tentando), encerra o turno
    if (!paid || p.bankrupt) {
      state.turn.stage = 'end';
      return;
    }
    p.inJail = false;
    p.jailTurns = 0;
    events.push({ type: 'jail_left', playerId: p.id, method: 'three_turns' });
    moveAndResolve(state, events, p, d1 + d2);
    if (state.phase === 'finished' || p.bankrupt) state.turn.stage = 'end';
    else if (state.turn.stage !== 'decision') state.turn.stage = 'end';
    return;
  }

  events.push({ type: 'jail_still', playerId: p.id, jailTurns: p.jailTurns });
  state.turn.jailAttempt = false;
  state.turn.stage = 'end';
}

function handlePayJailFine(state: GameState, events: GameEvent[]): void {
  const p = assertMyTurn(state);
  assert(state.turn.stage === 'roll', 'wrong_stage', 'Só é possível pagar fiança na fase de rolagem.');
  assert(p.inJail, 'not_in_jail', 'O jogador não está na cadeia.');

  const paid = charge(state, events, p, state.config.jailFine, null, 'fiança_cadeia');
  if (paid) {
    p.inJail = false;
    p.jailTurns = 0;
    events.push({ type: 'jail_left', playerId: p.id, method: 'fine' });
    // stage continua 'roll': agora o jogador rola e anda normalmente
  } else {
    state.turn.stage = 'end';
  }
}

function handleUseJailCard(state: GameState, events: GameEvent[]): void {
  const p = assertMyTurn(state);
  assert(state.turn.stage === 'roll', 'wrong_stage', 'Só é possível usar o cartão na fase de rolagem.');
  assert(p.inJail, 'not_in_jail', 'O jogador não está na cadeia.');
  assert(p.jailCards > 0, 'no_jail_card', 'O jogador não tem o cartão "se livrar da prisão".');

  p.jailCards -= 1;
  p.inJail = false;
  p.jailTurns = 0;
  events.push({ type: 'jail_left', playerId: p.id, method: 'card' });
}

// ---------------------------------------------------------------------------
// Ações: compra / decisão
// ---------------------------------------------------------------------------

function handleBuy(state: GameState, events: GameEvent[]): void {
  const p = assertMyTurn(state);
  assert(state.turn.stage === 'decision', 'wrong_stage', 'Não há propriedade para comprar agora.');

  const tile = getTile(p.position);
  assert(tile.type === 'street' || tile.type === 'company', 'not_buyable', 'Esta casa não é vendável.');
  assert(state.ownership[tile.id] == null, 'already_owned', 'Propriedade já tem dono.');
  const price = tile.price ?? 0;
  assert(p.cash >= price, 'cannot_afford', 'Saldo insuficiente para comprar.');

  p.cash -= price;
  state.ownership[tile.id] = p.id;
  events.push({ type: 'property_purchased', playerId: p.id, tileId: tile.id, price });
  checkExtraVictory(state, events);
  advanceAfterDecision(state, events);
}

function handleDecline(state: GameState, events: GameEvent[]): void {
  const p = assertMyTurn(state);
  assert(state.turn.stage === 'decision', 'wrong_stage', 'Não há decisão de compra pendente.');

  const pending = pendingDecision(state);
  if (pending?.kind === 'buy') {
    events.push({ type: 'purchase_declined', playerId: p.id, tileId: p.position });
  }
  // terreno de adversário: o aluguel já foi cobrado na pouso; recusar a
  // compra apenas segue em frente (compra 2× continua opcional).
  advanceAfterDecision(state, events);
}

/**
 * Compra a propriedade de um adversário em que o jogador está pisando
 * (estilo Business Tour): paga 2× o preço listado ao antigo dono; as
 * construções são demolidas sem compensação e voltam ao banco.
 */
function handleBuyFromPlayer(state: GameState, events: GameEvent[]): void {
  const p = assertMyTurn(state);
  assert(state.turn.stage === 'decision', 'wrong_stage', 'Não há decisão de compra pendente.');

  const pending = pendingDecision(state);
  if (pending?.kind !== 'opponent_property') {
    throw new EngineError('not_opponent_property', 'Você não está em propriedade de adversário.');
  }

  const tile = getTile(p.position);
  const owner = state.ownership[tile.id];
  if (owner == null) {
    throw new EngineError('already_owned', 'Propriedade já é do banco.');
  }
  assert(!state.mortgages[tile.id], 'mortgaged', 'Propriedade hipotecada não pode ser comprada.');

  const price = Math.round((tile.price ?? 0) * BUY_FROM_PLAYER_RATIO);
  assert(p.cash >= price, 'cannot_afford', 'Saldo insuficiente para comprar a propriedade.');

  // construções voltam ao banco sem compensação ao antigo dono
  const b = state.buildings[tile.id] ?? 0;
  if (b > 0) {
    if (b === MAX_BUILDINGS) {
      // hotel ocupa 1 vaga do banco e 0 casas (as 4 casas voltaram ao banco
      // quando o hotel foi erguido) — apenas devolve a vaga do hotel
      state.bank.hotels += 1;
    } else {
      state.bank.houses += b;
    }
    state.buildings[tile.id] = 0;
  }

  const seller = playerById(state, owner);
  p.cash -= price;
  if (seller) seller.cash += price;
  state.ownership[tile.id] = p.id;

  events.push({
    type: 'property_bought_from_player',
    playerId: p.id,
    tileId: tile.id,
    price,
    sellerId: owner,
    demolished: b,
  });
  checkExtraVictory(state, events);
  advanceAfterDecision(state, events);
}

/**
 * Decisão pendente do stage 'decision' (null fora do stage ou sem decisão).
 * Consumida pela UI e pelos bots.
 */
export function pendingDecision(state: GameState): PendingDecision | null {
  if (state.phase !== 'playing' || state.turn.stage !== 'decision') return null;
  const p = currentPlayer(state);
  if (p.bankrupt) return null;
  const tile = getTile(p.position);
  if (tile.type !== 'street' && tile.type !== 'company') return null;

  const price = tile.price ?? 0;
  const owner = state.ownership[tile.id];
  if (owner == null) {
    return { kind: 'buy', tileId: tile.id, price, afford: p.cash >= price };
  }
  if (owner === p.id) return null;

  const dice = state.turn.dice ?? [1, 1];
  const rent = rentFor(state, tile.id, dice[0] + dice[1]);
  if (rent <= 0) return null; // hipotecada: nada a decidir
  const buyPrice = Math.round(price * BUY_FROM_PLAYER_RATIO);
  return {
    kind: 'opponent_property',
    tileId: tile.id,
    price,
    buyPrice,
    rent,
    afford: p.cash >= buyPrice,
  };
}

function advanceAfterDecision(state: GameState, events: GameEvent[]): void {
  const p = currentPlayer(state);
  if (state.phase === 'finished' || p.bankrupt) {
    state.turn.stage = 'end';
    return;
  }
  if (state.turn.pendingExtraRoll && !p.inJail) {
    state.turn.pendingExtraRoll = false;
    state.turn.stage = 'roll';
  } else {
    state.turn.stage = 'end';
  }
}
// ---------------------------------------------------------------------------
// Ações: construção, venda, hipoteca
// ---------------------------------------------------------------------------

function handleBuild(state: GameState, events: GameEvent[], tileId: number, count: number): void {
  const p = assertMyTurn(state);
  const tile = getTile(tileId);
  assert(tile.type === 'street', 'not_street', 'Só é possível construir em propriedades.');
  assert(count >= 1, 'bad_count', 'Número de construções inválido.');
  assert(state.ownership[tileId] === p.id, 'not_owner', 'Você não é o dono desta propriedade.');
  assert(p.position === tileId, 'not_on_tile', 'Você só pode construir no terreno em que está pisando.');
  assert(!state.mortgages[tileId], 'mortgaged', 'Propriedade hipotecada não pode construir.');
  const color = tile.color;
  if (color === undefined) {
    throw new EngineError('not_street', 'Só é possível construir em propriedades.');
  }

  const group = tilesOfColor(color);
  const housePrice = tile.housePrice ?? 0;
  let built = 0;

  for (let i = 0; i < count; i++) {
    const b = state.buildings[tileId] ?? 0;
    assert(b < MAX_BUILDINGS, 'max_buildings', 'Número máximo de construções atingido.');

    if (b === MAX_BUILDINGS - 1) {
      // Hotel (5º nível): exige o grupo de cor completo (regra da casa).
      assert(ownsAllOfColor(state, p.id, color), 'no_monopoly', 'Para construir um hotel é preciso ter todo o grupo de cor.');
      // grupo sem hipotecas (regra clássica)
      for (const gid of tilesOfColor(color)) {
        assert(!state.mortgages[gid], 'group_mortgaged', 'Hipotecas no grupo impedem construir o hotel.');
      }
    }
    // Equilíbrio entre os terrenos do MESMO grupo que o jogador possui
    // (casas podem ser construídas sem o grupo completo).
    const myGroup = group.filter((g) => state.ownership[g] === p.id);
    const minInGroup = Math.min(...myGroup.map((g) => state.buildings[g] ?? 0));
    assert(b === minInGroup, 'unbalanced', 'Regra de equilíbrio: construa uniformemente no grupo.');
    assert(p.cash >= housePrice, 'cannot_afford', 'Saldo insuficiente para construir.');

    if (b === MAX_BUILDINGS - 1) {
      // 4 casas → hotel
      assert(state.bank.hotels >= 1, 'no_hotels', 'O banco não tem prédios disponíveis.');
      state.bank.hotels -= 1;
      state.bank.houses += 4; // devolve as 4 casas
    } else {
      assert(state.bank.houses >= 1, 'no_houses', 'O banco não tem casas disponíveis.');
      state.bank.houses -= 1;
    }

    p.cash -= housePrice;
    state.buildings[tileId] = b + 1;
    built++;
  }

  events.push({
    type: 'building_built',
    playerId: p.id,
    tileId,
    count: built,
    total: state.buildings[tileId] ?? 0,
  });
}

function handleSellBuilding(state: GameState, events: GameEvent[], tileId: number, count: number): void {
  const p = assertMyTurn(state);
  const tile = getTile(tileId);
  assert(tile.type === 'street', 'not_street', 'Só é possível vender construções de propriedades.');
  assert(count >= 1, 'bad_count', 'Número de construções inválido.');
  assert(state.ownership[tileId] === p.id, 'not_owner', 'Você não é o dono desta propriedade.');

  const b = state.buildings[tileId] ?? 0;
  assert(b > 0, 'no_buildings', 'Não há construções para vender.');

  const group = tile.color ? tilesOfColor(tile.color).filter((g) => state.ownership[g] === p.id) : [tileId];
  const maxInGroup = Math.max(...group.map((g) => state.buildings[g] ?? 0));
  assert(b === maxInGroup, 'unbalanced', 'Venda uniforme: venda primeiro do terreno com mais construções.');

  const housePrice = tile.housePrice ?? 0;
  let sold = 0;
  for (let i = 0; i < count; i++) {
    const cur = state.buildings[tileId] ?? 0;
    if (cur <= 0) break;
    if (cur === MAX_BUILDINGS) {
      assert(state.bank.houses >= 4, 'no_houses', 'O banco não tem 4 casas para rebaixar o hotel.');
    }
    sellOneBuilding(state, events, p, tileId, housePrice);
    sold++;
  }
  assert(sold > 0, 'no_buildings', 'Não há construções para vender.');
}

function handleMortgage(state: GameState, events: GameEvent[], tileId: number): void {
  const p = assertMyTurn(state);
  const tile = getTile(tileId);
  assert(tile.type === 'street' || tile.type === 'company', 'not_property', 'Casa não hipotecável.');
  assert(state.ownership[tileId] === p.id, 'not_owner', 'Você não é o dono desta propriedade.');
  assert(!state.mortgages[tileId], 'already_mortgaged', 'Propriedade já está hipotecada.');

  if (tile.type === 'street' && tile.color) {
    for (const gid of tilesOfColor(tile.color)) {
      assert((state.buildings[gid] ?? 0) === 0, 'group_has_buildings', 'Venda as construções do grupo antes de hipotecar.');
    }
  }

  const amount = Math.round((tile.price ?? 0) * MORTGAGE_RATIO);
  state.mortgages[tileId] = true;
  p.cash += amount;
  events.push({ type: 'mortgaged', playerId: p.id, tileId, amount });
}

function handleUnmortgage(state: GameState, events: GameEvent[], tileId: number): void {
  const p = assertMyTurn(state);
  const tile = getTile(tileId);
  assert(state.ownership[tileId] === p.id, 'not_owner', 'Você não é o dono desta propriedade.');
  assert(state.mortgages[tileId] === true, 'not_mortgaged', 'Propriedade não está hipotecada.');

  const mortgageValue = Math.round((tile.price ?? 0) * MORTGAGE_RATIO);
  const cost = Math.round(mortgageValue * (1 + UNMORTGAGE_INTEREST));
  assert(p.cash >= cost, 'cannot_afford', 'Saldo insuficiente para resgatar a hipoteca.');

  p.cash -= cost;
  state.mortgages[tileId] = false;
  events.push({ type: 'unmortgaged', playerId: p.id, tileId, amount: cost });
}

// ---------------------------------------------------------------------------
// Ações: fim de turno
// ---------------------------------------------------------------------------

function handleEndTurn(state: GameState, events: GameEvent[]): void {
  // Nota: NÃO usa assertMyTurn — a falência no meio do próprio turno exige um
  // END_TURN para a vez passar adiante (o bloco abaixo já pula os falidos).
  const p = currentPlayer(state);
  assert(state.turn.stage === 'end', 'wrong_stage', 'Resolva a jogada atual antes de encerrar o turno.');

  events.push({ type: 'turn_ended', playerId: p.id });
  state.turnCount += 1;

  const n = state.players.length;
  let next = state.turn.playerId;
  do {
    next = (next + 1) % n;
  } while (state.players[next]?.bankrupt);

  const nextPlayer = state.players[next]!;
  if (next <= state.turn.playerId) {
    state.turn.round += 1;
  }

  state.turn = {
    playerId: nextPlayer.id,
    round: state.turn.round,
    stage: 'roll',
    doublesCount: 0,
    pendingExtraRoll: false,
    jailAttempt: false,
  };
  events.push({ type: 'turn_started', playerId: nextPlayer.id, round: state.turn.round });
}

// ---------------------------------------------------------------------------
// Ações: tempo da partida esgotado (relógio da camada web)
// ---------------------------------------------------------------------------

function handleMatchTimeout(state: GameState, events: GameEvent[]): void {
  // Maior fortuna (dinheiro + bens) entre os vivos vence.
  let richest = state.players.find((pl) => !pl.bankrupt) ?? state.players[0]!;
  for (const pl of state.players) {
    if (pl.bankrupt) continue;
    if (netWorth(state, pl) > netWorth(state, richest)) richest = pl;
  }
  state.phase = 'finished';
  state.endReason = 'time_limit';
  state.winnerId = richest.id;
  events.push({ type: 'game_over', winnerId: richest.id, reason: 'time_limit' });
}

// reexport para conveniência
export { BOARD };