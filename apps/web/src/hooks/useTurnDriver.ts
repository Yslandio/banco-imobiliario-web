import { useEffect } from 'react';
import { currentPlayer, useGameStore } from '../store/gameStore';
import { decideBotAction } from '../bots/bot';
import { playSfx } from '../audio/sfx';

// ---------------------------------------------------------------------------
// Driver de turnos (Fase 3): mantém a fila de eventos do engine se movendo e
// dispara as ações dos bots. Fluxo:
//   fila vazia + bot  → decideBotAction() após um curto atraso → dispatch
//   fila com eventos  → stepQueue() um por vez; eventos de dados esperam a
//                       animação 3D terminar (dice.rolling) antes do próximo.
//   "pular animações" → flushQueue() esvazia tudo de uma vez.
// ---------------------------------------------------------------------------

/** Atraso antes de cada ação de bot (ms) — dá tempo de ler o log. */
const BOT_DELAY = 650;

export function useTurnDriver(): void {
  const state = useGameStore((s) => s.state);
  const queueLen = useGameStore((s) => s.queue.length);
  const rolling = useGameStore((s) => s.dice.rolling);
  const skip = useGameStore((s) => s.skipAnimations);
  const online = useGameStore((s) => s.onlineMode);

  // Jogadores: dependem de state (id do atual pode mudar dentro do mesmo turno).
  useEffect(() => {
    if (!state || state.phase !== 'playing') return;

    // 1) Fila de eventos pendente (também no modo online — os eventos vêm do
    //    servidor, mas a apresentação é a mesma).
    if (queueLen > 0) {
      if (skip) {
        useGameStore.getState().flushQueue();
        return;
      }
      if (!rolling) {
        // Pequeno atraso por evento para a leitura do log não "piscar".
        const t = setTimeout(() => {
          const st = useGameStore.getState();
          if (st.queue.length > 0 && !st.dice.rolling) st.stepQueue();
        }, 120);
        return () => clearTimeout(t);
      }
      return; // aguardando animação dos dados
    }

    // No modo online o servidor é autoritativo: bots, falências e temporizadores
    // são conduzidos pelo servidor — o client só apresenta.
    if (online) return;

    // 2) Fila vazia: se o jogador atual faliu no meio do próprio turno,
    // encerra o turno automaticamente — sem isso o jogo trava (o loop de
    // bots também pararia em `p.bankrupt` e o turno nunca passaria adiante).
    const p = currentPlayer(state);
    if (!p) return;
    if (p.bankrupt) {
      // O engine já força stage='end' na falência; encerra o turno para a
      // vez passar ao próximo jogador (handleEndTurn pula os falidos).
      useGameStore.getState().dispatch({ type: 'END_TURN' });
      return;
    }

    // 3) Fila vazia: se é bot, decide a próxima ação.
    if (!p.isBot) return;

    const t = setTimeout(() => {
      const st = useGameStore.getState();
      if (!st.state || st.state.phase !== 'playing') return;
      if (st.queue.length > 0 || st.dice.rolling) return;
      const action = decideBotAction(st.state);
      if (action) st.dispatch(action);
    }, BOT_DELAY);
    return () => clearTimeout(t);
  }, [state, queueLen, rolling, skip, online]);

  // Segurança: se "pular" estiver ligado e a fila encher, limpa na hora.
  useEffect(() => {
    if (skip && queueLen > 0) useGameStore.getState().flushQueue();
  }, [skip, queueLen]);

  // Temporizador de turno (opcional, camada web): tica só para o jogador
  // humano e só com a fila vazia (não "rouba" tempo durante animações).
  // Recomeça do zero a cada rolagem (turn_started/dice_rolled), para que
  // turnos com duplicados não fiquem sem tempo para as jogadas extras.
  // Últimos 5 segundos: bipe de alerta. Ao zerar, um bot joga o turno pelo
  // humano (personalidade dele), com fallback de ação segura por fase.
  // No modo online o tempo é do servidor (mirror.turnTimeLeft) — nem tica aqui.
  const turnSeconds = useGameStore((s) => s.turnSeconds);
  useEffect(() => {
    if (turnSeconds <= 0 || online) return;
    const t = setInterval(() => {
      const st = useGameStore.getState();
      if (!st.state || st.state.phase !== 'playing') return;
      const p = currentPlayer(st.state);
      if (!p || p.isBot || p.bankrupt) return;
      if (st.queue.length > 0 || st.dice.rolling) return;
      const left = (st.timeLeft ?? turnSeconds) - 1;
      if (left > 0) {
        useGameStore.setState({ timeLeft: left });
        if (left <= 5) playSfx('warn');
        return;
      }
      useGameStore.setState({ timeLeft: 0 });
      const action =
        decideBotAction(st.state, { ignoreIsBot: true }) ??
        (st.state.turn.stage === 'roll'
          ? ({ type: 'ROLL' } as const)
          : st.state.turn.stage === 'decision'
            ? ({ type: 'DECLINE' } as const)
            : ({ type: 'END_TURN' } as const));
      st.dispatch(action);
    }, 1000);
    return () => clearInterval(t);
  }, [turnSeconds, online]);

  // Relógio da partida (opcional): tica em tempo real (mesmo nos turnos de
  // bot). Ao zerar, despacha MATCH_TIMEOUT — a maior fortuna vence.
  // No modo online o relógio vem do servidor (mirror.matchTimeLeft).
  const matchSeconds = useGameStore((s) => s.matchSeconds);
  useEffect(() => {
    if (matchSeconds <= 0 || online) return;
    const t = setInterval(() => {
      const st = useGameStore.getState();
      if (!st.state || st.state.phase !== 'playing') return;
      const left = (st.matchTimeLeft ?? matchSeconds) - 1;
      if (left > 0) {
        useGameStore.setState({ matchTimeLeft: left });
        return;
      }
      useGameStore.setState({ matchTimeLeft: 0 });
      st.dispatch({ type: 'MATCH_TIMEOUT' });
    }, 1000);
    return () => clearInterval(t);
  }, [matchSeconds, online]);
}