import type { ColorGroup } from '@bi/engine';

// ---------------------------------------------------------------------------
// Geometria do tabuleiro (unidades do mundo)
//
//  4 quinas 1.6×1.6 + 9 Casas de 1.0×1.6 por lado  =>  lado total 12.2
//  Posição 0 (começo) no canto inferior-direito, sentido anti-horário.
// ---------------------------------------------------------------------------

export const TILE_W = 1.0; // largura da casa (ao longo da borda)
export const TILE_D = 1.6; // profundidade (rumo ao centro)
export const CORNER = 1.6;
export const BOARD_W = 2 * CORNER + 9 * TILE_W; // 12.2
export const BOARD_HALF = BOARD_W / 2; // 6.1
export const INNER = BOARD_W - 2 * TILE_D; // 9.0 (área central)
export const BOARD_THICK = 0.55;

export interface TilePlacement {
  x: number;
  z: number;
  /** Rotação Y do grupo da casa (barra de cor aponta para o centro). */
  rotY: number;
  /**
   * Rotação extra da face impressa no plano local. Deve ficar 0 em todas as
   * casas: o rotY do grupo já orienta a face (topo da textura = borda interna,
   * com a barra de cor apontando para o centro e o texto legível de fora).
   */
  labelRotZ: number;
}

/** Posiciona as 40 casas (id 0..39). */
export function placeTile(id: number): TilePlacement {
  const c = BOARD_HALF - TILE_D / 2; // 5.3 — centro do anel
  const e = 4.0; // primeiro/último centro das casas de borda

  if (id === 0) return { x: c, z: c, rotY: 0, labelRotZ: 0 };
  if (id === 10) return { x: -c, z: c, rotY: 0, labelRotZ: 0 };
  if (id === 20) return { x: -c, z: -c, rotY: 0, labelRotZ: 0 };
  if (id === 30) return { x: c, z: -c, rotY: 0, labelRotZ: 0 };

  if (id < 10) {
    // borda sul (1..9): da direita para a esquerda
    return { x: e - (id - 1) * TILE_W, z: c, rotY: 0, labelRotZ: 0 };
  }
  if (id < 20) {
    // borda oeste (11..19): de baixo para cima
    return { x: -c, z: e - (id - 11) * TILE_W, rotY: -Math.PI / 2, labelRotZ: 0 };
  }
  if (id < 30) {
    // borda norte (21..29): da esquerda para a direita
    return { x: -e + (id - 21) * TILE_W, z: -c, rotY: Math.PI, labelRotZ: 0 };
  }
  // borda leste (31..39): de cima para baixo
  return { x: c, z: -e + (id - 31) * TILE_W, rotY: Math.PI / 2, labelRotZ: 0 };
}

/** Centro do tabuleiro ( para câmera / dados ). */
export const CENTER: [number, number, number] = [0, 0, 0];

/**
 * Posição (x, z) onde um peão pisa a casa `id`, com grade 2×2 por jogador.
 *
 * A grade é definida em coordenadas LOCAIS da casa (−z aponta para o centro
 * do tabuleiro) e girada pelo rotY da casa — assim o peão fica sempre bem
 * dentro da própria casa, nunca na divisa entre duas casas, em qualquer uma
 * das quatro bordas. Nas quinas (1.6×1.6) a grade gira 45° para alinhar com
 * a diagonal interna. Com até 4 jogadores todos cabem na mesma casa sem
 * sobreposição (placas flutuantes são escalonadas por tagRank).
 */
export function pieceSlot(id: number, playerIndex: number): [number, number] {
  const { x, z, rotY } = placeTile(id);
  const corner = id % 10 === 0;

  // grade 2×2 na metade interna da casa (sem encostar nas bordas da laje)
  const gx = playerIndex % 2 === 0 ? -0.22 : 0.22;
  const gz = playerIndex < 2 ? -0.34 : 0.1;

  // nas quinas a grade gira para a diagonal que aponta ao canto interno
  const theta = corner ? Math.atan2(Math.sign(x), Math.sign(z)) : 0;
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const lx = gx * ct + gz * st;
  const lz = -gx * st + gz * ct;

  // rotY da casa → coordenadas do mundo
  const cr = Math.cos(rotY);
  const sr = Math.sin(rotY);
  return [x + lx * cr + lz * sr, z - lx * sr + lz * cr];
}

// ---------------------------------------------------------------------------
// Paleta
// ---------------------------------------------------------------------------

export const GROUP_COLORS: Record<ColorGroup, string> = {
  roxo: '#7b2d8b',
  ciano: '#29b6d8',
  lilas: '#b39ddb',
  laranja: '#f28c28',
  vermelho: '#e0393e',
  amarelo: '#f4c430',
  verde: '#2e9e5b',
  turquesa: '#1fb2a6',
};

export const BOARD_THEME = {
  base: '#3f7a68', // moldura verde-esmeralda
  baseSide: '#2f5d4f',
  tile: '#fdf8ec',
  tileEdge: '#e8ddc4',
  center: '#f6e9c8',
  water: '#7fd1e8',
};

/** Ícones (emoji desenhados em texture) por casa especial/companhia. */
export function tileIcon(id: number, type: string, name: string): string | null {
  switch (type) {
    case 'start':
      return '➡️';
    case 'jail_visit':
      return '⛓️';
    case 'free':
      return '🚗';
    case 'go_to_jail':
      return '🚔';
    case 'tax':
      return '💸';
    case 'profit':
      return '💰';
    case 'chance':
      return '❓';
    case 'company': {
      if (name.includes('Ferrovi')) return '🚂';
      if (name.includes('Viação') || name.includes('Ôni') || name.includes('Onibu')) return '🚌';
      if (name.includes('Táxi Aéreo') || name.includes('Aéreo')) return '🛩️';
      if (name.includes('Táxi')) return '🚕';
      if (name.includes('Navega')) return '🚢';
      if (name.includes('Avia')) return '✈️';
      return '🎫';
    }
    default:
      return null;
  }
}