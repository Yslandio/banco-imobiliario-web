import type { VictoryMode } from '@bi/engine';
import { useGameStore } from '../store/gameStore';
import {
  CASH_PRESETS,
  MATCH_PRESETS,
  TURN_PRESETS,
  VICTORY_MODES,
  useSetupPrefs,
} from '../store/setupPrefs';

// ---------------------------------------------------------------------------
// Página de configurações (modal): concentra as opções de partida (valor
// inicial, duração, tempo por turno, condições de vitória — persistem em
// localStorage) e as preferências de apresentação (som, qualidade, animações).
// O som também pode ser alternado durante a partida (botão no HUD).
// ---------------------------------------------------------------------------

function SettingRow({
  icon,
  title,
  hint,
  children,
}: {
  icon: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: 'var(--paper-dark)' }}>
      <span className="text-2xl">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-extrabold" style={{ color: 'var(--ink)' }}>{title}</div>
        {hint && (
          <div className="text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>{hint}</div>
        )}
      </div>
      {children}
    </div>
  );
}

/** Par de opções segmentado (ex.: Ligado/Desligado, HD/SD). */
function Segment({
  options,
  value,
  onSelect,
  accent,
}: {
  options: { id: string; label: string }[];
  value: string;
  onSelect: (id: string) => void;
  accent: string;
}) {
  return (
    <div className="flex shrink-0 gap-1">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            className="rounded-xl px-3 py-1.5 text-xs font-extrabold transition"
            style={
              active
                ? { background: accent, color: 'white', boxShadow: '0 2px 0 rgba(0,0,0,.25)' }
                : { background: 'var(--paper)', color: 'var(--ink-soft)', border: '2px solid var(--edge)' }
            }
            onClick={() => onSelect(opt.id)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Linha de chips selecionáveis com quebra de linha (presets de partida). */
function PresetChips({
  options,
  isActive,
  onSelect,
  accent,
}: {
  options: { id: string; label: string; title?: string }[];
  isActive: (id: string) => boolean;
  onSelect: (id: string) => void;
  accent: string;
}) {
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {options.map((opt) => {
        const active = isActive(opt.id);
        return (
          <button
            key={opt.id}
            className="flex-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-bold transition"
            style={
              active
                ? { background: accent, color: 'white', boxShadow: '0 2px 0 rgba(0,0,0,.25)' }
                : { background: 'var(--paper)', color: 'var(--ink-soft)', border: '2px solid var(--edge)' }
            }
            onClick={() => onSelect(opt.id)}
            title={opt.title}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const quality = useGameStore((s) => s.quality);
  const setQuality = useGameStore((s) => s.setQuality);
  const muted = useGameStore((s) => s.muted);
  const setMuted = useGameStore((s) => s.setMuted);
  const skip = useGameStore((s) => s.skipAnimations);
  const setSkipAnimations = useGameStore((s) => s.setSkipAnimations);
  const prefs = useSetupPrefs();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="panel-game max-h-[85vh] w-full max-w-lg overflow-y-auto p-5"
        style={{ color: 'var(--ink)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-xl font-black">⚙️ Configurações</h2>
          <button className="modal-x" onClick={onClose} aria-label="Fechar configurações" title="Fechar">
            ✕
          </button>
        </div>

        {/* Opções de partida: valem para a próxima partida e persistem. */}
        <div className="mt-4">
          <div className="hud-label">Partida</div>

          <div className="mt-2 rounded-2xl p-3" style={{ background: 'var(--paper-dark)' }}>
            <div className="text-sm font-extrabold" style={{ color: 'var(--ink)' }}>💰 Valor inicial</div>
            <PresetChips
              options={CASH_PRESETS.map((p) => ({ id: String(p.cash), label: p.label, title: p.hint }))}
              isActive={(id) => prefs.startingCash === Number(id)}
              onSelect={(id) => prefs.update({ startingCash: Number(id) })}
              accent="var(--emerald)"
            />
            <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
              {CASH_PRESETS.find((p) => p.cash === prefs.startingCash)?.hint}
            </p>
          </div>

          <div className="mt-2 rounded-2xl p-3" style={{ background: 'var(--paper-dark)' }}>
            <div className="text-sm font-extrabold" style={{ color: 'var(--ink)' }}>⏳ Duração da partida</div>
            <PresetChips
              options={MATCH_PRESETS.map((p) => ({
                id: String(p.secs),
                label: p.label,
                title: p.secs > 0 ? 'Ao fim, a maior fortuna vence' : 'Sem limite de tempo',
              }))}
              isActive={(id) => prefs.matchSeconds === Number(id)}
              onSelect={(id) => prefs.update({ matchSeconds: Number(id) })}
              accent="var(--orange)"
            />
            <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
              {prefs.matchSeconds > 0
                ? 'ao fim do tempo, a maior fortuna (dinheiro + bens) vence'
                : 'partida livre até restar um jogador'}
            </p>
          </div>

          <div className="mt-2 rounded-2xl p-3" style={{ background: 'var(--paper-dark)' }}>
            <div className="text-sm font-extrabold" style={{ color: 'var(--ink)' }}>🔄 Tempo por turno</div>
            <PresetChips
              options={TURN_PRESETS.map((p) => ({ id: String(p.secs), label: p.label }))}
              isActive={(id) => prefs.turnSeconds === Number(id)}
              onSelect={(id) => prefs.update({ turnSeconds: Number(id) })}
              accent="var(--sky)"
            />
            <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
              {prefs.turnSeconds > 0
                ? `⏱️ ${prefs.turnSeconds}s por turno — ao zerar, jogamos por você`
                : 'sem pressa: o turno só termina quando você quiser'}
            </p>
          </div>

          <div className="mt-2 rounded-2xl p-3" style={{ background: 'var(--paper-dark)' }}>
            <div className="text-sm font-extrabold" style={{ color: 'var(--ink)' }}>🏆 Condições de vitória</div>
            <p className="text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
              combine as que quiser
            </p>
            <PresetChips
              options={VICTORY_MODES.map((m) => ({ id: m.id, label: `${m.emoji} ${m.label}`, title: m.hint }))}
              isActive={(id) => prefs.victoryModes.includes(id as VictoryMode)}
              onSelect={(id) => prefs.toggleVictoryMode(id as VictoryMode)}
              accent="var(--emerald)"
            />
            <p className="mt-1 text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
              {prefs.victoryModes
                .map((m) => VICTORY_MODES.find((v) => v.id === m)?.hint)
                .filter(Boolean)
                .join(' ')}
            </p>
          </div>
        </div>

        {/* Preferências técnicas */}
        <div className="mt-4">
          <div className="hud-label">Apresentação</div>
        <div className="mt-2 space-y-2">
          <SettingRow
            icon={muted ? '🔇' : '🔊'}
            title="Som"
            hint="Efeitos sonoros sintetizados · também pode alternar durante a partida"
          >
            <Segment
              options={[
                { id: 'on', label: 'Ligado' },
                { id: 'off', label: 'Desligado' },
              ]}
              value={muted ? 'off' : 'on'}
              accent="var(--sky)"
              onSelect={(id) => setMuted(id === 'off')}
            />
          </SettingRow>

          <SettingRow
            icon="🎨"
            title="Qualidade gráfica"
            hint="HD: sombras e pós-processamento · SD: melhor desempenho"
          >
            <Segment
              options={[
                { id: 'high', label: 'HD' },
                { id: 'low', label: 'SD' },
              ]}
              value={quality}
              accent="var(--emerald)"
              onSelect={(id) => setQuality(id === 'low' ? 'low' : 'high')}
            />
          </SettingRow>

          <SettingRow
            icon="⏩"
            title="Pular animações"
            hint="Acelera dados e movimentos (útil em turnos de bot)"
          >
            <Segment
              options={[
                { id: 'on', label: 'Sim' },
                { id: 'off', label: 'Não' },
              ]}
              value={skip ? 'on' : 'off'}
              accent="var(--orange)"
              onSelect={(id) => setSkipAnimations(id === 'on')}
            />
          </SettingRow>
        </div>
        </div>

        <p className="mt-3 text-center text-[11px] font-bold" style={{ color: 'var(--ink-faint)' }}>
          Preferências salvas automaticamente neste dispositivo
        </p>

        <button className="btn-game btn-paper mt-4 w-full" onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  );
}