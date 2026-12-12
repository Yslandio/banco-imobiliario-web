import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGameStore } from '../store/gameStore';
import { Board } from './Board';
import { Pieces } from './Pieces';
import { Dice } from './Dice';
import { Celebrations } from './Celebrations';

// ---------------------------------------------------------------------------
// Montagem da cena: luz suave, céu claro e câmera isométrica orbitável.
// O enquadramento é SEMPRE centralizado no meio do tabuleiro (0,0,0);
// o usuário pode orbitar/zoom livremente, mas nada desloca o alvo.
// ---------------------------------------------------------------------------

const BG = '#bfe3f0';

/**
 * Posição inicial da câmera: vista 3/4 clássica, simétrica sobre o centro.
 * Distanciação/enquadramento calculados para as 4 quinas (raio 8.63)
 * caberem dentro do FOV vertical de 42° com margem.
 */
const CAM_START: [number, number, number] = [11.3, 14, 11.3];

function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const state = useGameStore((s) => s.state);
  const rolling = useGameStore((s) => s.dice.rolling);
  const { camera } = useThree();

  useFrame(() => {
    // toque cinematográfico: zoom-in sutil enquanto os dados rolam
    const cam = camera as THREE.PerspectiveCamera;
    const desiredFov = rolling ? 37 : 42;
    if (Math.abs(cam.fov - desiredFov) > 0.01) {
      cam.fov += (desiredFov - cam.fov) * 0.08;
      cam.updateProjectionMatrix();
    }

    if (controls.current) {
      // fim de jogo: órbita lenta celebrando o vencedor
      controls.current.autoRotate = state?.phase === 'finished';
      controls.current.autoRotateSpeed = 1.2;
      controls.current.update();
    }
  });

  // enquadramento inicial uma única vez, sempre sobre o centro do tabuleiro
  useEffect(() => {
    // Celular (retrato): a largura é curta e o tabuleiro inteiro não cabe a
    // 21 unidades de distância — começa um pouco mais afastado.
    const aspect = (camera as THREE.PerspectiveCamera).aspect;
    const scale = aspect < 0.9 ? 1.45 : 1;
    camera.position.set(CAM_START[0] * scale, CAM_START[1] * scale, CAM_START[2] * scale);
    camera.lookAt(0, 0, 0);
    if (controls.current) {
      controls.current.target.set(0, 0, 0);
      controls.current.update();
    }
  }, [camera]);

  return (
    <OrbitControls
      ref={controls}
      enableDamping
      dampingFactor={0.08}
      minDistance={6}
      // Retrato em celular precisa de ~40+ para o tabuleiro inteiro caber na
      // largura; no PC o scroll já alcança tudo antes disso.
      maxDistance={44}
      minPolarAngle={0.15}
      maxPolarAngle={1.25}
      enablePan={false}
    />
  );
}

function Lights({ quality }: { quality: 'high' | 'low' }) {
  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#dff4ff', '#e8d9a8', 0.5]} />
      <directionalLight
        position={[9, 15, 7]}
        intensity={1.25}
        castShadow={quality === 'high'}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-bias={-0.0004}
      />
    </>
  );
}

export function BoardScene() {
  const quality = useGameStore((s) => s.quality);
  const setFocus = useGameStore((s) => s.setFocus);

  return (
    <Canvas
      shadows={quality === 'high'}
      dpr={quality === 'high' ? [1, 2] : 1}
      camera={{ position: CAM_START, fov: 42, near: 0.1, far: 200 }}
      onPointerMissed={() => setFocus(null)}
      gl={{ antialias: true }}
    >
      <color attach="background" args={[BG]} />
      {/* névoa só para longe: o zoom máximo (44) precisa manter o tabuleiro nítido */}
      <fog attach="fog" args={[BG, 48, 110]} />
      <Lights quality={quality} />
      <Board />
      <Pieces />
      <Dice />
      <Celebrations />
      <CameraRig />
      {quality === 'high' && (
        <EffectComposer>
          <Bloom intensity={0.5} luminanceThreshold={0.92} luminanceSmoothing={0.3} mipmapBlur />
          <Vignette offset={0.25} darkness={0.32} />
        </EffectComposer>
      )}
    </Canvas>
  );
}