import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/cards';
import {
  MAX_BUILDINGS,
  POS_GO_TO_JAIL,
  POS_JAIL,
  POS_PROFIT,
  POS_TAX,
  PROFIT_AMOUNT,
  TAX_AMOUNT,
} from '../src/constants';
import { EngineError, type GameState } from '../src/types';
import { applyAction, createGame, type PlayerSetup } from '../src/game';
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

/** Prevê as próximas `pairs` rolagens (duas perguntas por par). */
function predictDicePairs(state: GameState, pairs: number): Array<[number, number]> {
  const mirror = { rngState: state.rngState };
  const out: Array<[number, number]> = [];
  for (let i = 0; i < pairs; i++) out.push([rollDie(mirror), rollDie(mirror)]);
  return out;
}

/** Procura uma semente cuja primeira rolagem satisfaça `pred`. */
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

/**
 * Coloca o jogador na casa 12 (Sorte ou Revés) e força `cardId` no topo do
 * baralho. A soma dos dados (2..12) garante posição inicial 0..10 sem passar
 * pelo início — nenhum pró-labore interferindo nos valores.
 */
function chanceSetup(cardId: number, seed = 42): { state: GameState; before: number } {
  const s = createGame(TWO_PLAYERS, { seed });
  const [d1, d2] = predictDice(s);
  const sum = d1 + d2;
  const target = 12; // casa de Sorte ou Revés
  s.players[0]!.position = target - sum;
  s.deck = [cardId, ...s.deck.filter((id) => id !== cardId)];
  return { state: s, before: s.players[0]!.cash };
}

// ---------------------------------------------------------------------------
// Todas as 31 cartas — efeitos table-driven
// ---------------------------------------------------------------------------
describe('cartas: efeito de cada uma das 31 cartas', () => {
  for (const card of CARDS) {
    const a = card.action;
    it(`carta ${card.id} (${a.kind})`, () => {
      const { state: s, before } = chanceSetup(card.id);
      // para luck_or_reverse é preciso prever os dados SORTEADAS pela carta
      const luck = a.kind === 'luck_or_reverse' ? predictDicePairs(s, 2)[1]! : null;

      const { state, events } = applyAction(s, { type: 'ROLL' });
      const p = state.players[0]!;

      // toda carta é comprada do topo e vai para a discard
      expect(events).toContainEqual(
        expect.objectContaining({ type: 'card_drawn', playerId: 0, cardId: card.id }),
      );
      expect(state.deck).toHaveLength(30);
      expect(state.discard).toEqual([card.id]);

      switch (a.kind) {
        case 'pay':
          expect(p.cash).toBe(before - a.amount);
          expect(events).toContainEqual(
            expect.objectContaining({
              type: 'payment',
              fromId: 0,
              toId: null,
              amount: a.amount,
              reason: 'carta',
            }),
          );
          break;
        case 'receive':
          expect(p.cash).toBe(before + a.amount);
          expect(events).toContainEqual(
            expect.objectContaining({ type: 'payment', fromId: null, toId: 0, amount: a.amount }),
          );
          break;
        case 'jail_card':
          expect(p.jailCards).toBe(1);
          expect(p.cash).toBe(before);
          break;
        case 'go_to_jail':
          // vai PARA a prisão sem passar pelo início => sem pró-labore
          expect(p.position).toBe(POS_JAIL);
          expect(p.inJail).toBe(true);
          expect(p.cash).toBe(before);
          expect(events.some((e) => e.type === 'salary_collected')).toBe(false);
          expect(events).toContainEqual(expect.objectContaining({ type: 'went_to_jail', playerId: 0 }));
          break;
        case 'go_to_start':
          // volta ao início RECEBENDO pró-labore (diferente da prisão)
          expect(p.position).toBe(0);
          expect(p.cash).toBe(before + state.config.salary);
          expect(events).toContainEqual(
            expect.objectContaining({ type: 'player_moved', playerId: 0, to: 0, passedStart: true }),
          );
          expect(events).toContainEqual(
            expect.objectContaining({ type: 'salary_collected', playerId: 0, amount: state.config.salary }),
          );
          break;
        case 'roll_again':
          expect(state.turn.pendingExtraRoll).toBe(true);
          expect(state.turn.stage).toBe('roll');
          break;
        case 'luck_or_reverse': {
          const sum = luck![0] + luck![1];
          // a carta sorteia 2 dados extras => 2 eventos dice_rolled no total
          expect(events.filter((e) => e.type === 'dice_rolled')).toHaveLength(2);
          if (sum % 2 === 0) {
            expect(p.cash).toBe(before + a.amount);
            expect(events).toContainEqual(
              expect.objectContaining({ type: 'payment', fromId: null, toId: 0, reason: 'carta_sorte_par' }),
            );
          } else {
            expect(p.cash).toBe(before - a.amount);
            expect(events).toContainEqual(
              expect.objectContaining({ type: 'payment', fromId: 0, toId: null, reason: 'carta_revés_ímpar' }),
            );
          }
          break;
        }
      }
    });
  }

  it('luck_or_reverse: soma par recebe e ímpar paga (ambos os ramos cobertos)', () => {
    // garante que a suíte acima já viu os dois ramos com a carta 30
    let sawEven = false;
    let sawOdd = false;
    for (let seed = 1; seed <= 50 && !(sawEven && sawOdd); seed++) {
      const { state: s } = chanceSetup(30, seed);
      const [l1, l2] = predictDicePairs(s, 2)[1]!;
      if ((l1 + l2) % 2 === 0) sawEven = true;
      else sawOdd = true;
    }
    expect(sawEven).toBe(true);
    expect(sawOdd).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Baralho: reembaralhamento da discard
// ---------------------------------------------------------------------------
describe('baralho de cartas', () => {
  it('deck vazio reembaralha a discard de forma determinística', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 12 - (d1 + d2);
    s.deck = [];
    s.discard = [0, 5, 11, 30];

    const { state, events } = applyAction(s, { type: 'ROLL' });
    const drawn = events.find((e) => e.type === 'card_drawn');
    expect(drawn).toBeDefined();
    const drawnId = (drawn as { cardId: number }).cardId;
    expect([0, 5, 11, 30]).toContain(drawnId);
    // a carta sacada volta para a discard; o resto fica no deck
    expect(state.discard).toEqual([drawnId]);
    expect([...state.deck].sort((x, y) => x - y)).toEqual([0, 5, 11, 30].filter((c) => c !== drawnId));
  });

  it('reembaralhamento é reproduzível com o mesmo estado', () => {
    const build = () => {
      const s = createGame(TWO_PLAYERS, { seed: 7 });
      const [d1, d2] = predictDice(s);
      s.players[0]!.position = 12 - (d1 + d2);
      s.deck = [];
      s.discard = [3, 9, 17, 24, 29];
      return s;
    };
    const a = applyAction(build(), { type: 'ROLL' });
    const b = applyAction(build(), { type: 'ROLL' });
    expect(a.events).toEqual(b.events);
    expect(a.state.discard).toEqual(b.state.discard);
  });
});

// ---------------------------------------------------------------------------
// Falência causada por carta/imposto — liquidação automática
// ---------------------------------------------------------------------------
describe('falência e liquidação automática', () => {
  it('carta "pay" maior que o caixa hipoteca propriedades (liquidação resolve)', () => {
    // carta 23: paga 9. Caixa 5 + hipoteca da casa 1 (100 * 0.5 = 50) => 55
    const { state: s } = chanceSetup(23);
    s.players[0]!.cash = 5;
    s.ownership[1] = 0;

    const { state, events } = applyAction(s, { type: 'ROLL' });
    const p = state.players[0]!;
    expect(p.bankrupt).toBe(false);
    expect(state.mortgages[1]).toBe(true);
    expect(p.cash).toBe(5 + 50 - 9);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'liquidation', playerId: 0, buildingsSold: 0, propertiesMortgaged: 1 }),
    );
  });

  it('carta "pay" além de tudo que dá para liquidar => falência para o banco', () => {
    // carta 0: paga 200. Caixa 5, só a casa 1 (hipoteca 50) => 55 < 200
    const { state: s } = chanceSetup(0);
    s.players[0]!.cash = 5;
    s.ownership[1] = 0;

    const { state, events } = applyAction(s, { type: 'ROLL' });
    const p = state.players[0]!;
    expect(p.bankrupt).toBe(true);
    expect(p.cash).toBe(0);
    // sem credor: propriedade volta ao banco, hipoteca é limpa
    expect(state.ownership[1]).toBeNull();
    expect(state.mortgages[1]).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: 'bankrupt', playerId: 0, creditorId: null }));
    // partida continua (2 jogadores, 1 vivo => vitória por último jogador)
    expect(state.phase).toBe('finished');
    expect(state.winnerId).toBe(1);
  });

  it('liquidação vende construções ANTES de hipotecar (ordem clássica)', () => {
    // casa 6 (ciano, constr. 150): vende casa por 75, depois hipoteca por 120
    const { state: s } = chanceSetup(0); // carta 0: paga 200
    s.players[0]!.cash = 10;
    s.ownership[6] = 0;
    s.buildings[6] = 1;
    s.bank.houses -= 1; // mantém a conservação banco+tabuleiro = 32

    const { state, events } = applyAction(s, { type: 'ROLL' });
    const p = state.players[0]!;
    expect(p.bankrupt).toBe(false);
    const iSold = events.findIndex((e) => e.type === 'building_sold');
    const iMort = events.findIndex((e) => e.type === 'mortgaged');
    expect(iSold).toBeGreaterThanOrEqual(0);
    expect(iMort).toBeGreaterThan(iSold); // hipoteca só depois da venda
    expect(state.buildings[6]).toBe(0);
    expect(state.mortgages[6]).toBe(true);
    // 10 + 75 (venda) + 120 (hipoteca) - 200 (carta)
    expect(p.cash).toBe(10 + 75 + 120 - 200);
    // conservação do banco após a venda da casa
    expect(state.bank.houses).toBe(32);
  });

  it('imposto de renda: cobra 200 quando há saldo', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = POS_TAX - (d1 + d2);
    s.players[0]!.cash = 250;

    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(state.players[0]!.position).toBe(POS_TAX);
    expect(state.players[0]!.cash).toBe(50);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'payment',
        fromId: 0,
        toId: null,
        amount: TAX_AMOUNT,
        reason: 'imposto_de_renda',
      }),
    );
  });

  it('imposto sem saldo: liquida hipotecas e, se insuficiente, falência', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = POS_TAX - (d1 + d2);
    s.ownership[1] = 0;
    s.players[0]!.cash = 10;

    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(state.players[0]!.position).toBe(POS_TAX);
    // 10 + 50 (hipoteca casa 1) = 60 < 200 => falência sem payment
    expect(state.players[0]!.bankrupt).toBe(true);
    expect(events.some((e) => e.type === 'payment' && e.reason === 'imposto_de_renda')).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: 'bankrupt', playerId: 0 }));
  });

  it('lucros e dividendos: credita 200', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = POS_PROFIT - (d1 + d2);
    const before = s.players[0]!.cash;

    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(state.players[0]!.position).toBe(POS_PROFIT);
    expect(state.players[0]!.cash).toBe(before + PROFIT_AMOUNT);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'payment',
        fromId: null,
        toId: 0,
        amount: PROFIT_AMOUNT,
        reason: 'lucros_e_dividendos',
      }),
    );
  });

  it('falência com hotel devolve 1 vaga de hotel (não 4 casas) ao banco', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    s.ownership[1] = 0;
    s.buildings[1] = MAX_BUILDINGS; // hotel erguido: 4 casas já voltaram ao banco
    s.bank.hotels -= 1;

    const { state, events } = applyAction(s, { type: 'DECLARE_BANKRUPTCY' });
    expect(state.bank.hotels).toBe(12);
    expect(state.bank.houses).toBe(32); // hotel não ocupa casas do banco
    expect(state.buildings[1]).toBe(0);
    expect(state.ownership[1]).toBeNull();
    expect(events).toContainEqual(expect.objectContaining({ type: 'bankrupt', playerId: 0 }));
    // conservação: banco + tabuleiro = totais
    expect(state.bank.hotels + Object.values(state.buildings).filter((b) => b === MAX_BUILDINGS).length).toBe(12);
    expect(state.bank.houses + Object.values(state.buildings).reduce((a, b) => a + (b > 0 && b < MAX_BUILDINGS ? b : 0), 0)).toBe(32);
  });

  it('credor recebe propriedade COM hipoteca mantida e o caixa do falido', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    s.ownership[1] = 0;
    s.mortgages[1] = true;
    s.players[0]!.cash = 30;
    s.players[1]!.cash = 500;

    const { state, events } = applyAction(s, { type: 'DECLARE_BANKRUPTCY', creditorId: 1 });
    expect(state.ownership[1]).toBe(1);
    expect(state.mortgages[1]).toBe(true); // hipoteca sobrevive à transferência
    expect(state.players[1]!.cash).toBe(530); // 500 + 30 do falido
    expect(state.players[0]!.cash).toBe(0);
    expect(state.players[0]!.bankrupt).toBe(true);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'bankrupt', playerId: 0, creditorId: 1 }),
    );
  });

  it('comprar de jogador demole hotel sem compensação e devolve a vaga ao banco', () => {
    // pouso na casa 3 (hotel do jogador 1) => paga aluguel e pode comprar por 2x
    const seed = findSeed((d1, d2) => d1 + d2 <= 3 && d1 + d2 >= 2);
    const s = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 3 - (d1 + d2);
    s.ownership[3] = 1;
    s.buildings[3] = MAX_BUILDINGS;
    s.bank.hotels -= 1;
    s.players[0]!.cash = 1000;

    const afterRoll = applyAction(s, { type: 'ROLL' });
    expect(afterRoll.state.turn.stage).toBe('decision');
    // aluguel do hotel da casa 3 = 250 (rents[5])
    expect(afterRoll.state.players[0]!.cash).toBe(1000 - 250);

    const { state, events } = applyAction(afterRoll.state, { type: 'BUY_FROM_PLAYER' });
    expect(state.ownership[3]).toBe(0);
    expect(state.buildings[3]).toBe(0); // demolido sem compensação
    expect(state.bank.hotels).toBe(12); // vaga devolvida ao banco
    expect(state.players[0]!.cash).toBe(750 - 120); // 2 x preço 60
    expect(events.some((e) => e.type === 'building_sold')).toBe(false); // demolição não gera venda
  });
});

// ---------------------------------------------------------------------------
// Casa "Vá para a Prisão" (30) — sem pró-labore ao ser alcançada
// ---------------------------------------------------------------------------
describe('casa Vá para a Prisão', () => {
  it('pousar exatamente na casa 30 prende sem pagar pró-labore', () => {
    const seed = findSeed((d1, d2) => d1 + d2 <= 12); // qualquer soma cabe
    const s = createGame(TWO_PLAYERS, { seed });
    const [d1, d2] = predictDice(s);
    const sum = d1 + d2;
    s.players[0]!.position = POS_GO_TO_JAIL - sum; // pouso exato, sem passar do início
    const before = s.players[0]!.cash;

    const { state, events } = applyAction(s, { type: 'ROLL' });
    expect(state.players[0]!.position).toBe(POS_JAIL);
    expect(state.players[0]!.inJail).toBe(true);
    expect(state.players[0]!.cash).toBe(before);
    expect(events.some((e) => e.type === 'salary_collected')).toBe(false);
    expect(state.turn.stage).toBe('end');
  });
});

// ---------------------------------------------------------------------------
// Erros de estágio / regras de ação (lacunas do plano de testes)
// ---------------------------------------------------------------------------
describe('erros de estágio e regras de ação', () => {
  it('END_TURN fora do estágio end => wrong_stage', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    expectEngineError(() => applyAction(s, { type: 'END_TURN' }), 'wrong_stage');
  });

  it('ROLL durante decision => wrong_stage', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const [d1, d2] = predictDice(s);
    s.players[0]!.position = 21 - (d1 + d2); // pouso na Flamengo (sem dono)
    const { state } = applyAction(s, { type: 'ROLL' });
    expect(state.turn.stage).toBe('decision');
    expectEngineError(() => applyAction(state, { type: 'ROLL' }), 'wrong_stage');
    expectEngineError(() => applyAction(state, { type: 'END_TURN' }), 'wrong_stage');
  });

  it('BUY/DECLINE/BUY_FROM_PLAYER fora de decision => wrong_stage', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    expectEngineError(() => applyAction(s, { type: 'BUY' }), 'wrong_stage');
    expectEngineError(() => applyAction(s, { type: 'DECLINE' }), 'wrong_stage');
    expectEngineError(() => applyAction(s, { type: 'BUY_FROM_PLAYER' }), 'wrong_stage');
  });

  it('BUILD: not_street, bad_count, not_owner, not_on_tile, mortgaged', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    s.players[0]!.cash = 5000;
    // casa 20 (Parada Livre) não é construível
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 20 }), 'not_street');
    // quantidade inválida
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 1, count: 0 }), 'bad_count');
    // sem dono
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 1 }), 'not_owner');
    // dono, mas não está pisando
    s.ownership[1] = 0;
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 1 }), 'not_on_tile');
    // pisando, mas hipotecada
    s.players[0]!.position = 1;
    s.mortgages[1] = true;
    expectEngineError(() => applyAction(s, { type: 'BUILD', tileId: 1 }), 'mortgaged');
  });

  it('DECLARE_BANKRUPTCY de jogador já falido => already_bankrupt', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    s.players[0]!.bankrupt = true;
    expectEngineError(() => applyAction(s, { type: 'DECLARE_BANKRUPTCY' }), 'already_bankrupt');
  });

  it('ações após o fim da partida => game_over', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    const { state } = applyAction(s, { type: 'MATCH_TIMEOUT' });
    expectEngineError(() => applyAction(state, { type: 'ROLL' }), 'game_over');
  });

  it('MATCH_TIMEOUT: vence o jogador vivo com maior fortuna', () => {
    const s = createGame(TWO_PLAYERS, { seed: 42 });
    s.players[1]!.cash = 5000; // mais fortuna que o jogador 0 (1500)
    const { state, events } = applyAction(s, { type: 'MATCH_TIMEOUT' });
    expect(state.phase).toBe('finished');
    expect(state.endReason).toBe('time_limit');
    expect(state.winnerId).toBe(1);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'game_over', winnerId: 1, reason: 'time_limit' }),
    );
  });
});