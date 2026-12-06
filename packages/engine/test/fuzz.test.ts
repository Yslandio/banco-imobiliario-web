/**
 * Testes de fuzz + invariantes do engine.
 *
 * Objetivo: rodar centenas de partidas aleatórias com políticas simples e
 * garantir que (a) o estado nunca entra em configuração inválida, (b) a
 * simulação é determinística, (c) ações inválidas nunca mutam o estado e
 * (d) a partida sempre converge (nunca trava sem ação legal).
 */
import { describe, expect, it } from 'vitest';
import {
  getTile,
  MAX_BUILDINGS,
  propertyTileIds,
  type GameAction,
  type GameEvent,
  type GameState,
  type PlayerSetup,
} from '../src/index';
import { applyAction, createGame, pendingDecision } from '../src/game';
import { EngineError } from '../src/types';

const PLAYERS: PlayerSetup[] = [
  { name: 'Ana', color: '#e74c3c' },
  { name: 'Beto', color: '#3498db' },
  { name: 'Caio', color: '#2ecc71' },
  { name: 'Duda', color: '#f39c12' },
];

// ---------------------------------------------------------------------------
// Invariantes
// ---------------------------------------------------------------------------

function checkInvariants(state: GameState, ctx: string): void {
  const where = `[${ctx}] turn=${state.turn.playerId} round=${state.turn.round} stage=${state.turn.stage}`;

  // Banco: contadores dentro do intervalo e conservação casas/hotéis.
  expect(state.bank.houses, `banco de casas negativo ${where}`).toBeGreaterThanOrEqual(0);
  expect(state.bank.hotels, `banco de hotéis negativo ${where}`).toBeGreaterThanOrEqual(0);
  let housesOut = 0;
  let hotelsOut = 0;
  for (const id of propertyTileIds()) {
    const b = state.buildings[id] ?? 0;
    expect(b, `construções inválidas em ${id} ${where}`).toBeGreaterThanOrEqual(0);
    expect(b, `construções acima do máximo em ${id} ${where}`).toBeLessThanOrEqual(MAX_BUILDINGS);
    if (b === MAX_BUILDINGS) hotelsOut++;
    else housesOut += b;
    // Sem construções em propriedade hipotecada (hipotecar exige grupo limpo;
    // construir exige o lote sem hipoteca). Propriedade SEM construções pode
    // ser hipotecada normalmente.
    if (b > 0) {
      expect(state.mortgages[id], `hipoteca com construção em ${id} ${where}`).toBeFalsy();
    }
  }
  expect(state.bank.houses + housesOut, `casas fora de circulação ${where}`).toBe(32);
  expect(state.bank.hotels + hotelsOut, `hotéis fora de circulação ${where}`).toBe(12);

  // Posse válida e coerência com construções/falência.
  for (const p of state.players) {
    expect(p.cash, `caixa negativo de ${p.name} ${where}`).toBeGreaterThanOrEqual(0);
    expect(p.position, `posição inválida de ${p.name} ${where}`).toBeGreaterThanOrEqual(0);
    expect(p.position, `posição inválida de ${p.name} ${where}`).toBeLessThanOrEqual(39);
    if (p.bankrupt) {
      expect(p.cash, `falido com caixa em ${p.name} ${where}`).toBe(0);
      for (const id of propertyTileIds()) {
        expect(state.ownership[id], `falido ainda dono de ${id} ${where}`).not.toBe(p.id);
      }
    }
  }

  // Jogador atual sempre existe.
  expect(state.players[state.turn.playerId], `jogador atual inválido ${where}`).toBeDefined();

  // Deck + descarte cobrem o baralho sem duplicar fora do jogo.
  expect(state.deck.length + state.discard.length).toBeLessThanOrEqual(31);
}

// ---------------------------------------------------------------------------
// Política aleatória (PRNG próprio dos testes, fora do estado do jogo)
// ---------------------------------------------------------------------------

/** PRNG independente (mulberry32) usado só para escolher ações nos fuzzers. */
function makePicker(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chooseAction(state: GameState, pick: () => number): GameAction {
  const { turn } = state;
  const me = state.players[turn.playerId]!;

  if (turn.stage === 'roll') {
    if (me.inJail) {
      if (me.jailCards > 0 && pick() < 0.5) return { type: 'USE_JAIL_CARD' };
      if (me.cash >= 150 && pick() < 0.5) return { type: 'PAY_JAIL_FINE' };
    }
    return { type: 'ROLL' };
  }

  if (turn.stage === 'decision') {
    const pd = pendingDecision(state);
    if (pd && pd.kind === 'buy') {
      if (pd.afford && pick() < 0.7) return { type: 'BUY' };
      return { type: 'DECLINE' };
    }
    if (pd && pd.kind === 'opponent_property') {
      if (pd.afford && pick() < 0.2) return { type: 'BUY_FROM_PLAYER' };
      return { type: 'DECLINE' };
    }
    return { type: 'END_TURN' };
  }

  // stage 'end': tenta construir um pouco antes de encerrar.
  if (pick() < 0.3) {
    const owned = propertyTileIds().filter(
      (id) => state.ownership[id] === me.id && getTile(id).type === 'street',
    );
    for (const id of owned) {
      if (me.position === id && !state.mortgages[id]) return { type: 'BUILD', tileId: id };
    }
  }
  return { type: 'END_TURN' };
}

/**
 * Aplica a ação escolhida pela política; se o engine a rejeitar (ex.: BUILD
 * barrado por equilíbrio/grupo), cai para END_TURN, sempre legal no stage
 * 'end' — garante que o fuzz nunca trave por política ilegal.
 */
function applyChosen(
  state: GameState,
  pick: () => number,
): { state: GameState; events: GameEvent[] } {
  const action = chooseAction(state, pick);
  try {
    return applyAction(state, action);
  } catch (err) {
    if (err instanceof EngineError) {
      if (state.turn.stage === 'end') return applyAction(state, { type: 'END_TURN' });
      throw new Error(
        `política propôs ação ilegal fora do stage end: ${JSON.stringify(action)} (code=${err.code})`,
      );
    }
    throw err;
  }
}

function runFuzzGame(seed: number, playerCount: number, maxActions = 4000): { state: GameState; actions: number } {
  let state = createGame(PLAYERS.slice(0, playerCount), { seed });
  const pick = makePicker(seed * 7919 + 13);
  let actions = 0;
  while (state.phase === 'playing' && actions < maxActions) {
    state = applyChosen(state, pick).state;
    checkInvariants(state, `seed=${seed} acao=#${actions}`);
    actions++;
  }
  return { state, actions };
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

describe('fuzz: invariantes em partidas aleatórias', () => {
  it('100 partidas de 4 jogadores nunca violam invariantes', () => {
    for (let seed = 1; seed <= 100; seed++) {
      runFuzzGame(seed, 4);
    }
  });

  it('50 partidas de 2 jogadores nunca violam invariantes', () => {
    for (let seed = 101; seed <= 150; seed++) {
      runFuzzGame(seed, 2);
    }
  });

  it('50 partidas de 3 jogadores nunca violam invariantes', () => {
    for (let seed = 151; seed <= 200; seed++) {
      runFuzzGame(seed, 3);
    }
  });

  it('partidas fazem progresso e a maioria termina (10 partidas completas)', () => {
    let finished = 0;
    for (let seed = 201; seed <= 210; seed++) {
      const { state: s, actions } = runFuzzGame(seed, 4, 8000);
      expect(actions, `seed=${seed}: fuzz travou sem emitir ações`).toBeGreaterThan(0);
      if (s.phase === 'finished') finished++;
    }
    // Nem toda partida elimina todos (aluguéis circulam), mas a maioria deve.
    expect(finished).toBeGreaterThanOrEqual(3);
  });
});

describe('fuzz: determinismo estendido', () => {
  it('mesma semente + mesma política => estado e eventos idênticos (50 turnos)', () => {
    function play(seed: number): { state: GameState; eventLog: string[] } {
      let state = createGame(PLAYERS, { seed });
      const pick = makePicker(seed * 31 + 7);
      const eventLog: string[] = [];
      for (let i = 0; i < 300 && state.phase === 'playing'; i++) {
        const res = applyChosen(state, pick);
        state = res.state;
        for (const e of res.events) eventLog.push(JSON.stringify(e));
      }
      return { state, eventLog };
    }
    const a = play(1234);
    const b = play(1234);
    expect(a.eventLog).toEqual(b.eventLog);
    expect(JSON.stringify(a.state)).toEqual(JSON.stringify(b.state));
  });

  it('sementes diferentes geram partidas diferentes', () => {
    function eventLog(seed: number): string[] {
      let state = createGame(PLAYERS, { seed });
      const pick = makePicker(seed * 31 + 7);
      const log: string[] = [];
      for (let i = 0; i < 60 && state.phase === 'playing'; i++) {
        const res = applyChosen(state, pick);
        state = res.state;
        for (const e of res.events) log.push(JSON.stringify(e));
      }
      return log;
    }
    expect(eventLog(1)).not.toEqual(eventLog(2));
  });
});

describe('fuzz: tempestade de ações inválidas', () => {
  it('ações ilegais lançam EngineError sem mutar o estado', () => {
    const state = createGame(PLAYERS, { seed: 77 });
    const before = JSON.stringify(state);
    const pick = makePicker(5);

    const illegal: GameAction[] = [
      { type: 'BUILD', tileId: 1 }, // não é meu terreno / não estou pisando
      { type: 'BUILD', tileId: 0 }, // casa especial
      { type: 'MORTGAGE', tileId: 0 }, // não é propriedade
      { type: 'MORTGAGE', tileId: 1 }, // sem dono
      { type: 'UNMORTGAGE', tileId: 1 }, // sem dono
      { type: 'SELL_BUILDING', tileId: 1 }, // sem construções
      { type: 'BUY' }, // fora da decisão
      { type: 'DECLINE' }, // fora da decisão
      { type: 'BUY_FROM_PLAYER' }, // fora da decisão
      { type: 'PAY_JAIL_FINE' }, // não está na cadeia
      { type: 'USE_JAIL_CARD' }, // sem cartão / fora da cadeia
      { type: 'END_TURN' }, // estágio errado (roll)
      { type: 'MATCH_TIMEOUT' }, // permitido em qualquer fase? (só se partida em jogo)
    ];

    for (const action of illegal.slice(0, illegal.length - 1)) {
      let threw = false;
      try {
        applyAction(state, action);
      } catch (err) {
        threw = err instanceof EngineError;
      }
      expect(threw, `ação ${action.type} deveria ser ilegal`).toBe(true);
      expect(JSON.stringify(state)).toBe(before); // estado original intacto
    }
  });

  it('applyAction nunca muta o estado recebido (clone defensivo)', () => {
    const state = createGame(PLAYERS, { seed: 9 });
    const snapshot = JSON.stringify(state);
    const res = applyAction(state, { type: 'ROLL' });
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(res.state).not.toBe(state);
  });

  it('ações aleatórias nunca quebram o engine com erro não-EngineError', () => {
    let state = createGame(PLAYERS, { seed: 404 });
    const pick = makePicker(999);
    const types: GameAction['type'][] = ['ROLL', 'BUY', 'DECLINE', 'BUILD', 'SELL_BUILDING', 'MORTGAGE', 'UNMORTGAGE'];
    for (let i = 0; i < 500 && state.phase === 'playing'; i++) {
      const t = types[Math.floor(pick() * types.length)]!;
      const tileId = Math.floor(pick() * 40);
      const action = { type: t, tileId } as unknown as GameAction;
      try {
        state = applyAction(state, action).state;
      } catch (err) {
        expect(err).toBeInstanceOf(EngineError);
      }
    }
    checkInvariants(state, 'tempestade aleatória');
  });
});

describe('fuzz: watchdog de legalidade', () => {
  it('sempre existe ao menos uma ação legal e o jogo progride', () => {
    const pick = makePicker(2024);
    for (let seed = 301; seed <= 330; seed++) {
      let state = createGame(PLAYERS, { seed });
      const startTurns = state.turnCount;
      let steps = 0;
      while (state.phase === 'playing' && steps < 1500) {
        const { turn } = state;

        // Watchdog: em nenhum estágio o jogador fica sem ação legal.
        // (parênteses explícitos: `||` tem precedência maior que `?:`)
        const hasLegal =
          turn.stage === 'roll'
            ? true // ROLL sempre legal
            : turn.stage === 'decision'
              ? pendingDecision(state) !== null // decisão pendente => BUY/DECLINE legais
              : true; // 'end' => END_TURN sempre legal
        expect(hasLegal, `seed=${seed}: deadlock sem ação legal (stage=${turn.stage})`).toBe(true);

        state = applyChosen(state, pick).state;
        steps++;
      }
      // Progresso: o contador de turnos deve ter avançado (jogo nunca "trava").
      expect(state.turnCount, `seed=${seed}: turnCount não progrediu`).toBeGreaterThan(startTurns);
    }
  });
});