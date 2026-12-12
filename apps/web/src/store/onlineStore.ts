import { create } from 'zustand';
import { Client, type Room } from '@colyseus/sdk';
import {
  toGameState,
  type RoomOptions,
  type RoomStateMirror,
} from '@bi/protocol';
import type { BotPersonality, GameAction, GameEvent } from '@bi/engine';
import { useGameStore, type GameStore } from './gameStore';

// ---------------------------------------------------------------------------
// Estado do modo online: conexão com o servidor Colyseus, espelho do state
// da sala e ponte com o gameStore (state convertido + fila de eventos).
//
// Fluxo:
//   createRoom/joinRoom/tryRestore → wireRoom()
//   onStateChange → espelho: 'waiting' alimenta o lobby; 'playing'/'finished'
//                   converte via toGameState() e alimenta a apresentação local.
//   onMessage('events') → fila de animação do gameStore (mesma do modo local).
//   onMessage('error') → toast.
//   dispatch() do gameStore, em onlineMode, encaminha ações para cá.
// ---------------------------------------------------------------------------

export type OnlineStatus = 'idle' | 'connecting' | 'lobby' | 'playing' | 'error';

/** Nome da sala no servidor (definido em apps/server/src/index.ts). */
const ROOM_NAME = 'bi_game';
/** Chave de persistência do token de reconexão. */
const SESSION_KEY = 'bi-online-session';
/**
 * Endpoint padrão do servidor (sobrescrevível via VITE_COLYSEUS_URL).
 * - Em desenvolvimento (Vite), o servidor roda em localhost:2567.
 * - No build servido pelo próprio servidor (produção / túnel ngrok), conecta na
 *   MESMA origem de onde a página foi aberta — assim basta enviar o link e os
 *   amigos conectam sozinhos, sem precisar configurar endpoint.
 */
const DEFAULT_ENDPOINT =
  (import.meta.env.VITE_COLYSEUS_URL as string | undefined) ??
  (import.meta.env.DEV ? 'http://localhost:2567' : window.location.origin);

interface OnlineStore {
  status: OnlineStatus;
  /** Código da sala (roomId), exibido para convites. */
  roomCode: string;
  /** Assento do jogador local (-1 até o servidor confirmar). */
  myPlayerId: number;
  /** Assento do host (controles de lobby). */
  hostPlayerId: number;
  /** Último espelho do state da sala (fonte do lobby e da partida). */
  mirror: RoomStateMirror | null;
  /** Mensagem de erro da última operação de conexão (para a tela de setup). */
  errorMessage: string | null;

  createRoom(name: string, endpoint?: string): Promise<void>;
  joinRoom(code: string, name: string, endpoint?: string): Promise<void>;
  /** Tenta restaurar a sessão salva (reconexão automática ao abrir o app). */
  tryRestore(): Promise<void>;
  leaveRoom(): void;

  // --- ações de jogo / lobby (no-op fora da sala) ---
  sendAction(action: GameAction): void;
  updateOptions(opts: Partial<RoomOptions>): void;
  addBot(personality: BotPersonality): void;
  removeBot(playerId: number): void;
  startGame(): void;
  rematch(): void;
}

// Referências não-reativas (fora do store para não serializar/observar).
let client: Client | null = null;
let room: Room | null = null;
let intentionalLeave = false;
/** Endpoint da conexão atual (persistido junto com o token). */
let currentEndpoint = DEFAULT_ENDPOINT;
/** Fase do mirror processada no último onStateChange (evita resetar fila em todo patch). */
let lastMirrorPhase = '';
/** Guard do "conectando" (cancelado no primeiro onStateChange). */
let connectGuard: ReturnType<typeof setTimeout> | null = null;

/** Encaminha uma ação de jogo ao servidor (usado também pelo gameStore). */
function sendAction(action: GameAction): void {
  room?.send('action', { action });
}

function saveSession(token: string, endpoint: string): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ token, endpoint }));
  } catch {
    // persistência é opcional
  }
}

function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // opcional
  }
}

/** Volta o client para o estado ocioso (sem tocar no gameStore). */
function resetOnline(): void {
  client = null;
  room = null;
  lastMirrorPhase = '';
  useOnlineStore.setState({
    status: 'idle',
    roomCode: '',
    myPlayerId: -1,
    hostPlayerId: -1,
    mirror: null,
    errorMessage: null,
  });
}

/** Aplica o espelho do state no gameStore (transição para playing/finished). */
function applyMirrorToGame(mirror: RoomStateMirror): void {
  const entering = lastMirrorPhase !== mirror.phase;

  const patch: Partial<GameStore> = {
    state: toGameState(mirror),
    turnSeconds: mirror.turnSeconds,
    matchSeconds: mirror.matchSeconds,
    timeLeft: mirror.turnTimeLeft >= 0 ? mirror.turnTimeLeft : null,
    matchTimeLeft: mirror.matchTimeLeft >= 0 ? mirror.matchTimeLeft : null,
    onlineMode: true,
    sendActionOverride: sendAction,
  };
  if (entering) {
    // Nova partida (ou revanche): zera log/fila/dados para a apresentação
    // começar limpa. Patches subsequentes não resetam (só sincronizam state).
    patch.log = [];
    patch.queue = [];
    patch.focusTile = null;
    patch.lastMove = null;
    patch.celebration = null;
    patch.rentAlert = null;
    patch.cardPopup = null;
    patch.dice = { values: [1, 1], rollId: 0, rolling: false };
  }
  useGameStore.setState(patch);
}

/** Conexão estabelecida: registra os handlers e sincroniza o estado inicial. */
function wireRoom(joined: Room): void {
  room = joined;

  joined.onMessage('session', (m: { playerId: number; reconnected: boolean }) => {
    useOnlineStore.setState({ myPlayerId: m.playerId });
    saveSession(joined.reconnectionToken, currentEndpoint);
    if (m.reconnected) {
      useGameStore.setState({ toast: '🔌 Reconectado à sala.' });
    }
  });

  joined.onMessage('events', (m: { events: GameEvent[] }) => {
    if (m.events.length > 0) {
      useGameStore.setState((s) => ({ queue: [...s.queue, ...m.events] }));
    }
  });

  joined.onMessage('error', (m: { message: string }) => {
    useGameStore.setState({ toast: m.message });
  });

  joined.onStateChange((state) => {
    if (connectGuard) {
      clearTimeout(connectGuard);
      connectGuard = null;
    }
    const mirror = state as unknown as RoomStateMirror;
    // O serializer muta o state in place (a referência é sempre a mesma);
    // uma cópia rasa faz zustand/React detectarem as atualizações.
    const mirrorCopy = { ...mirror } as RoomStateMirror;
    useOnlineStore.setState({ mirror: mirrorCopy, hostPlayerId: mirrorCopy.hostPlayerId });

    if (mirrorCopy.phase === 'waiting') {
      // Lobby: garante que não sobrou estado de partida anterior.
      useOnlineStore.setState({ status: 'lobby' });
      if (useGameStore.getState().state !== null) {
        useGameStore.getState().exitGame();
      }
      useGameStore.getState().setOnlineMode(true, sendAction);
      lastMirrorPhase = mirrorCopy.phase;
      return;
    }

    // playing | finished: converte e entrega à camada de apresentação.
    useOnlineStore.setState({ status: 'playing' });
    applyMirrorToGame(mirrorCopy);
    lastMirrorPhase = mirrorCopy.phase;
  });

  joined.onLeave(() => {
    // Chega aqui só quando a reconexão automática do SDK falhou de vez (ou o
    // leave foi consentido). Em qualquer caso: volta ao estado inicial.
    if (!intentionalLeave) {
      useGameStore.setState({ toast: 'Conexão perdida com a sala.' });
    }
    intentionalLeave = false;
    clearSession();
    resetOnline();
    useGameStore.getState().exitGame();
    useGameStore.getState().setOnlineMode(false);
  });
}

/** Conecta ao servidor e cria/entra numa sala. */
async function connect(
  name: string,
  mode: 'create' | 'join',
  code?: string,
  endpoint?: string,
): Promise<void> {
  const url = (endpoint ?? DEFAULT_ENDPOINT).trim() || DEFAULT_ENDPOINT;
  currentEndpoint = url;
  useOnlineStore.setState({ status: 'connecting', errorMessage: null });
  intentionalLeave = false;
  let joined: Room;
  try {
    client = new Client(url);
    // Nome já é obrigatório na UI; o slice aqui é só defesa. O servidor tem
    // fallback próprio ("Jogador N") para casos de borda (restauração etc.).
    const trimmedName = name.trim().slice(0, 20);
    joined =
      mode === 'create'
        ? await client.create(ROOM_NAME, { name: trimmedName })
        : await client.joinById(code!.trim().toUpperCase(), { name: trimmedName });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Não foi possível conectar ao servidor.';
    client = null;
    room = null;
    useOnlineStore.setState({ status: 'error', errorMessage: message });
    return;
  }
  room = joined;
  // Não ler joined.state aqui: ele ainda chega vazio logo após o join — o
  // estado inicial vem pelo primeiro onStateChange (que também promove o
  // status para 'lobby'/'playing').
  useOnlineStore.setState({ roomCode: joined.roomId });
  wireRoom(joined);
  // Rede de segurança: se o primeiro estado não chegar, sai do "conectando".
  connectGuard = setTimeout(() => {
    connectGuard = null;
    if (useOnlineStore.getState().status === 'connecting' && room === joined) {
      intentionalLeave = true;
      room = null;
      joined.leave().catch(() => undefined);
      useOnlineStore.setState({
        status: 'error',
        errorMessage: 'O servidor não enviou o estado da sala.',
      });
    }
  }, 8000);
}

export const useOnlineStore = create<OnlineStore>((_set, _get) => ({
  status: 'idle',
  roomCode: '',
  myPlayerId: -1,
  hostPlayerId: -1,
  mirror: null,
  errorMessage: null,

  async createRoom(name, endpoint) {
    await connect(name, 'create', undefined, endpoint);
  },

  async joinRoom(code, name, endpoint) {
    if (!code.trim()) {
      useOnlineStore.setState({ status: 'error', errorMessage: 'Digite o código da sala.' });
      return;
    }
    await connect(name, 'join', code, endpoint);
  },

  async tryRestore() {
    let token = '';
    let endpoint = DEFAULT_ENDPOINT;
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { token?: string; endpoint?: string };
        token = saved.token ?? '';
        endpoint = saved.endpoint || DEFAULT_ENDPOINT;
      }
    } catch {
      token = '';
    }
    if (!token) return;
    currentEndpoint = endpoint;
    useOnlineStore.setState({ status: 'connecting' });
    try {
      client = new Client(endpoint);
      // O token já contém o roomId; o 2º argumento de reconnect() é o
      // rootSchema (não o nome da sala) — passar uma string quebra.
      const restored = await client.reconnect(token);
      room = restored;
      useOnlineStore.setState({ roomCode: restored.roomId });
      wireRoom(restored);
      // Se a reconexão não trouxer estado (sala já foi), o onLeave cuida.
    } catch {
      // Sala expirada/encerrada: limpa e segue no modo local.
      clearSession();
      client = null;
      room = null;
      useOnlineStore.setState({ status: 'idle' });
    }
  },

  leaveRoom() {
    intentionalLeave = true;
    clearSession();
    const r = room;
    room = null;
    if (r) {
      r.leave().catch(() => undefined);
    }
    resetOnline();
    useGameStore.getState().exitGame();
    useGameStore.getState().setOnlineMode(false);
  },

  sendAction(action) {
    sendAction(action);
  },

  updateOptions(opts) {
    room?.send('update_options', { options: opts });
  },

  addBot(personality) {
    room?.send('add_bot', { personality });
  },

  removeBot(playerId) {
    room?.send('remove_bot', { playerId });
  },

  startGame() {
    room?.send('start');
  },

  rematch() {
    room?.send('rematch');
  },
}));