import { Suspense, lazy, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { BusLayout } from '../../domain/types';
import { BusModel } from './BusModel';
import { createBusDims, type BusDims } from './busDims';
import { createCityEnvironment } from './busEnv';
import { DEFAULT_FOV, clamp01, cruise, getCameraPose, type CameraPose } from './cameraPath';
import City, { type CityApi } from './City';
import { detectQualityProfile, type QualityProfile } from './hardwareTier';
import type { LoadTracker } from './loadProgress';
import { nextPaint, prepareScene } from './prepareScene';
import { createSky } from './Sky';
import type { Subscribe } from './useScrollProgress';
import { watchContextLoss } from './webgl';

const GlbBus = lazy(() => import('./GlbBus'));
const GLB_URL = import.meta.env.VITE_BUS_GLB_URL;

const TRAVEL = 70;
const travelAt = (p: number): number => TRAVEL * cruise(clamp01((p - 0.3) / 0.67), 0.25);
const IDLE_RANGE = [0.3, 0.97] as const;

export interface BusSceneProps {
  layout: BusLayout;
  progressRef: RefObject<number>;
  subscribe: Subscribe;
  compact: boolean;
  reducedMotion: boolean;
  onContextLost: () => void;
  tracker: LoadTracker;
}

interface StageProps {
  layout: BusLayout;
  dims: BusDims;
  progressRef: RefObject<number>;
  subscribe: Subscribe;
  compact: boolean;
  reducedMotion: boolean;
  profile: QualityProfile;
  tracker: LoadTracker;
  prepared: boolean;
  onPrepared: () => void;
}

function Preparer({ tracker, onPrepared }: { tracker: LoadTracker; onPrepared: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    (async () => {
      await nextPaint();
      if (cancelled) return;
      try {
        await prepareScene(gl, scene, camera, isCancelled, (step, done, total) => tracker.set(step, done, total));
      } catch (error) {
        console.warn('Preparação da cena 3D falhou; o primeiro quadro vai compilar o que faltar.', error);
      }
      if (!cancelled) onPrepared();
    })();
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera, tracker, onPrepared]);

  return null;
}

/**
 * Vive dentro da árvore do canvas de propósito: o R3F desmonta essa árvore (removendo o ouvinte) antes de forçar a
 * perda do contexto. Assim, descartar a cena longe da jornada não é confundido com uma falha do WebGL.
 */
function ContextGuard({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => watchContextLoss(gl.domElement, onLost), [gl, onLost]);
  return null;
}

/** Câmera dirigida pelo scroll, iluminação cinematográfica em hora azul, névoa e cidade. */
function Stage({
  layout,
  dims,
  progressRef,
  subscribe,
  compact,
  reducedMotion,
  profile,
  tracker,
  prepared,
  onPrepared,
}: StageProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const frameloop = useThree((s) => s.frameloop);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  const bus = useRef<THREE.Group>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const moon = useRef<THREE.DirectionalLight>(null);
  const warm = useRef<THREE.DirectionalLight>(null);
  const cabinLight = useRef<THREE.PointLight>(null);
  const cityApi = useRef<CityApi | null>(null);
  const poseRef = useRef<CameraPose>(getCameraPose(0, dims, { compact }));
  const smoothed = useRef(reducedMotion ? 0 : progressRef.current);
  const firstFrame = useRef(false);

  const sky = useMemo(createSky, []);
  const fog = useMemo(() => new THREE.Fog('#383963', 32, 132), []);
  const background = useMemo(() => new THREE.Color('#08132e'), []);
  useEffect(() => () => sky.dispose(), [sky]);

  useEffect(() => subscribe(() => invalidate()), [subscribe, invalidate]);

  useEffect(() => {
    if (!prepared) return;
    tracker.set('frame');
  }, [prepared, tracker]);
  useEffect(() => {
    if (prepared && frameloop === 'demand') invalidate();
  }, [prepared, frameloop, invalidate]);

  // Pulso adaptativo para o movimento ocioso dos passageiros apenas enquanto a cabine está à vista
  useEffect(() => {
    if (reducedMotion || GLB_URL) return;
    const id = window.setInterval(() => {
      const p = smoothed.current;
      if (p > IDLE_RANGE[0] && p < IDLE_RANGE[1] && !document.hidden) invalidate();
    }, 1000 / profile.idleFps);
    return () => window.clearInterval(id);
  }, [reducedMotion, profile.idleFps, invalidate]);

  useEffect(() => {
    const env = createCityEnvironment(gl);
    scene.environment = env.texture;
    invalidate();
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene, invalidate]);

  useFrame((state, delta) => {
    if (!firstFrame.current) {
      firstFrame.current = true;
      requestAnimationFrame(() => tracker.set('ready'));
    }
    const target = reducedMotion ? 0 : progressRef.current;
    smoothed.current += (target - smoothed.current) * (1 - Math.exp(-Math.min(delta, 0.05) * 9));
    if (Math.abs(target - smoothed.current) < 0.0004) smoothed.current = target;
    else state.invalidate();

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

    scene.environmentIntensity = (profile.tier === 'low' ? 0.8 + 0.3 * pose.cabin : 1.0) * (1 - 0.42 * pose.darkness);
    // sem a luz de cabine (celular e perfil "low"), o preenchimento precisa compensar dentro do ônibus
    const cabinFill = compact ? 0.44 : profile.tier === 'low' ? 0.4 : 0.14;
    if (hemi.current) hemi.current.intensity = (compact ? 0.72 : 0.56) + pose.cabin * cabinFill;
    if (moon.current) moon.current.intensity = 1.65 * (1 - 0.48 * pose.darkness);
    if (warm.current) warm.current.intensity = 0.7 * (1 - 0.35 * pose.darkness);
    if (cabinLight.current) {
      cabinLight.current.intensity = pose.cabin * 7;
      // na altura dos olhos: mais alta, a luz estoura o forro do teto
      cabinLight.current.position.set(pose.position[0], pose.position[1] + 0.06, pose.position[2]);
    }
  });

  return (
    <>
      <primitive object={background} attach="background" />
      <primitive object={fog} attach="fog" />
      <primitive object={sky.mesh} />
      <hemisphereLight ref={hemi} args={['#9db4ec', '#202636', 0.6]} />
      <directionalLight
        ref={moon}
        position={[11, 14, -12]}
        intensity={1.65}
        color="#d4e0ff"
        castShadow={profile.shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={13}
        shadow-camera-bottom={-13}
        shadow-camera-near={1}
        shadow-camera-far={48}
      />
      <directionalLight ref={warm} position={[-9, 4, 14]} intensity={0.7} color="#ffa86c" />
      {profile.tier !== 'low' && !compact && <pointLight ref={cabinLight} color="#ffdfb3" distance={10} decay={1.5} intensity={0} />}
      <City compact={compact} apiRef={cityApi} />
      <group ref={bus}>
        {GLB_URL ? (
          <Suspense fallback={null}>
            <GlbBus url={GLB_URL} />
            {!prepared && <Preparer tracker={tracker} onPrepared={onPrepared} />}
          </Suspense>
        ) : (
          <>
            <BusModel layout={layout} dims={dims} poseRef={poseRef} reducedMotion={reducedMotion} />
            {!prepared && <Preparer tracker={tracker} onPrepared={onPrepared} />}
          </>
        )}
      </group>
    </>
  );
}

export default function BusScene({ layout, progressRef, subscribe, compact, reducedMotion, onContextLost, tracker }: BusSceneProps) {
  const dims = useMemo(() => createBusDims(layout.rows), [layout.rows]);
  const start = useMemo(() => getCameraPose(0, dims, { compact }), [dims, compact]);
  const profile = useMemo(() => detectQualityProfile(compact, reducedMotion), [compact, reducedMotion]);
  const [prepared, setPrepared] = useState(false);
  const onPrepared = useMemo(() => () => setPrepared(true), []);

  useEffect(() => tracker.set('build'), [tracker]);

  return (
    <Canvas
      shadows={profile.shadows}
      frameloop={prepared ? 'demand' : 'never'}
      dpr={profile.dpr}
      gl={{
        antialias: profile.antialias,
        alpha: false,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      camera={{ fov: DEFAULT_FOV, near: 0.08, far: 220, position: [...start.position] }}
    >
      <ContextGuard onLost={onContextLost} />
      <Stage
        layout={layout}
        dims={dims}
        progressRef={progressRef}
        subscribe={subscribe}
        compact={compact}
        reducedMotion={reducedMotion}
        profile={profile}
        tracker={tracker}
        prepared={prepared}
        onPrepared={onPrepared}
      />
    </Canvas>
  );
}
