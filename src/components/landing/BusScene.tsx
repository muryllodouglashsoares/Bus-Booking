import { Suspense, lazy, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { BusLayout } from '../../domain/types';
import { BusModel } from './BusModel';
import { createBusDims, type BusDims } from './busDims';
import { createCityEnvironment } from './busEnv';
import { DEFAULT_FOV, clamp01, cruise, getCameraPose, type CameraPose } from './cameraPath';
import City, { type CityApi } from './City';
import type { LoadTracker } from './loadProgress';
import { nextPaint, prepareScene } from './prepareScene';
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
  /** Recebe as etapas reais da preparação (montagem, materiais, texturas, primeiro quadro). */
  tracker: LoadTracker;
}

interface StageProps {
  layout: BusLayout;
  dims: BusDims;
  progressRef: RefObject<number>;
  subscribe: Subscribe;
  compact: boolean;
  reducedMotion: boolean;
  tracker: LoadTracker;
  prepared: boolean;
  onPrepared: () => void;
}

/**
 * Montado por último na árvore da cena (e, com o GLB, só depois de ele chegar): quando roda, ônibus, passageiros e
 * rua já existem. Compila e envia tudo em fatias com `prepareScene` enquanto o canvas está em `frameloop="never"`, de
 * modo que o primeiro `render` não trave a página. Se a preparação falhar, libera a cena mesmo assim (o three compila
 * no primeiro quadro, como antes).
 */
function Preparer({ tracker, onPrepared }: { tracker: LoadTracker; onPrepared: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    (async () => {
      // os efeitos do Stage (reflexos em `scene.environment`) rodam no mesmo commit: espera um quadro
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

/** Câmera dirigida pelo progresso do scroll (com amortecimento), luzes, céu, névoa e cidade. */
function Stage({ layout, dims, progressRef, subscribe, compact, reducedMotion, tracker, prepared, onPrepared }: StageProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const frameloop = useThree((s) => s.frameloop);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  const bus = useRef<THREE.Group>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const moon = useRef<THREE.DirectionalLight>(null);
  const warm = useRef<THREE.DirectionalLight>(null);
  const cabinLight = useRef<THREE.PointLight>(null);
  const cityApi = useRef<CityApi | null>(null);
  const poseRef = useRef<CameraPose>(getCameraPose(0, dims, { compact }));
  const smoothed = useRef(reducedMotion ? 0 : progressRef.current);
  const firstFrame = useRef(false);

  const sky = useMemo(createSky, []);
  const fog = useMemo(() => new THREE.Fog('#8a5a82', 30, 125), []);
  const background = useMemo(() => new THREE.Color('#0a1630'), []);
  useEffect(() => () => sky.dispose(), [sky]);

  // frameloop="demand": cada mudança de scroll pede um novo frame (enquanto a cena é preparada, "never" ignora o pedido).
  useEffect(() => subscribe(() => invalidate()), [subscribe, invalidate]);

  // Preparada: o canvas passa para "demand". O pedido do primeiro quadro só vale depois dessa troca (em "never" o
  // `invalidate` é ignorado), por isso espera o `frameloop` do store, e não só a prop `prepared`.
  useEffect(() => {
    if (!prepared) return;
    tracker.set('frame');
  }, [prepared, tracker]);
  useEffect(() => {
    if (prepared && frameloop === 'demand') invalidate();
  }, [prepared, frameloop, invalidate]);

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

  useFrame((state, delta) => {
    // `useFrame` roda antes do render do mesmo quadro: o aviso vai no quadro seguinte, com a imagem já entregue.
    if (!firstFrame.current) {
      firstFrame.current = true;
      requestAnimationFrame(() => tracker.set('ready'));
    }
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
  // Nenhum quadro antes de a cena estar compilada: é o que evita o travamento do primeiro render.
  const [prepared, setPrepared] = useState(false);
  const onPrepared = useMemo(() => () => setPrepared(true), []);

  // Canvas novo (primeira vez ou de volta à jornada): a contagem recomeça na montagem.
  useEffect(() => tracker.set('build'), [tracker]);

  return (
    <Canvas
      flat
      frameloop={prepared ? 'demand' : 'never'}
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
      <Stage
        layout={layout}
        dims={dims}
        progressRef={progressRef}
        subscribe={subscribe}
        compact={compact}
        reducedMotion={reducedMotion}
        tracker={tracker}
        prepared={prepared}
        onPrepared={onPrepared}
      />
    </Canvas>
  );
}
