import { useEffect, useState } from 'react';
import {
  BOARD,
  BUILDING_SELL_RATIO,
  MAX_BUILDINGS,
  pendingDecision,
  type ColorGroup,
  type Tile,
} from '@bi/engine';
import { GROUP_COLORS } from '../scene/layout';
import { currentPlayer, useGameStore } from '../store/gameStore';
import { useOnlineStore } from '../store/onlineStore';
import { RulesModal } from './RulesModal';
import { VICTORY_INFO, eventText, matchDurationLabel } from './eventText';

// ---------------------------------------------------------------------------
// HUD: placar, dados, ações contextuais, log de eventos e painel de gestão.
// Identidade visual: mesma paleta "papel" do tabuleiro (ver index.css).
// ---------------------------------------------------------------------------

/**
 * Alerta destacado quando o jogador cai no terreno de um adversário e paga
 * aluguel — banner no topo com o nome da casa e o valor.
 */
function RentAlert() {
  const rentAlert = useGameStore((s) => s.rentAlert);
  const state = useGameStore((s) => s.state);

  useEffect(() => {
    if (!rentAlert) return;
    const t = setTimeout(() => useGameStore.getState().clearRentAlert(), 3400);
    return () => clearTimeout(t);
  }, [rentAlert]);

  if (!rentAlert || !state) return null;
  const tile = BOARD[rentAlert.tileId];
  const payer = state.players[rentAlert.fromId];
  const receiver = rentAlert.toId !== null ? state.players[rentAlert.toId] : null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-32 flex justify-center sm:top-24">
      <div
        key={rentAlert.seq}
        className="rent-alert pointer-events-auto flex items-center gap-3 rounded-2xl px-5 py-3 shadow-2xl"
        style={{
          background: 'var(--red)',
          border: '2px solid #ff8a8e',
          boxShadow: '0 6px 0 #a02328, 0 14px 24px -8px rgba(0,0,0,.45)',
        }}
      >
        <span className="text-3xl drop-shadow">💸</span>
        <div className="text-white">
          <div className="text-xs font-extrabold uppercase tracking-wide opacity-90">Aluguel pago!</div>
          <div className="text-lg font-extrabold leading-tight drop-shadow">
            {payer?.name} pagou <span className="tabular-nums">${rentAlert.amount.toLocaleString('pt-BR')} mil</span>
            {receiver ? <> para <b>{receiver.name}</b></> : null}
          </div>
          {tile && <div className="text-xs font-bold opacity-90">📍 {tile.name}</div>}
        </div>
        <button
          className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/20 text-sm font-black text-white hover:bg-black/30"
          onClick={() => useGameStore.getState().clearRentAlert()}
          aria-label="Fechar alerta"
          title="Fechar"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

/** Meta visual do popup de carta por tipo de ação. */
const CARD_KIND_META: Record<string, { icon: string; accent: string }> = {
  pay: { icon: '💸', accent: 'var(--red)' },
  receive: { icon: '💰', accent: 'var(--green)' },
  go_to_jail: { icon: '🚔', accent: 'var(--orange)' },
  go_to_start: { icon: '🏁', accent: 'var(--sky)' },
  roll_again: { icon: '🎲', accent: 'var(--lilac)' },
  jail_card: { icon: '🔓', accent: 'var(--steel)' },
  luck_or_reverse: { icon: '🎲', accent: 'var(--lilac)' },
};

/** Resultado em texto da carta (o "o que o jogador obteve"). */
function cardResultText(kind: string, amount?: number): string {
  switch (kind) {
    case 'pay':
      return `Pague $${amount ?? 0} mil ao banco`;
    case 'receive':
      return `Receba $${amount ?? 0} mil do banco`;
    case 'go_to_jail':
      return 'Vá diretamente para a cadeia!';
    case 'go_to_start':
      return 'Volte ao Ponto de Partida e receba $200 mil';
    case 'roll_again':
      return 'Jogue os dados mais uma vez!';
    case 'jail_card':
      return 'Você ganhou a carta "Saia da Cadeia"!';
    case 'luck_or_reverse':
      return `Soma PAR dos dados: receba $${amount ?? 0} mil · ÍMPAR: pague $${amount ?? 0} mil`;
    default:
      return '';
  }
}

/**
 * Popup destacado de carta Sorte/Revés: mostra o texto da carta e o
 * resultado (o que o jogador obteve), com entrada animada "do baralho".
 */
function CardPopup() {
  const cardPopup = useGameStore((s) => s.cardPopup);
  const state = useGameStore((s) => s.state);

  useEffect(() => {
    if (!cardPopup) return;
    const t = setTimeout(() => useGameStore.getState().clearCardPopup(), 4200);
    return () => clearTimeout(t);
  }, [cardPopup]);

  if (!cardPopup || !state) return null;
  const meta = CARD_KIND_META[cardPopup.kind] ?? { icon: '🃏', accent: 'var(--lilac)' };
  const playerName = state.players[cardPopup.playerId]?.name;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-32 z-20 flex justify-center sm:top-24">
      <div
        key={cardPopup.seq}
        className="card-pop panel-game pointer-events-auto w-[min(92vw,26rem)] p-4 text-center"
        style={{ borderColor: meta.accent, color: 'var(--ink)' }}
      >
        <div className="flex items-center justify-center gap-2">
          <span className="text-3xl drop-shadow">{meta.icon}</span>
          <span className="hud-label" style={{ color: meta.accent }}>
            Sorte ou Revés
          </span>
          <button
            className="modal-x ml-2"
            onClick={() => useGameStore.getState().clearCardPopup()}
            aria-label="Fechar carta"
            title="Fechar"
          >
            ✕
          </button>
        </div>
        {playerName && (
          <div className="mt-1 text-xs font-bold" style={{ color: 'var(--ink-soft)' }}>
            {playerName} tirou uma carta
          </div>
        )}
        <div className="mt-2 text-base font-extrabold leading-snug">“{cardPopup.text}”</div>
        <div
          className="mx-auto mt-3 inline-block rounded-xl px-4 py-2 text-sm font-black text-white shadow"
          style={{ background: meta.accent }}
        >
          {cardResultText(cardPopup.kind, cardPopup.amount)}
        </div>
      </div>
    </div>
  );
}

function TileInfo() {
  const focusTile = useGameStore((s) => s.focusTile);
  const state = useGameStore((s) => s.state);
  if (focusTile === null || !state) return null;
  const tile = BOARD[focusTile];
  if (!tile) return null;
  const owner = state.ownership[focusTile];
  const level = state.buildings[focusTile] ?? 0;
  const mortgaged = state.mortgages[focusTile] ?? false;
  const ownerName = owner !== null && owner !== undefined ? state.players[owner]?.name : null;

  return (
    <div
      className="panel-game pointer-events-auto absolute left-2 right-2 top-32 p-3 text-sm sm:left-auto sm:right-3 sm:top-20 sm:w-60"
      style={{ color: 'var(--ink)' }}
    >
      <div className="flex items-center justify-between">
        <b className="text-base">{tile.name}</b>
        <button
          className="rounded-lg px-1.5 text-sm opacity-50 hover:opacity-100"
          style={{ color: 'var(--ink-soft)' }}
          onClick={() => useGameStore.getState().setFocus(null)}
        >
          ✕
        </button>
      </div>
      {tile.price !== undefined && (
        <div><span className="hud-label">Preço</span> ${tile.price} mil</div>
      )}
      {tile.rent !== undefined && (
        <div><span className="hud-label">Aluguel base</span> ${tile.rent} mil</div>
      )}
      {tile.type === 'company' && <div>Aluguel: {tile.multiplier} × dados</div>}
      <div><span className="hud-label">Dono</span> {ownerName ?? 'Banco'}</div>
      {level > 0 && <div>{level === 5 ? '🏨 Hotel' : `🏠 ${level} casa(s)`}</div>}
      {mortgaged && <div className="font-extrabold" style={{ color: 'var(--red)' }}>Hipotecada</div>}
    </div>
  );
}

/**
 * Ações de gestão do terreno tocado (vender casa/hotel, hipotecar, resgatar).
 * Renderizam DENTRO da coluna de ações à direita (junto de construir/encerrar),
 * em vez de um painel central solto — tudo num lugar só, com tamanho uniforme.
 */
function ManageActions() {
  const state = useGameStore((s) => s.state);
  const focusTile = useGameStore((s) => s.focusTile);
  const dispatch = useGameStore((s) => s.dispatch);
  const queueLen = useGameStore((s) => s.queue.length);
  const rolling = useGameStore((s) => s.dice.rolling);
  const onlineMode = useGameStore((s) => s.onlineMode);
  const myPlayerId = useOnlineStore((s) => s.myPlayerId);
  if (!state || focusTile === null) return null;
  const player = currentPlayer(state);
  const tile = BOARD[focusTile];
  if (!player || !tile || (tile.type !== 'street' && tile.type !== 'company')) return null;
  if (state.ownership[focusTile] !== player.id) return null;
  // 'end' (fluxo normal) ou 'roll' (dupla extra após compra de adversário):
  // o engine permite construir em qualquer stage, desde que o dono pisote o lote.
  if (state.turn.stage !== 'end' && state.turn.stage !== 'roll') return null;
  // Bot gerencia sozinho; humano só gerencia com a fila de animações vazia.
  if (player.isBot) return null;
  // Online: nunca gerencia os terrenos do jogador remoto da vez.
  if (onlineMode && player.id !== myPlayerId) return null;
  if (queueLen > 0 || rolling) return null;

  const level = state.buildings[focusTile] ?? 0;
  const mortgaged = state.mortgages[focusTile] ?? false;
  const isStreet = tile.type === 'street';
  const canMortgage = !mortgaged && level === 0;
  const canUnmortgage = mortgaged;

  // Venda de construções (espelho das regras do engine):
  // só do terreno mais construído do grupo próprio; hotel exige 4 casas no banco.
  const maxInGroup = isStreet && tile.color
    ? Math.max(
        ...BOARD.filter(
          (g) => g.color === tile.color && state.ownership[g.id] === player.id,
        ).map((g) => state.buildings[g.id] ?? 0),
      )
    : level;
  const sellBlock =
    level === 0
      ? null
      : level !== maxInGroup
        ? 'Venda primeiro do terreno mais construído do grupo'
        : level === MAX_BUILDINGS && state.bank.houses < 4
          ? 'O banco não tem 4 casas para rebaixar o hotel'
          : null;
  const refund =
    tile.housePrice !== undefined ? Math.round(tile.housePrice * BUILDING_SELL_RATIO) : 0;

  return (
    <>
      {level > 0 && (
        <button
          className="btn-game btn-orange pointer-events-auto"
          disabled={sellBlock !== null}
          title={
            sellBlock === null
              ? level === MAX_BUILDINGS
                ? `Vender o hotel (vira 4 casas) e receber $${refund} mil`
                : `Vender 1 casa e receber $${refund} mil`
              : sellBlock
          }
          onClick={() => dispatch({ type: 'SELL_BUILDING', tileId: focusTile })}
        >
          💸 {level === MAX_BUILDINGS ? 'Vender hotel' : 'Vender casa'} (+${refund} mil)
        </button>
      )}
      {canMortgage && tile.price !== undefined && (
        <button
          className="btn-game btn-orange pointer-events-auto"
          title={`Hipotecar ${tile.name} e receber $${Math.floor(tile.price / 2)} mil`}
          onClick={() => dispatch({ type: 'MORTGAGE', tileId: focusTile })}
        >
          🏦 Hipotecar (+${Math.floor(tile.price / 2)} mil)
        </button>
      )}
      {canUnmortgage && tile.price !== undefined && (
        <button
          className="btn-game btn-sky pointer-events-auto"
          title={`Resgatar a hipoteca de ${tile.name} (-$${Math.ceil((tile.price / 2) * 1.2)} mil)`}
          onClick={() => dispatch({ type: 'UNMORTGAGE', tileId: focusTile })}
        >
          🔓 Resgatar (-${Math.ceil((tile.price / 2) * 1.2)} mil)
        </button>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Painel de construção: todas as opções de casa/hotel por conjunto de cor.
// Regras espelhadas do engine: casas sem monopólio (equilíbrio uniforme entre
// os terrenos próprios do grupo); hotel exige grupo completo e sem hipotecas.
// ---------------------------------------------------------------------------

const GROUP_LABELS: Record<ColorGroup, string> = {
  roxo: 'Roxos',
  ciano: 'Ciano',
  lilas: 'Lilás',
  laranja: 'Laranjas',
  vermelho: 'Vermelhos',
  amarelo: 'Amarelos',
  verde: 'Verdes',
  turquesa: 'Turquesa',
};

/** Stepper de quantidade: − N + e atalho "MÁX" (limite = máximo possível). */
function QtyStepper({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const btn = 'flex h-7 w-7 items-center justify-center rounded-lg text-base font-black disabled:opacity-35';
  const btnStyle = { background: 'var(--paper-dark)', color: 'var(--ink-soft)' };
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button className={btn} style={btnStyle} disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label="Diminuir quantidade">
        −
      </button>
      <span className="w-5 text-center text-sm font-black tabular-nums">{value}</span>
      <button className={btn} style={btnStyle} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="Aumentar quantidade">
        +
      </button>
      <button
        className="rounded-lg px-1.5 py-1 text-[10px] font-black disabled:opacity-35"
        style={btnStyle}
        disabled={value >= max}
        onClick={() => onChange(max)}
      >
        MÁX
      </button>
    </div>
  );
}

function BuildPanel({ onClose }: { onClose: () => void }) {
  const state = useGameStore((s) => s.state);
  const dispatch = useGameStore((s) => s.dispatch);
  const player = state ? currentPlayer(state) : null;
  const [qty, setQty] = useState<Record<number, number>>({});

  // Fecha sozinho quando o turno muda (fim de turno / troca de jogador).
  // 'roll' também vale: dupla extra após compra de adversário permite construir.
  useEffect(() => {
    if (!state || !player) return;
    const okStage = state.turn.stage === 'end' || state.turn.stage === 'roll';
    if (!okStage || state.turn.playerId !== player.id) onClose();
  }, [state, player, onClose]);

  if (!state || !player) return null;

  // Agrupa os terrenos de rua por conjunto de cor.
  const groups = new Map<ColorGroup, Tile[]>();
  for (const tile of BOARD) {
    if (tile.type === 'street' && tile.color !== undefined) {
      const list = groups.get(tile.color) ?? [];
      list.push(tile);
      groups.set(tile.color, list);
    }
  }

  const bank = state.bank;

  return (
    <div className="modal-overlay z-30">
      <div
        className="panel-game flex max-h-[85vh] w-full max-w-lg flex-col p-4"
        style={{ color: 'var(--ink)' }}
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 pb-2">
          <div>
            <div className="text-xl font-black">🏗️ Construção</div>
            <div className="text-xs font-bold" style={{ color: 'var(--ink-soft)' }}>
              Banco: 🏠 {bank.houses} casas · 🏨 {bank.hotels} hotéis
            </div>
          </div>
          <button
            className="modal-x"
            onClick={onClose}
            aria-label="Fechar painel de construção"
            title="Fechar"
          >
            ✕
          </button>
        </div>
        <div className="mb-2 text-center text-[11px] font-bold" style={{ color: 'var(--ink-soft)' }}>
          Constrói-se pisando no terreno · venda com 💸 (devolve metade do valor ao banco)
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {[...groups.entries()].map(([color, tiles]) => {
            const owned = tiles.filter((t) => state.ownership[t.id] === player.id);
            if (owned.length === 0) return null;
            const accent = GROUP_COLORS[color];
            const hasMonopoly = owned.length === tiles.length;
            const ownedLevels = owned.map((t) => state.buildings[t.id] ?? 0);
            const minLevel = Math.min(...ownedLevels);
            const maxLevel = Math.max(...ownedLevels);
            const groupMortgaged = tiles.some((t) => state.mortgages[t.id]);

            return (
              <div key={color} className="overflow-hidden rounded-2xl" style={{ border: `2px solid ${accent}` }}>
                {/* Cabeça do conjunto */}
                <div
                  className="flex items-center justify-between px-3 py-1.5 text-white"
                  style={{ background: accent, textShadow: '0 1px 2px rgba(0,0,0,.35)' }}
                >
                  <span className="text-sm font-extrabold">
                    {GROUP_LABELS[color]}
                    {!hasMonopoly && <span className="ml-2 text-xs font-bold opacity-90">🔒 grupo incompleto</span>}
                  </span>
                  <span className="text-xs font-bold tabular-nums opacity-95">
                    {owned.length}/{tiles.length} terrenos
                  </span>
                </div>

                {/* Terrenos do conjunto */}
                {tiles.map((tile) => {
                  const mine = state.ownership[tile.id] === player.id;
                  const level = state.buildings[tile.id] ?? 0;
                  const mortgaged = state.mortgages[tile.id] ?? false;
                  const price = tile.housePrice ?? 0;
                  const refund = Math.round(price * BUILDING_SELL_RATIO);
                  const standing = player.position === tile.id;

                  // Equilíbrio do grupo: dá para construir aqui até "menor nível dos
                  // outros próprios + 1" (mirror do assert `b === minInGroup`).
                  const minOther = Math.min(
                    ...tiles
                      .filter((t) => t.id !== tile.id && state.ownership[t.id] === player.id)
                      .map((t) => state.buildings[t.id] ?? 0),
                  );
                  const balanceCap = Number.isFinite(minOther)
                    ? Math.max(0, minOther + 1 - level)
                    : MAX_BUILDINGS - 1 - level;

                  // Máximo de casas possível: equilíbrio + teto de 4 casas + caixa
                  // + estoque do banco ("até o máximo possível").
                  const houseMax =
                    level < MAX_BUILDINGS - 1
                      ? Math.min(
                          MAX_BUILDINGS - 1 - level,
                          balanceCap,
                          Math.floor(player.cash / Math.max(1, price)),
                          bank.houses,
                        )
                      : 0;
                  const n = Math.min(Math.max(1, qty[tile.id] ?? 1), Math.max(1, houseMax));
                  const totalCost = n * price;
                  const rentNow = tile.rents?.[level] ?? tile.rent ?? 0;
                  const rentAfter = tile.rents?.[level + n] ?? rentNow;

                  // Motivos de bloqueio da casa (mirror do handleBuild)
                  const houseBlock = !mine
                    ? 'Terreno de outro jogador'
                    : !standing
                      ? 'Só constrói pisando no terreno'
                      : mortgaged
                        ? 'Hipotecada — resgate para construir'
                        : balanceCap === 0
                          ? 'Equilíbrio do grupo: construa primeiro no terreno de menor nível'
                          : bank.houses < 1
                            ? 'O banco está sem casas'
                            : player.cash < price
                              ? 'Saldo insuficiente'
                              : null;
                  const canHouse = houseBlock === null && houseMax > 0;

                  // Hotel (aparece no estágio de 4 casas)
                  const isHotelStep = level === MAX_BUILDINGS - 1;
                  const hotelBlock = !hasMonopoly
                    ? 'Requer o grupo de cor completo'
                    : !standing
                      ? 'Só constrói pisando no terreno'
                      : level !== minLevel
                        ? 'Equilíbrio do grupo: construa primeiro nos terrenos de menor nível'
                        : groupMortgaged
                          ? 'Hipotecas no grupo impedem o hotel'
                          : bank.hotels < 1
                            ? 'O banco está sem hotéis'
                            : player.cash < price
                              ? 'Saldo insuficiente'
                              : null;
                  const canHotel = mine && isHotelStep && hotelBlock === null;

                  // Venda: só do terreno com mais construções no grupo próprio
                  const sellBlock =
                    level === 0
                      ? 'Sem construções'
                      : level !== maxLevel
                        ? 'Venda primeiro do terreno mais construído do grupo'
                        : level === MAX_BUILDINGS && bank.houses < 4
                          ? 'O banco não tem 4 casas para rebaixar o hotel'
                          : null;

                  return (
                    <div
                      key={tile.id}
                      className="build-row px-3 py-2"
                      style={{ background: mine ? 'transparent' : 'rgba(0,0,0,.04)' }}
                    >
                      <div className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-extrabold" style={{ color: mine ? 'var(--ink)' : 'var(--ink-soft)' }}>
                            {tile.name}
                            {mine && standing && (
                              <span className="ml-1.5 text-[10px] font-black" style={{ color: 'var(--emerald)' }}>
                                📍 você está aqui
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-bold" style={{ color: 'var(--ink-soft)' }}>
                            {mortgaged ? (
                              <span style={{ color: 'var(--red)' }}>Hipotecada</span>
                            ) : level === 0 ? (
                              'Terreno vazio'
                            ) : level >= MAX_BUILDINGS ? (
                              <>🏨 Hotel · aluguel ${tile.rents?.[MAX_BUILDINGS] ?? 0}</>
                            ) : (
                              <>
                                <span className="tracking-tighter">{'🏠'.repeat(level)}</span>
                                <span className="ml-1.5">aluguel ${rentNow}</span>
                              </>
                            )}
                          </div>
                        </div>
                        {mine && level > 0 && (
                          <button
                            className="btn-game btn-orange shrink-0 !px-2.5 !py-1 text-xs"
                            disabled={sellBlock !== null}
                            title={
                              sellBlock === null
                                ? level === MAX_BUILDINGS
                                  ? `Vender o hotel (vira 4 casas) e receber $${refund} mil`
                                  : `Vender 1 casa e receber $${refund} mil`
                                : sellBlock
                            }
                            onClick={() => dispatch({ type: 'SELL_BUILDING', tileId: tile.id })}
                          >
                            💸 Vender {level === MAX_BUILDINGS ? 'hotel' : 'casa'} +${refund} mil
                          </button>
                        )}
                      </div>

                      {/* Controles de construção — só no terreno pisado */}
                      {mine && standing && !mortgaged && level < MAX_BUILDINGS && (
                        <div className="mt-1.5 flex items-center gap-2">
                          {isHotelStep ? (
                            <button
                              className="btn-game btn-red flex-1 !py-1.5 text-xs"
                              disabled={!canHotel}
                              title={canHotel ? `Construir hotel por $${price} mil (devolve 4 casas)` : hotelBlock ?? undefined}
                              onClick={() => dispatch({ type: 'BUILD', tileId: tile.id })}
                            >
                              🏨 Hotel · ${price} mil → aluguel ${tile.rents?.[MAX_BUILDINGS] ?? 0}
                            </button>
                          ) : (
                            <>
                              <QtyStepper
                                value={n}
                                max={Math.max(1, houseMax)}
                                onChange={(v) => setQty((q) => ({ ...q, [tile.id]: v }))}
                              />
                              <button
                                className="btn-game btn-green flex-1 !py-1.5 text-xs"
                                disabled={!canHouse}
                                title={canHouse ? `Construir ${n} casa${n > 1 ? 's' : ''} por $${totalCost} mil` : houseBlock ?? undefined}
                                onClick={() => {
                                  dispatch({ type: 'BUILD', tileId: tile.id, count: n });
                                  setQty((q) => ({ ...q, [tile.id]: 1 }));
                                }}
                              >
                                🏠 {n > 1 ? `${n} casas` : 'Casa'} · ${totalCost} mil → aluguel ${rentAfter}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        <button className="btn-game btn-paper mt-3 w-full" onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  );
}

export function HUD() {
  const state = useGameStore((s) => s.state);
  const log = useGameStore((s) => s.log);
  const dice = useGameStore((s) => s.dice);
  const queueLen = useGameStore((s) => s.queue.length);
  const toast = useGameStore((s) => s.toast);
  const dispatch = useGameStore((s) => s.dispatch);
  const muted = useGameStore((s) => s.muted);
  const setMuted = useGameStore((s) => s.setMuted);
  const turnSeconds = useGameStore((s) => s.turnSeconds);
  const timeLeft = useGameStore((s) => s.timeLeft);
  const matchTimeLeft = useGameStore((s) => s.matchTimeLeft);
  const onlineMode = useGameStore((s) => s.onlineMode);
  const myPlayerId = useOnlineStore((s) => s.myPlayerId);
  const hostPlayerId = useOnlineStore((s) => s.hostPlayerId);
  const [buildOpen, setBuildOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  // Log de eventos no celular: começa escondido, expande pelo chip 📜.
  const [logOpen, setLogOpen] = useState(false);
  // "Sair" exige segundo clique (confirmação inline, sem window.confirm).
  const [confirmExit, setConfirmExit] = useState(false);

  useEffect(() => {
    if (!confirmExit) return;
    const t = setTimeout(() => setConfirmExit(false), 3000);
    return () => clearTimeout(t);
  }, [confirmExit]);

  // Modal de fim de jogo: pode ser fechado pelo ✕; o chip "🏆 Ver resultado"
  // o reabre (para não perder acesso às ações de rematch/sair).
  const [resultOpen, setResultOpen] = useState(true);
  const phase = state?.phase;
  useEffect(() => {
    if (phase === 'finished') setResultOpen(true);
  }, [phase]);

  // limpa toast automaticamente
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => useGameStore.getState().clearToast(), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  if (!state) return null;
  const player = currentPlayer(state);
  if (!player) return null;
  const stage = state.turn.stage;
  const inJail = player.inJail;
  const pending = stage === 'decision' ? pendingDecision(state) : null;
  const gameOver = state.phase === 'finished';
  // Animações/turno em andamento: sem inputs humanos até a fila esvaziar.
  const busy = queueLen > 0 || dice.rolling;
  const botTurn = player.isBot;
  // Online: só mostra as ações quando é a sua vez (no hotseat local é sempre).
  const isMyTurn = !onlineMode || player.id === myPlayerId;
  const myPlayer = onlineMode && myPlayerId >= 0 ? state.players[myPlayerId] : null;

  return (
    <>
      {/* topo: rodada + jogador da vez + dados.
          Celular: painéis empilhados em largura total (lado a lado apertava
          e quebrava o dado em várias linhas). */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-2 sm:flex-row sm:items-start sm:justify-between sm:p-3">
        <div className="panel-game pointer-events-auto px-4 py-2">
          <div className="hud-label">
            Rodada {state.turn.round}
            {matchTimeLeft !== null && (
              <span
                className={matchTimeLeft <= 60 ? 'animate-pulse' : ''}
                style={matchTimeLeft <= 60 ? { color: 'var(--red)' } : undefined}
              >
                {' '}
                · ⏳ {Math.floor(matchTimeLeft / 60)}:{String(matchTimeLeft % 60).padStart(2, '0')}
              </span>
            )}
          </div>
          {/* condições de vitória + duração da partida (celular: oculta,
              info já aparece no lobby/regras) */}
          <div
            className="mt-0.5 hidden items-center gap-1 text-[11px] font-semibold sm:flex"
            style={{ color: 'var(--ink-soft)' }}
            title="Condições de vitória e duração desta partida"
          >
            <span>
              🏆{' '}
              {state.config.victoryModes
                .map((m) => {
                  const info = VICTORY_INFO.find((v) => v.id === m);
                  return info ? `${info.emoji} ${info.label}` : m;
                })
                .join(' · ')}
            </span>
            <span>·</span>
            <span>🕐 {matchDurationLabel(state.config.matchSeconds)}</span>
          </div>
          <div className="flex items-center gap-2" style={{ color: 'var(--ink)' }}>
            <span
              className="inline-block h-4 w-4 rounded-full shadow"
              style={{ background: player.color, border: '2px solid var(--paper)' }}
            />
            <b>{player.name}</b>
            {onlineMode && player.id === myPlayerId && (
              <span className="text-[10px] font-black" style={{ color: 'var(--emerald)' }}>
                (você)
              </span>
            )}
            <span className="text-xs font-bold opacity-70" title={player.isBot ? 'Jogador robô' : 'Jogador humano'}>
              {player.isBot ? '🤖' : '🧑'}
            </span>
            <span className="font-extrabold" style={{ color: 'var(--green)' }}>
              ${player.cash.toLocaleString('pt-BR')} mil
            </span>
          </div>
        </div>

        <div
          className="panel-game pointer-events-auto flex items-center gap-1.5 px-3 py-2 sm:gap-2 sm:px-4"
          style={{ color: 'var(--ink)' }}
        >
          <div className="whitespace-nowrap text-base font-black tabular-nums sm:text-2xl">
            {dice.rollId > 0 ? `🎲 ${dice.values[0]} + ${dice.values[1]} = ${dice.values[0] + dice.values[1]}` : '🎲 —'}
          </div>
          {turnSeconds > 0 && !botTurn && timeLeft !== null && (
            <div
              className={`text-lg font-black tabular-nums sm:text-2xl ${timeLeft <= 10 && timeLeft > 0 ? 'animate-pulse' : ''}`}
              style={{ color: timeLeft <= 10 ? 'var(--red)' : 'var(--ink-soft)' }}
              title="Temporizador do turno"
            >
              ⏱️ {timeLeft}s
            </div>
          )}
          <button
            className="chip-btn ml-auto"
            style={{ background: 'var(--paper-dark)', color: 'var(--ink-soft)' }}
            onClick={() => setRulesOpen(true)}
            title="Ver regras"
          >
            📖<span className="hidden sm:inline"> Regras</span>
          </button>
          <button
            className="chip-btn"
            style={
              confirmExit
                ? { background: 'var(--red)', color: 'white' }
                : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
            }
            onClick={() => {
              if (confirmExit) {
                if (useGameStore.getState().onlineMode) {
                  // Modo online: sai da sala (libera o assento no servidor).
                  useOnlineStore.getState().leaveRoom();
                } else {
                  useGameStore.getState().exitGame();
                }
              } else {
                setConfirmExit(true);
              }
            }}
            title={confirmExit ? 'Clique de novo para sair da partida' : 'Sair da partida'}
          >
            {confirmExit ? '❗' : '🚪'}
            <span className="hidden sm:inline">{confirmExit ? ' Sair?' : ' Sair'}</span>
          </button>
          <button
            className="chip-btn"
            style={
              muted
                ? { background: 'var(--paper-dark)', color: 'var(--edge)' }
                : { background: 'var(--sky)', color: 'white' }
            }
            onClick={() => setMuted(!muted)}
            title={muted ? 'Ativar sons' : 'Desativar sons'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            className="chip-btn"
            style={{
              background: 'var(--paper-dark)',
              color: 'var(--ink-soft)',
              opacity: queueLen === 0 ? 0.45 : 1,
            }}
            disabled={queueLen === 0}
            onClick={() => useGameStore.getState().flushQueue()}
            title="Pular a animação em andamento"
          >
            ⏩<span className="hidden sm:inline"> Pular</span>
          </button>
        </div>
      </div>

      {/* alerta de aluguel pago (destaque) */}
      <RentAlert />

      {/* popup de carta Sorte/Revés (destaque) */}
      <CardPopup />

      {/* placar lateral */}
      <div className="pointer-events-none absolute left-3 top-32 hidden sm:block">
        <div className="panel-game p-3 text-sm" style={{ color: 'var(--ink)' }}>
          {state.players.map((p) => (
            <div
              key={p.id}
              className={`flex items-center gap-2 py-0.5 ${p.bankrupt ? 'line-through opacity-40' : ''}`}
            >
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ background: p.color, border: '1px solid var(--edge)' }}
              />
              <span className={p.id === player.id ? 'font-extrabold' : ''}>{p.name}</span>
              <span
                className="text-[10px]"
                title={p.isBot ? 'Jogador robô' : 'Jogador humano'}
              >
                {p.isBot ? '🤖' : '🧑'}
              </span>
              <span className="ml-auto tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                ${p.cash.toLocaleString('pt-BR')} mil
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* log de eventos — desktop: sempre visível no canto inferior esquerdo;
          celular: começa escondido, o chip 📜 abre como folha em largura
          total (sobre as ações) com rolagem e ✕ para fechar */}
      <div className="pointer-events-none absolute inset-x-2 bottom-2 z-40 flex flex-col items-start gap-2 sm:inset-x-auto sm:bottom-3 sm:left-3">
        <div
          className={`panel-game pointer-events-auto p-2 text-xs sm:w-72 sm:max-h-36 ${
            logOpen ? 'max-h-[45vh] overflow-y-auto' : 'hidden sm:block'
          }`}
          style={{ color: 'var(--ink-soft)' }}
        >
          {logOpen && (
            <div className="flex items-center justify-between pb-1 sm:hidden">
              <span className="hud-label">Histórico de jogadas</span>
              <button
                className="rounded-lg px-1.5 text-sm font-bold"
                style={{ color: 'var(--ink-soft)' }}
                onClick={() => setLogOpen(false)}
                aria-label="Fechar histórico"
              >
                ✕
              </button>
            </div>
          )}
          {log.slice(-6).map((ev, i) => (
            <div key={`${log.length}-${i}`} className="truncate py-0.5">
              {eventText(ev)}
            </div>
          ))}
        </div>
        {!logOpen && (
          <button
            className="chip-btn pointer-events-auto sm:hidden"
            style={{ background: 'var(--paper-dark)', color: 'var(--ink-soft)' }}
            onClick={() => setLogOpen(true)}
            title="Ver histórico de jogadas"
            aria-label="Ver histórico de jogadas"
          >
            📜
          </button>
        )}
      </div>

      <TileInfo />
      {buildOpen && !botTurn && isMyTurn && <BuildPanel onClose={() => setBuildOpen(false)} />}

      {/* ações contextuais (online: só na sua vez) */}
      {!gameOver && botTurn && (
        <div className="pointer-events-none absolute bottom-4 right-3">
          <div
            className="panel-game pointer-events-auto flex items-center gap-2 px-4 py-2 text-sm font-bold"
            style={{ color: 'var(--ink-soft)' }}
          >
            <span className="animate-pulse text-xl">🤖</span>
            {player.name} está jogando…
          </div>
        </div>
      )}
      {!gameOver && !botTurn && isMyTurn && (
        <div className="act-col pointer-events-none absolute bottom-4 right-3">
          <ManageActions />
          {stage === 'roll' && inJail && !busy && (
            <>
              <button className="btn-game btn-orange pointer-events-auto" onClick={() => dispatch({ type: 'PAY_JAIL_FINE' })}>
                ⛓️ Pagar fiança ($50 mil)
              </button>
              {player.jailCards > 0 && (
                <button className="btn-game btn-violet pointer-events-auto" onClick={() => dispatch({ type: 'USE_JAIL_CARD' })}>
                  🃏 Usar carta "Saia da Cadeia"
                </button>
              )}
            </>
          )}
          {stage === 'roll' && (
            <button
              className="btn-game btn-red pointer-events-auto text-xl"
              disabled={busy}
              onClick={() => dispatch({ type: 'ROLL' })}
            >
              🎲 Rolar dados
            </button>
          )}
          {stage === 'decision' && !busy && pending?.kind === 'buy' && (
            <>
              <button
                className="btn-game btn-green pointer-events-auto"
                disabled={!pending.afford}
                onClick={() => dispatch({ type: 'BUY' })}
              >
                🏷️ Comprar ${pending.price} mil
              </button>
              <button className="btn-game btn-steel pointer-events-auto" onClick={() => dispatch({ type: 'DECLINE' })}>
                👋 Não comprar
              </button>
              {!pending.afford && (
                <span className="panel-game pointer-events-auto px-3 py-1 text-[11px] font-bold" style={{ color: 'var(--red)' }}>
                  Saldo insuficiente
                </span>
              )}
            </>
          )}
          {stage === 'decision' && !busy && pending?.kind === 'opponent_property' && (
            <>
              <button
                className="btn-game btn-green pointer-events-auto"
                disabled={!pending.afford}
                onClick={() => dispatch({ type: 'BUY_FROM_PLAYER' })}
              >
                🤝 Comprar por ${pending.buyPrice} mil
              </button>
              <button
                className="btn-game btn-steel pointer-events-auto"
                onClick={() => dispatch({ type: 'DECLINE' })}
              >
                👋 Não comprar
              </button>
              <span
                className="panel-game pointer-events-auto px-3 py-1 text-[11px] font-bold"
                style={{ color: 'var(--ink-faint)' }}
              >
                Aluguel de ${pending.rent} mil já foi pago · comprar demoliria as construções de {state.players[state.ownership[pending.tileId] ?? 0]?.name ?? 'adversário'}
              </span>
              {!pending.afford && (
                <span className="panel-game pointer-events-auto px-3 py-1 text-[11px] font-bold" style={{ color: 'var(--red)' }}>
                  Saldo insuficiente para a compra
                </span>
              )}
            </>
          )}
          {stage === 'end' && !busy && (
            <>
              {player && BOARD.some((t) => t.type === 'street' && state.ownership[t.id] === player.id) && (
                <button className="btn-game btn-green pointer-events-auto" onClick={() => setBuildOpen(true)}>
                  🏗️ Construir
                </button>
              )}
              <button className="btn-game btn-sky pointer-events-auto text-xl" onClick={() => dispatch({ type: 'END_TURN' })}>
                ⏭️ Encerrar turno
              </button>
            </>
          )}
        </div>
      )}

      {/* Online: vez de outro jogador — sem ações, só espera + seu saldo */}
      {!gameOver && !botTurn && !isMyTurn && (
        <div className="pointer-events-none absolute bottom-4 right-3">
          <div
            className="panel-game pointer-events-auto flex items-center gap-3 px-4 py-2 text-sm font-bold"
            style={{ color: 'var(--ink-soft)' }}
          >
            <span className="animate-pulse text-xl">⏳</span>
            <div>
              <div>
                Vez de <b style={{ color: 'var(--ink)' }}>{player.name}</b>…
              </div>
              {myPlayer && (
                <div className="text-xs">
                  Seu saldo:{' '}
                  <b style={{ color: 'var(--green)' }}>${myPlayer.cash.toLocaleString('pt-BR')} mil</b>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* fim de jogo */}
      {gameOver && resultOpen && (
        <div className="modal-overlay z-50">
          <div className="panel-game relative p-8 text-center" style={{ color: 'var(--ink)' }}>
            <button
              className="modal-x absolute right-3 top-3"
              onClick={() => setResultOpen(false)}
              aria-label="Fechar resultado"
              title="Fechar"
            >
              ✕
            </button>
            <div className="text-5xl">🏆</div>
            <h2 className="mt-2 text-2xl font-black">
              {state.winnerId !== undefined ? `${state.players[state.winnerId]?.name} venceu!` : 'Fim de jogo'}
            </h2>
            <p className="mt-1 text-sm font-bold opacity-75">
              {state.endReason === 'three_groups'
                ? '🏰 Completou 3 grupos de terrenos!'
                : state.endReason === 'all_companies'
                  ? '🏢 Comprou todas as companhias!'
                  : state.endReason === 'time_limit'
                    ? '💰 Tempo esgotado — maior fortuna venceu!'
                    : '👑 Último jogador de pé!'}
            </p>
            {onlineMode ? (
              // Online: o host volta ao lobby para reconfigurar a próxima
              // partida; os demais aguardam (ou saem da sala).
              myPlayerId >= 0 && myPlayerId === hostPlayerId ? (
                <button className="btn-game btn-emerald mt-4" onClick={() => useOnlineStore.getState().rematch()}>
                  🔄 Voltar ao lobby
                </button>
              ) : (
                <div className="mt-4 flex flex-col items-center gap-2">
                  <div className="text-sm font-bold opacity-75">⏳ Aguardando o host reiniciar…</div>
                  <button className="btn-game btn-red" onClick={() => useOnlineStore.getState().leaveRoom()}>
                    🚪 Sair da sala
                  </button>
                </div>
              )
            ) : (
              <button className="btn-game btn-red mt-4" onClick={() => window.location.reload()}>
                Jogar de novo
              </button>
            )}
          </div>
        </div>
      )}

      {/* resultado fechado: chip para reabrir o modal */}
      {gameOver && !resultOpen && (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 z-50 flex justify-center sm:bottom-6">
          <button
            className="chip-btn pointer-events-auto"
            style={{ background: 'var(--paper-dark)', color: 'var(--ink-soft)' }}
            onClick={() => setResultOpen(true)}
            title="Ver resultado da partida"
          >
            🏆 Ver resultado
          </button>
        </div>
      )}

      {/* modal de regras */}
      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}

      {/* toast de erro do engine */}
      {toast && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
          <div
            className="toast-pop panel-game px-5 py-3 font-extrabold"
            style={{ color: 'var(--red)', borderColor: 'var(--red)' }}
          >
            {toast}
          </div>
        </div>
      )}
    </>
  );
}