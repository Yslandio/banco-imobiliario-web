import { BOARD, type GameEvent, type VictoryMode } from '@bi/engine';

/**
 * Textos de eventos para o log do HUD — módulo puro (sem React) para que a
 * cobertura de eventos possa ser testada sem montar componentes.
 */

/** Rótulos das condições de vitória (mesma base da tela de configuração). */
export const VICTORY_INFO: { id: VictoryMode; label: string; emoji: string }[] = [
  { id: 'classic', label: 'Clássico', emoji: '👑' },
  { id: 'three_groups', label: 'Impérios', emoji: '🏰' },
  { id: 'all_companies', label: 'Mogno', emoji: '🏢' },
];

/** Rótulo curto da duração da partida ("Livre", "15 min"…). */
export function matchDurationLabel(secs: number): string {
  if (secs <= 0) return 'Livre';
  if (secs % 60 === 0) return `${secs / 60} min`;
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} h`;
}

/** Texto amigável de um evento do engine (usado no log e em testes). */
export function eventText(ev: GameEvent): string {
  switch (ev.type) {
    case 'turn_started':
      return `▶️ Vez do jogador ${ev.playerId + 1} (rodada ${ev.round})`;
    case 'dice_rolled':
      return `🎲 ${ev.dice[0]} + ${ev.dice[1]} = ${ev.dice[0] + ev.dice[1]}${ev.isDoubles ? ' — DUPLO!' : ''}`;
    case 'player_moved':
      return ev.passedStart
        ? '💵 Passou pelo início e recebeu $200 mil'
        : `🚶 Moveu de ${ev.from} para ${ev.to}`;
    case 'salary_collected':
      return `💵 Recebeu $${ev.amount} mil`;
    case 'payment':
      if (ev.fromId === null) return `🏦 Banco pagou $${ev.amount} mil (${ev.reason})`;
      if (ev.toId === null) return `💸 Pagou $${ev.amount} mil ao banco (${ev.reason})`;
      return `💸 Jogador ${ev.fromId + 1} → Jogador ${ev.toId + 1}: $${ev.amount} mil (${ev.reason})`;
    case 'property_purchased':
      return `🏷️ Jogador ${ev.playerId + 1} comprou ${BOARD[ev.tileId]?.name} ($${ev.price} mil)`;
    case 'property_bought_from_player': {
      const demol =
        ev.demolished > 0 ? ` — ${ev.demolished} construção(ões) demolidas` : '';
      return `🤝 Jogador ${ev.playerId + 1} comprou ${BOARD[ev.tileId]?.name} de Jogador ${ev.sellerId + 1} por $${ev.price} mil${demol}`;
    }
    case 'purchase_declined':
      return `🙅 Jogador ${ev.playerId + 1} não comprou ${BOARD[ev.tileId]?.name}`;
    case 'cannot_afford':
      return `🚫 Jogador ${ev.playerId + 1} não tem saldo para ${BOARD[ev.tileId]?.name}`;
    case 'tile_nothing':
      return `✨ Nada acontece em ${BOARD[ev.tileId]?.name}`;
    case 'card_drawn':
      return `🃏 Carta: "${ev.text}"`;
    case 'went_to_jail':
      return `🚔 Jogador ${ev.playerId + 1} foi para a cadeia!`;
    case 'jail_left':
      return `🔓 Jogador ${ev.playerId + 1} saiu da cadeia (${ev.method})`;
    case 'jail_still':
      return `⛓️ Jogador ${ev.playerId + 1} continua na cadeia (${ev.jailTurns}/3)`;
    case 'building_built':
      return `🏗️ Construído em ${BOARD[ev.tileId]?.name} (total ${ev.total})`;
    case 'building_sold':
      return `🧾 Vendido em ${BOARD[ev.tileId]?.name} (total ${ev.total})`;
    case 'mortgaged':
      return `🏦 Hipotecou ${BOARD[ev.tileId]?.name} (+$${ev.amount} mil)`;
    case 'unmortgaged':
      return `🔓 Resgatou ${BOARD[ev.tileId]?.name} (-$${ev.amount} mil)`;
    case 'liquidation':
      return `🧯 Jogador ${ev.playerId + 1} liquideou bens para pagar dívidas`;
    case 'bankrupt':
      return ev.creditorId != null
        ? `💀 Jogador ${ev.playerId + 1} faliu! Terrenos e dinheiro vão para Jogador ${ev.creditorId + 1} (construções demolidas)`
        : `💀 Jogador ${ev.playerId + 1} faliu! Terrenos voltam ao banco, sem dono`;
    case 'turn_ended':
      return `⏭️ Fim do turno de ${ev.playerId + 1}`;
    case 'game_over': {
      const why =
        ev.reason === 'three_groups'
          ? ' completou 3 grupos de terrenos!'
          : ev.reason === 'all_companies'
            ? ' comprou todas as companhias!'
            : ev.reason === 'time_limit'
              ? ' venceu pelo maior fortuna com o tempo esgotado!'
              : ' foi o último de pé!';
      return `🏆 FIM DE JOGO — jogador ${ev.winnerId + 1}${why}`;
    }
    default:
      return '';
  }
}