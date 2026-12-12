import { create } from 'zustand';
import {
  applyAction,
  createGame,
  EngineError,
  type GameAction,
  type GameEvent,
  type GameState,
  type PlayerSetup,
  type VictoryMode,
} from '@bi/engine';
import { playSfx, setSfxMuted } from '../audio/sfx';

/** Cores padrão dos peões (compatíveis com o plano Business Tour). */
export const PIECE_COLORS = ['#e63946', '#457b9d', '#2a9d8f', '#f4a261'];

interface DiceState {
  values: [number, number];
  /** Incrementado a cada rolagem — dispara a animação 3D dos dados. */
  rollId: number;
  rolling: boolean;
}

/** Último movimento "apresentado" — os peões pulam quando este evento sai da fila. */
export interface MovePop {
  playerId: number;
  from: number;
  to: number;
  seq: number;
}

/** Celebrações de partículas (moedas ao receber, confete no fim de jogo). */
export interface Celebration {
  seq: number;
  kind: 'coins' | 'confetti';
  playerId: number;
}

/** Alerta de aluguel pago ao cair no terreno de um adversário. */
export interface RentAlert {
  seq: number;
  fromId: number;
  toId: number | null;
  amount: number;
  tileId: number;
}

/** Carta de Sorte/Revés recém-sacada (popup destacado no HUD). */
export interface CardPopup {
  seq: number;
  playerId: number;
  text: string;
  kind: string; // CardAction.kind — define o visual do popup
  amount?: number;
}

export interface GameStore {
  state: GameState | null;
  /** Últimos eventos já "apresentados" (log da UI). */
  log: GameEvent[];
  /** Fila de eventos do engine aguardando apresentação (Fase 3). */
  queue: GameEvent[];
  dice: DiceState;
  /** Casa focada pela câmera (null = visão geral). */
  focusTile: number | null;
  /** Último player_moved retirado da fila (sincroniza os pulos dos peões). */
  lastMove: MovePop | null;
  quality: 'high' | 'low';
  toast: string | null;
  /** Pula animações: esvazia a fila de uma vez. */
  skipAnimations: boolean;
  /** Sons desligados (persistido em localStorage). */
  muted: boolean;
  /** Última celebração de partículas (seq novo dispara o efeito na cena). */
  celebration: Celebration | null;
  /** Último aluguel pago (alerta destacado no HUD). */
  rentAlert: RentAlert | null;
  /** Última carta de Sorte/Revés (popup destacado no HUD). */
  cardPopup: CardPopup | null;
  /** Temporizador de turno (segundos) — 0 = desligado. Só a camada web usa. */
  turnSeconds: number;
  /** Segundos restantes do turno atual do humano (null = sem temporizador). */
  timeLeft: number | null;
  /** Duração total da partida em segundos — 0 = sem limite. */
  matchSeconds: number;
  /** Segundos restantes da partida (null = sem limite). */
  matchTimeLeft: number | null;
  /**
   * Modo online: o servidor Colyseus é autoritativo — dispatch() não aplica
   * localmente, apenas encaminha a ação (sendActionOverride). Definido pelo
   * onlineStore ao entrar/sair de uma sala.
   */
  onlineMode: boolean;
  /** Encaminhador de ações no modo online (registrado pelo onlineStore). */
  sendActionOverride: ((action: GameAction) => void) | null;

  newGame(setup: PlayerSetup[], seed?: number, opts?: { matchSeconds?: number; turnSeconds?: number; victoryModes?: VictoryMode[]; startingCash?: number }): void;
  /** Sai da partida atual e volta para a tela de configuração. */
  exitGame(): void;
  /** Marca/sai do modo online (limpa o encaminhador ao desligar). */
  setOnlineMode(v: boolean, send?: (action: GameAction) => void): void;
  dispatch(action: GameAction): boolean;
  /** Apresenta o próximo evento da fila (chamado pelo driver de turnos). */
  stepQueue(): void;
  /** Descarta toda a fila de uma vez (modo "pular animações"). */
  flushQueue(): void;
  endRollAnimation(): void;
  setSkipAnimations(v: boolean): void;
  setFocus(tile: number | null): void;
  setQuality(q: 'high' | 'low'): void;
  setMuted(v: boolean): void;
  clearToast(): void;
  clearRentAlert(): void;
  clearCardPopup(): void;
}

/** Contador de celebrações (sincroniza o componente de partículas). */
let celebrationSeq = 0;
/** Contador de alertas de aluguel (re-dispara a animação do banner). */
let rentSeq = 0;
/** Contador de popups de carta (re-dispara a animação do card). */
let cardSeq = 0;

/** Efeitos sonoros de cada evento apresentado (Fase 4). */
function playEventSfx(ev: GameEvent): void {
  switch (ev.type) {
    case 'turn_started':
      playSfx('turn');
      break;
    case 'dice_rolled':
      playSfx('dice');
      break;
    case 'player_moved':
      playSfx('hop');
      break;
    case 'salary_collected':
      playSfx('coin');
      break;
    case 'payment':
      // banco pagando → moedas; jogador pagando (aluguel/imposto) → "perda"
      playSfx(ev.fromId === null ? 'coin' : 'pay');
      break;
    case 'property_purchased':
    case 'property_bought_from_player':
      playSfx('buy');
      break;
    case 'purchase_declined':
      playSfx('decline');
      break;
    case 'card_drawn':
      playSfx('card');
      break;
    case 'went_to_jail':
      playSfx('jail');
      break;
    case 'building_built':
    case 'building_sold':
      playSfx('build');
      break;
    case 'mortgaged':
      playSfx('pay');
      break;
    case 'unmortgaged':
      playSfx('coin');
      break;
    case 'bankrupt':
      playSfx('bankrupt');
      break;
    case 'game_over':
      playSfx('win');
      break;
    default:
      break;
  }
}

/** Aplica os efeitos de apresentação de um evento (dados, foco, som). */
function applyEventFx(patch: Partial<GameStore>, ev: GameEvent, dice: DiceState): void {
  playEventSfx(ev);
  switch (ev.type) {
    case 'dice_rolled':
      patch.dice = { values: ev.dice, rollId: dice.rollId + 1, rolling: true };
      break;
    case 'property_purchased':
      patch.focusTile = ev.tileId;
      break;
    case 'property_bought_from_player':
      // compra de adversário → foca o terreno para gestão imediata
      // (construir casas já no mesmo turno, como pede a regra da casa)
      patch.focusTile = ev.tileId;
      break;
    case 'player_moved':
      if (ev.passedStart) patch.focusTile = null;
      break;
    case 'salary_collected':
      patch.celebration = { seq: ++celebrationSeq, kind: 'coins', playerId: ev.playerId };
      break;
    case 'payment':
      // aluguel pago a um adversário → alerta destacado no HUD
      if (ev.reason === 'aluguel' && ev.fromId !== null && ev.tileId !== undefined) {
        patch.rentAlert = { seq: ++rentSeq, fromId: ev.fromId, toId: ev.toId, amount: ev.amount, tileId: ev.tileId };
      }
      break;
    case 'card_drawn':
      // carta de Sorte/Revés → popup destacado no HUD
      patch.cardPopup = {
        seq: ++cardSeq,
        playerId: ev.playerId,
        text: ev.text,
        kind: ev.action.kind,
        amount: 'amount' in ev.action ? ev.action.amount : undefined,
      };
      break;
    case 'game_over':
      patch.celebration = { seq: ++celebrationSeq, kind: 'confetti', playerId: ev.winnerId };
      break;
  }
}

/** Contador global de eventos player_moved apresentados (sincroniza peões). */
let moveSeqCounter = 0;

/** Preferência booleana persistida em localStorage (padrão = fallback). */
function loadFlag(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

/** Preferências persistidas entre sessões (página de configurações). */
const initialMuted = loadFlag('bi-muted', false);
const initialSkipAnimations = loadFlag('bi-skip', false);
const initialQuality: 'high' | 'low' = (() => {
  try {
    return localStorage.getItem('bi-quality') === 'low' ? 'low' : 'high';
  } catch {
    return 'high';
  }
})();
setSfxMuted(initialMuted);

export const useGameStore = create<GameStore>((set, get) => ({
  state: null,
  log: [],
  queue: [],
  dice: { values: [1, 1], rollId: 0, rolling: false },
  focusTile: null,
  lastMove: null,
  quality: initialQuality,
  toast: null,
  skipAnimations: initialSkipAnimations,
  muted: initialMuted,
  celebration: null,
  rentAlert: null,
  cardPopup: null,
  turnSeconds: 0,
  timeLeft: null,
  matchSeconds: 0,
  matchTimeLeft: null,
  onlineMode: false,
  sendActionOverride: null,

  newGame(setup, seed, opts) {
    const state = createGame(setup, {
      // Sem semente explícita, sorteia uma para cada partida (dados e cartas
      // variam entre jogos). Sementes fixas ficam disponíveis via engine p/ testes.
      ...(seed !== undefined ? { seed } : { seed: Math.floor(Math.random() * 0x7fffffff) }),
      ...(opts?.matchSeconds !== undefined ? { matchSeconds: opts.matchSeconds } : {}),
      ...(opts?.turnSeconds !== undefined ? { turnSeconds: opts.turnSeconds } : {}),
      ...(opts?.victoryModes !== undefined ? { victoryModes: opts.victoryModes } : {}),
      ...(opts?.startingCash !== undefined ? { startingCash: opts.startingCash } : {}),
    });
    const secs = state.config.turnSeconds;
    const matchSecs = state.config.matchSeconds;
    set({
      state,
      log: [],
      queue: [],
      focusTile: null,
      lastMove: null,
      celebration: null,
      rentAlert: null,
      cardPopup: null,
      turnSeconds: secs,
      timeLeft: secs > 0 ? secs : null,
      matchSeconds: matchSecs,
      matchTimeLeft: matchSecs > 0 ? matchSecs : null,
      dice: { values: [1, 1], rollId: 0, rolling: false },
    });
  },

  exitGame() {
    set({
      state: null,
      log: [],
      queue: [],
      focusTile: null,
      lastMove: null,
      celebration: null,
      rentAlert: null,
      cardPopup: null,
      toast: null,
      turnSeconds: 0,
      timeLeft: null,
      matchSeconds: 0,
      matchTimeLeft: null,
      dice: { values: [1, 1], rollId: 0, rolling: false },
    });
  },

  setOnlineMode(v, send) {
    set({ onlineMode: v, sendActionOverride: v ? (send ?? null) : null });
  },

  dispatch(action) {
    const s = get();
    // Modo online: o servidor aplica e devolve o estado/eventos — aqui só
    // encaminhamos a ação (erros chegam via mensagem 'error' → toast).
    if (s.onlineMode) {
      if (s.sendActionOverride) {
        s.sendActionOverride(action);
        return true;
      }
      set({ toast: 'Sem conexão com a sala.' });
      return false;
    }
    const { state } = s;
    if (!state) return false;
    try {
      const result = applyAction(state, action);
      // Estado aplica imediatamente; eventos vão para a fila de apresentação.
      set({ state: result.state, queue: [...get().queue, ...result.events] });
      return true;
    } catch (err) {
      if (err instanceof EngineError) {
        set({ toast: err.message });
        return false;
      }
      throw err;
    }
  },

  stepQueue() {
    const { queue, dice } = get();
    const ev = queue[0];
    if (!ev) return;
    const patch: Partial<GameStore> = {
      queue: queue.slice(1),
      log: [...get().log, ev].slice(-40),
    };
    if (ev.type === 'player_moved') {
      patch.lastMove = { playerId: ev.playerId, from: ev.from, to: ev.to, seq: ++moveSeqCounter };
    }
    applyEventFx(patch, ev, dice);
    // Novo turno começado ou rolagem (duplicado dá rolagem extra) → o
    // temporizador do turno recomeça do zero (se ativo). No modo online o
    // tempo vem do servidor (mirror.turnTimeLeft), não é resetado aqui.
    if (
      !get().onlineMode &&
      get().turnSeconds > 0 &&
      (ev.type === 'turn_started' || ev.type === 'dice_rolled')
    ) {
      patch.timeLeft = get().turnSeconds;
    }
    set(patch);
  },

  flushQueue() {
    const { queue, dice } = get();
    if (queue.length === 0) return;
    // Efeitos finais: últimos dados, último movimento e última compra.
    let nextDice = dice;
    let focus: number | null | undefined;
    let lastMove: MovePop | null = get().lastMove;
    for (const ev of queue) {
      if (ev.type === 'dice_rolled') {
        nextDice = { values: ev.dice, rollId: dice.rollId + 1, rolling: false };
      }
      if (ev.type === 'player_moved') {
        lastMove = { playerId: ev.playerId, from: ev.from, to: ev.to, seq: ++moveSeqCounter };
      }
      if (ev.type === 'property_purchased') focus = ev.tileId;
    }
    const patch: Partial<GameStore> = {
      queue: [],
      log: [...get().log, ...queue].slice(-40),
      dice: nextDice,
      lastMove,
    };
    if (focus !== undefined) patch.focusTile = focus;
    // Se a fila continha um início de turno ou uma rolagem, o temporizador
    // recomeça do zero (no modo online o tempo vem do servidor).
    if (
      !get().onlineMode &&
      get().turnSeconds > 0 &&
      queue.some((ev) => ev.type === 'turn_started' || ev.type === 'dice_rolled')
    ) {
      patch.timeLeft = get().turnSeconds;
    }
    set(patch);
  },

  endRollAnimation() {
    set({ dice: { ...get().dice, rolling: false } });
  },

  setSkipAnimations(v) {
    set({ skipAnimations: v });
    try {
      localStorage.setItem('bi-skip', v ? '1' : '0');
    } catch {
      // persistência é opcional
    }
  },

  setFocus(tile) {
    set({ focusTile: tile });
  },

  setQuality(q) {
    set({ quality: q });
    try {
      localStorage.setItem('bi-quality', q);
    } catch {
      // persistência é opcional
    }
  },

  setMuted(v) {
    set({ muted: v });
    setSfxMuted(v);
    try {
      localStorage.setItem('bi-muted', v ? '1' : '0');
    } catch {
      // persistência é opcional
    }
  },

  clearToast() {
    set({ toast: null });
  },

  clearRentAlert() {
    set({ rentAlert: null });
  },

  clearCardPopup() {
    set({ cardPopup: null });
  },
}));

/** Jogador atual (atalho). */
export function currentPlayer(state: GameState | null) {
  return state ? state.players[state.turn.playerId] : null;
}

// Alça de depuração em dev: permite inspecionar/manipular o store pelo console
// (nunca exposta em build de produção).
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __biStore?: typeof useGameStore }).__biStore = useGameStore;
}