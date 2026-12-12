import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Player } from '@bi/engine';
import { useGameStore } from '../store/gameStore';
import { pieceSlot } from './layout';
import { playerTagTexture } from './textures';

// ---------------------------------------------------------------------------
// Peões chibi: base + corpo + cabeça grande, com placar flutuante.
// Os pulos são sincronizados com a fila de eventos (lastMove): um
// player_moved vira uma CADEIA de pulos casa a casa pelo caminho do loop
// (dado/cartão andam para a frente); teleports (cadeia, voltar ao início)
// ficam como salto único. Mudanças de posição sem evento (fora da fila)
// são teleports instantâneos.
// ---------------------------------------------------------------------------

const HOP_DURATION = 0.45;
/** Caminhos com até N casas são animadas como caminhada casa a casa. */
const MAX_WALK = 12;
// Topo da laje da casa (slab 0.12 + face impressa 0.125): o peão assenta sobre
// a face impressa em vez de afundar no tabuleiro.
const PAWN_BASE_Y = 0.13;

interface HopAnim {
  /** Alvos restantes da caminhada (shift() a cada pouso); vazio = fim. */
  pts: [number, number][];
  fromX: number;
  fromZ: number;
  start: number;
  /** Duração de UM pulo (encurta quando a caminhada tem muitas casas). */
  dur: number;
  active: boolean;
}

/**
 * Casas percorridas num movimento para a frente no loop (tabuleiro linear de
 * 40). Passos além de MAX_WALK (ou zero) indicam teleport (cadeia, cartas
 * especiais): a animação fica como salto único para o destino.
 */
function walkPath(from: number, to: number): number[] {
  const steps = (to - from + 40) % 40;
  if (steps === 0 || steps > MAX_WALK) return [to];
  const path: number[] = [];
  for (let i = 1; i <= steps; i++) path.push((from + i) % 40);
  return path;
}

function Pawn({ player, index, tagRank }: { player: Player; index: number; tagRank: number }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const isCurrent = useGameStore((s) => s.state?.turn.playerId === player.id && !player.bankrupt);
  const inJail = useGameStore((s) => (s.state ? s.state.players[player.id]!.inJail : false));

  // Posição "apresentada": avança com a fila, não com o estado bruto.
  const [displayPos, setDisplayPos] = useState(player.position);
  // Caminhada em andamento: enquanto true, o peão fica ANCORADO em
  // displayPos — sem isso, o render com o novo player.position (final) já
  // aplicaria a posição no group e o peão "pulava" ao destino antes da
  // animação começar (depois voltava ao início para caminhar de verdade).
  const [hopping, setHopping] = useState(false);
  const seenSeq = useRef(0);

  // Há eventos player_moved deste jogador ainda na fila?
  const pendingMove = useGameStore((s) =>
    s.queue.some((ev) => ev.type === 'player_moved' && ev.playerId === player.id),
  );
  const lastMove = useGameStore((s) => s.lastMove);
  const anim = useRef<HopAnim>({ pts: [], fromX: 0, fromZ: 0, start: 0, dur: HOP_DURATION, active: false });
  /** Destino do movimento atual (para soltar a âncora ao terminar). */
  const finalTo = useRef(0);

  // Enquanto há movimento pendente (ou pulo em andamento), o peão fica na
  // posição exibida (não na final do estado bruto). O check de seq é feito
  // EM TEMPO DE RENDER (não só no efeito): no render em que o evento sai da
  // fila, seenSeq ainda não foi atualizado — sem isso, a prop position já
  // aplicaria o destino e o peão "pularia" antes da animação começar.
  const movePending =
    lastMove !== null && lastMove.playerId === player.id && lastMove.seq !== seenSeq.current;
  const slotPos = pendingMove || hopping || movePending ? displayPos : player.position;
  const [tx, tz] = pieceSlot(slotPos, index);

  useEffect(() => {
    // 0) Reset da partida: solta qualquer âncora de caminhada remanescente.
    if (!lastMove) {
      setHopping(false);
      return;
    }
    // 1) Pulou porque um player_moved foi apresentado.
    if (lastMove && lastMove.playerId === player.id && lastMove.seq !== seenSeq.current) {
      seenSeq.current = lastMove.seq;
      // Ancora em displayPos (posição atual) durante a caminhada — o destino
      // só é "assumido" quando a animação termina (no useFrame).
      setHopping(true);
      finalTo.current = lastMove.to;
      const g = group.current;
      // Caminho casa a casa (ou salto único, se for teleport).
      const pts = walkPath(lastMove.from, lastMove.to).map((tid) => pieceSlot(tid, index));
      const [hx, hz] = pieceSlot(lastMove.to, index);
      const n = pts.length;
      // Muitas casas: pulos um pouco mais rápidos para a viagem não arrastar.
      const dur = n <= 1 ? HOP_DURATION : Math.min(0.34, Math.max(0.14, 1.6 / n));
      anim.current = {
        pts,
        fromX: g ? g.position.x : hx,
        fromZ: g ? g.position.z : hz,
        start: performance.now() / 1000,
        dur,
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
      const t = Math.min(1, (performance.now() / 1000 - a.start) / a.dur);
      const e = t * t * (3 - 2 * t); // smoothstep
      const [hx, hz] = a.pts[0]!;
      g.position.x = a.fromX + (hx - a.fromX) * e;
      g.position.z = a.fromZ + (hz - a.fromZ) * e;
      const dist = Math.hypot(hx - a.fromX, hz - a.fromZ);
      g.position.y = PAWN_BASE_Y + Math.sin(Math.PI * t) * (0.3 + dist * 0.1);
      // squash & stretch: estica na subida, achata na aterrissagem
      const sy = 1 + 0.26 * Math.sin(t * Math.PI * 2);
      const sxz = 1 - 0.5 * (sy - 1);
      if (body.current) body.current.scale.set(sxz, sy, sxz);
      // encara a direção do movimento
      if (dist > 0.01) {
        g.rotation.y = Math.atan2(hx - a.fromX, hz - a.fromZ);
      }
      if (t >= 1) {
        // pouso: encadeia o próximo pulo da caminhada (ou termina)
        a.fromX = hx;
        a.fromZ = hz;
        a.pts.shift();
        a.start = performance.now() / 1000;
        if (a.pts.length === 0) {
          a.active = false;
          if (body.current) body.current.scale.set(1, 1, 1);
          // Fim da caminhada: assume a posição final e solta a âncora.
          setDisplayPos(finalTo.current);
          setHopping(false);
        }
      }
    } else {
      // Converge suavemente para a posição ancorada (se o alvo estiver uma
      // frame atrasado — p.ex. fim da caminhada antes do re-render — o desvio
      // é mínimo em vez de um "teleporte" de volta ao início).
      g.position.x += (tx - g.position.x) * 0.5;
      g.position.z += (tz - g.position.z) * 0.5;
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