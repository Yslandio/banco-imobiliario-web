import { create } from 'zustand';
import type { VictoryMode } from '@bi/engine';

// ---------------------------------------------------------------------------
// Opções de partida (valor inicial, duração, tempo por turno e condições de
// vitória). Compartilhadas entre a tela de setup (resumo) e a página de
// configurações; persistem em localStorage para o jogador não precisar
// reconfigurar a cada partida.
// ---------------------------------------------------------------------------

/** Presets de duração: minutos de relógio real (0 = sem limite). */
export const MATCH_PRESETS: { secs: number; label: string }[] = [
  { secs: 0, label: 'Livre' },
  { secs: 30 * 60, label: 'Rápida · 30 min' },
  { secs: 15 * 60, label: 'Relâmpago · 15 min' },
];

/** Presets de valor inicial (em milhares; exibição em milhões). */
export const CASH_PRESETS: { cash: number; label: string; hint: string }[] = [
  { cash: 500, label: 'Curta · $500 mil', hint: 'dinheiro escasso — partidas curtas e decisivas' },
  { cash: 1500, label: 'Padrão · $1,5 mi', hint: 'o saldo clássico do Banco Imobiliário' },
  { cash: 3000, label: 'Ampla · $3 mi', hint: 'mais folga para investir em imóveis' },
  { cash: 5000, label: 'Ricos · $5 mi', hint: 'todas as fortunas de largada — jogo de impérios' },
];

/** Presets de tempo por turno (0 = turno sem limite). */
export const TURN_PRESETS: { secs: number; label: string }[] = [
  { secs: 0, label: 'Sem limite' },
  { secs: 30, label: '30s' },
  { secs: 45, label: '45s' },
  { secs: 90, label: '90s' },
];

/** Condições de vitória selecionáveis (múltiplas simultâneas). */
export const VICTORY_MODES: { id: VictoryMode; label: string; emoji: string; hint: string }[] = [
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

const KEY = 'bi-setup-prefs';

export interface SetupPrefs {
  startingCash: number;
  matchSeconds: number;
  turnSeconds: number;
  victoryModes: VictoryMode[];
  update: (patch: Partial<Omit<SetupPrefs, 'update' | 'toggleVictoryMode'>>) => void;
  toggleVictoryMode: (id: VictoryMode) => void;
}

const DEFAULTS: Pick<SetupPrefs, 'startingCash' | 'matchSeconds' | 'turnSeconds' | 'victoryModes'> = {
  startingCash: 1500,
  matchSeconds: 0,
  turnSeconds: 45,
  victoryModes: ['classic'],
};

/** Lê as preferências do localStorage com validação (falhas caem no padrão). */
function load(): typeof DEFAULTS {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS, victoryModes: [...DEFAULTS.victoryModes] };
    const p = JSON.parse(raw) as Record<string, unknown>;
    const modes = Array.isArray(p.victoryModes)
      ? p.victoryModes.filter((m): m is VictoryMode => VICTORY_MODES.some((v) => v.id === m))
      : [];
    return {
      startingCash: typeof p.startingCash === 'number' ? p.startingCash : DEFAULTS.startingCash,
      matchSeconds: typeof p.matchSeconds === 'number' ? p.matchSeconds : DEFAULTS.matchSeconds,
      turnSeconds: typeof p.turnSeconds === 'number' ? p.turnSeconds : DEFAULTS.turnSeconds,
      victoryModes: modes.length > 0 ? modes : [...DEFAULTS.victoryModes],
    };
  } catch {
    return { ...DEFAULTS, victoryModes: [...DEFAULTS.victoryModes] };
  }
}

function persist(p: SetupPrefs): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        startingCash: p.startingCash,
        matchSeconds: p.matchSeconds,
        turnSeconds: p.turnSeconds,
        victoryModes: p.victoryModes,
      }),
    );
  } catch {
    // persistência é opcional
  }
}

export const useSetupPrefs = create<SetupPrefs>((set, get) => ({
  ...load(),
  update: (patch) => {
    set(patch);
    persist(get());
  },
  toggleVictoryMode: (id) => {
    const prev = get().victoryModes;
    const next = prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id];
    if (next.length === 0) return; // ao menos uma condição de vitória
    get().update({ victoryModes: next });
  },
}));

/** Chips de resumo das opções atuais (usado na tela de setup). */
export function matchSummary(p: Pick<SetupPrefs, 'startingCash' | 'matchSeconds' | 'turnSeconds' | 'victoryModes'>): string[] {
  const cash = CASH_PRESETS.find((c) => c.cash === p.startingCash)?.label.split(' · ')[1] ?? `$${p.startingCash} mil`;
  const match = MATCH_PRESETS.find((m) => m.secs === p.matchSeconds)?.label ?? 'Livre';
  const turn = TURN_PRESETS.find((t) => t.secs === p.turnSeconds);
  const chips = [
    `💰 ${cash}`,
    `⏳ ${match}`,
    `🔄 ${turn ? (turn.secs > 0 ? `${turn.label}/turno` : 'sem pressa') : `${p.turnSeconds}s/turno`}`,
  ];
  for (const id of p.victoryModes) {
    const mode = VICTORY_MODES.find((m) => m.id === id);
    if (mode) chips.push(`${mode.emoji} ${mode.label}`);
  }
  return chips;
}