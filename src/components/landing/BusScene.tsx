import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { BusLayout } from '../../domain/types';
import { BusModel } from './BusModel';
import { createBusDims, type BusDims } from './busDims';
import { DEFAULT_FOV, getCameraPose, type CameraPose } from './cameraPath';
import { PALETTE } from './palette';
import type { Subscribe } from './useScrollProgress';

const GlbBus = lazy(() => import('./GlbBus'));
const GLB_URL = import.meta.env.VITE_BUS_GLB_URL;

const C_SKY = new THREE.Color(PALETTE.brand800);
const C_NIGHT = new THREE.Color(PALETTE.brand900);

export interface BusSceneProps {
  layout: BusLayout;
  progressRef: RefObject<number>;
  subscribe: Subscribe;
  compact: boolean;
  reducedMotion: boolean;
  onContextLost: () => void;
}

/** Estrada simples: asfalto, bordas e faixa central tracejada. Tudo fosco e sem sombras. */
function Road() {
  const dashes = useRef<THREE.InstancedMesh>(null);
  const count = 36;
  useLayoutEffect(() => {
    const mesh = dashes.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, m.makeTranslation(0, 0.03, -105 + i * 6));
    mesh.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[400, 400]} />
        <meshLambertMaterial color="#0c1a25" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[11, 320]} />
        <meshLambertMaterial color="#1b2a35" />
      </mesh>
      {[-5, 5].map((x) => (
        <mesh key={x} position={[x, 0.025, 0]}>
          <boxGeometry args={[0.16, 0.01, 320]} />
          <meshBasicMaterial color="#cfd8de" />
        </mesh>
      ))}
      <instancedMesh ref={dashes} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[0.18, 0.01, 2.4]} />
        <meshBasicMaterial color={PALETTE.accent400} />
      </instancedMesh>
    </>
  );
}

interface StageProps {
  layout: BusLayout;
  dims: BusDims;
  progressRef: RefObject<number>;
  subscribe: Subscribe;
  compact: boolean;
  reducedMotion: boolean;
}

/** Câmera dirigida pelo progresso do scroll (com amortecimento), luzes, fundo e névoa. */
function Stage({ layout, dims, progressRef, subscribe, compact, reducedMotion }: StageProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);

  const bus = useRef<THREE.Group>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const moon = useRef<THREE.DirectionalLight>(null);
  const cabinLight = useRef<THREE.PointLight>(null);
  const poseRef = useRef<CameraPose>(getCameraPose(0, dims, { compact }));
  const smoothed = useRef(reducedMotion ? 0 : progressRef.current);

  const background = useMemo(() => new THREE.Color(PALETTE.brand800), []);
  const fog = useMemo(() => new THREE.Fog(PALETTE.brand800, 16, 90), []);

  // frameloop="demand": cada mudança de scroll pede um novo frame.
  useEffect(() => subscribe(() => invalidate()), [subscribe, invalidate]);

  useFrame((state, delta) => {
    const target = reducedMotion ? 0 : progressRef.current;
    smoothed.current += (target - smoothed.current) * (1 - Math.exp(-Math.min(delta, 0.05) * 9));
    if (Math.abs(target - smoothed.current) < 0.0004) smoothed.current = target;
    else state.invalidate(); // ainda assentando: continua até convergir e então para

    const pose = getCameraPose(smoothed.current, dims, {
      aspect: state.size.width / Math.max(1, state.size.height),
      fov: camera.fov,
      compact,
    });
    poseRef.current = pose;

    camera.position.set(...pose.position);
    camera.lookAt(...pose.lookAt);
    if (bus.current) bus.current.rotation.y = pose.busYaw;

    background.copy(C_SKY).lerp(C_NIGHT, pose.darkness);
    fog.color.copy(background);
    if (ambient.current) ambient.current.intensity = (compact ? 0.85 : 0.65) + pose.cabin * (compact ? 0.35 : 0.15);
    if (moon.current) moon.current.intensity = 2.1 * (1 - 0.5 * pose.darkness);
    if (cabinLight.current) {
      cabinLight.current.intensity = pose.cabin * 12;
      cabinLight.current.position.set(pose.position[0], pose.position[1] + 0.3, pose.position[2]);
    }
  });

  return (
    <>
      <primitive object={background} attach="background" />
      <primitive object={fog} attach="fog" />
      <ambientLight ref={ambient} intensity={0.65} />
      <directionalLight ref={moon} position={[10, 12, -10]} intensity={2.1} color="#dbe9f4" />
      <directionalLight position={[-6, 4, 14]} intensity={0.45} color="#7fa8c4" />
      {!compact && <pointLight ref={cabinLight} color="#ffd9a0" distance={10} decay={1.5} intensity={0} />}
      <Road />
      <group ref={bus}>
        {GLB_URL ? (
          <Suspense fallback={null}>
            <GlbBus url={GLB_URL} />
          </Suspense>
        ) : (
          <BusModel layout={layout} dims={dims} poseRef={poseRef} />
        )}
      </group>
    </>
  );
}

export default function BusScene({ layout, progressRef, subscribe, compact, reducedMotion, onContextLost }: BusSceneProps) {
  const dims = useMemo(() => createBusDims(layout.rows), [layout.rows]);
  const start = useMemo(() => getCameraPose(0, dims, { compact }), [dims, compact]);

  return (
    <Canvas
      flat
      frameloop="demand"
      dpr={compact ? [1, 1.5] : [1, 2]}
      gl={{ antialias: !compact, alpha: false, powerPreference: 'high-performance' }}
      camera={{ fov: DEFAULT_FOV, near: 0.08, far: 220, position: [...start.position] }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          onContextLost();
        });
      }}
    >
      <Stage layout={layout} dims={dims} progressRef={progressRef} subscribe={subscribe} compact={compact} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
