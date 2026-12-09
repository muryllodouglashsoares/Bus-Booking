import { Suspense, lazy, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { BusLayout } from '../../domain/types';
import { BusModel } from './BusModel';
import { createBusDims, type BusDims } from './busDims';
import { createCityEnvironment } from './busEnv';
import { DEFAULT_FOV, clamp01, cruise, getCameraPose, type CameraPose } from './cameraPath';
import City, { type CityApi } from './City';
import { nextPaint, prepareScene } from './prepareScene';
import { SceneLoading } from './SceneLoading';
import { createSky } from './Sky';
import type { Subscribe } from './useScrollProgress';

const GlbBus = lazy(() => import('./GlbBus'));
const GLB_URL = import.meta.env.VITE_BUS_GLB_URL;

/** Deslocamento total da rua (m) durante a jornada: dá a sensação de que o ônibus parte e viaja pela cidade. */
const TRAVEL = 70;
/** O ônibus fica parado até o embarque terminar; depois acelera, cruza e desacelera ao fim. */
const travelAt = (p: number): number => TRAVEL * cruise(clamp01((p - 0.3) / 0.67), 0.25);

/** Trecho do progresso (cabine acesa até o giro final) em que o movimento ocioso dos passageiros pede frames. */
const IDLE_RANGE = [0.3, 0.97] as const;

export interface BusSceneProps {
  layout: BusLayout;
  progressRef: RefObject<number>;
  subscribe: Subscribe;
  compact: boolean;
  reducedMotion: boolean;
  onContextLost: () => void;
}

interface StageProps {
  layout: BusLayout;
  dims: BusDims;
  progressRef: RefObject<number>;
  subscribe: Subscribe;
  compact: boolean;
  reducedMotion: boolean;
  onReady: () => void;
}

/** Avisa quando o conteúdo irmão (inclusive o que suspende, como o GLB) já está na cena. */
function Mounted({ onMount }: { onMount: () => void }) {
  useEffect(onMount, [onMount]);
  return null;
}

/** Câmera dirigida pelo progresso do scroll (com amortecimento), luzes, céu, névoa e cidade. */
function Stage({ layout, dims, progressRef, subscribe, compact, reducedMotion, onReady }: StageProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const frameloop = useThree((s) => s.frameloop);

  // Montagem em etapas (céu e luzes → cidade → ônibus), com um frame de folga entre elas.
  const [step, setStep] = useState(0);
  const [busMounted, setBusMounted] = useState(false);
  const onBusMount = useMemo(() => () => setBusMounted(true), []);

  const bus = useRef<THREE.Group>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const moon = useRef<THREE.DirectionalLight>(null);
  const warm = useRef<THREE.DirectionalLight>(null);
  const cabinLight = useRef<THREE.PointLight>(null);
  const cityApi = useRef<CityApi | null>(null);
  const poseRef = useRef<CameraPose>(getCameraPose(0, dims, { compact }));
  const smoothed = useRef(reducedMotion ? 0 : progressRef.current);

  const sky = useMemo(createSky, []);
  const fog = useMemo(() => new THREE.Fog('#8a5a82', 30, 125), []);
  const background = useMemo(() => new THREE.Color('#0a1630'), []);
  useEffect(() => () => sky.dispose(), [sky]);

  // frameloop="demand": cada mudança de scroll pede um novo frame.
  useEffect(() => subscribe(() => invalidate()), [subscribe, invalidate]);

  // Movimento ocioso dos passageiros: com frameloop="demand" ninguém pede frames quando o scroll para, então um pulso
  // de ~30 fps (24 no mobile) mantém a cabine viva, mas só enquanto ela está à vista e a aba visível. Nada roda
  // fora do trecho do interior (hero, fim da jornada, canvas descartado) nem com movimento reduzido.
  useEffect(() => {
    if (reducedMotion || GLB_URL) return;
    const id = window.setInterval(() => {
      const p = smoothed.current;
      if (p > IDLE_RANGE[0] && p < IDLE_RANGE[1] && !document.hidden) invalidate();
    }, compact ? 1000 / 24 : 1000 / 30);
    return () => window.clearInterval(id);
  }, [reducedMotion, compact, invalidate]);

  // reflexos procedurais para pintura, cromados e vidros
  useEffect(() => {
    const env = createCityEnvironment(gl);
    scene.environment = env.texture;
    invalidate();
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene, invalidate]);

  useEffect(() => {
    if (step >= 2) return;
    let cancelled = false;
    void nextPaint().then(() => {
      if (!cancelled) setStep(step + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [step]);

  useEffect(() => {
    if (!busMounted) return;
    let cancelled = false;
    void nextPaint()
      .then(() => prepareScene(gl, scene, camera, () => cancelled))
      .catch((error: unknown) => console.warn('Preparo da cena falhou; renderizando direto.', error))
      .then(() => {
        if (!cancelled) onReady();
      });
    return () => {
      cancelled = true;
    };
  }, [busMounted, gl, scene, camera, onReady]);

  // o primeiro frame só pode ser pedido depois que o loop sai de "never"
  useEffect(() => {
    if (frameloop === 'demand') invalidate();
  }, [frameloop, invalidate]);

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

    sky.update(camera, pose.darkness);
    fog.color.copy(sky.fog);
    cityApi.current?.update(reducedMotion ? 0 : travelAt(smoothed.current), pose.darkness);

    scene.environmentIntensity = 1 - 0.45 * pose.darkness;
    if (ambient.current) ambient.current.intensity = (compact ? 0.62 : 0.42) + pose.cabin * (compact ? 0.35 : 0.15);
    if (moon.current) moon.current.intensity = 1.5 * (1 - 0.5 * pose.darkness);
    if (warm.current) warm.current.intensity = 0.55 * (1 - 0.4 * pose.darkness);
    if (cabinLight.current) {
      cabinLight.current.intensity = pose.cabin * 12;
      cabinLight.current.position.set(pose.position[0], pose.position[1] + 0.3, pose.position[2]);
    }
  });

  return (
    <>
      <primitive object={background} attach="background" />
      <primitive object={fog} attach="fog" />
      <primitive object={sky.mesh} />
      <ambientLight ref={ambient} intensity={0.6} />
      <directionalLight ref={moon} position={[10, 12, -10]} intensity={2.2} color="#c9d4ff" />
      <directionalLight ref={warm} position={[-8, 3, 14]} intensity={0.9} color="#ff9d5c" />
      {!compact && <pointLight ref={cabinLight} color="#ffd9a0" distance={10} decay={1.5} intensity={0} />}
      {step >= 1 && <City compact={compact} apiRef={cityApi} />}
      {step >= 2 && (
        <group ref={bus}>
          <Suspense fallback={null}>
            {GLB_URL ? <GlbBus url={GLB_URL} /> : <BusModel layout={layout} dims={dims} poseRef={poseRef} reducedMotion={reducedMotion} />}
            <Mounted onMount={onBusMount} />
          </Suspense>
        </group>
      )}
    </>
  );
}

export default function BusScene({ layout, progressRef, subscribe, compact, reducedMotion, onContextLost }: BusSceneProps) {
  const dims = useMemo(() => createBusDims(layout.rows), [layout.rows]);
  const start = useMemo(() => getCameraPose(0, dims, { compact }), [dims, compact]);
  const [ready, setReady] = useState(false);
  const onReady = useMemo(() => () => setReady(true), []);

  return (
    <>
      {!ready && <SceneLoading loading />}
      <div className={`h-full w-full transition-opacity duration-700 motion-reduce:transition-none ${ready ? 'opacity-100' : 'opacity-0'}`}>
        <Canvas
          flat
          frameloop={ready ? 'demand' : 'never'}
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
          <Stage layout={layout} dims={dims} progressRef={progressRef} subscribe={subscribe} compact={compact} reducedMotion={reducedMotion} onReady={onReady} />
        </Canvas>
      </div>
    </>
  );
}
