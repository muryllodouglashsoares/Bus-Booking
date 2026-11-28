import { useEffect, useMemo, useRef, useState } from 'react';
import { buildLayout } from '../../domain/layout';
import BusScene from './BusScene';
import { createBusDims } from './busDims';
import { HeroCopy } from './HeroCopy';
import { HeroStatic } from './HeroStatic';
import { JourneyCaption } from './JourneyCaption';
import { useMediaQuery } from './useMediaQuery';
import { useScrollProgress } from './useScrollProgress';

/** Mesmo gerador de layout do produto: a quantidade de fileiras percorridas bate com `buildLayout`. */
const JOURNEY_LAYOUT = buildLayout({ rows: 11, left: 2, right: 2 });

interface Props {
  /** `prefers-reduced-motion`: pose estática, sem travessia e sem scroll longo. */
  reducedMotion: boolean;
}

/**
 * Jornada 3D guiada pelo scroll: container alto com um quadro `sticky` de 100dvh. O texto é HTML real,
 * fora do canvas; a cena (aria-hidden) só lê o progresso. O scroll nunca é interceptado.
 */
export default function BusJourney({ reducedMotion }: Props) {
  const compact = useMediaQuery('(max-width: 1023px)');
  const containerRef = useRef<HTMLElement>(null);
  const { progressRef, subscribe } = useScrollProgress(containerRef, !reducedMotion);
  const [near, setNear] = useState(true);
  const [lost, setLost] = useState(false);
  const dims = useMemo(() => createBusDims(JOURNEY_LAYOUT.rows), []);

  // Descarta o canvas (e o contexto WebGL) quando a jornada está a mais de uma tela de distância.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '100% 0px 100% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (lost) return <HeroStatic />;

  return (
    <section ref={containerRef} className={reducedMotion ? 'relative' : 'relative h-[400vh] lg:h-[560vh]'}>
      <div
        className={`${reducedMotion ? 'relative h-dvh max-h-[56rem] min-h-[34rem]' : 'sticky top-0 h-dvh'} overflow-hidden bg-brand-800 text-white`}
      >
        <div aria-hidden="true" className="absolute inset-0">
          {near && (
            <BusScene
              layout={JOURNEY_LAYOUT}
              progressRef={progressRef}
              subscribe={subscribe}
              compact={compact}
              reducedMotion={reducedMotion}
              onContextLost={() => setLost(true)}
            />
          )}
        </div>
        <HeroCopy subscribe={reducedMotion ? undefined : subscribe} />
        {!reducedMotion && <JourneyCaption subscribe={subscribe} dims={dims} compact={compact} />}
      </div>
    </section>
  );
}
