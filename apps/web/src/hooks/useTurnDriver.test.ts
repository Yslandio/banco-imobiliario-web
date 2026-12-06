/**
 * Testes do useTurnDriver — o "maestro" que impede o jogo de travar:
 *  - fila de eventos anda um passo por vez (120ms), respeitando dice.rolling;
 *  - "pular animações" esvazia a fila imediatamente;
 *  - bot decide após BOT_DELAY; jogador atual falido encerra o turno sozinho;
 *  - temporizador de turno zera => bot joga pelo humano (ROLL/DECLINE/END_TURN);
 *  - relógio da partida zera => MATCH_TIMEOUT.
 *
 * Notas de ambiente (jsdom + fake timers):
 *  - o store NÃO tem campo `turn` na raiz: use `state.turn`;
 *  - `skipAnimations` não é resetado por newGame/exitGame → resetar em startGame;
 *  - timeouts encadeados (próximo passo da fila) só disparam se cada passo
 *    receber seu próprio bloco `act` (o effect do React precisa rodar entre eles);
 *  - o engine tem turnSeconds padrão 45 → testes sem timer passam 0 explicitamente.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useGameStore } from '../store/gameStore';
import { decideBotAction } from '../bots/bot';
import { useTurnDriver } from './useTurnDriver';
import type { GameEvent, PlayerSetup } from '@bi/engine';

vi.mock('../bots/bot', () => ({ decideBotAction: vi.fn(() => ({ type: 'ROLL' })) }));
vi.mock('../audio/sfx', () => ({ playSfx: vi.fn(), setSfxMuted: vi.fn() }));

const HUMAN: PlayerSetup = { name: 'Ana', color: '#e63946' };
const BOT: PlayerSetup = { name: 'Beto', color: '#457b9d', isBot: true };

/** Inicia uma partida limpa (sem skip pendente) e devolve o seed usado. */
function startGame(
  players: PlayerSetup[],
  opts?: { turnSeconds?: number; matchSeconds?: number },
) {
  useGameStore.getState().exitGame();
  useGameStore.setState({ skipAnimations: false });
  useGameStore.getState().newGame(players, 42, opts);
}

/** Avança os fake timers em passos de `ms`, flushando effects do React entre eles. */
function advance(steps: number, ms = 120) {
  for (let i = 0; i < steps; i++) {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(decideBotAction).mockImplementation(() => ({ type: 'ROLL' }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useGameStore.getState().exitGame();
  useGameStore.setState({ skipAnimations: false });
});

describe('useTurnDriver: bots e fila de eventos', () => {
  it('bot age após o atraso (decideBotAction => dispatch)', () => {
    startGame([BOT, HUMAN], { turnSeconds: 0 });
    renderHook(() => useTurnDriver());

    expect(decideBotAction).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(decideBotAction).toHaveBeenCalledTimes(1);
    // ROLL despachado => eventos na fila
    expect(useGameStore.getState().queue.length).toBeGreaterThan(0);
  });

  it('fila anda um evento por vez a cada 120ms', () => {
    startGame([BOT, HUMAN], { turnSeconds: 0 });
    // Eventos "inertes" (sem dados) para não depender da animação 3D, que no
    // jsdom nunca sinaliza o fim de dice.rolling.
    const inert: GameEvent[] = [
      { type: 'turn_started', playerId: 0, round: 1 },
      { type: 'tile_nothing', playerId: 0, tileId: 20 },
      { type: 'salary_collected', playerId: 0, amount: 200 },
    ];
    useGameStore.setState({ queue: inert });

    renderHook(() => useTurnDriver());
    advance(3); // 3 passos de 120ms, cada um com flush de effects

    const st = useGameStore.getState();
    expect(st.queue.length).toBe(0);
    expect(st.log.length).toBe(3);
  });

  it('dice.rolling trava o avanço da fila (animação 3D em andamento)', () => {
    startGame([BOT, HUMAN], { turnSeconds: 0 });
    useGameStore.setState({
      queue: [
        { type: 'turn_ended', playerId: 0 } as GameEvent,
        { type: 'turn_ended', playerId: 0 } as GameEvent,
      ],
      dice: { values: [1, 1], rollId: 0, rolling: true },
    });
    renderHook(() => useTurnDriver());

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    // fila intacta e bot não age (fila pendente + rolagem)
    expect(useGameStore.getState().queue.length).toBe(2);
    expect(decideBotAction).not.toHaveBeenCalled();

    // animação termina => fila volta a andar
    act(() => {
      useGameStore.setState({ dice: { values: [1, 1], rollId: 1, rolling: false } });
    });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(useGameStore.getState().queue.length).toBe(1);
  });

  it('skipAnimations esvazia a fila imediatamente (flush)', () => {
    startGame([BOT, HUMAN], { turnSeconds: 0 });
    useGameStore.getState().dispatch({ type: 'ROLL' });
    expect(useGameStore.getState().queue.length).toBeGreaterThan(0);

    renderHook(() => useTurnDriver());
    act(() => {
      useGameStore.getState().setSkipAnimations(true);
    });
    expect(useGameStore.getState().queue.length).toBe(0);
    expect(useGameStore.getState().log.length).toBeGreaterThan(0);
  });

  it('jogador atual FALIDO encerra o turno sozinho (anti-travamento)', () => {
    // jogador 0 humano falido no meio do próprio turno (stage já forçado a end)
    startGame([HUMAN, HUMAN], { turnSeconds: 0 });
    const s = useGameStore.getState().state!;
    s.players[0]!.bankrupt = true;
    s.turn.stage = 'end';
    useGameStore.setState({ state: { ...s } });

    renderHook(() => useTurnDriver());

    // sem nenhum timer: dispatch imediato de END_TURN no mount do effect
    const st = useGameStore.getState();
    expect(st.state!.turn.playerId).toBe(1); // vez passou ao próximo
    expect(st.queue.length).toBeGreaterThan(0); // turno_ended na fila
  });

  it('jogador humano NÃO é tocado pelo bot', () => {
    startGame([HUMAN, BOT], { turnSeconds: 0 }); // vez do humano
    renderHook(() => useTurnDriver());
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(decideBotAction).not.toHaveBeenCalled();
    expect(useGameStore.getState().state!.turn.playerId).toBe(0);
  });
});

describe('useTurnDriver: temporizador de turno', () => {
  it('zera => rolagem automática (stage roll)', () => {
    startGame([HUMAN, HUMAN], { turnSeconds: 2 });
    renderHook(() => useTurnDriver());

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(useGameStore.getState().timeLeft).toBe(1);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    // ROLL automático => eventos na fila e dados no estado
    expect(useGameStore.getState().queue.length).toBeGreaterThan(0);
    expect(useGameStore.getState().state!.turn.dice).toBeDefined();
  });

  it('não tica enquanto há eventos na fila (tempo não é "roubado")', () => {
    startGame([HUMAN, HUMAN], { turnSeconds: 2 });
    useGameStore.getState().dispatch({ type: 'ROLL' }); // fila fica cheia
    renderHook(() => useTurnDriver());

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // no máximo um passo da fila (o timeout inicial); timer nunca decrementa
    expect(useGameStore.getState().timeLeft).toBe(2);
  });

  it('zera em decision => recusa a compra automaticamente (fallback DECLINE)', () => {
    // 1) descobrir os dados da primeira rolagem do seed 42 (determinístico)
    startGame([HUMAN, HUMAN], { turnSeconds: 0 });
    useGameStore.getState().dispatch({ type: 'ROLL' });
    const dice = useGameStore.getState().state!.turn.dice!;
    const sum = dice[0]! + dice[1]!;

    // 2) reiniciar e posicionar o jogador para POUSAR na casa 1 (propriedade
    //    sem dono) => stage 'decision'
    startGame([HUMAN, HUMAN], { turnSeconds: 2 });
    const s = useGameStore.getState().state!;
    s.players[0]!.position = (1 - sum + 40) % 40;
    useGameStore.setState({ state: { ...s } });
    useGameStore.getState().dispatch({ type: 'ROLL' });
    expect(useGameStore.getState().state!.turn.stage).toBe('decision');
    useGameStore.getState().flushQueue();
    expect(useGameStore.getState().timeLeft).toBe(2); // recomeça após rolagem

    // 3) bot "indisponível" (null) => fallback por fase => DECLINE
    vi.mocked(decideBotAction).mockReturnValue(null);
    renderHook(() => useTurnDriver());
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(useGameStore.getState().state!.turn.stage).toBe('end');
    expect(decideBotAction).toHaveBeenCalledWith(expect.anything(), { ignoreIsBot: true });
  });

  it('zera em end => encerra o turno (fallback END_TURN)', () => {
    startGame([HUMAN, HUMAN], { turnSeconds: 1 });
    // força stage 'end' com fila vazia
    const s = useGameStore.getState().state!;
    s.turn.stage = 'end';
    useGameStore.setState({ state: { ...s } });
    vi.mocked(decideBotAction).mockReturnValue(null);
    renderHook(() => useTurnDriver());

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    // END_TURN automático => vez do jogador 1
    expect(useGameStore.getState().state!.turn.playerId).toBe(1);
  });

  it('desligado (turnSeconds = 0) nunca tica', () => {
    startGame([HUMAN, HUMAN], { turnSeconds: 0 });
    renderHook(() => useTurnDriver());
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(useGameStore.getState().timeLeft).toBeNull();
    expect(useGameStore.getState().queue.length).toBe(0);
  });
});

describe('useTurnDriver: relógio da partida', () => {
  it('zera => MATCH_TIMEOUT e partida encerrada por tempo', () => {
    startGame([HUMAN, HUMAN], { turnSeconds: 0, matchSeconds: 2 });
    renderHook(() => useTurnDriver());

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(useGameStore.getState().matchTimeLeft).toBe(1);
    expect(useGameStore.getState().state!.phase).toBe('playing');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const st = useGameStore.getState();
    expect(st.state!.phase).toBe('finished');
    expect(st.state!.endReason).toBe('time_limit');
    expect(st.matchTimeLeft).toBe(0);
  });

  it('ticka mesmo em turno de bot (tempo real)', () => {
    startGame([BOT, HUMAN], { turnSeconds: 0, matchSeconds: 3 });
    renderHook(() => useTurnDriver());
    // o bot age e enche a fila; o relógio continua
    act(() => {
      vi.advanceTimersByTime(650);
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(useGameStore.getState().state!.phase).toBe('finished');
  });

  it('Livre (matchSeconds = 0) nunca dispara timeout', () => {
    startGame([HUMAN, HUMAN], { turnSeconds: 0, matchSeconds: 0 });
    renderHook(() => useTurnDriver());
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(useGameStore.getState().state!.phase).toBe('playing');
    expect(useGameStore.getState().matchTimeLeft).toBeNull();
  });

  it('partida encerrada => relógio para deticar sem erro', () => {
    startGame([HUMAN, HUMAN], { turnSeconds: 0, matchSeconds: 1 });
    renderHook(() => useTurnDriver());
    act(() => {
      vi.advanceTimersByTime(1000); // timeout disparado
    });
    expect(useGameStore.getState().state!.phase).toBe('finished');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // segue encerrada, sem erro
    expect(useGameStore.getState().state!.phase).toBe('finished');
  });
});