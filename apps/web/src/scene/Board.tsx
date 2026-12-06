import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { BOARD, type Tile } from '@bi/engine';
import { useGameStore } from '../store/gameStore';
import {
  BOARD_HALF,
  BOARD_THEME,
  BOARD_THICK,
  CENTER,
  GROUP_COLORS,
  INNER,
  placeTile,
  TILE_D,
  TILE_W,
} from './layout';
import { centerTexture, cornerTexture, tileTexture } from './textures';
import { City } from './City';

// ---------------------------------------------------------------------------
// Tabuleiro: base, 40 casas e centro decorado.
// ---------------------------------------------------------------------------

function Base() {
  return (
    <group>
      {/* moldura externa */}
      <mesh position={[0, -BOARD_THICK / 2 - 0.06, 0]} receiveShadow castShadow>
        <boxGeometry args={[BOARD_HALF * 2 + 0.7, BOARD_THICK, BOARD_HALF * 2 + 0.7]} />
        <meshStandardMaterial color={BOARD_THEME.baseSide} roughness={0.85} />
      </mesh>
      {/* tampo */}
      <mesh position={[0, -BOARD_THICK / 2 + 0.08, 0]} receiveShadow>
        <boxGeometry args={[BOARD_HALF * 2 + 0.3, BOARD_THICK - 0.18, BOARD_HALF * 2 + 0.3]} />
        <meshStandardMaterial color={BOARD_THEME.base} roughness={0.8} />
      </mesh>
      {/* piso interno */}
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[INNER, INNER]} />
        <meshStandardMaterial map={centerTexture()} roughness={0.9} />
      </mesh>
    </group>
  );
}

function TileMesh({ tile }: { tile: Tile }) {
  const setFocus = useGameStore((s) => s.setFocus);
  const focusTile = useGameStore((s) => s.focusTile);
  const { x, z, rotY, labelRotZ } = placeTile(tile.id);
  const isCorner = tile.id % 10 === 0;
  const focused = focusTile === tile.id;

  const size = isCorner ? TILE_D : TILE_W;
  const tex = isCorner ? cornerTexture(tile.id) : tileTexture(tile);

  return (
    <group
      position={[x, 0, z]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        setFocus(focused ? null : tile.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'default';
      }}
    >
      {/* laje da casa */}
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <boxGeometry args={[size - 0.04, 0.12, TILE_D - 0.04]} />
        <meshStandardMaterial color={focused ? '#fff3c4' : BOARD_THEME.tile} roughness={0.7} />
      </mesh>
      {/* face impressa */}
      <mesh position={[0, 0.125, 0]} rotation={[-Math.PI / 2, 0, labelRotZ]}>
        <planeGeometry args={[size - 0.06, TILE_D - 0.06]} />
        <meshStandardMaterial map={tex} roughness={0.65} />
      </mesh>
      {/* hipotecada: marcador escuro */}
      <MortgageMark tileId={tile.id} />
    </group>
  );
}

function MortgageMark({ tileId }: { tileId: number }) {
  const mortgaged = useGameStore((s) => s.state?.mortgages[tileId] ?? false);
  if (!mortgaged) return null;
  return (
    <mesh position={[0, 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[TILE_W - 0.1, TILE_D - 0.1]} />
      <meshBasicMaterial color="#1a1a2e" transparent opacity={0.45} />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// Construções e bandeiras de dono
// ---------------------------------------------------------------------------

/**
 * "Pop-in" elástico (easeOutBack): a construção cresce do zero com uma
 * leve overshoot quando monta — casas/hoteis/bandeiras ganham vida.
 */
function usePopIn(delay = 0) {
  const ref = useRef<THREE.Group>(null);
  const born = useRef<number | null>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    if (born.current === null) born.current = performance.now();
    const t = Math.min(Math.max((performance.now() - born.current - delay) / 420, 0), 1);
    if (t <= 0) {
      g.scale.setScalar(0.001);
      return;
    }
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const s = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    g.scale.setScalar(Math.max(s, 0.001));
  });
  return ref;
}

function House({ x, z }: { x: number; z: number }) {
  const ref = usePopIn();
  return (
    <group ref={ref} position={[x, 0.12, z]} scale={0.001}>
      <mesh position={[0, 0.09, 0]} castShadow>
        <boxGeometry args={[0.2, 0.18, 0.2]} />
        <meshStandardMaterial color={GROUP_COLORS.verde} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.23, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.16, 0.12, 4]} />
        <meshStandardMaterial color="#1d6e3f" roughness={0.6} />
      </mesh>
    </group>
  );
}

function Hotel() {
  const ref = usePopIn();
  return (
    <group ref={ref} position={[0, 0.12, 0]} scale={0.001}>
      <mesh position={[0, 0.13, 0]} castShadow>
        <boxGeometry args={[0.46, 0.26, 0.24]} />
        <meshStandardMaterial color={GROUP_COLORS.vermelho} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.3, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.3, 0.14, 4]} />
        <meshStandardMaterial color="#a3262a" roughness={0.55} />
      </mesh>
    </group>
  );
}

function OwnerFlag({ color }: { color: string }) {
  const ref = usePopIn(140);
  return (
    <group ref={ref} position={[TILE_W / 2 - 0.14, 0.12, -TILE_D / 2 + 0.14]} scale={0.001}>
      <mesh position={[0, 0.18, 0]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 0.36, 6]} />
        <meshStandardMaterial color="#8a5a33" />
      </mesh>
      <mesh position={[0.09, 0.3, 0]} castShadow>
        <boxGeometry args={[0.17, 0.11, 0.02]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Prédios/bandeiras com animação de crescimento (scale lerp). */
function Buildings() {
  const state = useGameStore((s) => s.state);
  const group = useRef<THREE.Group>(null);

  if (!state) return null;

  const owned = Object.entries(state.ownership)
    .filter(([, owner]) => owner !== null)
    .map(([id, owner]) => ({ id: Number(id), owner: owner! }));

  return (
    <group ref={group}>
      {owned.map(({ id, owner }) => {
        const tile = BOARD[id]!;
        if (tile.type !== 'street' && tile.type !== 'company') return null;
        const { x, z, rotY } = placeTile(id);
        const level = state.buildings[id] ?? 0;
        const player = state.players[owner];
        const isHotel = level === 5;
        const houses = level > 0 && level < 5 ? level : 0;

        return (
          <group key={id} position={[x, 0, z]} rotation={[0, rotY, 0]}>
            {player && <OwnerFlag color={player.color} />}
            {isHotel && <Hotel />}
            {houses > 0 &&
              Array.from({ length: houses }, (_, i) => (
                <House key={i} x={-0.3 + i * 0.2} z={TILE_D / 2 - 0.22} />
              ))}
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Tabuleiro completo
// ---------------------------------------------------------------------------

export function Board() {
  const tiles = useMemo(() => BOARD.map((t) => <TileMesh key={t.id} tile={t} />), []);
  return (
    <group position={CENTER}>
      <Base />
      {tiles}
      <Buildings />
      <City />
    </group>
  );
}