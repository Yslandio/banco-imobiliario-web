import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/gameStore';
import { dieFaceTexture } from './textures';

// ---------------------------------------------------------------------------
// Dois dados 3D com tumble e "settle" mostrando o valor sorteado.
// Face order do BoxGeometry: [+x, -x, +y, -y, +z, -z] => valores [2,5,1,6,3,4]
// (face oposta soma 7).
// ---------------------------------------------------------------------------

const ROLL_DURATION = 1.15;

/** Quaternion que coloca a face `v` para cima (+y). */
function upQuaternion(v: number): THREE.Quaternion {
  const e = new THREE.Euler();
  switch (v) {
    case 1:
      return new THREE.Quaternion(); // +y já é 1
    case 6:
      return new THREE.Quaternion().setFromEuler(e.set(Math.PI, 0, 0));
    case 2:
      return new THREE.Quaternion().setFromEuler(e.set(0, 0, Math.PI / 2)); // +x -> +y
    case 5:
      return new THREE.Quaternion().setFromEuler(e.set(0, 0, -Math.PI / 2)); // -x -> +y
    case 3:
      return new THREE.Quaternion().setFromEuler(e.set(-Math.PI / 2, 0, 0)); // +z -> +y
    default:
      return new THREE.Quaternion().setFromEuler(e.set(Math.PI / 2, 0, 0)); // -z -> +y (4)
  }
}

function Die({ offsetX, value }: { offsetX: number; value: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const rollId = useGameStore((s) => s.dice.rollId);

  const materials = useMemo(() => {
    // ordem [+x,-x,+y,-y,+z,-z]
    return [2, 5, 1, 6, 3, 4].map(
      (v) =>
        new THREE.MeshStandardMaterial({
          map: dieFaceTexture(v),
          roughness: 0.35,
        }),
    );
  }, []);

  const anim = useRef({
    active: false,
    start: 0,
    from: new THREE.Quaternion(),
    to: new THREE.Quaternion(),
    jitterX: 0,
    jitterZ: 0,
    spinAxis: new THREE.Vector3(0, 1, 0),
    spinAmount: 0,
  });

  useEffect(() => {
    if (rollId === 0) return; // sem rolagem ainda
    const a = anim.current;
    a.active = true;
    a.start = performance.now() / 1000;
    a.from.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    a.to.copy(upQuaternion(value));
    a.jitterX = (Math.random() - 0.5) * 1.6;
    a.jitterZ = (Math.random() - 0.5) * 1.6;
    a.spinAxis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    a.spinAmount = Math.PI * (4 + Math.random() * 4);
  }, [rollId, value]);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const a = anim.current;
    const restY = 0.31;

    if (!a.active) {
      m.position.set(offsetX, restY, 0);
      m.quaternion.copy(upQuaternion(value));
      return;
    }

    const t = Math.min(1, (performance.now() / 1000 - a.start) / ROLL_DURATION);
    // queda: começa alto, quica duas vezes e assenta
    const fall = 1 - Math.min(1, t * 2.2);
    const bounce = Math.abs(Math.sin(t * Math.PI * 2.5)) * (1 - t) * 0.55;
    m.position.set(
      offsetX + a.jitterX * (1 - t),
      restY + fall * 2.4 + bounce,
      a.jitterZ * (1 - t),
    );

    // rotação: slerp até a face alvo + giro extra que decai
    const q = new THREE.Quaternion().slerpQuaternions(a.from, a.to, t * t * (3 - 2 * t));
    const spin = new THREE.Quaternion().setFromAxisAngle(a.spinAxis, a.spinAmount * (1 - t));
    m.quaternion.copy(spin.multiply(q));
  });

  return (
    <mesh ref={mesh} position={[offsetX, 0.31, 0]} castShadow material={materials}>
      <boxGeometry args={[0.62, 0.62, 0.62]} />
    </mesh>
  );
}

export function Dice() {
  const values = useGameStore((s) => s.dice.values);
  const rolling = useGameStore((s) => s.dice.rolling);
  const endRollAnimation = useGameStore((s) => s.endRollAnimation);

  // termina a animação e avisa o store
  const startedAt = useRef(0);
  useFrame(() => {
    if (rolling && startedAt.current === 0) startedAt.current = performance.now();
    if (rolling && performance.now() - startedAt.current > ROLL_DURATION * 1000 + 80) {
      startedAt.current = 0;
      endRollAnimation();
    }
  });

  return (
    <group position={[0, 0, 0.4]}>
      <Die offsetX={-0.45} value={values[0]} />
      <Die offsetX={0.45} value={values[1]} />
    </group>
  );
}