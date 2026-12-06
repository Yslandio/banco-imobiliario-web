import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/gameStore';
import { placeTile } from './layout';

// ---------------------------------------------------------------------------
// Celebrações com partículas (Fase 4):
//   • coins    → explosão dourada sobre o peão que recebeu salário;
//   • confetti → chuva festiva sobre o centro do tabuleiro no fim de jogo.
// Partículas são meshes imperativos num pool curto (sem re-render por frame).
// ---------------------------------------------------------------------------

const COIN_PALETTE = ['#ffd166', '#f4a261', '#ffe08a', '#e9b949'];
const CONFETTI_PALETTE = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#ffd166', '#ef476f', '#06d6a0', '#b39ddb'];
const LIFETIME = 2.0;

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  born: number;
}

export function Celebrations() {
  const celebration = useGameStore((s) => s.celebration);
  const group = useRef<THREE.Group>(null);
  const parts = useRef<Particle[]>([]);
  const lastSeq = useRef(0);

  // geometrias compartilhadas (coins = cilindros finos, confete = lascas)
  const coinGeo = useMemo(() => new THREE.CylinderGeometry(0.055, 0.055, 0.015, 12), []);
  const chipGeo = useMemo(() => new THREE.BoxGeometry(0.07, 0.07, 0.02), []);

  useEffect(() => {
    const g = group.current;
    if (!celebration || celebration.seq === lastSeq.current || !g) return;
    lastSeq.current = celebration.seq;

    const isConfetti = celebration.kind === 'confetti';
    const count = isConfetti ? 90 : 36;
    const palette = isConfetti ? CONFETTI_PALETTE : COIN_PALETTE;

    // origem: moedas saem do peão; confete chove sobre o centro
    const origin = new THREE.Vector3(0, 1.4, 0);
    if (!isConfetti) {
      const st = useGameStore.getState().state;
      const p = st?.players[celebration.playerId];
      if (p) {
        const { x, z } = placeTile(p.position);
        origin.set(x, 0.8, z);
      }
    }

    const now = performance.now();
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length]!,
        roughness: 0.35,
        metalness: isConfetti ? 0 : 0.45,
        transparent: true,
      });
      const mesh = new THREE.Mesh(isConfetti ? chipGeo : coinGeo, mat);
      mesh.position
        .copy(origin)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * (isConfetti ? 4.5 : 0.5),
            Math.random() * (isConfetti ? 2.0 : 0.3),
            (Math.random() - 0.5) * (isConfetti ? 4.5 : 0.5),
          ),
        );
      if (isConfetti) mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * (isConfetti ? 1.2 : 2.0),
        isConfetti ? -0.4 - Math.random() * 0.8 : 2.4 + Math.random() * 2.2,
        (Math.random() - 0.5) * (isConfetti ? 1.2 : 2.0),
      );
      const spin = new THREE.Vector3(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
      );
      g.add(mesh);
      parts.current.push({ mesh, vel, spin, born: now });
    }
  }, [celebration, chipGeo, coinGeo]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g || parts.current.length === 0) return;
    const now = performance.now();
    const step = Math.min(dt, 0.05);
    parts.current = parts.current.filter((p) => {
      const age = (now - p.born) / 1000;
      if (age > LIFETIME || p.mesh.position.y < -0.4) {
        g.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        return false;
      }
      p.vel.y -= 6.5 * step; // gravidade
      p.mesh.position.addScaledVector(p.vel, step);
      p.mesh.rotation.x += p.spin.x * step;
      p.mesh.rotation.y += p.spin.y * step;
      p.mesh.rotation.z += p.spin.z * step;
      const mat = p.mesh.material as THREE.MeshStandardMaterial;
      mat.opacity = age > LIFETIME - 0.5 ? Math.max(0, 1 - (age - (LIFETIME - 0.5)) / 0.5) : 1;
      return true;
    });
  });

  // limpeza ao desmontar
  useEffect(() => {
    return () => {
      coinGeo.dispose();
      chipGeo.dispose();
      for (const p of parts.current) (p.mesh.material as THREE.Material).dispose();
      parts.current = [];
    };
  }, [coinGeo, chipGeo]);

  return <group ref={group} />;
}