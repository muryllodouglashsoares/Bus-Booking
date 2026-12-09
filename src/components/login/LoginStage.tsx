import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useMediaQuery } from '../landing/useMediaQuery';
import { hasWebGL } from '../landing/webgl';

/** Três.js, R3F e as texturas só são baixados aqui, depois de o formulário já estar na tela. */
const GlobeScene = lazy(() => import('./GlobeScene'));

const POSTER = {
  wide: '/textures/earth/poster-wide.webp',
  compact: '/textures/earth/poster-compact.webp',
} as const;

type Mode = '3d' | 'poster';

/** Decide uma vez, na montagem, se vale a pena abrir um contexto WebGL neste dispositivo. */
function chooseMode(compact: boolean): Mode {
  if (typeof window === 'undefined' || !hasWebGL()) return 'poster';
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData) return 'poster';
  if (compact && ((nav.deviceMemory ?? 8) <= 2 || (navigator.hardwareConcurrency ?? 8) <= 2)) return 'poster';
  return '3d';
}

/** Verdadeiro enquanto o elemento está na tela e a aba está visível: é isso que liga e desliga o laço de quadros. */
function useSceneActivity(ref: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);

  useEffect(() => {
    const onChange = () => setTabVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  return inView && tabVisible;
}

/** Qualquer erro dentro da cena (textura, shader, R3F) cai no pôster; o formulário nunca depende dela. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface Props {
  /** Composição do celular: horizonte da Terra numa faixa baixa, em vez do globo inteiro. */
  compact: boolean;
}

/**
 * Cena do painel de login: um quadro do próprio 3D (pôster) aparece de imediato e é o que resta sem WebGL,
 * com economia de dados ou depois de perder o contexto; o canvas entra por cima, em fade, quando a Terra carrega.
 */
export function LoginStage({ compact }: Props) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const hostRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>(() => chooseMode(compact));
  const [ready, setReady] = useState(false);
  const [lost, setLost] = useState(false);
  const active = useSceneActivity(hostRef);

  const showCanvas = mode === '3d' && ready && !lost;

  return (
    <div ref={hostRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-[#050d1b]">
      <picture>
        <source media="(min-width: 768px)" srcSet={POSTER.wide} type="image/webp" />
        <img src={POSTER.compact} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover object-center" />
      </picture>

      {mode === '3d' && (
        <div className={`absolute inset-0 transition-opacity duration-500 ${showCanvas ? 'opacity-100' : 'opacity-0'}`}>
          <SceneBoundary onError={() => setMode('poster')}>
            <Suspense fallback={null}>
              <GlobeScene
                key={compact ? 'compact' : 'wide'}
                compact={compact}
                reducedMotion={reducedMotion}
                running={active && !lost}
                onReady={() => setReady(true)}
                onContextLost={() => setLost(true)}
                onContextRestored={() => setLost(false)}
                onError={() => setMode('poster')}
              />
            </Suspense>
          </SceneBoundary>
        </div>
      )}
    </div>
  );
}
