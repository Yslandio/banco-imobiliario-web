import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/cards';
import { EngineError, type ActionResult, type GameEvent, type GameState } from '../src/types';
import { applyAction, createGame, netWorth, pendingDecision, type PlayerSetup } from '../src/game';
import { rollDie } from '../src/rng';

const TWO_PLAYERS: PlayerSetup[] = [
  { name: 'Ana', color: '#e74c3c' },
  { name: 'Beto', color: '#3498db' },
];

/** Prevê a próxima rolagem usando um PRNG espelho (mesmo estado do jogo). */
function predictDice(state: GameState): [number, number] {
  const mirror = { rngState: state.rngState };
  return [rollDie(mirror), rollDie(mirror)];
}

/** Procura uma semente cuja próxima rolagem satisfaça `pred`. */
function findSeed(pred: (d1: number, d2: number) => boolean, max = 200000): number {
  for (let seed = 1; seed <= max; seed++) {
    const g = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(g);
    if (pred(d1, d2)) return seed;
  }
  throw new Error(`nenhuma semente satisfaz ${pred}`);
}

function expectEngineError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(EngineError);
    expect((e as EngineError).code).toBe(code);
    return;
  }
  throw new Error(`esperava EngineError '${code}'`);
}

// ---------------------------------------------------------------------------
describe('createGame', () => {
  it('rejeita menos de 2 ou mais de 4 jogadores', () => {
    expectEngineError(() => createGame([TWO_PLAYERS[0]!]), 'bad_player_count');
    expectEngineError(
      () =>
        createGame([
          { name: 'a', color: 'x' },
          { name: 'b', color: 'y' },
          { name: 'c', color: 'z' },
          { name: 'd', color: 'w' },
          { name: 'e', color: 'v' },
        ]),
      'bad_player_count',
    );
  });

  it('estado inicial correto', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    expect(s.players).toHaveLength(2);
    for (const p of s.players) {
      expect(p.cash).toBe(1500);
      expect(p.position).toBe(0);
      expect(p.inJail).toBe(false);
      expect(p.bankrupt).toBe(false);
    }
    expect(s.phase).toBe('playing');
    expect(s.turn.stage).toBe('roll');
    expect(s.turn.playerId).toBe(0);
    expect(s.bank).toEqual({ houses: 32, hotels: 12 });
    // baralho: permutação de 0..30
    expect([...s.deck].sort((a, b) => a - b)).toEqual(Array.from({ length: 31 }, (_, i) => i));
    // todas as propriedades sem dono
    for (const id of [1, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14, 15, 17, 19, 21, 23, 25, 26, 28, 29, 31, 32, 33, 34, 35, 36, 38, 39]) {
      expect(s.ownership[id]).toBeNull();
      expect(s.buildings[id]).toBe(0);
      expect(s.mortgages[id]).toBe(false);
    }
  });

  it('mesma semente => partida idêntica (determinismo)', () => {
    const a = createGame(TWO_PLAYERS, { seed: 777 });
    const b = createGame(TWO_PLAYERS, { seed: 777 });
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });

  it('configurações diferentes são aplicadas', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1, startingCash: 3000, salary: 400, jailFine: 100 });
    expect(s.players[0]!.cash).toBe(3000);
    expect(s.config.salary).toBe(400);
    expect(s.config.jailFine).toBe(100);
  });
});

// ---------------------------------------------------------------------------
describe('ROLAR e movimento', () => {
  it('anda a soma dos dados previstos', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const [d1, d2] = predictDice(s);
    const { state, events } = applyAction(s, { type: 'ROLL' });
    const moved = events.find((e) => e.type === 'player_moved');
    expect(moved).toBeDefined();
    expect(moved).toMatchObject({ playerId: 0, from: 0, to: (d1 + d2) % 40 });
    expect(state.players[0]!.position).toBe((d1 + d2) % 40);
    const dice = events.find((e) => e.type === 'dice_rolled');
    expect(dice).toMatchObject({ dice: [d1, d2] });
  });

  it('pró-labore ao passar pelo início', () => {
    // posição 38: qualquer soma >= 2 passa pelo início
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 38;
    const { state, events } = applyAction(s, { type: 'ROLL' });
    const salary = events.find((e) => e.type === 'salary_collected');
    expect(salary).toMatchObject({ playerId: 0, amount: 200 });
    // alvo 38+sum >= 40 sempre => passou do início
    expect(events.find((e) => e.type === 'player_moved')).toMatchObject({ passedStart: true });
    // caixa = 1500 + 200 - efeitos da casa de pouso (se houver)
    const landed = state.players[0]!.position;
    const payments = events.filter(
      (e): e is Extract<GameEvent, { type: 'payment' }> =>
        e.type === 'payment' && e.fromId === 0,
    );
    const gains = events.filter(
      (e): e is Extract<GameEvent, { type: 'payment' }> =>
        e.type === 'payment' && e.toId === 0 && e.reason !== 'carta',
    );
    let expected = 1700;
    for (const p of payments) expected -= p.amount;
    for (const g of gains) if (g.reason === 'lucros_e_dividendos') expected += g.amount;
    expect(state.players[0]!.cash).toBe(expected);
    expect(landed).toBe((38 + d1 + d2) % 40);
  });

  it('dupla dá rolagem extra (stage volta para roll)', () => {
    // (1,1) em posição 0 => pouso na casa 2 (Sorte ou Revés);
    // filtramos carta "vai para a prisão" para não alterar o stage
    const seed = findSeed(
      (d1, d2) => {
        if (d1 !== d2 || d1 !== 1) return false;
        const g = createGame(TWO_PLAYERS, { seed: 0 });
        return true;
      },
    );
    void seed;
    // busca dedicada: (1,1) e carta pouso != go_to_jail
    let found = -1;
    for (let sd = 1; sd <= 200000; sd++) {
      const g = createGame(TWO_PLAYERS, { seed: sd });
      const [a, b] = predictDice(g);
      if (a !== 1 || b !== 1) continue;
      const card = CARDS[g.deck[0]!]!;
      if (card.action.kind === 'go_to_jail') continue;
      found = sd;
      break;
    }
    expect(found).toBeGreaterThan(0);
    const s = createGame(TWO_PLAYERS, { seed: found });
    const { state } = applyAction(s, { type: 'ROLL' });
    expect(state.turn.doublesCount).toBe(1);
    expect(state.turn.stage).toBe('roll'); // rolagem extra pendente
  });

  it('três duplas seguidas => cadeia', () => {
    const seed = findSeed((d1, d2) => d1 === 2 && d2 === 2);
    const s = createGame(TWO_PLAYERS, { seed });
    s.players[0]!.position = 36;
    s.turn.doublesCount = 2;
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(events.some((e) => e.type === 'went_to_jail')).toBe(true);
    expect(state.players[0]!.inJail).toBe(true);
    expect(state.players[0]!.position).toBe(10);
    expect(state.players[0]!.cash).toBe(1500); // não andou nem recebeu pró-labore
    expect(state.turn.stage).toBe('end');
  });
});

// ---------------------------------------------------------------------------
describe('comprar / recusar', () => {
  it('compra propriedade sem dono', () => {
    // pouso na casa 3 (Av. Presidente Vargas, 60): soma = 3
    const seed = findSeed((d1, d2) => d1 + d2 === 3);
    const s = createGame(TWO_PLAYERS, { seed });
    const { state: mid } = applyAction(s, { type: 'ROLL' });
    expect(mid.turn.stage).toBe('decision');
    expect(mid.players[0]!.position).toBe(3);

    const { state, events } = applyAction(mid, { type: 'BUY' });
    expect(state.ownership[3]).toBe(0);
    expect(state.players[0]!.cash).toBe(1440);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'property_purchased', playerId: 0, tileId: 3, price: 60 }),
    );
    expect(state.turn.stage).toBe('end');
  });

  it('recusa propriedade', () => {
    const seed = findSeed((d1, d2) => d1 + d2 === 3);
    const s = createGame(TWO_PLAYERS, { seed });
    const { state: mid } = applyAction(s, { type: 'ROLL' });
    const { state, events } = applyAction(mid, { type: 'DECLINE' });
    expect(state.ownership[3]).toBeNull();
    expect(events.some((e) => e.type === 'purchase_declined')).toBe(true);
    expect(state.turn.stage).toBe('end');
  });

  it('sem dinheiro para comprar => cannot_afford', () => {
    // pouso na casa 17 (Interlagos, 350) com caixa de 100
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    s.players[0]!.cash = 100;
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 17 - (d1 + d2);
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(events.some((e) => e.type === 'cannot_afford')).toBe(true);
    expect(state.ownership[17]).toBeNull();
  });

  it('BUY fora da fase de decisão => wrong_stage', () => {
    const s = createGame(TWO_PLAYERS, { seed: 5 });
    expectEngineError(() => applyAction(s, { type: 'BUY' }), 'wrong_stage');
  });
});

// ---------------------------------------------------------------------------
describe('aluguel', () => {
  function landOn(state: GameState, tileId: number): ActionResult {
    const [d1, d2] = predictDice(state);
    state.players[0]!.position = (tileId - (d1 + d2) + 40) % 40;
    return applyAction(state, { type: 'ROLL' });
  }

  it('aluguel base cobrado automaticamente na pouso (compra 2× opcional)', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    s.ownership[17] = 1; // Interlagos do Beto
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 17 - (d1 + d2); // sem passar do início
    const r = applyAction(s, { type: 'ROLL' });
    // o aluguel sai direto na rolagem; ainda resta a decisão de comprar por 2×
    const pay = r.events.find((e) => e.type === 'payment' && e.reason === 'aluguel');
    expect(pay).toMatchObject({ fromId: 0, toId: 1, amount: 35, tileId: 17 });
    expect(r.state.players[0]!.cash).toBe(1465);
    expect(r.state.players[1]!.cash).toBe(1535);
    expect(r.state.turn.stage).toBe('decision');
  });

  it('monopólio do grupo dobra o aluguel base', () => {
    const s = createGame(TWO_PLAYERS, { seed: findSeed(() => true) });
    s.ownership[17] = 1;
    s.ownership[19] = 1; // Morumbi => monopólio laranja
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 17 - (d1 + d2);
    const r = applyAction(s, { type: 'ROLL' });
    expect(r.events.find((e) => e.type === 'payment' && e.reason === 'aluguel')).toMatchObject({
      amount: 70,
    });
    expect(r.state.players[0]!.cash).toBe(1430);
  });

  it('construções definem o aluguel (1 casa = 175, hotel = 1500)', () => {
    const s = createGame(TWO_PLAYERS, { seed: findSeed(() => true) });
    s.ownership[17] = 1;
    s.buildings[17] = 1;
    const r = landOn(s, 17);
    expect(pendingDecision(r.state)).toMatchObject({ rent: 175 });
    expect(
      r.events.find((e) => e.type === 'payment' && e.reason === 'aluguel'),
    ).toMatchObject({ amount: 175 });

    const s2 = createGame(TWO_PLAYERS, { seed: findSeed(() => true) });
    s2.ownership[17] = 1;
    s2.buildings[17] = 5;
    const r2 = landOn(s2, 17);
    expect(pendingDecision(r2.state)).toMatchObject({ rent: 1500 });
    expect(
      r2.events.find((e) => e.type === 'payment' && e.reason === 'aluguel'),
    ).toMatchObject({ amount: 1500 });
  });

  it('propriedade hipotecada não cobra aluguel', () => {
    const s = createGame(TWO_PLAYERS, { seed: findSeed(() => true) });
    s.ownership[17] = 1;
    s.mortgages[17] = true;
    const r = landOn(s, 17);
    expect(r.state.turn.stage).toBe('end'); // hipotecada: nem entra em decisão
    expect(pendingDecision(r.state)).toBeNull();
    expect(r.events.some((e) => e.type === 'payment' && e.reason === 'aluguel')).toBe(false);
    expect(r.state.players[0]!.cash).toBe(1500);
  });

  it('companhia: multiplicador × soma dos dados', () => {
    const s = createGame(TWO_PLAYERS, { seed: findSeed(() => true) });
    s.ownership[15] = 1; // Companhia de Táxi (mult 40)
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 15 - (d1 + d2);
    const r = applyAction(s, { type: 'ROLL' });
    expect(r.events.find((e) => e.type === 'payment' && e.reason === 'aluguel')).toMatchObject({
      amount: 40 * (d1 + d2),
    });
  });

  it('todas as companhias => dobram o multiplicador', () => {
    const s = createGame(TWO_PLAYERS, { seed: findSeed(() => true) });
    for (const id of [5, 7, 15, 25, 32, 35]) s.ownership[id] = 1;
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 15 - (d1 + d2);
    const r = applyAction(s, { type: 'ROLL' });
    expect(r.events.find((e) => e.type === 'payment' && e.reason === 'aluguel')).toMatchObject({
      amount: 80 * (d1 + d2),
    });
  });

  it('cair na própria propriedade não paga nada', () => {
    const s = createGame(TWO_PLAYERS, { seed: findSeed(() => true) });
    s.ownership[17] = 0;
    const r = landOn(s, 17);
    expect(r.events.some((e) => e.type === 'payment')).toBe(false);
    expect(pendingDecision(r.state)).toBeNull();
    expect(r.state.players[0]!.cash).toBe(1500);
  });
});

// ---------------------------------------------------------------------------
describe('comprar de jogador adversário (estilo Business Tour)', () => {
  // Semente sem duplas e com soma <= 17: pousa no alvo sem passar do início.
  const SEED = findSeed((d1, d2) => d1 !== d2 && d1 + d2 <= 17);

  function landOnTile(state: GameState, tileId: number): ActionResult {
    const [d1, d2] = predictDice(state);
    state.players[0]!.position = tileId - (d1 + d2);
    return applyAction(state, { type: 'ROLL' });
  }

  it('pendingDecision: terreno sem dono vira decisão de compra', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    const r = landOnTile(s, 17);
    expect(r.state.turn.stage).toBe('decision');
    expect(pendingDecision(r.state)).toMatchObject({
      kind: 'buy',
      tileId: 17,
      price: 350,
      afford: true,
    });
  });

  it('terreno sem dono e sem dinheiro => cannot_afford, sem decisão', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    s.players[0]!.cash = 100; // < preço 350
    const r = landOnTile(s, 17);
    expect(r.state.turn.stage).not.toBe('decision');
    expect(r.events.some((e) => e.type === 'cannot_afford')).toBe(true);
    expect(pendingDecision(r.state)).toBeNull();
  });

  it('pendingDecision: terreno de adversário expõe aluguel e preço de compra (2×)', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    s.ownership[17] = 1;
    const r = landOnTile(s, 17);
    expect(r.state.turn.stage).toBe('decision');
    expect(pendingDecision(r.state)).toMatchObject({
      kind: 'opponent_property',
      tileId: 17,
      price: 350,
      buyPrice: 700,
      rent: 35,
      afford: true,
    });
  });

  it('BUY_FROM_PLAYER transfere a propriedade por 2× o preço', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    s.ownership[17] = 1;
    const r = landOnTile(s, 17);
    const { state, events } = applyAction(r.state, { type: 'BUY_FROM_PLAYER' });
    expect(state.ownership[17]).toBe(0);
    // aluguel 35 já saiu na pouso; depois a compra 2× (700)
    expect(state.players[0]!.cash).toBe(1500 - 35 - 700);
    expect(state.players[1]!.cash).toBe(1500 + 35 + 700); // antigo dono recebe aluguel + compra
    expect(state.turn.stage).toBe('end');
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'property_bought_from_player',
        playerId: 0,
        tileId: 17,
        price: 700,
        sellerId: 1,
        demolished: 0,
      }),
    );
  });

  it('compra demole casas sem compensação (voltam ao banco)', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    s.ownership[17] = 1;
    s.buildings[17] = 2;
    const r = landOnTile(s, 17);
    const { state, events } = applyAction(r.state, { type: 'BUY_FROM_PLAYER' });
    expect(state.buildings[17]).toBe(0);
    expect(state.bank.houses).toBe(32 + 2); // casas voltam ao banco
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'property_bought_from_player', demolished: 2 }),
    );
  });

  it('compra demole hotel (devolve a vaga ao banco; as 4 casas já voltaram na construção)', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    s.ownership[17] = 1;
    // estado contabilmente coerente com um hotel erguido via BUILD:
    // ao construir o hotel, as 4 casas voltaram ao banco e 1 vaga foi ocupada
    s.buildings[17] = 5;
    s.bank.hotels = 11;
    s.players[0]!.cash = 3000; // cobre aluguel 1500 + compra 700
    const r = landOnTile(s, 17);
    const { state, events } = applyAction(r.state, { type: 'BUY_FROM_PLAYER' });
    expect(state.buildings[17]).toBe(0);
    expect(state.bank.hotels).toBe(11 + 1);
    expect(state.bank.houses).toBe(32); // hotel não "segura" casas no modelo corrigido
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'property_bought_from_player', demolished: 5 }),
    );
  });

  it('sem caixa para os 2× => cannot_afford (decisão continua)', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    s.ownership[17] = 1;
    s.players[0]!.cash = 500; // paga aluguel (35) mas não a compra (700)
    const r = landOnTile(s, 17);
    // aluguel já sai na pouso; sobra 465 — não dá para a compra 2× (700)
    expect(r.state.players[0]!.cash).toBe(465);
    expect(pendingDecision(r.state)).toMatchObject({ kind: 'opponent_property', afford: false });
    expectEngineError(() => applyAction(r.state, { type: 'BUY_FROM_PLAYER' }), 'cannot_afford');
    const { state } = applyAction(r.state, { type: 'DECLINE' });
    expect(state.players[0]!.cash).toBe(465);
    expect(state.turn.stage).toBe('end');
  });

  it('DECLINE em terreno de adversário apenas segue (aluguel já pago)', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    s.ownership[17] = 1;
    const r = landOnTile(s, 17);
    // aluguel cobrado na própria rolagem, antes da decisão
    expect(r.events.find((e) => e.type === 'payment' && e.reason === 'aluguel')).toMatchObject({
      amount: 35,
    });
    expect(r.state.players[0]!.cash).toBe(1465);
    const { state, events } = applyAction(r.state, { type: 'DECLINE' });
    expect(events.some((e) => e.type === 'purchase_declined')).toBe(false);
    expect(state.players[0]!.cash).toBe(1465);
    expect(state.turn.stage).toBe('end');
  });

  it('DECLINE em terreno sem dono registra purchase_declined', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    const r = landOnTile(s, 17);
    const { state, events } = applyAction(r.state, { type: 'DECLINE' });
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'purchase_declined', playerId: 0, tileId: 17 }),
    );
    expect(state.ownership[17]).toBeNull();
    expect(state.players[0]!.cash).toBe(1500);
    expect(state.turn.stage).toBe('end');
  });

  it('BUY_FROM_PLAYER fora da decisão => wrong_stage', () => {
    const s = createGame(TWO_PLAYERS, { seed: SEED });
    expect(s.turn.stage).toBe('roll');
    expectEngineError(() => applyAction(s, { type: 'BUY_FROM_PLAYER' }), 'wrong_stage');
  });

  it('duplas antes da decisão são preservadas (volta ao stage roll)', () => {
    const seed = findSeed((d1, d2) => d1 === d2 && d1 + d2 <= 17);
    const s = createGame(TWO_PLAYERS, { seed });
    s.ownership[17] = 1;
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 17 - (d1 + d2);
    const r = applyAction(s, { type: 'ROLL' });
    expect(r.state.turn.stage).toBe('decision');
    // aluguel já foi cobrado na pouso
    expect(r.state.players[0]!.cash).toBe(1465);
    const { state } = applyAction(r.state, { type: 'DECLINE' });
    expect(state.turn.stage).toBe('roll'); // rolagem extra da dupla mantida
  });
});

// ---------------------------------------------------------------------------
describe('cadeia', () => {
  it('cair em "Vá para a Cadeia" envia para a prisão sem pró-labore', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 30 - (d1 + d2);
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(events.some((e) => e.type === 'went_to_jail')).toBe(true);
    expect(events.some((e) => e.type === 'salary_collected')).toBe(false);
    expect(state.players[0]!.inJail).toBe(true);
    expect(state.players[0]!.position).toBe(10);
    expect(state.players[0]!.cash).toBe(1500);
    expect(state.turn.stage).toBe('end');
  });

  it('pagar fiança libera o jogador para rolar', () => {
    const s = createGame(TWO_PLAYERS, { seed: 9 });
    s.players[0]!.inJail = true;
    const { state, events } = applyAction(s, { type: 'PAY_JAIL_FINE' });
    expect(state.players[0]!.inJail).toBe(false);
    expect(state.players[0]!.cash).toBe(1450);
    expect(events).toContainEqual(expect.objectContaining({ type: 'jail_left', method: 'fine' }));
    expect(state.turn.stage).toBe('roll'); // ainda pode rolar e andar
  });

  it('carta "se livrar da prisão" é consumida', () => {
    const s = createGame(TWO_PLAYERS, { seed: 9 });
    s.players[0]!.inJail = true;
    s.players[0]!.jailCards = 1;
    const { state } = applyAction(s, { type: 'USE_JAIL_CARD' });
    expect(state.players[0]!.inJail).toBe(false);
    expect(state.players[0]!.jailCards).toBe(0);
    expect(state.players[0]!.cash).toBe(1500);
  });

  it('sem cartão => erro no_jail_card', () => {
    const s = createGame(TWO_PLAYERS, { seed: 9 });
    s.players[0]!.inJail = true;
    expectEngineError(() => applyAction(s, { type: 'USE_JAIL_CARD' }), 'no_jail_card');
  });

  it('tentativa sem duplas incrementa jailTurns', () => {
    const seed = findSeed((d1, d2) => d1 !== d2);
    const s = createGame(TWO_PLAYERS, { seed });
    s.players[0]!.inJail = true;
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(state.players[0]!.jailTurns).toBe(1);
    expect(state.players[0]!.inJail).toBe(true);
    expect(events).toContainEqual(expect.objectContaining({ type: 'jail_still', jailTurns: 1 }));
    expect(state.turn.stage).toBe('end');
  });

  it('3ª tentativa sem duplas: paga fiança à força e anda', () => {
    // soma 10 e sem duplas => pousa na Parada Livre (casa segura)
    const seed = findSeed((d1, d2) => d1 + d2 === 10 && d1 !== d2);
    const s = createGame(TWO_PLAYERS, { seed });
    s.players[0]!.inJail = true;
    s.players[0]!.position = 10;
    s.players[0]!.jailTurns = 2;
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(events).toContainEqual(expect.objectContaining({ type: 'jail_left', method: 'three_turns' }));
    expect(state.players[0]!.inJail).toBe(false);
    expect(state.players[0]!.position).toBe(20);
    expect(state.players[0]!.cash).toBe(1450); // 1500 - 50 fiança
    expect(state.turn.stage).toBe('end');
  });

  it('sair por duplas não dá rolagem extra', () => {
    // (5,5) => andar 10, da casa 10 para a 20 (Parada Livre, segura)
    const seed = findSeed((d1, d2) => d1 === 5 && d2 === 5);
    const s = createGame(TWO_PLAYERS, { seed });
    s.players[0]!.inJail = true;
    s.players[0]!.position = 10;
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(events).toContainEqual(expect.objectContaining({ type: 'jail_left', method: 'doubles' }));
    expect(state.players[0]!.position).toBe(20);
    expect(state.players[0]!.cash).toBe(1500);
    expect(state.turn.stage).toBe('end'); // sem extra roll
  });
});

// ---------------------------------------------------------------------------
describe('cartas (Sorte ou Revés)', () => {
  it('pousar em Sorte ou Revés compra e aplica a carta do topo', () => {
    // soma 2 em posição 0 => casa 2
    const seed = findSeed((d1, d2) => d1 + d2 === 2);
    const s = createGame(TWO_PLAYERS, { seed });
    const topCardId = s.deck[0]!;
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'card_drawn', playerId: 0, cardId: topCardId }),
    );
    expect(state.deck).toHaveLength(30);
    expect(state.discard).toEqual([topCardId]);
  });

  it('carta "jogue os dados novamente" dá rolagem extra', () => {
    let found = -1;
    for (let sd = 1; sd <= 200000; sd++) {
      const g = createGame(TWO_PLAYERS, { seed: sd });
      const [a, b] = predictDice(g);
      if (a + b !== 2) continue; // pouso na casa 2
      if (CARDS[g.deck[0]!]!.action.kind !== 'roll_again') continue;
      found = sd;
      break;
    }
    expect(found).toBeGreaterThan(0);
    const s = createGame(TWO_PLAYERS, { seed: found });
    const { state } = applyAction(s, { type: 'ROLL' });
    expect(state.turn.stage).toBe('roll');
  });
});

// ---------------------------------------------------------------------------
describe('construção', () => {
  function monopolyGame(seed = 1): GameState {
    const s = createGame(TWO_PLAYERS, { seed });
    s.ownership[1] = 0;
    s.ownership[3] = 0;
    s.ownership[4] = 0;
    s.players[0]!.cash = 5000;
    return s;
  }

  // Nova regra: só é possível construir no terreno em que o jogador está pisando.
  function buildAt(s: GameState, tileId: number): GameState {
    s.players[0]!.position = tileId;
    return applyAction(s, { type: 'BUILD', tileId }).state;
  }

  it('casa pode ser construída SEM o grupo completo', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.ownership[6] = 0; // só um terreno do grupo
    s.players[0]!.cash = 5000;
    s.players[0]!.position = 6; // nova regra: precisa estar pisando no terreno
    const { state, events } = applyAction(s, { type: 'BUILD', tileId: 6 });
    expect(state.buildings[6]).toBe(1);
    expect(events.some((e) => e.type === 'building_built')).toBe(true);
  });

  it('hotel exige o grupo completo', () => {
    const s = monopolyGame();
    // 4 casas em cada terreno do grupo (round-robin)
    let cur = s;
    for (let i = 0; i < 12; i++) {
      cur = buildAt(cur, [1, 3, 4][i % 3]!);
    }
    // passa um terreno do grupo para o adversário
    cur.ownership[4] = 1;
    cur.players[0]!.position = 1;
    expectEngineError(() => applyAction(cur, { type: 'BUILD', tileId: 1 }), 'no_monopoly');
  });

  it('equilíbrio considera só os terrenos próprios do grupo', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.ownership[6] = 0; // dono só de Faria Lima; os outros 2 do grupo são do adversário
    s.ownership[8] = 1;
    s.ownership[9] = 1;
    s.players[0]!.cash = 5000;
    // sem vizinhos próprios: pode subir direto até 4 casas no terreno 6
    let cur = s;
    for (let i = 0; i < 4; i++) {
      cur = buildAt(cur, 6);
    }
    expect(cur.buildings[6]).toBe(4);
  });

  it('construir exige ser dono', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.ownership[6] = 1;
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 6 }), 'not_owner');
  });

  it('construir exige estar pisando no terreno', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.ownership[6] = 0;
    s.players[0]!.cash = 5000;
    s.players[0]!.position = 0; // em algum lugar que não o terreno 6
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 6 }), 'not_on_tile');
  });

  it('constrói casa: debita caixa e atualiza o banco', () => {
    const s = monopolyGame();
    s.players[0]!.position = 1;
    const { state, events } = applyAction(s, { type: 'BUILD', tileId: 1 });
    expect(state.buildings[1]).toBe(1);
    expect(state.bank.houses).toBe(31);
    expect(state.players[0]!.cash).toBe(4950);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'building_built', tileId: 1, count: 1, total: 1 }),
    );
  });

  it('regra de equilíbrio: não pode construir onde já tem mais que o mínimo', () => {
    const s = monopolyGame();
    let cur = buildAt(s, 1);
    cur.players[0]!.position = 1;
    expectEngineError(() => applyAction(cur, { type: 'BUILD', tileId: 1 }), 'unbalanced');
    // construir nos demais é válido
    cur = buildAt(cur, 3);
    cur = buildAt(cur, 4);
    expect([cur.buildings[1], cur.buildings[3], cur.buildings[4]]).toEqual([1, 1, 1]);
  });

  it('4 casas viram hotel (devolve as 4 casas ao banco)', () => {
    let cur = monopolyGame();
    // round-robin: 1 construção por vez respeitando a regra de equilíbrio
    // (12 construções => 4 casas em cada terreno do grupo)
    for (let i = 0; i < 12; i++) {
      cur = buildAt(cur, [1, 3, 4][i % 3]!);
    }
    expect([cur.buildings[1], cur.buildings[3], cur.buildings[4]]).toEqual([4, 4, 4]);
    expect(cur.bank.houses).toBe(32 - 12);
    // 5ª construção no terreno 1 => hotel
    cur = buildAt(cur, 1);
    expect(cur.buildings[1]).toBe(5);
    expect(cur.bank.hotels).toBe(11);
    expect(cur.bank.houses).toBe(20 + 4);
  });

  it('sem casas no banco => no_houses', () => {
    const s = monopolyGame();
    s.bank.houses = 0;
    s.players[0]!.position = 1;
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 1 }), 'no_houses');
  });

  it('sem dinheiro => cannot_afford', () => {
    const s = monopolyGame();
    s.players[0]!.cash = 10;
    s.players[0]!.position = 1;
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 1 }), 'cannot_afford');
  });

  it('vender construção devolve metade do preço', () => {
    let cur = monopolyGame();
    cur = buildAt(cur, 1); // 1 casa (50) em Leblon
    const before = cur.players[0]!.cash;
    const { state, events } = applyAction(cur, { type: 'SELL_BUILDING', tileId: 1 });
    expect(state.buildings[1]).toBe(0);
    expect(state.bank.houses).toBe(32);
    expect(state.players[0]!.cash).toBe(before + 25);
    expect(events.some((e) => e.type === 'building_sold')).toBe(true);
  });

  it('venda desequilibrada => unbalanced', () => {
    let cur = monopolyGame();
    for (const id of [1, 3, 4]) cur = buildAt(cur, id);
    cur = buildAt(cur, 1); // 1 tem 2, os outros 1
    expectEngineError(() => applyAction(cur, { type: 'SELL_BUILDING', tileId: 3 }), 'unbalanced');
  });
});

// ---------------------------------------------------------------------------
describe('hipoteca', () => {
  it('hipotecar paga 50% e resgatar custa 50% + 20% de juros', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.ownership[1] = 0;
    let { state } = applyAction(s, { type: 'MORTGAGE', tileId: 1 });
    expect(state.mortgages[1]).toBe(true);
    expect(state.players[0]!.cash).toBe(1550); // +50

    state = applyAction(state, { type: 'UNMORTGAGE', tileId: 1 }).state;
    expect(state.mortgages[1]).toBe(false);
    expect(state.players[0]!.cash).toBe(1550 - 60); // 50 + 20% de juros
  });

  it('já hipotecada => already_mortgaged', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.ownership[1] = 0;
    s.mortgages[1] = true;
    expectEngineError(() => applyAction(s, { type: 'MORTGAGE', tileId: 1 }), 'already_mortgaged');
  });

  it('grupo com construções impede hipoteca', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    for (const id of [1, 3, 4]) s.ownership[id] = 0;
    s.buildings[3] = 1;
    expectEngineError(() => applyAction(s, { type: 'MORTGAGE', tileId: 1 }), 'group_has_buildings');
  });

  it('sem dinheiro para resgatar => cannot_afford', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.ownership[6] = 0; // 240 => hipoteca 120, resgate 144
    s.mortgages[6] = true;
    s.players[0]!.cash = 100;
    expectEngineError(() => applyAction(s, { type: 'UNMORTGAGE', tileId: 6 }), 'cannot_afford');
  });
});

// ---------------------------------------------------------------------------
describe('falência e vitória', () => {
  it('dívida sem ativos => falência e vitória do adversário', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(s);
    s.players[0]!.cash = 0;
    s.players[0]!.position = 24 - (d1 + d2); // Imposto de Renda (200)
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(events.some((e) => e.type === 'bankrupt' && e.playerId === 0)).toBe(true);
    expect(state.phase).toBe('finished');
    expect(state.endReason).toBe('last_player');
    expect(state.winnerId).toBe(1);
    expect(state.players[0]!.bankrupt).toBe(true);
  });

  it('dívida para com credor transfere caixa e propriedades', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    s.ownership[17] = 1; // Beto dono de Interlagos (aluguel 35)
    s.players[0]!.cash = 10;
    s.players[0]!.position = 0;
    // faz Beto... na verdade Ana cai em 17:
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 17 - (d1 + d2);
    const r = applyAction(s, { type: 'ROLL' });
    // aluguel cobrado na pouso: 35 > caixa 10 => falência imediata
    const bk = r.events.find((e) => e.type === 'bankrupt');
    expect(bk).toMatchObject({ playerId: 0, creditorId: 1 });
    expect(r.state.players[1]!.cash).toBe(1510); // 1500 + 10 de Ana
    expect(r.state.players[0]!.bankrupt).toBe(true);
    expect(r.state.phase).toBe('finished');
  });

  it('falência para credor: terrenos transferidos SEM construções nem compensação', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    s.ownership[1] = 0; // Ana dona do Leblon, com 2 casas
    s.buildings[1] = 2;
    s.bank.houses -= 2;
    s.players[0]!.cash = 100;
    // desistência direta exercita a demolição na transferência (sem liquidação prévia)
    const r = applyAction(s, { type: 'DECLARE_BANKRUPTCY', creditorId: 1 });
    const bk = r.events.find((e) => e.type === 'bankrupt');
    expect(bk).toMatchObject({ playerId: 0, creditorId: 1 });
    // terreno vai para o credor limpo: sem construções, sem compensação
    expect(r.state.ownership[1]).toBe(1);
    expect(r.state.buildings[1] ?? 0).toBe(0);
    expect(r.state.bank.houses).toBe(32); // as 2 casas voltaram ao banco
    // Beto recebe só o caixa da Ana (100) — nada pelas construções demolidas
    expect(r.state.players[1]!.cash).toBe(1600);
  });

  it('falência no meio do turno força stage=end (evita deadlock na camada web)', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    s.turn.stage = 'decision'; // jogador 0 "decidindo" quando desiste
    const r = applyAction(s, { type: 'DECLARE_BANKRUPTCY', creditorId: 1 });
    expect(r.state.turn.stage).toBe('end');
    expect(r.state.players[0]!.bankrupt).toBe(true);
  });

  it('END_TURN funciona para jogador falido e passa a vez (3 jogadores seguem no jogo)', () => {
    const THREE: PlayerSetup[] = [
      ...TWO_PLAYERS,
      { name: 'Caio', color: '#2a9d8f' },
    ];
    const seed = findSeed(() => true);
    const s = createGame(THREE, { seed });
    s.turn.stage = 'decision';
    const bk = applyAction(s, { type: 'DECLARE_BANKRUPTCY', creditorId: 2 });
    expect(bk.state.turn.stage).toBe('end');
    // encerrar o turno do falido deve funcionar (não pode lançar player_bankrupt)
    const r = applyAction(bk.state, { type: 'END_TURN' });
    expect(r.state.turn.playerId).toBe(1);
    expect(r.state.turn.stage).toBe('roll');
    expect(r.state.phase).toBe('playing');
  });

  it('falência para o banco: terrenos perdem dono (construções demolidas)', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    s.ownership[1] = 0; // Ana dona da 1ª propriedade, com 1 casa
    s.buildings[1] = 1;
    s.bank.houses -= 1;
    s.players[0]!.cash = 0;
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 24 - (d1 + d2); // Imposto de Renda (200), sem ativo líquido
    const r = applyAction(s, { type: 'ROLL' });
    expect(r.state.players[0]!.bankrupt).toBe(true);
    // sem credor: terrenos voltam ao banco, livres (sem dono, sem hipoteca)
    expect(r.state.ownership[1]).toBeNull();
    expect(r.state.buildings[1] ?? 0).toBe(0);
    expect(r.state.mortgages[1]).toBe(false);
    expect(r.state.bank.houses).toBe(32); // casa devolvida ao banco
  });

  it('liquidação automática: hipotecas cobrem a dívida', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(s);
    s.players[0]!.cash = 10;
    s.players[0]!.position = 24 - (d1 + d2); // imposto 200
    s.ownership[1] = 0; // 100 => hipoteca 50
    s.ownership[3] = 0; // 60 => hipoteca 30
    s.ownership[6] = 0; // 240 => hipoteca 120
    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(state.players[0]!.bankrupt).toBe(false);
    expect(state.players[0]!.cash).toBe(10); // 10 + 200 - 200
    expect([1, 3, 6].every((id) => state.mortgages[id])).toBe(true);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'liquidation', playerId: 0, propertiesMortgaged: 3 }),
    );
  });

  it('após o fim da partida, ações são rejeitadas', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(s);
    s.players[0]!.cash = 0;
    s.players[0]!.position = 24 - (d1 + d2);
    const { state } = applyAction(s, { type: 'ROLL' });
    expect(state.phase).toBe('finished');
    expectEngineError(() => applyAction(state, { type: 'ROLL' }), 'game_over');
  });

  it('tempo esgotado (MATCH_TIMEOUT): maior fortuna vence', () => {
    const s = createGame(TWO_PLAYERS, { seed: 3, matchSeconds: 900 });
    s.players[1]!.cash = 2000;
    const { state, events } = applyAction(s, { type: 'MATCH_TIMEOUT' });
    expect(state.phase).toBe('finished');
    expect(state.endReason).toBe('time_limit');
    expect(state.winnerId).toBe(1); // 2000 > 1500
    expect(events).toContainEqual(expect.objectContaining({ type: 'game_over', reason: 'time_limit' }));
  });

  it('tempo esgotado: construções contam na fortuna', () => {
    const s = createGame(TWO_PLAYERS, { seed: 3 });
    // Ana: 1000 de caixa + propriedade (100 + 1 casa = 50) = 1150 > 1100 de Beto
    s.ownership[1] = 0;
    s.buildings[1] = 1;
    s.players[0]!.cash = 1000;
    s.players[1]!.cash = 1100;
    const { state } = applyAction(s, { type: 'MATCH_TIMEOUT' });
    expect(state.winnerId).toBe(0);
  });

  it('MATCH_TIMEOUT encerra a partida (ações seguintes rejeitadas)', () => {
    const s = createGame(TWO_PLAYERS, { seed: 3 });
    const { state } = applyAction(s, { type: 'MATCH_TIMEOUT' });
    expectEngineError(() => applyAction(state, { type: 'ROLL' }), 'game_over');
  });
});

// ---------------------------------------------------------------------------
describe('turnos e imutabilidade', () => {
  it('END_TURN passa a vez e conta turnos', () => {
    const s = createGame(TWO_PLAYERS, { seed: 5 });
    s.turn.stage = 'end';
    const { state, events } = applyAction(s, { type: 'END_TURN' });
    expect(state.turn.playerId).toBe(1);
    expect(state.turnCount).toBe(1);
    expect(state.turn.round).toBe(1);
    expect(events).toContainEqual(expect.objectContaining({ type: 'turn_ended', playerId: 0 }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'turn_started', playerId: 1 }));
  });

  it('rodada avança quando a vez volta ao primeiro jogador', () => {
    let s = createGame(TWO_PLAYERS, { seed: 5 });
    s.turn.stage = 'end';
    s = applyAction(s, { type: 'END_TURN' }).state;
    s.turn.stage = 'end';
    s = applyAction(s, { type: 'END_TURN' }).state;
    expect(s.turn.round).toBe(2);
    expect(s.turn.playerId).toBe(0);
  });

  it('END_TURN fora da fase "end" => wrong_stage', () => {
    const s = createGame(TWO_PLAYERS, { seed: 5 });
    expectEngineError(() => applyAction(s, { type: 'END_TURN' }), 'wrong_stage');
  });

  it('applyAction não muta o estado anterior', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const before = JSON.stringify(s);
    applyAction(s, { type: 'ROLL' });
    expect(JSON.stringify(s)).toBe(before);
  });

  it('netWorth soma caixa + propriedades (com hipoteca a 50%) + construções', () => {
    const s = createGame(TWO_PLAYERS, { seed: 1 });
    s.players[0]!.cash = 1000;
    s.ownership[1] = 0; // 100
    s.buildings[1] = 2; // 2 × 50 = 100
    expect(netWorth(s, s.players[0]!)).toBe(1200);
    s.mortgages[1] = true;
    // hipotecada conta 50 + construções 100 + caixa 1000
    expect(netWorth(s, s.players[0]!)).toBe(1150);
  });
});

// ---------------------------------------------------------------------------
describe('modos de vitória extras', () => {
  it('three_groups: completar 3 grupos vence na hora (via compra)', () => {
    // soma dos dados ≤ 8 => posição de partida nunca negativa
    const seed = findSeed((d1, d2) => d1 + d2 <= 8);
    const s = createGame(TWO_PLAYERS, { seed, victoryModes: ['three_groups'] });
    // Ana tem roxo (1,3,4), ciano (6,8,9) e 13/14; comprar Av. Europa (11)
    // fecha o grupo lilás => 3 grupos completos.
    for (const id of [1, 3, 4]) s.ownership[id] = 0; // roxo
    for (const id of [6, 8, 9]) s.ownership[id] = 0; // ciano
    for (const id of [13, 14]) s.ownership[id] = 0; // lilás parcial
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 11 - (d1 + d2); // cai em Av. Europa (lilas)
    const landed = applyAction(s, { type: 'ROLL' });
    expect(landed.state.turn.stage).toBe('decision');
    const { state, events } = applyAction(landed.state, { type: 'BUY' });
    expect(events.some((e) => e.type === 'game_over')).toBe(true);
    expect(state.phase).toBe('finished');
    expect(state.endReason).toBe('three_groups');
    expect(state.winnerId).toBe(0);
  });

  it('all_companies: comprar todas as companhias vence na hora', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed, victoryModes: ['all_companies'] });
    for (const id of [5, 7, 15, 25, 35]) s.ownership[id] = 0; // faltou Aviação (32)
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 32 - (d1 + d2);
    const landed = applyAction(s, { type: 'ROLL' });
    const { state, events } = applyAction(landed.state, { type: 'BUY' });
    expect(state.phase).toBe('finished');
    expect(state.endReason).toBe('all_companies');
    expect(state.winnerId).toBe(0);
    expect(events.some((e) => e.type === 'game_over' && e.reason === 'all_companies')).toBe(true);
  });

  it('classic: 3 grupos NÃO encerram a partida', () => {
    const seed = findSeed((d1, d2) => d1 + d2 <= 8);
    const s = createGame(TWO_PLAYERS, { seed }); // victoryModes padrão = ['classic']
    for (const id of [1, 3, 4]) s.ownership[id] = 0;
    for (const id of [6, 8, 9]) s.ownership[id] = 0;
    for (const id of [13, 14]) s.ownership[id] = 0;
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 11 - (d1 + d2);
    const landed = applyAction(s, { type: 'ROLL' });
    const { state } = applyAction(landed.state, { type: 'BUY' });
    expect(state.phase).toBe('playing');
    expect(state.endReason).toBeUndefined();
  });

  it('three_groups: falência com credor transfere grupos e o credor vence', () => {
    const seed = findSeed((d1, d2) => d1 + d2 <= 8);
    const s = createGame(TWO_PLAYERS, { seed, victoryModes: ['three_groups', 'all_companies'] });
    // Ana tem roxo+lilas (2 grupos) e a Ferroviária (5); Beto tem verde com hotel.
    for (const id of [1, 3, 4]) s.ownership[id] = 0; // roxo
    for (const id of [11, 13, 14]) s.ownership[id] = 0; // lilas
    s.ownership[5] = 0; // companhia
    for (const id of [31, 33, 34, 36]) s.ownership[id] = 1; // verde
    s.buildings[31] = 5; // hotel => aluguel 1150
    s.players[0]!.cash = 0;
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 31 - (d1 + d2);
    const landed = applyAction(s, { type: 'ROLL' });
    // aluguel cobrado na própria pouso: dívidas de Ana (hipotecas somam
    // 490 < 1150) não cobrem => falência imediata; Beto recebe
    // verde+roxo+lilas = 3 grupos => vence.
    expect(landed.state.players[0]!.bankrupt).toBe(true);
    expect(landed.state.phase).toBe('finished');
    expect(landed.state.endReason).toBe('three_groups');
    expect(landed.state.winnerId).toBe(1);
  });

  it('victoryModes múltiplas: all_companies ativada junto com three_groups também encerra', () => {
    const seed = findSeed(() => true);
    const s = createGame(TWO_PLAYERS, { seed, victoryModes: ['three_groups', 'all_companies'] });
    // Ana já tem 5 das 6 companhias; comprar Aviação (32) fecha o conjunto —
    // three_groups NÃO se completa, mas all_companies dispara.
    for (const id of [5, 7, 15, 25, 35]) s.ownership[id] = 0;
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 32 - (d1 + d2);
    const landed = applyAction(s, { type: 'ROLL' });
    const { state, events } = applyAction(landed.state, { type: 'BUY' });
    expect(state.phase).toBe('finished');
    expect(state.endReason).toBe('all_companies');
    expect(events.some((e) => e.type === 'game_over' && e.reason === 'all_companies')).toBe(true);
  });
});
