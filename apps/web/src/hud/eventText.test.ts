/**
 * Testes do módulo puro eventText (HUD).
 *
 * Objetivo: garantir que TODOS os tipos de evento do engine tenham um texto
 * amigável no log, além dos rótulos de vitória e da duração da partida.
 */
import { describe, expect, it } from 'vitest';
import { BOARD, type GameEvent } from '@bi/engine';
import { VICTORY_INFO, eventText, matchDurationLabel } from './eventText';

/** Amostra com um evento de cada variante do union GameEvent. */
const SAMPLES: Array<{ name: string; ev: GameEvent }> = [
  { name: 'turn_started', ev: { type: 'turn_started', playerId: 0, round: 2 } },
  { name: 'dice_rolled', ev: { type: 'dice_rolled', playerId: 0, dice: [3, 4], isDoubles: false } },
  { name: 'dice_rolled_duplo', ev: { type: 'dice_rolled', playerId: 0, dice: [3, 3], isDoubles: true } },
  { name: 'player_moved', ev: { type: 'player_moved', playerId: 0, from: 5, to: 9, passedStart: false } },
  {
    name: 'player_moved_passou_inicio',
    ev: { type: 'player_moved', playerId: 0, from: 38, to: 0, passedStart: true },
  },
  { name: 'salary_collected', ev: { type: 'salary_collected', playerId: 0, amount: 200 } },
  {
    name: 'payment_banco_para_jogador',
    ev: { type: 'payment', fromId: null, toId: 0, amount: 200, reason: 'lucros_e_dividendos' },
  },
  {
    name: 'payment_jogador_para_banco',
    ev: { type: 'payment', fromId: 0, toId: null, amount: 200, reason: 'imposto_de_renda' },
  },
  {
    name: 'payment_jogador_para_jogador',
    ev: { type: 'payment', fromId: 0, toId: 1, amount: 75, reason: 'aluguel', tileId: 1 },
  },
  { name: 'property_purchased', ev: { type: 'property_purchased', playerId: 0, tileId: 1, price: 100 } },
  {
    name: 'property_bought_from_player',
    ev: {
      type: 'property_bought_from_player',
      playerId: 0,
      tileId: 1,
      price: 200,
      sellerId: 1,
      demolished: 2,
    },
  },
  {
    name: 'property_bought_from_player_sem_demolicao',
    ev: {
      type: 'property_bought_from_player',
      playerId: 0,
      tileId: 1,
      price: 200,
      sellerId: 1,
      demolished: 0,
    },
  },
  { name: 'purchase_declined', ev: { type: 'purchase_declined', playerId: 0, tileId: 1 } },
  { name: 'cannot_afford', ev: { type: 'cannot_afford', playerId: 0, tileId: 1 } },
  { name: 'tile_nothing', ev: { type: 'tile_nothing', playerId: 0, tileId: 20 } },
  {
    name: 'card_drawn',
    ev: {
      type: 'card_drawn',
      playerId: 0,
      cardId: 5,
      text: 'Volte três casas.',
      action: { kind: 'go_to_start' },
    },
  },
  { name: 'went_to_jail', ev: { type: 'went_to_jail', playerId: 0 } },
  { name: 'jail_left', ev: { type: 'jail_left', playerId: 0, method: 'doubles' } },
  { name: 'jail_still', ev: { type: 'jail_still', playerId: 0, jailTurns: 2 } },
  { name: 'building_built', ev: { type: 'building_built', playerId: 0, tileId: 1, count: 1, total: 2 } },
  { name: 'building_sold', ev: { type: 'building_sold', playerId: 0, tileId: 1, count: 1, total: 1 } },
  { name: 'mortgaged', ev: { type: 'mortgaged', playerId: 0, tileId: 1, amount: 50 } },
  { name: 'unmortgaged', ev: { type: 'unmortgaged', playerId: 0, tileId: 1, amount: 60 } },
  {
    name: 'liquidation',
    ev: { type: 'liquidation', playerId: 0, buildingsSold: 1, propertiesMortgaged: 2 },
  },
  { name: 'bankrupt_com_credor', ev: { type: 'bankrupt', playerId: 0, creditorId: 1 } },
  { name: 'bankrupt_sem_credor', ev: { type: 'bankrupt', playerId: 0, creditorId: null } },
  { name: 'turn_ended', ev: { type: 'turn_ended', playerId: 0 } },
  { name: 'game_over_last_player', ev: { type: 'game_over', winnerId: 0, reason: 'last_player' } },
  { name: 'game_over_time_limit', ev: { type: 'game_over', winnerId: 1, reason: 'time_limit' } },
  { name: 'game_over_three_groups', ev: { type: 'game_over', winnerId: 0, reason: 'three_groups' } },
  { name: 'game_over_all_companies', ev: { type: 'game_over', winnerId: 2, reason: 'all_companies' } },
];

describe('eventText: cobertura de todos os tipos de evento', () => {
  it('existe amostra para cada um dos 24+ variantes do union', () => {
    // 31 amostras cobrindo todos os ramos (inclui duplicados/doubles,
    // passedStart e os 4 motivos de game_over)
    expect(SAMPLES.length).toBeGreaterThanOrEqual(30);
  });

  it.each(SAMPLES)('$name: gera texto não vazio com emoji', ({ ev }) => {
    const t = eventText(ev);
    expect(t.length).toBeGreaterThan(0);
    // todo texto de log começa com um emoji (usa spread: alguns são pares
    // de surrogate e `t[0]` pegaria só a metade)
    expect([...t][0]).toMatch(/\p{Extended_Pictographic}/u);
  });

  it('turn_started cita jogador e rodada', () => {
    expect(eventText({ type: 'turn_started', playerId: 2, round: 7 })).toContain('jogador 3');
    expect(eventText({ type: 'turn_started', playerId: 2, round: 7 })).toContain('rodada 7');
  });

  it('dice_rolled soma os dados e marca DUPLO!', () => {
    expect(eventText({ type: 'dice_rolled', playerId: 0, dice: [3, 4], isDoubles: false })).toContain('3 + 4 = 7');
    const dup = eventText({ type: 'dice_rolled', playerId: 0, dice: [3, 3], isDoubles: true });
    expect(dup).toContain('3 + 3 = 6');
    expect(dup).toContain('DUPLO');
  });

  it('player_moved distingue movimento simples de passar pelo início', () => {
    const simple = eventText({ type: 'player_moved', playerId: 0, from: 5, to: 9, passedStart: false });
    expect(simple).toContain('de 5 para 9');
    const start = eventText({ type: 'player_moved', playerId: 0, from: 38, to: 0, passedStart: true });
    expect(start).toContain('início');
  });

  it('payment cobre banco→jogador, jogador→banco e jogador→jogador', () => {
    const inEvent = eventText({ type: 'payment', fromId: null, toId: 0, amount: 200, reason: 'x' });
    expect(inEvent).toContain('Banco pagou $200');
    const outEvent = eventText({ type: 'payment', fromId: 0, toId: null, amount: 50, reason: 'y' });
    expect(outEvent).toContain('Pagou $50');
    const between = eventText({ type: 'payment', fromId: 0, toId: 1, amount: 75, reason: 'aluguel' });
    expect(between).toContain('Jogador 1');
    expect(between).toContain('Jogador 2');
    expect(between).toContain('$75');
  });

  it('eventos de propriedade usam o nome da casa do BOARD', () => {
    const name = BOARD[1]!.name;
    expect(eventText({ type: 'property_purchased', playerId: 0, tileId: 1, price: 100 })).toContain(name);
    expect(eventText({ type: 'purchase_declined', playerId: 0, tileId: 1 })).toContain(name);
    expect(eventText({ type: 'cannot_afford', playerId: 0, tileId: 1 })).toContain(name);
    expect(eventText({ type: 'tile_nothing', playerId: 0, tileId: 1 })).toContain(name);
    const bought = eventText({
      type: 'property_bought_from_player',
      playerId: 0,
      tileId: 1,
      price: 200,
      sellerId: 1,
      demolished: 2,
    });
    expect(bought).toContain(name);
    expect(bought).toContain('demolidas');
    const clean = eventText({
      type: 'property_bought_from_player',
      playerId: 0,
      tileId: 1,
      price: 200,
      sellerId: 1,
      demolished: 0,
    });
    expect(clean).not.toContain('demolidas');
  });

  it('bankrupt distingue credor (jogador) e banco', () => {
    const withCreditor = eventText({ type: 'bankrupt', playerId: 0, creditorId: 1 });
    expect(withCreditor).toContain('Jogador 2');
    const toBank = eventText({ type: 'bankrupt', playerId: 0, creditorId: null });
    expect(toBank).toContain('banco');
  });

  it('game_over cita o motivo correto para cada condição de vitória', () => {
    expect(eventText({ type: 'game_over', winnerId: 0, reason: 'last_player' })).toContain('último de pé');
    expect(eventText({ type: 'game_over', winnerId: 0, reason: 'three_groups' })).toContain('3 grupos');
    expect(eventText({ type: 'game_over', winnerId: 0, reason: 'all_companies' })).toContain('companhias');
    expect(eventText({ type: 'game_over', winnerId: 1, reason: 'time_limit' })).toContain('tempo');
  });

  it('card_drawn exibe o texto da carta', () => {
    const t = eventText({
      type: 'card_drawn',
      playerId: 0,
      cardId: 1,
      text: 'Mensagem da carta',
      action: { kind: 'pay', amount: 50 },
    });
    expect(t).toContain('Mensagem da carta');
  });

  it('tipo desconhecido retorna string vazia (não quebra o log)', () => {
    expect(eventText({ type: 'evento_futuro' } as unknown as GameEvent)).toBe('');
  });
});

describe('matchDurationLabel', () => {
  it('0 e negativos => Livre', () => {
    expect(matchDurationLabel(0)).toBe('Livre');
    expect(matchDurationLabel(-10)).toBe('Livre');
  });

  it('minutos exatos => "N min"', () => {
    expect(matchDurationLabel(60)).toBe('1 min');
    expect(matchDurationLabel(900)).toBe('15 min');
    expect(matchDurationLabel(1800)).toBe('30 min');
  });

  it('fora de minuto exato => formato horas; minuto exato vira "min"', () => {
    expect(matchDurationLabel(90)).toBe('1:30 h');
    expect(matchDurationLabel(5430)).toBe('90:30 h');
    expect(matchDurationLabel(5400)).toBe('90 min'); // 5400 = 90min exatos
  });
});

describe('VICTORY_INFO', () => {
  it('expõe as três condições de vitória com rótulo e emoji', () => {
    expect(VICTORY_INFO.map((v) => v.id)).toEqual(['classic', 'three_groups', 'all_companies']);
    for (const v of VICTORY_INFO) {
      expect(v.label.length).toBeGreaterThan(0);
      expect(v.emoji.length).toBeGreaterThan(0);
    }
  });
});