import { useState } from 'react';
import type { BotPersonality, PlayerSetup, VictoryMode } from '@bi/engine';
import { BoardScene } from './scene/BoardScene';
import { HUD } from './hud/HUD';
import { RulesModal } from './hud/RulesModal';
import { SettingsModal } from './hud/SettingsModal';
import { useTurnDriver } from './hooks/useTurnDriver';
import { PIECE_COLORS, useGameStore } from './store/gameStore';

// ---------------------------------------------------------------------------
// App: tela de configuração (hotseat + bots) + cena 3D + HUD.
// ---------------------------------------------------------------------------

const DEFAULT_NAMES = ['Ana', 'Beto', 'Caio', 'Duda'];

const PERSONALITIES: { id: BotPersonality; label: string; emoji: string }[] = [
  { id: 'agressivo', label: 'Agressivo', emoji: '😈' },
  { id: 'comprador', label: 'Comprador', emoji: '🛒' },
  { id: 'economico', label: 'Econômico', emoji: '🐖' },
];

const VICTORY_MODES: { id: VictoryMode; label: string; emoji: string; hint: string }[] = [
  {
    id: 'classic',
    label: 'Clássico',
    emoji: '👑',
    hint: 'Vence o último jogador de pé (ou a maior fortuna se o tempo acabar).',
  },
  {
    id: 'three_groups',
    label: 'Impérios',
    emoji: '🏰',
    hint: 'Vence na hora quem completar 3 grupos de terrenos.',
  },
  {
    id: 'all_companies',
    label: 'Mogno',
    emoji: '🏢',
    hint: 'Vence na hora quem comprar todas as companhias.',
  },
];

/** Presets de duração: minutos de relógio real (0 = sem limite). */
const MATCH_PRESETS: { secs: number; label: string }[] = [
  { secs: 0, label: 'Livre' },
  { secs: 30 * 60, label: 'Rápida · 30 min' },
  { secs: 15 * 60, label: 'Relâmpago · 15 min' },
];

/** Presets de valor inicial (em milhares; exibição em milhões). */
const CASH_PRESETS: { cash: number; label: string; hint: string }[] = [
  { cash: 500, label: 'Curta · $500 mil', hint: 'dinheiro escasso — partidas curtas e decisivas' },
  { cash: 1500, label: 'Padrão · $1,5 mi', hint: 'o saldo clássico do Banco Imobiliário' },
  { cash: 3000, label: 'Ampla · $3 mi', hint: 'mais folga para investir em imóveis' },
  { cash: 5000, label: 'Ricos · $5 mi', hint: 'todas as fortunas de largada — jogo de impérios' },
];

/** Presets de tempo por turno (0 = turno sem limite). */
const TURN_PRESETS: { secs: number; label: string }[] = [
  { secs: 0, label: 'Sem limite' },
  { secs: 30, label: '30s' },
  { secs: 45, label: '45s' },
  { secs: 90, label: '90s' },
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
  const [matchSeconds, setMatchSeconds] = useState(0);
  const [turnSeconds, setTurnSeconds] = useState(45);
  const [startingCash, setStartingCash] = useState(1500);
  const [victoryModes, setVictoryModes] = useState<VictoryMode[]>(['classic']);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const toggleMode = (id: VictoryMode) => {
    setVictoryModes((prev) => {
      const next = prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id];
      return next.length > 0 ? next : prev; // ao menos uma condição
    });
  };

  const start = () => {
    const setup: PlayerSetup[] = Array.from({ length: count }, (_, i) => ({
      name: names[i]?.trim() || `Jogador ${i + 1}`,
      color: PIECE_COLORS[i]!,
      isBot: seeds[i] ?? false,
      personality: seeds[i] ? personalities[i] : undefined,
    }));
    newGame(setup, undefined, {
      matchSeconds,
      turnSeconds,
      victoryModes,
      startingCash,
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

        <div className="mb-4">
          <label className="hud-label">Valor inicial de cada jogador</label>
          <div className="mt-1 flex flex-wrap gap-1">
            {CASH_PRESETS.map((preset) => {
              const active = startingCash === preset.cash;
              return (
                <button
                  key={preset.cash}
                  className="flex-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-bold transition"
                  style={
                    active
                      ? {
                          background: 'var(--emerald)',
                          color: 'white',
                          boxShadow: '0 2px 0 var(--emerald-dark)',
                        }
                      : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                  }
                  onClick={() => setStartingCash(preset.cash)}
                  title={preset.hint}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
            {CASH_PRESETS.find((p) => p.cash === startingCash)?.hint}
          </p>
        </div>

        <div className="mb-4">
          <label className="hud-label">Duração da partida</label>
          <div className="mt-1 flex items-center gap-2">
            <div className="flex flex-1 gap-1">
              {MATCH_PRESETS.map((preset) => {
                const active = matchSeconds === preset.secs;
                return (
                  <button
                    key={preset.label}
                    className="flex-1 rounded-lg py-1.5 text-xs font-bold transition"
                    style={
                      active
                        ? { background: 'var(--orange)', color: 'white', boxShadow: '0 2px 0 #9a4d00' }
                        : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                    }
                    onClick={() => setMatchSeconds(preset.secs)}
                    title={
                      preset.secs > 0
                        ? `Maior fortuna vence quando o relógio chegar a zero (${preset.secs / 60} min)`
                        : 'Sem limite de tempo — vence o último de pé'
                    }
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
            {matchSeconds > 0
              ? `ao fim, a maior fortuna (dinheiro + bens) vence`
              : 'partida livre até restar um jogador'}
          </p>
        </div>

        <div className="mb-4">
          <label className="hud-label">Tempo por turno</label>
          <div className="mt-1 flex gap-1">
            {TURN_PRESETS.map((preset) => {
              const active = turnSeconds === preset.secs;
              return (
                <button
                  key={preset.secs}
                  className="flex-1 rounded-lg py-1.5 text-xs font-bold transition"
                  style={
                    active
                      ? { background: 'var(--sky)', color: 'white', boxShadow: '0 2px 0 #186f8a' }
                      : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                  }
                  onClick={() => setTurnSeconds(preset.secs)}
                  title={
                    preset.secs > 0
                      ? `Ao zerar o tempo, a ação padrão é executada automaticamente`
                      : 'Pense o quanto quiser em cada turno'
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
            {turnSeconds > 0
              ? `⏱️ ${turnSeconds}s por turno — ao zerar, jogamos por você`
              : 'sem pressa: o turno só termina quando você quiser'}
          </p>
        </div>

        <div className="mb-4">
          <label className="hud-label">Condições de vitória (combine as que quiser)</label>
          <div className="mt-1 flex gap-2">
            {VICTORY_MODES.map((mode) => {
              const active = victoryModes.includes(mode.id);
              return (
                <button
                  key={mode.id}
                  className="flex-1 rounded-xl py-2 text-sm font-extrabold transition"
                  style={
                    active
                      ? {
                          background: 'var(--emerald)',
                          color: 'white',
                          boxShadow: '0 3px 0 var(--emerald-dark)',
                        }
                      : { background: 'var(--paper-dark)', color: 'var(--ink-soft)' }
                  }
                  onClick={() => toggleMode(mode.id)}
                  title={mode.hint}
                >
                  {active ? '✅ ' : ''}
                  {mode.emoji} {mode.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
            {victoryModes
              .map((id) => VICTORY_MODES.find((m) => m.id === id)?.hint)
              .filter(Boolean)
              .join(' ')}
          </p>
        </div>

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
            title="Som, gráficos e animações"
          >
            ⚙️ Configurações
          </button>
        </div>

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
  useTurnDriver();
  return (
    <div className="relative h-full w-full">
      {hasGame ? (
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