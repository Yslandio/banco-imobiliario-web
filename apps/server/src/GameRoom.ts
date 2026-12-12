import { Client, Room } from 'colyseus';
import {
  applyAction,
  createGame,
  EngineError,
  type BotPersonality,
  type GameAction,
  type GameEvent,
  type GameState,
  type PlayerSetup,
} from '@bi/engine';
import { decideBotAction } from '@bi/bots';
import {
  DEFAULT_ROOM_OPTIONS,
  PIECE_COLORS,
  type ClientMessage,
  type RoomOptions,
} from '@bi/protocol';
import { GameRoomState, PlayerState, type GameRoomStateType } from './state';
import { syncGameState, syncOptions } from './sync';

// ---------------------------------------------------------------------------
// Constantes de sala
// ---------------------------------------------------------------------------

/** Alfabeto sem caracteres ambíguos (sem I/O/0/1) para os códigos. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;
/** Códigos em uso neste processo (sala única => unicidade garantida). */
const activeCodes = new Set<string>();

/** Atraso entre ações de bot (ms), espelhando o driver offline. */
const BOT_DELAY_MS = 650;
/** grace period para auto-jogar jogador humano desconectado (ms). */
const DISCONNECT_GRACE_MS = 15_000;
/** Janela de reconexão (segundos) — seat reservation do Colyseus. */
const SEAT_RESERVATION_SECONDS = 120;
/** Intervalo do loop de simulação (ms). */
const TICK_MS = 200;

interface LobbyEntry {
  sessionId: string;
  name: string;
  isBot: boolean;
  personality?: BotPersonality;
}

interface JoinOptions {
  name?: string;
}

function randomCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Sala de Banco Imobiliário online.
 *
 * Fluxo:
 *  1. `onCreate` reserva um código de 5 letras (o cliente entra via
 *     `joinById(code)`).
 *  2. Fase `waiting` (lobby): jogadores entram, host ajusta opções e
 *     adiciona bots; `start` cria a partida no engine.
 *  3. Fase `playing`: servidor autoritativo. Ações chegam via mensagem,
 *     são validadas (é a sua vez?), aplicadas no engine e espelhadas no
 *     state sincronizado + evento `events` para a fila de animação.
 *  4. Bots, temporizadores de turno/partida e jogador humano
 *     desconectado são dirigidos pelo servidor no tick.
 *  5. `finished` -> host pode pedir `rematch` (volta ao lobby).
 */
export class GameRoom extends Room<{ state: GameRoomStateType }> {
  /** Partida ativa (null no lobby). */
  private game: GameState | null = null;
  /** Roster do lobby (assentos na ordem). */
  private roster: LobbyEntry[] = [];
  /** sessionId -> id do jogador (assento). */
  private sessionToPlayer = new Map<string, number>();
  /** Opções atuais da partida. */
  private options: RoomOptions = { ...DEFAULT_ROOM_OPTIONS };
  /** Sessão do host (primeiro humano do lobby). */
  private hostSessionId = '';
  /** Timestamp da última ação aplicada (usado pelo driver de bots). */
  private lastActedAt = 0;
  /** Deadline (epoch ms) do turno atual; 0 = desligado/bot. */
  private turnDeadline = 0;
  /** Deadline (epoch ms) da partida; 0 = sem limite. */
  private matchDeadline = 0;

  // -------------------------------------------------------------------------
  // Ciclo de vida
  // -------------------------------------------------------------------------

  override onCreate(_options: JoinOptions): void {
    this.state = new GameRoomState();
    this.state.phase = 'waiting';
    this.state.hostPlayerId = -1;
    this.state.winnerId = -1;
    this.state.endReason = '';
    this.state.turnTimeLeft = -1;
    this.state.matchTimeLeft = -1;
    this.state.turnCount = 0;
    for (let i = 0; i < 40; i++) {
      this.state.ownership.push(-1);
      this.state.buildings.push(0);
      this.state.mortgages.push(false);
    }
    syncOptions(this.state, this.options);

    // Código curto da sala (definir roomId só é permitido em onCreate).
    let code = '';
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = randomCode();
      if (!activeCodes.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (code) {
      this.roomId = code;
      activeCodes.add(code);
    }

    this.maxClients = 4;
    this.seatReservationTimeout = SEAT_RESERVATION_SECONDS;
    this.setSimulationInterval((dt) => this.tick(dt), TICK_MS);

    this.onMessage('*', (client, type, message) =>
      this.handleMessage(client, type, message),
    );
  }

  override onJoin(client: Client, options?: JoinOptions): void {
    if (this.game) {
      throw new Error('A partida já está em andamento.');
    }
    if (this.roster.length >= 4) {
      throw new Error('A sala está cheia (máximo de 4 jogadores).');
    }
    const name =
      options?.name?.trim().slice(0, 20) || `Jogador ${this.roster.length + 1}`;
    this.roster.push({ sessionId: client.sessionId, name, isBot: false });
    if (!this.hostSessionId) this.hostSessionId = client.sessionId;
    const playerId = this.roster.length - 1;
    this.sessionToPlayer.set(client.sessionId, playerId);
    this.syncLobby();
    client.send('session', { playerId, reconnected: false });
  }

  override onLeave(client: Client): void {
    const playerId = this.sessionToPlayer.get(client.sessionId);
    if (playerId === undefined) return;

    if (!this.game || this.game.phase !== 'playing') {
      // Lobby: remove o assento e libera a reserva (sem reconexão).
      this.removeFromRoster(client.sessionId);
      this.syncLobby();
      this.kickClient(client.sessionId, 1000, 'vaga liberada no lobby');
    } else {
      // Em jogo: mantém o assento para reconexão; marca desconectado.
      const sp = this.state.players[playerId];
      if (sp) sp.connected = false;
    }
    this.sessionToPlayer.delete(client.sessionId);
  }

  override onReconnect(client: Client): void {
    const playerId = this.sessionToPlayer.get(client.sessionId);
    if (playerId === undefined) {
      client.send('error', { message: 'Sua vaga expirou — entre em outra sala.' });
      return;
    }
    const sp = this.state.players[playerId];
    if (sp) sp.connected = true;
    client.send('session', { playerId, reconnected: true });
  }

  override onDispose(): void {
    if (this.roomId) activeCodes.delete(this.roomId);
  }

  // -------------------------------------------------------------------------
  // Mensagens
  // -------------------------------------------------------------------------

  private handleMessage(client: Client, type: string | number, message: unknown): void {
    switch (type) {
      case 'action':
        this.handleAction(client, message as { action?: GameAction });
        break;
      case 'update_options': {
        // Protocolo canônico: { options: Partial<RoomOptions> }. Também aceita
        // o objeto de opções direto (formato usado pelo smoke test).
        const msg = (message ?? {}) as Partial<RoomOptions> & {
          options?: Partial<RoomOptions>;
        };
        this.handleUpdateOptions(client, msg.options ?? msg);
        break;
      }
      case 'add_bot':
        this.handleAddBot(client, (message ?? {}) as { personality?: BotPersonality });
        break;
      case 'remove_bot':
        this.handleRemoveBot(client, (message ?? {}) as { playerId?: number });
        break;
      case 'start':
        this.handleStart(client);
        break;
      case 'rematch':
        this.handleRematch(client);
        break;
      default:
        client.send('error', { message: `Mensagem desconhecida: ${type}` });
    }
  }

  private isHost(client: Client): boolean {
    return client.sessionId === this.hostSessionId;
  }

  private handleAction(client: Client, msg: { action?: GameAction }): void {
    if (!this.game || this.game.phase !== 'playing') {
      client.send('error', { message: 'A partida não está em andamento.' });
      return;
    }
    const action = msg?.action;
    if (!action || typeof action.type !== 'string') return;
    if (action.type === 'MATCH_TIMEOUT') {
      client.send('error', { message: 'O temporizador da partida é do servidor.' });
      return;
    }
    const playerId = this.sessionToPlayer.get(client.sessionId);
    if (playerId === undefined) return;
    const player = this.game.players[playerId];
    if (!player || player.isBot || player.bankrupt) {
      client.send('error', { message: 'Você não pode agir nesta partida.' });
      return;
    }
    if (this.game.turn.playerId !== playerId) {
      client.send('error', { message: 'Agora não é a sua vez.' });
      return;
    }
    this.applyAction(action, client);
  }

  private handleUpdateOptions(client: Client, options: Partial<RoomOptions>): void {
    if (this.game) return; // só no lobby
    if (!this.isHost(client)) {
      client.send('error', { message: 'Apenas o host pode alterar as opções.' });
      return;
    }
    if (typeof options.startingCash === 'number') {
      this.options.startingCash = Math.max(100, Math.min(10_000, Math.round(options.startingCash)));
    }
    if (typeof options.matchSeconds === 'number') {
      this.options.matchSeconds = Math.max(0, Math.min(7200, Math.round(options.matchSeconds)));
    }
    if (typeof options.turnSeconds === 'number') {
      this.options.turnSeconds = Math.max(0, Math.min(300, Math.round(options.turnSeconds)));
    }
    if (Array.isArray(options.victoryModes) && options.victoryModes.length > 0) {
      this.options.victoryModes = options.victoryModes.slice(0, 4);
    }
    syncOptions(this.state, this.options);
  }

  private handleAddBot(client: Client, msg: { personality?: BotPersonality }): void {
    if (this.game) return;
    if (!this.isHost(client)) {
      client.send('error', { message: 'Apenas o host pode adicionar bots.' });
      return;
    }
    if (this.roster.length >= 4) {
      client.send('error', { message: 'A sala está cheia (máximo de 4 jogadores).' });
      return;
    }
    const personalities: BotPersonality[] = ['agressivo', 'comprador', 'economico'];
    const personality =
      msg.personality && personalities.includes(msg.personality)
        ? msg.personality
        : personalities[this.roster.length % personalities.length];
    this.roster.push({
      sessionId: '',
      name: `Bot ${this.roster.length + 1}`,
      isBot: true,
      personality,
    });
    this.syncLobby();
  }

  private handleRemoveBot(client: Client, msg: { playerId?: number }): void {
    if (this.game) return;
    if (!this.isHost(client)) return;
    const id = msg.playerId;
    if (typeof id !== 'number' || !this.roster[id]?.isBot) return;
    this.roster.splice(id, 1);
    this.rebuildSessionMap();
    this.syncLobby();
  }

  private handleStart(client: Client): void {
    if (this.game) {
      client.send('error', { message: 'A partida já foi iniciada.' });
      return;
    }
    if (!this.isHost(client)) {
      client.send('error', { message: 'Apenas o host pode iniciar a partida.' });
      return;
    }
    if (this.roster.length < 2) {
      client.send('error', {
        message: 'São necessários pelo menos 2 jogadores (você pode adicionar bots).',
      });
      return;
    }
    const setup: PlayerSetup[] = this.roster.map((r, i) => ({
      name: r.name,
      color: PIECE_COLORS[i % PIECE_COLORS.length]!,
      isBot: r.isBot,
      ...(r.personality ? { personality: r.personality } : {}),
    }));
    this.game = createGame(setup, {
      seed: (Math.random() * 0x7fffffff) | 0,
      startingCash: this.options.startingCash,
      matchSeconds: this.options.matchSeconds,
      turnSeconds: this.options.turnSeconds,
      victoryModes: this.options.victoryModes,
    });
    syncGameState(this.state, this.game);
    syncOptions(this.state, this.options);
    this.state.phase = 'playing';
    this.matchDeadline =
      this.options.matchSeconds > 0 ? Date.now() + this.options.matchSeconds * 1000 : 0;
    this.lastActedAt = Date.now() - BOT_DELAY_MS;
    this.refreshTurnTimer();
  }

  private handleRematch(client: Client): void {
    if (!this.isHost(client)) {
      client.send('error', { message: 'Apenas o host pode reiniciar.' });
      return;
    }
    if (!this.game || this.game.phase !== 'finished') return;

    // Descarta jogadores que saíram durante a partida (sessão perdida).
    const connectedSessionIds = new Set(
      this.clients.map((c) => c.sessionId),
    );
    this.roster = this.roster.filter(
      (r) => r.isBot || connectedSessionIds.has(r.sessionId),
    );
    if (this.roster.filter((r) => !r.isBot).length < 1) {
      client.send('error', { message: 'Nenhum jogador conectado para reiniciar.' });
      return;
    }
    if (this.roster.length < 2) {
      client.send('error', {
        message: 'Jogadores suficientes saíram — adicione bots para reiniciar.',
      });
      return;
    }

    this.game = null;
    this.state.phase = 'waiting';
    this.state.winnerId = -1;
    this.state.endReason = '';
    this.turnDeadline = 0;
    this.matchDeadline = 0;
    this.rebuildSessionMap();
    this.syncLobby();
  }

  // -------------------------------------------------------------------------
  // Aplicação de ações
  // -------------------------------------------------------------------------

  /**
   * Aplica a ação no engine, espelha o estado e transmite os eventos.
   * `originClient` recebe mensagem de erro quando a ação é rejeitada.
   */
  private applyAction(action: GameAction, originClient?: Client): void {
    if (!this.game) return;
    try {
      const result = applyAction(this.game, action);
      this.game = result.state;
      syncGameState(this.state, this.game);
      this.broadcast('events', { events: result.events as GameEvent[] });
      this.lastActedAt = Date.now();
      this.refreshTurnTimer();
      if (this.game.phase === 'finished') {
        this.turnDeadline = 0;
        this.matchDeadline = 0;
      }
    } catch (err) {
      if (err instanceof EngineError) {
        originClient?.send('error', { message: err.message });
      } else {
        console.error('[bi-server] erro inesperado ao aplicar ação:', err);
      }
    }
  }

  /** Ação de bot/temporizador: sem cliente de origem. */
  private applyTimedAction(action: GameAction): void {
    this.applyAction(action);
  }

  // -------------------------------------------------------------------------
  // Loop de simulação: bots, temporizadores, desconectados
  // -------------------------------------------------------------------------

  private tick(_dt: number): void {
    const now = Date.now();
    if (!this.game || this.game.phase !== 'playing') return;

    const current = this.game.players[this.game.turn.playerId];
    if (!current) return;

    // 0) Jogador atual faliu no meio do turno: encerra para a vez passar
    //    adiante (handleEndTurn pula os falidos) — sem isso o jogo trava.
    if (current.bankrupt) {
      if (now - this.lastActedAt >= 300) {
        this.applyTimedAction({ type: 'END_TURN' });
      }
      return;
    }

    // 1) Vez de um bot: decide após o atraso habitual.
    if (current.isBot && now - this.lastActedAt >= BOT_DELAY_MS) {
      const action = decideBotAction(this.game);
      if (action) this.applyTimedAction(action);
      return;
    }

    // 2) Vez de humano desconectado: auto-joga após o grace period.
    if (!current.isBot && !this.isConnected(current.id)) {
      if (now - this.lastActedAt >= DISCONNECT_GRACE_MS) {
        const action =
          decideBotAction(this.game, { ignoreIsBot: true }) ??
          fallbackAction(this.game);
        if (action) this.applyTimedAction(action);
      }
      return;
    }

    // 3) Temporizador de turno (humano conectado).
    if (this.options.turnSeconds > 0) {
      if (this.turnDeadline > 0) {
        const left = Math.max(0, Math.ceil((this.turnDeadline - now) / 1000));
        this.state.turnTimeLeft = left;
        if (left <= 0) {
          this.turnDeadline = 0;
          const action =
            decideBotAction(this.game, { ignoreIsBot: true }) ??
            fallbackAction(this.game);
          if (action) this.applyTimedAction(action);
        }
      }
    } else {
      this.state.turnTimeLeft = -1;
    }

    // 4) Temporizador de partida.
    if (this.matchDeadline > 0) {
      const left = Math.max(0, Math.ceil((this.matchDeadline - now) / 1000));
      this.state.matchTimeLeft = left;
      if (left <= 0) {
        this.matchDeadline = 0;
        this.applyTimedAction({ type: 'MATCH_TIMEOUT' });
      }
    } else {
      this.state.matchTimeLeft = -1;
    }
  }

  /** Recalcula o deadline do turno (chamado após cada ação). */
  private refreshTurnTimer(): void {
    if (!this.game || this.game.phase !== 'playing' || this.options.turnSeconds <= 0) {
      this.turnDeadline = 0;
      return;
    }
    const current = this.game.players[this.game.turn.playerId];
    if (current && !current.isBot && !current.bankrupt) {
      this.turnDeadline = Date.now() + this.options.turnSeconds * 1000;
    } else {
      this.turnDeadline = 0;
    }
  }

  private isConnected(playerId: number): boolean {
    const sp = this.state.players[playerId];
    return sp ? sp.connected : false;
  }

  // -------------------------------------------------------------------------
  // Lobby
  // -------------------------------------------------------------------------

  /** Remove um jogador do roster (lobby) e reconstrói os ids. */
  private removeFromRoster(sessionId: string): void {
    const idx = this.roster.findIndex((r) => r.sessionId === sessionId);
    if (idx < 0) return;
    this.roster.splice(idx, 1);
    this.rebuildSessionMap();
  }

  /**
   * Reconstrói sessionId -> id (assento) a partir do roster atual e
   * transfere o host se a sessão anterior saiu.
   */
  private rebuildSessionMap(): void {
    this.sessionToPlayer.clear();
    this.roster.forEach((entry, i) => {
      if (!entry.isBot) this.sessionToPlayer.set(entry.sessionId, i);
    });
    if (!this.roster.some((r) => r.sessionId === this.hostSessionId)) {
      this.hostSessionId = this.roster.find((r) => !r.isBot)?.sessionId ?? '';
    }
  }

  /** Reconstrói o array de jogadores do state a partir do roster. */
  private syncLobby(): void {
    const arr = this.state.players;
    arr.length = 0;
    this.roster.forEach((r, i) => {
      const ps = new PlayerState();
      ps.id = i;
      ps.name = r.name;
      ps.color = PIECE_COLORS[i % PIECE_COLORS.length]!;
      ps.isBot = r.isBot;
      ps.personality = r.personality ?? '';
      ps.cash = 0;
      ps.position = 0;
      ps.inJail = false;
      ps.jailTurns = 0;
      ps.jailCards = 0;
      ps.bankrupt = false;
      ps.connected = r.isBot || this.sessionToPlayer.has(r.sessionId);
      ps.sessionId = r.isBot ? '' : r.sessionId;
      arr.push(ps);
    });
    const hostIdx = this.roster.findIndex((r) => r.sessionId === this.hostSessionId);
    this.state.hostPlayerId = hostIdx;
  }
}

/**
 * Ação mínima válida quando o driver de bots não retorna nada (raro):
 * rola os dados, senão recusa a compra, senão encerra o turno.
 */
function fallbackAction(state: GameState): GameAction | null {
  if (state.turn.stage === 'roll') return { type: 'ROLL' };
  if (state.turn.stage === 'decision') return { type: 'DECLINE' };
  return { type: 'END_TURN' };
}

/** Tipo auxiliar para mensagens de saída (documentação). */
export type { ClientMessage };