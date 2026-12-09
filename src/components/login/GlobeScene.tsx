import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createGlobeWorld, SCENE_COLORS, type GlobeWorld, type WorldTextures } from './globeWorld';
import { LoopClock } from './journeyLoop';
import { CAMERA_DISTANCE, computeStageLayout } from './stageLayout';

const TEXTURES = {
  desktop: { day: '/textures/earth/day-2048.jpg', ocean: '/textures/earth/ocean-1024.jpg' },
  compact: { day: '/textures/earth/day-1024.jpg', ocean: '/textures/earth/ocean-1024.jpg' },
} as const;

export interface GlobeSceneProps {
  compact: boolean;
  reducedMotion: boolean;
  /** Verdadeiro só enquanto a cena está à vista, a aba visível e o contexto WebGL vivo. */
  running: boolean;
  /** Primeiro quadro desenhado com a Terra carregada. */
  onReady: () => void;
  onContextLost: () => void;
  onContextRestored: () => void;
  onError: () => void;
}

/** Baixa as texturas da Terra e as libera ao desmontar (inclusive no ciclo montar/desmontar/montar do Strict Mode). */
function useEarthTextures(compact: boolean, onError: () => void): WorldTextures | null {
  const [textures, setTextures] = useState<WorldTextures | null>(null);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const urls = compact ? TEXTURES.compact : TEXTURES.desktop;
    const load = (url: string) => new Promise<THREE.Texture>((resolve, reject) => loader.load(url, resolve, undefined, reject));
    let loaded: WorldTextures | null = null;

    Promise.all([load(urls.day), load(urls.ocean)])
      .then(([day, ocean]) => {
        day.colorSpace = THREE.SRGBColorSpace;
        day.anisotropy = 8;
        ocean.anisotropy = 4;
        if (cancelled) {
          day.dispose();
          ocean.dispose();
          return;
        }
        loaded = { day, ocean };
        setTextures(loaded);
      })
      .catch(() => {
        if (!cancelled) onErrorRef.current();
      });

    return () => {
      cancelled = true;
      loaded?.day.dispose();
      loaded?.ocean.dispose();
      setTextures(null);
    };
  }, [compact]);

  return textures;
}

/**
 * Bomba de quadros. Com `frameloop="demand"` nada é desenhado sozinho: enquanto `running`, um único laço de
 * requestAnimationFrame pede um quadro (no máximo `fps` por segundo). Ao parar (aba oculta, fora da tela,
 * contexto perdido, movimento reduzido) o laço é cancelado e a GPU fica ociosa. O cleanup do effect garante
 * que re-renderizações e o Strict Mode nunca deixem dois laços vivos.
 */
function FramePump({ running, fps }: { running: boolean; fps: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!running) return;
    const interval = 1000 / fps;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last >= interval - 2) {
        last = now;
        invalidate();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, fps, invalidate]);
  return null;
}

function World({ textures, compact, reducedMotion, onReady }: { textures: WorldTextures; compact: boolean; reducedMotion: boolean; onReady: () => void }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const [world, setWorld] = useState<GlobeWorld | null>(null);
  const clock = useRef(new LoopClock());
  const readyRef = useRef(false);

  // O mundo three vive entre montagem e desmontagem do effect: no Strict Mode o primeiro é descartado por inteiro.
  useEffect(() => {
    const w = createGlobeWorld({ textures, compact });
    setWorld(w);
    return () => {
      w.dispose();
      setWorld(null);
    };
  }, [textures, compact]);

  useEffect(() => {
    const layout = computeStageLayout(size.width, size.height, compact);
    camera.fov = layout.fov;
    camera.updateProjectionMatrix();
    world?.setLayout(layout);
    invalidate();
  }, [camera, size.width, size.height, compact, world, invalidate]);

  useFrame((_, delta) => {
    if (!world) return;
    if (!reducedMotion) clock.current.advance(delta * 1000);
    world.update({ clock: clock.current, reducedMotion });
    if (!readyRef.current) {
      readyRef.current = true;
      onReady();
    }
  });

  return world ? <primitive object={world.root} /> : null;
}

export default function GlobeScene({ compact, reducedMotion, running, onReady, onContextLost, onContextRestored, onError }: GlobeSceneProps) {
  const textures = useEarthTextures(compact, onError);
  if (!textures) return null;

  return (
    <Canvas
      flat
      frameloop="demand"
      dpr={compact ? [1, 1.5] : [1, 2]}
      gl={{ antialias: true, alpha: false, powerPreference: compact ? 'default' : 'high-performance' }}
      camera={{ fov: 30, near: 0.5, far: 120, position: [0, 0, CAMERA_DISTANCE] }}
      style={{ pointerEvents: 'none' }}
      onCreated={({ gl }) => {
        const el = gl.domElement;
        el.addEventListener('webglcontextlost', (e) => {
          e.preventDefault(); // permite que o navegador restaure o contexto
          onContextLost();
        });
        el.addEventListener('webglcontextrestored', onContextRestored);
      }}
    >
      <color attach="background" args={[SCENE_COLORS.space]} />
      <World textures={textures} compact={compact} reducedMotion={reducedMotion} onReady={onReady} />
      <FramePump running={running && !reducedMotion} fps={compact ? 30 : 60} />
    </Canvas>
  );
}
