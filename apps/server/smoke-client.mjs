// Smoke test manual: fluxo completo create -> lobby -> bot -> start -> turnos.
// Uso: node smoke-client.mjs  (servidor deve estar rodando em :2567)
import { Client } from '@colyseus/sdk';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[smoke]', ...a);

const client = new Client('http://localhost:2567');
let failures = 0;
const check = (cond, label) => {
  log(cond ? 'OK  ' : 'FAIL', label);
  if (!cond) failures++;
};

/** Joga o turno da humana atual até a vez passar (ou máx. 10 iterações). */
async function playHumanTurn(room, myId) {
  for (let i = 0; i < 10; i++) {
    if (room.state.turn.playerId !== myId) return true; // vez já passou
    const stage = room.state.turn.stage;
    if (stage === 'roll') {
      room.send('action', { action: { type: 'ROLL' } });
    } else if (stage === 'decision') {
      room.send('action', { action: { type: 'DECLINE' } });
    } else if (stage === 'end') {
      room.send('action', { action: { type: 'END_TURN' } });
    }
    await sleep(450);
  }
  return room.state.turn.playerId !== myId;
}

// --- Jogadora 1 (host) ---
const room1 = await client.create('bi_game', { name: 'Ana' });
log('roomId:', room1.roomId, '| sessionId:', room1.sessionId?.slice(0, 8));

const sessions1 = [];
const events1 = [];
const errors1 = [];
room1.onMessage('session', (m) => sessions1.push(m));
room1.onMessage('events', (m) => events1.push(...m.events));
room1.onMessage('error', (m) => errors1.push(m.message));

await sleep(400);
check(sessions1.length === 1 && sessions1[0].playerId === 0, 'sessão recebida (playerId 0)');
check(room1.state.phase === 'waiting', 'fase inicial = waiting');
check(room1.state.players.length === 1 && room1.state.players[0].name === 'Ana', 'lobby: 1 jogador');
check(room1.state.hostPlayerId === 0, 'host = jogador 0');

// --- Adicionar bot ---
room1.send('add_bot', { personality: 'agressivo' });
await sleep(250);
check(room1.state.players.length === 2, 'lobby: 2 jogadores após bot');
check(room1.state.players[1].isBot === true, 'segundo jogador é bot');
check(room1.state.players[1].personality === 'agressivo', 'personalidade do bot sincronizada');

// --- Opções (formato canônico do protocolo: { options: {...} }) ---
room1.send('update_options', { options: { turnSeconds: 30, matchSeconds: 0 } });
await sleep(200);
check(room1.state.turnSeconds === 30, 'turnSeconds sincronizado = 30');

// --- Iniciar ---
room1.send('start', {});
await sleep(400);
check(room1.state.phase === 'playing', 'fase = playing após start');
check(room1.state.turn.playerId === 0, 'vez da jogadora 0 (humana)');
check(room1.state.players[0].cash === 1500, 'caixa inicial 1500');
check(room1.state.turnTimeLeft === 30, 'turnTimeLeft = 30 no primeiro tick');

// --- Jogar o primeiro turno da Ana ---
const turnedOver = await playHumanTurn(room1, 0);
check(turnedOver, 'turno da Ana terminou e a vez passou');
check(events1.length > 0, `eventos recebidos (${events1.length}): ${events1.map((e) => e.type).slice(0, 8).join(', ')}`);

// --- Ação fora do turno: agora é a vez do bot; ação da Ana deve falhar ---
const errorsBefore = errors1.length;
room1.send('action', { action: { type: 'ROLL' } });
await sleep(250);
check(
  errors1.length > errorsBefore && errors1[errorsBefore].includes('vez'),
  `ação fora do turno rejeitada: "${errors1[errorsBefore] ?? ''}"`,
);

// --- Esperar o bot jogar e a vez voltar ---
let waited = 0;
while (room1.state.turn.playerId !== 0 && waited < 15000) {
  await sleep(300);
  waited += 300;
}
check(room1.state.turn.playerId === 0, `vez voltou para a humana (turnCount=${room1.state.turnCount}, round=${room1.state.turn.round})`);
check(room1.state.turnCount >= 1, 'turnCount avançou (bot jogou)');

// --- Terceira cliente tenta entrar em partida em andamento -> rejeitada ---
const client3 = new Client('http://localhost:2567');
let rejected = false;
try {
  const room3 = await client3.joinById(room1.roomId, { name: 'Caio' });
  room3.onLeave(() => { rejected = true; });
  await sleep(800);
} catch (err) {
  rejected = true;
  log('join rejeitado com erro:', err.message);
}
check(rejected, 'join em partida em andamento é rejeitado');

// --- Resumo ---
log(failures === 0 ? 'TODOS OS CHECKS PASSARAM' : `${failures} CHECK(S) FALHARAM`);
process.exit(failures === 0 ? 0 : 1);