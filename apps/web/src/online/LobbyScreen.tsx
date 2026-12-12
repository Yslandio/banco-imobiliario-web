import { useState, type CSSProperties } from 'react';
import type { BotPersonality, VictoryMode } from '@bi/engine';
import { useOnlineStore } from '../store/onlineStore';
import { CASH_PRESETS, MATCH_PRESETS, TURN_PRESETS, VICTORY_MODES } from '../store/setupPrefs';

// ---------------------------------------------------------------------------
// Lobby da partida online: código do sala, lista de jogadores e controles do
// host (bots, opções e início). Os dados vêm do espelho do state sincronizado
// (onlineStore.mirror); cada alteração é enviada ao servidor, que rebroadcasta.
// ---------------------------------------------------------------------------

const BOT_EMOJI: Record<BotPersonality, string> = {
  agressivo: '😈',
  comprador: '🛒',
  economico: '🐖',
};

const selectStyle: CSSProperties = {
  background: 'var(--paper-dark)',
  color: 'var(--ink)',
  borderRadius: '0.75rem',
  padding: '0.4rem 0.6rem',
  fontWeight: 700,
  border: '2px solid rgba(0,0,0,0.08)',
};

export function LobbyScreen() {
  const mirror = useOnlineStore((s) => s.mirror);
  const roomCode = useOnlineStore((s) => s.roomCode);
  const myPlayerId = useOnlineStore((s) => s.myPlayerId);
  const hostPlayerId = useOnlineStore((s) => s.hostPlayerId);
  const leaveRoom = useOnlineStore((s) => s.leaveRoom);
  const addBot = useOnlineStore((s) => s.addBot);
  const removeBot = useOnlineStore((s) => s.removeBot);
  const updateOptions = useOnlineStore((s) => s.updateOptions);
  const startGame = useOnlineStore((s) => s.startGame);
  const [copied, setCopied] = useState(false);

  if (!mirror) return null; // proteção: App só renderiza com mirror presente

  const isHost = hostPlayerId >= 0 && myPlayerId === hostPlayerId;
  const players = mirror.players;
  const canStart = isHost && players.length >= 2;

  const copyCode = () => {
    navigator.clipboard
      .writeText(roomCode)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => undefined);
  };

  const toggleVictory = (mode: VictoryMode) => {
    const cur = mirror.victoryModes as VictoryMode[];
    let next: VictoryMode[];
    if (cur.includes(mode)) {
      if (cur.length <= 1) return; // mantém ao menos uma condição
      next = cur.filter((m) => m !== mode);
    } else {
      next = [...cur, mode];
    }
    updateOptions({ victoryModes: next });
  };

  return (
    <div
      className="relative flex h-full items-center justify-center overflow-y-auto p-4"
      style={{
        background:
          'linear-gradient(180deg, var(--sky) 0%, #a8e3f0 45%, var(--paper-dark) 100%)',
      }}
    >
      <div className="panel-game w-full max-w-md p-6" style={{ color: 'var(--ink)' }}>
        <h1 className="text-center text-2xl font-black" style={{ color: 'var(--emerald-dark)' }}>
          🌐 Partida Online
        </h1>

        {/* Código da sala */}
        <div className="mt-4 text-center">
          <div className="hud-label">Código da sala — compartilhe para convidar</div>
          <button
            className="mt-1 rounded-xl px-4 py-2 font-mono text-3xl font-black tracking-widest transition"
            style={{
              background: 'var(--paper-dark)',
              color: 'var(--emerald-dark)',
              boxShadow: '0 3px 0 rgba(0,0,0,0.12)',
            }}
            onClick={copyCode}
            title="Copiar código"
          >
            {roomCode || '·····'} {copied ? '✓' : ''}
          </button>
        </div>

        {/* Jogadores */}
        <div className="mt-5">
          <div className="hud-label">Jogadores ({players.length}/4)</div>
          <div className="mt-1 space-y-1">
            {players.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-2 rounded-xl px-3 py-2"
                style={{ background: 'var(--paper-dark)' }}
              >
                <span
                  className="inline-block h-4 w-4 rounded-full"
                  style={{ background: p.color }}
                />
                <span className="font-extrabold">
                  {p.name}
                  {p.id === myPlayerId ? ' (você)' : ''}
                </span>
                {p.id === hostPlayerId && <span title="Host">👑</span>}
                {p.isBot && (
                  <span title={p.personality} className="text-sm">
                    {BOT_EMOJI[(p.personality as BotPersonality)] ?? '🤖'} bot
                  </span>
                )}
                {!p.isBot && !p.connected && (
                  <span className="text-xs font-bold" style={{ color: 'var(--orange)' }}>
                    desconectado
                  </span>
                )}
                <span className="flex-1" />
                {isHost && p.isBot && (
                  <button
                    className="rounded-lg px-2 py-1 text-sm font-black"
                    style={{ background: 'var(--emerald)', color: 'white' }}
                    onClick={() => removeBot(p.id)}
                    title="Remover bot"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Controles do host */}
        {isHost ? (
          <div className="mt-5 space-y-4">
            <div>
              <div className="hud-label">Adicionar bot</div>
              <div className="mt-1 flex gap-2">
                {(Object.keys(BOT_EMOJI) as BotPersonality[]).map((p) => (
                  <button
                    key={p}
                    className="flex-1 rounded-xl py-2 font-extrabold transition disabled:opacity-40"
                    style={{ background: 'var(--paper-dark)', color: 'var(--ink)' }}
                    disabled={players.length >= 4}
                    onClick={() => addBot(p)}
                  >
                    {BOT_EMOJI[p]} {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="hud-label">Dinheiro inicial</div>
                <select
                  className="mt-1 w-full"
                  style={selectStyle}
                  value={mirror.startingCash}
                  onChange={(e) => updateOptions({ startingCash: Number(e.target.value) })}
                >
                  {CASH_PRESETS.map((c) => (
                    <option key={c.cash} value={c.cash}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="hud-label">Tempo de partida</div>
                <select
                  className="mt-1 w-full"
                  style={selectStyle}
                  value={mirror.matchSeconds}
                  onChange={(e) => updateOptions({ matchSeconds: Number(e.target.value) })}
                >
                  {MATCH_PRESETS.map((m) => (
                    <option key={m.secs} value={m.secs}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="hud-label">Tempo por turno</div>
                <select
                  className="mt-1 w-full"
                  style={selectStyle}
                  value={mirror.turnSeconds}
                  onChange={(e) => updateOptions({ turnSeconds: Number(e.target.value) })}
                >
                  {TURN_PRESETS.map((t) => (
                    <option key={t.secs} value={t.secs}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="hud-label">Vitória</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {VICTORY_MODES.map((v) => {
                    const on = (mirror.victoryModes as string[]).includes(v.id);
                    return (
                      <button
                        key={v.id}
                        className="rounded-lg px-2 py-1 text-sm font-extrabold transition"
                        style={
                          on
                            ? { background: 'var(--emerald)', color: 'white' }
                            : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                        }
                        onClick={() => toggleVictory(v.id)}
                        title={v.hint}
                      >
                        {v.emoji} {v.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              className="w-full rounded-xl py-3 text-lg font-black transition disabled:opacity-40"
              style={{
                background: canStart ? 'var(--emerald)' : 'var(--paper-dark)',
                color: canStart ? 'white' : 'var(--ink-soft)',
                boxShadow: canStart ? '0 3px 0 var(--emerald-dark)' : 'none',
              }}
              disabled={!canStart}
              onClick={startGame}
            >
              {canStart ? '▶ Começar partida' : 'Aguardando jogadores (mín. 2)…'}
            </button>
          </div>
        ) : (
          <div
            className="mt-5 rounded-xl p-3 text-center font-bold"
            style={{ background: 'var(--paper-dark)', color: 'var(--ink-soft)' }}
          >
            Aguardando o host iniciar a partida…
          </div>
        )}

        <button
          className="mt-4 w-full rounded-xl py-2 font-extrabold transition"
          style={{ background: 'var(--paper-dark)', color: 'var(--ink-soft)' }}
          onClick={leaveRoom}
        >
          🚪 Sair da sala
        </button>
      </div>
    </div>
  );
}