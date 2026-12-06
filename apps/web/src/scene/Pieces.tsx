import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Player } from '@bi/engine';
import { useGameStore } from '../store/gameStore';
import { pieceSlot } from './layout';
import { playerTagTexture } from './textures';

// ---------------------------------------------------------------------------
// Peões chibi: base + corpo + cabeça grande, com placar flutuante.
// Os pulos são sincronizados com a fila de eventos (lastMove): o peão salta
// casa a casa quando o evento player_moved sai da fila. Mudanças de posição
// sem evento de movimento (cadeia, cartões) são teleports instantâneos.
// ---------------------------------------------------------------------------

const HOP_DURATION = 0.45;
// Topo da laje da casa (slab 0.12 + face impressa 0.125): o peão assenta sobre
// a face impressa em vez de afundar no tabuleiro.
const PAWN_BASE_Y = 0.13;

interface HopAnim {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  start: number;
  active: boolean;
}

function Pawn({ player, index, tagRank }: { player: Player; index: number; tagRank: number }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const isCurrent = useGameStore((s) => s.state?.turn.playerId === player.id && !player.bankrupt);
  const inJail = useGameStore((s) => (s.state ? s.state.players[player.id]!.inJail : false));

  // Posição "apresentada": avança com a fila, não com o estado bruto.
  const [displayPos, setDisplayPos] = useState(player.position);
  const seenSeq = useRef(0);

  // Há eventos player_moved deste jogador ainda na fila?
  const pendingMove = useGameStore((s) =>
    s.queue.some((ev) => ev.type === 'player_moved' && ev.playerId === player.id),
  );
  const lastMove = useGameStore((s) => s.lastMove);
  const anim = useRef<HopAnim>({ fromX: 0, fromZ: 0, toX: 0, toZ: 0, start: 0, active: false });

  // Enquanto há movimento pendente, o peão fica na posição exibida (não na final).
  const slotPos = pendingMove ? displayPos : player.position;
  const [tx, tz] = pieceSlot(slotPos, index);

  useEffect(() => {
    // 1) Pulou porque um player_moved foi apresentado.
    if (lastMove && lastMove.playerId === player.id && lastMove.seq !== seenSeq.current) {
      seenSeq.current = lastMove.seq;
      setDisplayPos(lastMove.to);
      const g = group.current;
      const [hx, hz] = pieceSlot(lastMove.to, index);
      anim.current = {
        fromX: g ? g.position.x : hx,
        fromZ: g ? g.position.z : hz,
        toX: hx,
        toZ: hz,
        start: performance.now() / 1000,
        active: true,
      };
      return;
    }
    // 2) Mudança de posição sem movimento na fila (cadeia etc.) → teleport.
    if (!pendingMove && player.position !== displayPos) {
      setDisplayPos(player.position);
      const g = group.current;
      if (g) {
        const [px, pz] = pieceSlot(player.position, index);
        g.position.set(px, PAWN_BASE_Y, pz);
      }
    }
  }, [lastMove, pendingMove, player.position, player.id, index, displayPos]);

  useFrame((state) => {
    const g = group.current;
    if (!g) return;
    const now = state.clock.elapsedTime;
    const a = anim.current;

    if (a.active) {
      const t = Math.min(1, (performance.now() / 1000 - a.start) / HOP_DURATION);
      const e = t * t * (3 - 2 * t); // smoothstep
      g.position.x = a.fromX + (a.toX - a.fromX) * e;
      g.position.z = a.fromZ + (a.toZ - a.fromZ) * e;
      const dist = Math.hypot(a.toX - a.fromX, a.toZ - a.fromZ);
      g.position.y = PAWN_BASE_Y + Math.sin(Math.PI * t) * (0.35 + dist * 0.06);
      // squash & stretch: estica na subida, achata na aterrissagem
      const sy = 1 + 0.26 * Math.sin(t * Math.PI * 2);
      const sxz = 1 - 0.5 * (sy - 1);
      if (body.current) body.current.scale.set(sxz, sy, sxz);
      // encara a direção do movimento
      if (dist > 0.01) {
        g.rotation.y = Math.atan2(a.toX - a.fromX, a.toZ - a.fromZ);
      }
      if (t >= 1) a.active = false;
    } else {
      g.position.x = tx;
      g.position.z = tz;
      // peão da vez "respira" pulando baixinho
      g.position.y = PAWN_BASE_Y + (isCurrent ? Math.abs(Math.sin(now * 3.2)) * 0.07 : 0);
      // volta suavemente ao tamanho normal
      if (body.current) {
        body.current.scale.x += (1 - body.current.scale.x) * 0.2;
        body.current.scale.y += (1 - body.current.scale.y) * 0.2;
        body.current.scale.z += (1 - body.current.scale.z) * 0.2;
      }
    }

    if (ring.current) {
      const m = ring.current.material as THREE.MeshBasicMaterial;
      m.opacity = isCurrent ? 0.55 + Math.sin(now * 4) * 0.2 : 0;
    }
  });

  const tag = useMemo(
    () => playerTagTexture(player.name, player.cash, player.color, player.isBot),
    [player.name, player.cash, player.color, player.isBot],
  );
  const bodyColor = useMemo(() => new THREE.Color(player.color), [player.color]);

  if (player.bankrupt) return null;

  return (
    <group ref={group} position={[tx, PAWN_BASE_Y, tz]}>
      {/* aninho do jogador da vez */}
      <mesh ref={ring} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.2, 0.27, 24]} />
        <meshBasicMaterial color={player.color} transparent opacity={0} />
      </mesh>

      {/* corpo (escalado no squash & stretch — anel e placar ficam fora) */}
      <group ref={body}>
        {/* base */}
        <mesh position={[0, 0.045, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.19, 0.09, 16]} />
          <meshStandardMaterial color={bodyColor} roughness={0.45} />
        </mesh>
        {/* corpo */}
        <mesh position={[0, 0.22, 0]} castShadow>
          <capsuleGeometry args={[0.105, 0.16, 4, 12]} />
          <meshStandardMaterial color={bodyColor} roughness={0.45} />
        </mesh>
        {/* cabeça grande (chibi) */}
        <mesh position={[0, 0.44, 0]} castShadow>
          <sphereGeometry args={[0.14, 16, 16]} />
          <meshStandardMaterial color={bodyColor} roughness={0.4} />
        </mesh>
        {/* olhar: duas bolinhas escuras na frente (+z local) */}
        <mesh position={[-0.05, 0.46, 0.12]}>
          <sphereGeometry args={[0.02, 8, 8]} />
          <meshBasicMaterial color="#22223b" />
        </mesh>
        <mesh position={[0.05, 0.46, 0.12]}>
          <sphereGeometry args={[0.02, 8, 8]} />
          <meshBasicMaterial color="#22223b" />
        </mesh>
        {/* algemas na cadeia */}
        {inJail && (
          <mesh position={[0, 0.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.15, 0.02, 8, 20]} />
            <meshStandardMaterial color="#9aa5b1" metalness={0.6} roughness={0.35} />
          </mesh>
        )}
      </group>

      {/* placar flutuante — empilhado quando há vários peões na mesma casa */}
      <sprite position={[0, 0.9 + tagRank * 0.33, 0]} scale={[0.84, 0.26, 1]}>
        <spriteMaterial map={tag} transparent depthWrite={false} />
      </sprite>
    </group>
  );
}

export function Pieces() {
  const players = useGameStore((s) => s.state?.players);
  if (!players) return null;

  // escalona as placas de quem partage a mesma casa (rank 0, 1, 2, ...)
  const seen = new Map<number, number>();
  const tagRank = players.map((p) => {
    const r = seen.get(p.position) ?? 0;
    seen.set(p.position, r + 1);
    return r;
  });

  return (
    <group>
      {players.map((p, i) => (
        <Pawn key={p.id} player={p} index={i} tagRank={tagRank[i]!} />
      ))}
    </group>
  );
}