import { useGameStore } from '../store/gameStore';

// ---------------------------------------------------------------------------
// Página de configurações (modal): concentra todas as preferências do jogo.
// Aberta pela tela inicial; o som também pode ser alternado durante a partida
// (botão no HUD), mas qualidade gráfica e animações são definidas antes.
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

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const quality = useGameStore((s) => s.quality);
  const setQuality = useGameStore((s) => s.setQuality);
  const muted = useGameStore((s) => s.muted);
  const setMuted = useGameStore((s) => s.setMuted);
  const skip = useGameStore((s) => s.skipAnimations);
  const setSkipAnimations = useGameStore((s) => s.setSkipAnimations);

  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="panel-game max-h-[85vh] w-full max-w-md overflow-y-auto p-5"
        style={{ color: 'var(--ink)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-xl font-black">⚙️ Configurações</h2>
        <div className="mt-3 space-y-2">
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