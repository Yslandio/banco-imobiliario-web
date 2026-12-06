import {
  getTile,
  MAX_BUILDINGS,
  pendingDecision,
  tilesOfColor,
  type BotPersonality,
  type ColorGroup,
  type GameAction,
  type GameState,
} from '@bi/engine';

// ---------------------------------------------------------------------------
// Bots simples (Fase 3): heurísticas clássicas de Banco Imobiliário com
// 3 personalidades. O bot é conduzido pelo driver de turnos (useTurnDriver),
// que consulta decideBotAction() quando é a vez de um jogador `isBot`.
// ---------------------------------------------------------------------------

interface BotStyle {
  /** Reserva de caixa mínima mantida para pagar aluguéis. */
  reserve: number;
  /** Caixa extra exigida quando a compra completa um grupo de cor. */
  groupBonus: number;
  /** Caixa mínima (após pagar a casa) para investir em construção. */
  buildReserve: number;
  /** Caixa mínima para pagar fiança voluntariamente. */
  fineCash: number;
}

const STYLES: Record<BotPersonality, BotStyle> = {
  // Agressivo: compra quase tudo, constrói cedo, paga fiança sem cerimônia.
  agressivo: { reserve: 40, groupBonus: 0, buildReserve: 150, fineCash: 250 },
  // Comprador: adquire propriedades, investe com moderação.
  comprador: { reserve: 80, groupBonus: 20, buildReserve: 220, fineCash: 400 },
  // Econômico: conservador, acumula caixa, só constrói com muita folga.
  economico: { reserve: 150, groupBonus: 60, buildReserve: 350, fineCash: 600 },
};

function styleOf(state: GameState): BotStyle {
  const p = state.players[state.turn.playerId];
  return STYLES[p?.personality ?? 'comprador'];
}

function ownsFullColor(state: GameState, playerId: number, color: ColorGroup): boolean {
  return tilesOfColor(color).every((id) => state.ownership[id] === playerId);
}

/** A compra deste tile completaria um grupo de cor (ou todas as companhias)? */
function completesGroup(state: GameState, playerId: number, tileId: number): boolean {
  const tile = getTile(tileId);
  if (tile.type === 'company') {
    return Object.keys(state.ownership).every(
      (k) => getTile(Number(k)).type !== 'company' || state.ownership[Number(k)] === playerId,
    );
  }
  const color = tile.color;
  if (!color) return false;
  const others = tilesOfColor(color).filter((id) => id !== tileId);
  return others.every((id) => state.ownership[id] === playerId);
}

/**
 * Melhor construção disponível. Regras: casas podem ser construídas sem o
 * grupo completo, mas o hotel exige o grupo; o bot só constrói NO TERRENO
 * EM ESTÁ PISANDO (regra da casa) e respeitando o equilíbrio do grupo.
 */
function findBestBuild(state: GameState, playerId: number, style: BotStyle): number | null {
  const p = state.players[playerId]!;
  const tile = getTile(p.position);
  if (tile.type !== 'street' || !tile.color) return null;
  const tileId = tile.id;
  if (state.ownership[tileId] !== playerId) return null;
  if (state.mortgages[tileId]) return null;
  const level = state.buildings[tileId] ?? 0;
  if (level >= MAX_BUILDINGS) return null;
  // hotel (5º nível): exige o grupo completo e o grupo sem hipotecas
  if (level === MAX_BUILDINGS - 1) {
    if (!ownsFullColor(state, playerId, tile.color)) return null;
    if (tilesOfColor(tile.color).some((g) => state.mortgages[g])) return null;
  }
  // equilíbrio: mínimo entre os terrenos do grupo que o jogador possui
  const myGroup = tilesOfColor(tile.color).filter((g) => state.ownership[g] === playerId);
  const minInGroup = Math.min(...myGroup.map((g) => state.buildings[g] ?? 0));
  if (level !== minInGroup) return null;
  const housePrice = tile.housePrice ?? 0;
  if (p.cash - housePrice < style.buildReserve) return null;
  return tileId;
}

/** Hipoteca resgatável com folga no caixa. */
function findRedeemable(state: GameState, playerId: number, style: BotStyle): number | null {
  for (let id = 0; id < 40; id++) {
    if (state.ownership[id] !== playerId) continue;
    if (!state.mortgages[id]) continue;
    const cost = Math.round((getTile(id).price ?? 0) * 0.5 * 1.2);
    if (state.players[playerId]!.cash - cost >= style.reserve + 120) return id;
  }
  return null;
}

/**
 * Decide a próxima ação do bot. Retorna null quando não há ação possível
 * (jogo encerrado ou jogador falido). Com `ignoreIsBot`, serve também para
 * o modo "tempo esgotado": joga o turno pelo humano conforme a personalidade.
 */
export function decideBotAction(state: GameState, opts?: { ignoreIsBot?: boolean }): GameAction | null {
  if (state.phase !== 'playing') return null;
  const p = state.players[state.turn.playerId];
  if (!p || p.bankrupt) return null;
  if (!p.isBot && !opts?.ignoreIsBot) return null;

  const style = styleOf(state);
  const { stage } = state.turn;

  if (stage === 'roll') {
    if (p.inJail) {
      // cartão de saída: usa se o caixa está apertado; senão tenta as duplas
      if (p.jailCards > 0 && p.cash < style.fineCash + 200) return { type: 'USE_JAIL_CARD' };
      // paga a fiança quando tem folga de caixa (ou já cumpriu um turno na cadeia)
      if (p.cash >= style.fineCash && p.jailTurns >= 1) {
        return { type: 'PAY_JAIL_FINE' };
      }
    }
    return { type: 'ROLL' };
  }

  if (stage === 'decision') {
    const pending = pendingDecision(state);
    if (!pending) return { type: 'END_TURN' }; // não deveria ocorrer; segurança

    if (pending.kind === 'buy') {
      const left = p.cash - pending.price;
      if (left < 0) return { type: 'DECLINE' };
      const bonus = completesGroup(state, p.id, pending.tileId) ? style.groupBonus : 0;
      if (left >= style.reserve + bonus) return { type: 'BUY' };
      return { type: 'DECLINE' };
    }

    // propriedade de adversário: o aluguel já foi cobrado na pouso; resta a
    // opção de comprar o terreno por 2× o preço. Agressivo quer o terreno
    // (mesmo pagando mais); comprador exige reserva; econômico só compra
    // com muita folga — senão mantém só o aluguel pago.
    const buyPrice = pending.buyPrice ?? 0;
    if (p.cash >= buyPrice) {
      const leftAfterBuy = p.cash - buyPrice;
      const aggressive = p.personality === 'agressivo';
      const groupValue = completesGroup(state, p.id, pending.tileId) ? style.groupBonus * 2 : 0;
      if (aggressive || leftAfterBuy >= style.reserve * 0.6 + groupValue) {
        return { type: 'BUY_FROM_PLAYER' };
      }
    }
    return { type: 'DECLINE' };
  }

  // stage 'end': investe um pouco e encerra o turno
  const build = findBestBuild(state, p.id, style);
  if (build !== null) return { type: 'BUILD', tileId: build };

  const redeem = findRedeemable(state, p.id, style);
  if (redeem !== null) return { type: 'UNMORTGAGE', tileId: redeem };

  return { type: 'END_TURN' };
}