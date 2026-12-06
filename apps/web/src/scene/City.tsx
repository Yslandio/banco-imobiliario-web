import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Centro temático: miniaturas low-poly de marcos brasileiros nas quatro
// quinas internas (Cristo, Pão de Açúcar, Copacabana e Av. Paulista).
// Mantidas baixas para não atrapalhar a leitura do tabuleiro nem os dados.
// ---------------------------------------------------------------------------

function Hill({ color, scale = 1 }: { color: string; scale?: number }) {
  return (
    <mesh castShadow receiveShadow scale={scale}>
      <coneGeometry args={[0.75, 0.85, 7]} />
      <meshStandardMaterial color={color} roughness={0.9} flatShading />
    </mesh>
  );
}

/** Cristo Redentor (estilizado) sobre o Corcovado. */
function Cristo() {
  return (
    <group position={[-3.55, 0, -3.55]}>
      <mesh position={[0, 0.32, 0]} castShadow>
        <coneGeometry args={[0.8, 0.64, 6]} />
        <meshStandardMaterial color="#3f7a4f" roughness={0.95} flatShading />
      </mesh>
      {/* pedestal + estátua */}
      <group position={[0, 0.64, 0]}>
        <mesh position={[0, 0.05, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.12, 0.1, 6]} />
          <meshStandardMaterial color="#c9c2b2" />
        </mesh>
        <mesh position={[0, 0.26, 0]} castShadow>
          <capsuleGeometry args={[0.055, 0.28, 3, 8]} />
          <meshStandardMaterial color="#f2efe6" roughness={0.5} />
        </mesh>
        {/* braços */}
        <mesh position={[0, 0.38, 0]} castShadow>
          <boxGeometry args={[0.34, 0.045, 0.05]} />
          <meshStandardMaterial color="#f2efe6" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

/** Pão de Açúcar com bondinho. */
function PaoDeAcucar() {
  return (
    <group position={[3.55, 0, -3.55]}>
      <mesh position={[0, 0.42, 0]} castShadow scale={[1, 1.25, 1]}>
        <sphereGeometry args={[0.5, 7, 6]} />
        <meshStandardMaterial color="#8a6a4b" roughness={0.95} flatShading />
      </mesh>
      <mesh position={[-0.55, 0.22, 0.35]} castShadow scale={[0.7, 0.9, 0.7]}>
        <sphereGeometry args={[0.42, 6, 5]} />
        <meshStandardMaterial color="#9a7a58" roughness={0.95} flatShading />
      </mesh>
      {/* cabo do bondinho */}
      <mesh position={[-0.3, 0.45, 0.2]} rotation={[0, 0.5, -0.55]}>
        <cylinderGeometry args={[0.006, 0.006, 1.15, 4]} />
        <meshStandardMaterial color="#4a4a4a" />
      </mesh>
      <mesh position={[-0.62, 0.28, 0.42]} castShadow>
        <boxGeometry args={[0.09, 0.07, 0.07]} />
        <meshStandardMaterial color="#e0393e" />
      </mesh>
    </group>
  );
}

/** Praia de Copacabana: mar + areia + coqueiros. */
function Copacabana() {
  const palm = (x: number, z: number, r = 0) => (
    <group key={`${x}-${z}`} position={[x, 0, z]} rotation={[0, r, 0]}>
      <mesh position={[0, 0.18, 0]} rotation={[0, 0, 0.12]} castShadow>
        <cylinderGeometry args={[0.02, 0.035, 0.36, 5]} />
        <meshStandardMaterial color="#8a5a33" />
      </mesh>
      <mesh position={[0.03, 0.38, 0]} castShadow>
        <icosahedronGeometry args={[0.12, 0]} />
        <meshStandardMaterial color="#2e9e5b" flatShading />
      </mesh>
    </group>
  );
  return (
    <group position={[-3.4, 0, 3.5]}>
      {/* mar */}
      <mesh position={[0, 0.03, 0.55]} rotation={[-Math.PI / 2, 0, 0.3]}>
        <circleGeometry args={[1.05, 24, 0, Math.PI]} />
        <meshStandardMaterial color="#7fd1e8" roughness={0.35} />
      </mesh>
      {/* faixa de areia com o famoso padrão ondulado (cinza) */}
      <mesh position={[0, 0.025, 0.1]} rotation={[-Math.PI / 2, 0, 0.3]}>
        <ringGeometry args={[0.78, 1.02, 24, 1, 0, Math.PI]} />
        <meshStandardMaterial color="#e8d9a8" roughness={0.95} />
      </mesh>
      {palm(-0.6, -0.25)}
      {palm(-0.15, -0.4, 1.2)}
      {palm(0.35, -0.2, 2.4)}
    </group>
  );
}

/** Av. Paulista:-fileira de prédios. */
function Paulista() {
  const boxes: [number, number, number, number][] = [
    // [x, altura, z, largura]
    [-0.5, 0.5, -0.1, 0.22],
    [-0.15, 0.72, 0.05, 0.2],
    [0.2, 0.42, -0.15, 0.24],
    [0.55, 0.6, 0.08, 0.2],
  ];
  return (
    <group position={[3.4, 0, 3.45]} rotation={[0, -0.5, 0]}>
      {/* avenida */}
      <mesh position={[0, 0.02, 0.35]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.6, 0.22]} />
        <meshStandardMaterial color="#6d6d6d" roughness={0.9} />
      </mesh>
      {boxes.map(([x, h, z, w], i) => (
        <mesh key={i} position={[x, h / 2, z]} castShadow>
          <boxGeometry args={[w, h, w]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#f0ede2' : '#dfe6ea'} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

export function City() {
  return (
    <group>
      <Cristo />
      <PaoDeAcucar />
      <Copacabana />
      <Paulista />
      {/* pequeno lago central decorativo? não — dados rolam no centro. */}
    </group>
  );
}