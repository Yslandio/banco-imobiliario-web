import { useEffect, useState } from 'react';
import type { BotPersonality, PlayerSetup } from '@bi/engine';
import { BoardScene } from './scene/BoardScene';
import { HUD } from './hud/HUD';
import { RulesModal } from './hud/RulesModal';
import { SettingsModal } from './hud/SettingsModal';
import { useTurnDriver } from './hooks/useTurnDriver';
import { PIECE_COLORS, useGameStore } from './store/gameStore';
import { useOnlineStore } from './store/onlineStore';
import { matchSummary, useSetupPrefs } from './store/setupPrefs';
import { LobbyScreen } from './online/LobbyScreen';
import { OnlineSetupPanel } from './online/OnlineSetupPanel';

// ---------------------------------------------------------------------------
// App: tela de configuração (hotseat + bots) + cena 3D + HUD.
// ---------------------------------------------------------------------------

const DEFAULT_NAMES = ['Ana', 'Beto', 'Caio', 'Duda'];

const PERSONALITIES: { id: BotPersonality; label: string; emoji: string }[] = [
  { id: 'agressivo', label: 'Agressivo', emoji: '😈' },
  { id: 'comprador', label: 'Comprador', emoji: '🛒' },
  { id: 'economico', label: 'Econômico', emoji: '🐖' },
];


function SetupScreen() {
  const newGame = useGameStore((s) => s.newGame);
  const [count, setCount] = useState(2);
  const [names, setNames] = useState<string[]>(DEFAULT_NAMES);
  const [seeds, setSeeds] = useState<boolean[]>([false, false, false, false]);
  const [personalities, setPersonalities] = useState<BotPersonality[]>([
    'comprador',
    'comprador',
    'comprador',
    'comprador',
  ]);
  const prefs = useSetupPrefs();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mode, setMode] = useState<'local' | 'online'>('local');

  const start = () => {
    const setup: PlayerSetup[] = Array.from({ length: count }, (_, i) => ({
      name: names[i]?.trim() || `Jogador ${i + 1}`,
      color: PIECE_COLORS[i]!,
      isBot: seeds[i] ?? false,
      personality: seeds[i] ? personalities[i] : undefined,
    }));
    newGame(setup, undefined, {
      matchSeconds: prefs.matchSeconds,
      turnSeconds: prefs.turnSeconds,
      victoryModes: prefs.victoryModes,
      startingCash: prefs.startingCash,
    });
  };

  return (
    <div
      className="relative flex h-full items-center justify-center p-4"
      style={{
        background:
          'linear-gradient(180deg, var(--sky) 0%, #a8e3f0 45%, var(--paper-dark) 100%)',
      }}
    >
      <div className="panel-game w-full max-w-md p-6" style={{ color: 'var(--ink)' }}>
        <h1 className="text-center text-3xl font-black" style={{ color: 'var(--emerald-dark)' }}>
          🏙️ Banco Imobiliário
        </h1>
        <p className="mb-5 text-center text-sm font-bold" style={{ color: 'var(--orange)' }}>
          Cidades do Brasil
        </p>

        {/* Seletor de modo: local (hotseat/bots) ou online (Colyseus) */}
        <div className="mb-4 flex gap-2">
          {(
            [
              { id: 'local', label: '🎮 Local' },
              { id: 'online', label: '🌐 Online' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              className="flex-1 rounded-xl py-2 font-extrabold transition"
              style={
                mode === m.id
                  ? {
                      background: 'var(--emerald)',
                      color: 'white',
                      boxShadow: '0 3px 0 var(--emerald-dark)',
                    }
                  : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
              }
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'local' ? (
          <>
        <div className="mb-4">
          <label className="hud-label">Jogadores</label>
          <div className="mt-1 flex gap-2">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                className="flex-1 rounded-xl py-2 font-extrabold transition"
                style={
                  count === n
                    ? {
                        background: 'var(--emerald)',
                        color: 'white',
                        boxShadow: '0 3px 0 var(--emerald-dark)',
                      }
                    : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                }
                onClick={() => setCount(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4 space-y-2">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="flex items-center gap-2">
              <span
                className="inline-block h-5 w-5 shrink-0 rounded-full shadow"
                style={{ background: PIECE_COLORS[i], border: '2px solid var(--paper)' }}
              />
              <input
                className="w-full rounded-xl px-3 py-2 font-semibold outline-none"
                style={{
                  background: 'var(--paper)',
                  border: '2px solid var(--edge)',
                  color: 'var(--ink)',
                }}
                value={names[i] ?? ''}
                maxLength={14}
                placeholder={`Jogador ${i + 1}`}
                onChange={(e) =>
                  setNames((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))
                }
              />
              <button
                className="shrink-0 rounded-xl px-3 py-2 text-sm font-bold transition"
                style={
                  seeds[i]
                    ? {
                        background: 'var(--lilac)',
                        color: 'white',
                        boxShadow: '0 3px 0 #571f64',
                      }
                    : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                }
                title="Alternar entre humano e bot"
                onClick={() => setSeeds((prev) => prev.map((v, j) => (j === i ? !v : v)))}
              >
                {seeds[i] ? '🤖 Bot' : '🧑 Humano'}
              </button>
            </div>
          ))}
        </div>

        {seeds.some(Boolean) && (
          <div className="mb-4 space-y-2">
            <label className="hud-label">Personalidades dos bots</label>
            {Array.from({ length: count }, (_, i) =>
              seeds[i] ? (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-24 truncate text-sm font-bold" style={{ color: 'var(--ink-soft)' }}>
                    {names[i]?.trim() || `Jogador ${i + 1}`}
                  </span>
                  <div className="flex flex-1 gap-1">
                    {PERSONALITIES.map((p) => (
                      <button
                        key={p.id}
                        className="flex-1 rounded-lg py-1.5 text-xs font-bold transition"
                        style={
                          personalities[i] === p.id
                            ? {
                                background: 'var(--lilac)',
                                color: 'white',
                                boxShadow: '0 2px 0 #571f64',
                              }
                            : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                        }
                        onClick={() =>
                          setPersonalities((prev) => prev.map((v, j) => (j === i ? p.id : v)))
                        }
                      >
                        {p.emoji} {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null,
            )}
          </div>
        )}

        {/* Resumo das opções de partida (editáveis em Configurações); as
            preferências persistem entre partidas via localStorage. */}
        <button
          className="mb-4 w-full rounded-2xl p-3 text-left transition"
          style={{ background: 'var(--paper-dark)', border: '2px solid var(--edge)' }}
          onClick={() => setSettingsOpen(true)}
          title="Abrir configurações e alterar as opções da partida"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: 'var(--ink-faint)' }}>
              ⚙️ Opções da partida
            </span>
            <span className="text-xs font-bold" style={{ color: 'var(--sky)' }}>
              alterar →
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {matchSummary(prefs).map((chip) => (
              <span
                key={chip}
                className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--paper)', color: 'var(--ink-soft)', border: '1px solid var(--edge)' }}
              >
                {chip}
              </span>
            ))}
          </div>
        </button>

        <button className="btn-game btn-red w-full text-xl" onClick={start}>
          🎮 Começar partida
        </button>

        <div className="mt-2 flex gap-2">
          <button
            className="btn-game btn-paper flex-1"
            onClick={() => setRulesOpen(true)}
            title="Como o jogo funciona"
          >
            📖 Regras
          </button>
          <button
            className="btn-game btn-paper flex-1"
            onClick={() => setSettingsOpen(true)}
            title="Opções da partida, som, gráficos e animações"
          >
            ⚙️ Configurações
          </button>
        </div>
          </>
        ) : (
          <OnlineSetupPanel />
        )}

      </div>

      {/* modais de regras e configurações (acessíveis antes da partida;
          fora do cartão para o overlay cobrir a tela inteira) */}
      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

export default function App() {
  const hasGame = useGameStore((s) => s.state !== null);
  const onlineStatus = useOnlineStore((s) => s.status);
  const hasMirror = useOnlineStore((s) => s.mirror !== null);
  const tryRestore = useOnlineStore((s) => s.tryRestore);
  useTurnDriver();

  // Reconexão automática: restaura a sessão salva ao abrir o app.
  useEffect(() => {
    void tryRestore();
  }, [tryRestore]);

  return (
    <div className="relative h-full w-full">
      {onlineStatus === 'lobby' && hasMirror ? (
        <LobbyScreen />
      ) : hasGame ? (
        <>
          <BoardScene />
          <HUD />
        </>
      ) : (
        <SetupScreen />
      )}
    </div>
  );
}