/**
 * Testes para o gameStore (Zustand).
 *
 * Objetivo: garantir que newGame, dispatch, stepQueue e flushQueue funcionam
 * corretamente, incluindo o tratamento de EngineError via toast.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import type { PlayerSetup } from '@bi/engine';

const PLAYERS: PlayerSetup[] = [
  { name: 'Ana', color: '#e63946' },
  { name: 'Beto', color: '#457b9d' },
];

describe('gameStore: newGame', () => {
  beforeEach(() => {
    // Reseta o store antes de cada teste
    useGameStore.getState().exitGame();
  });

  it('cria um novo jogo com estado inicial válido', () => {
    useGameStore.getState().newGame(PLAYERS, 42);
    const state = useGameStore.getState().state;

    expect(state).not.toBeNull();
    expect(state!.phase).toBe('playing');
    expect(state!.players).toHaveLength(2);
    expect(state!.turn.playerId).toBe(0);
    expect(state!.turn.stage).toBe('roll');
    expect(state!.turnCount).toBe(0);
  });

  it('usa seed explícita quando fornecida', () => {
    useGameStore.getState().newGame(PLAYERS, 123);
    const state1 = useGameStore.getState().state!;

    useGameStore.getState().newGame(PLAYERS, 123);
    const state2 = useGameStore.getState().state!;

    // Mesma seed deve produzir estado determinístico
    expect(state1.rngState).toBe(state2.rngState);
    expect(state1.turn.dice).toEqual(state2.turn.dice);
  });

  it('gera seed aleatória quando não fornecida', () => {
    useGameStore.getState().newGame(PLAYERS);
    const state1 = useGameStore.getState().state!;

    useGameStore.getState().newGame(PLAYERS);
    const state2 = useGameStore.getState().state!;

    // Seeds diferentes devem produzir estados diferentes (com alta probabilidade)
    // Nota: pode haver colisão, mas é muito improvável
    const different = state1.rngState !== state2.rngState;
    expect(different || state1 === state2).toBe(true); // Aceita colisão improvável
  });

  it('configura turnSeconds e timeLeft corretamente', () => {
    useGameStore.getState().newGame(PLAYERS, 42, { turnSeconds: 30 });
    const store = useGameStore.getState();

    expect(store.turnSeconds).toBe(30);
    expect(store.timeLeft).toBe(30);
  });

  it('configura matchSeconds e matchTimeLeft corretamente', () => {
    useGameStore.getState().newGame(PLAYERS, 42, { matchSeconds: 900 });
    const store = useGameStore.getState();

    expect(store.matchSeconds).toBe(900);
    expect(store.matchTimeLeft).toBe(900);
  });

  it('reseta log, queue e efeitos ao iniciar novo jogo', () => {
    // Cria um jogo e faz algumas ações para gerar eventos
    useGameStore.getState().newGame(PLAYERS, 42);
    useGameStore.getState().dispatch({ type: 'ROLL' });

    // Inicia um novo jogo
    useGameStore.getState().newGame(PLAYERS, 123);
    const store = useGameStore.getState();

    expect(store.log).toHaveLength(0);
    expect(store.queue).toHaveLength(0);
    expect(store.lastMove).toBeNull();
    expect(store.celebration).toBeNull();
    expect(store.rentAlert).toBeNull();
    expect(store.cardPopup).toBeNull();
  });
});

describe('gameStore: exitGame', () => {
  it('limpa todo o estado do jogo', () => {
    useGameStore.getState().newGame(PLAYERS, 42);
    useGameStore.getState().exitGame();

    const store = useGameStore.getState();
    expect(store.state).toBeNull();
    expect(store.log).toHaveLength(0);
    expect(store.queue).toHaveLength(0);
    expect(store.toast).toBeNull();
    expect(store.timeLeft).toBeNull();
    expect(store.matchTimeLeft).toBeNull();
  });
});

describe('gameStore: dispatch', () => {
  beforeEach(() => {
    useGameStore.getState().newGame(PLAYERS, 42);
  });

  it('aplica ação válida e retorna true', () => {
    const result = useGameStore.getState().dispatch({ type: 'ROLL' });
    expect(result).toBe(true);

    const state = useGameStore.getState().state!;
    expect(state.turn.stage).not.toBe('roll'); // stage muda após ROLL
  });

  it('retorna false e define toast quando EngineError ocorre', () => {
    // Tenta END_TURN no stage 'roll' (inválido)
    const result = useGameStore.getState().dispatch({ type: 'END_TURN' });
    expect(result).toBe(false);

    const store = useGameStore.getState();
    expect(store.toast).not.toBeNull();
    expect(store.toast).toContain('Resolva a jogada');
  });

  it('não altera o estado quando EngineError ocorre', () => {
    const stateBefore = useGameStore.getState().state;
    useGameStore.getState().dispatch({ type: 'END_TURN' }); // inválido
    const stateAfter = useGameStore.getState().state;

    // Estado deve ser o mesmo (referência ou valor)
    expect(stateAfter).toEqual(stateBefore);
  });

  it('adiciona eventos à fila após ação válida', () => {
    const queueBefore = useGameStore.getState().queue.length;
    useGameStore.getState().dispatch({ type: 'ROLL' });
    const queueAfter = useGameStore.getState().queue.length;

    expect(queueAfter).toBeGreaterThan(queueBefore);
  });
});

describe('gameStore: stepQueue', () => {
  beforeEach(() => {
    useGameStore.getState().newGame(PLAYERS, 42);
  });

  it('processa o próximo evento da fila', () => {
    // Gera alguns eventos
    useGameStore.getState().dispatch({ type: 'ROLL' });
    const queueBefore = useGameStore.getState().queue.length;
    expect(queueBefore).toBeGreaterThan(0);

    // Processa o primeiro evento
    useGameStore.getState().stepQueue();
    const queueAfter = useGameStore.getState().queue.length;

    expect(queueAfter).toBe(queueBefore - 1);
    expect(useGameStore.getState().log.length).toBeGreaterThan(0);
  });

  it('não faz nada quando a fila está vazia', () => {
    const queueBefore = useGameStore.getState().queue;
    useGameStore.getState().stepQueue();
    const queueAfter = useGameStore.getState().queue;

    expect(queueAfter).toEqual(queueBefore);
  });

  it('define lastMove quando processa player_moved', () => {
    // Rola os dados para gerar um movimento
    useGameStore.getState().dispatch({ type: 'ROLL' });

    // Processa eventos até encontrar player_moved
    let found = false;
    for (let i = 0; i < 10; i++) {
      const event = useGameStore.getState().queue[0];
      if (event?.type === 'player_moved') {
        useGameStore.getState().stepQueue();
        found = true;
        break;
      }
      useGameStore.getState().stepQueue();
    }

    expect(found).toBe(true);
    const lastMove = useGameStore.getState().lastMove;
    expect(lastMove).not.toBeNull();
    expect(lastMove!.playerId).toBeDefined();
    expect(lastMove!.seq).toBeGreaterThan(0);
  });

  it('reseta timeLeft ao processar turn_started ou dice_rolled', () => {
    useGameStore.getState().newGame(PLAYERS, 42, { turnSeconds: 30 });

    // Redefine timeLeft para um valor menor e gera eventos via ROLL
    useGameStore.setState({ timeLeft: 10 });
    useGameStore.getState().dispatch({ type: 'ROLL' });

    // Processa eventos até encontrar turn_started ou dice_rolled
    for (let i = 0; i < 10; i++) {
      const event = useGameStore.getState().queue[0];
      if (event?.type === 'turn_started' || event?.type === 'dice_rolled') {
        useGameStore.getState().stepQueue();
        break;
      }
      useGameStore.getState().stepQueue();
    }

    const timeLeft = useGameStore.getState().timeLeft;
    expect(timeLeft).toBe(30); // Resetou para o valor total
  });
});

describe('gameStore: flushQueue', () => {
  beforeEach(() => {
    useGameStore.getState().newGame(PLAYERS, 42);
  });

  it('esvazia a fila de uma vez', () => {
    // Gera muitos eventos
    useGameStore.getState().dispatch({ type: 'ROLL' });
    const queueBefore = useGameStore.getState().queue.length;
    expect(queueBefore).toBeGreaterThan(0);

    // Flush
    useGameStore.getState().flushQueue();
    const queueAfter = useGameStore.getState().queue.length;

    expect(queueAfter).toBe(0);
  });

  it('não faz nada quando a fila já está vazia', () => {
    useGameStore.getState().flushQueue();
    // Não deve lançar erro
    expect(useGameStore.getState().queue).toHaveLength(0);
  });

  it('aplica efeitos do último evento (dice, lastMove, etc.)', () => {
    useGameStore.getState().dispatch({ type: 'ROLL' });

    // Flush aplica os efeitos finais
    useGameStore.getState().flushQueue();

    // deve ter aplicado algum efeito (dice ou lastMove)
    const store = useGameStore.getState();
    const hasEffect = store.lastMove !== null || store.dice.rollId > 0;
    expect(hasEffect).toBe(true);
  });
});

describe('gameStore: integração dispatch + stepQueue', () => {
  beforeEach(() => {
    useGameStore.getState().newGame(PLAYERS, 42);
  });

  it('permite jogar vários turnos sem travar', () => {
    for (let turn = 0; turn < 10; turn++) {
      // Rola
      useGameStore.getState().dispatch({ type: 'ROLL' });

      // Processa toda a fila
      let steps = 0;
      while (useGameStore.getState().queue.length > 0 && steps < 50) {
        useGameStore.getState().stepQueue();
        steps++;

        // Se há decisão pendente, declina
        const state = useGameStore.getState().state;
        if (state && state.turn.stage === 'decision') {
          useGameStore.getState().dispatch({ type: 'DECLINE' });
        }
      }

      // Encerra o turno
      if (useGameStore.getState().state?.turn.stage === 'end') {
        useGameStore.getState().dispatch({ type: 'END_TURN' });
      }
    }

    // O jogo deve ter progredido
    const state = useGameStore.getState().state!;
    expect(state.turnCount).toBeGreaterThan(0);
  });
});