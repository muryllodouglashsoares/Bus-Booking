import { useEffect, useRef } from 'react';
import type { BusDims } from './busDims';
import { getCameraPose, smoothstep } from './cameraPath';
import type { Subscribe } from './useScrollProgress';

interface Props {
  subscribe: Subscribe;
  dims: BusDims;
  compact: boolean;
}

/** Micro-legenda "Fileira N de M" durante a travessia. Decorativa (a cena é `aria-hidden`), por isso também fica fora da árvore de acessibilidade. */
export function JourneyCaption({ subscribe, dims, compact }: Props) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let last = '';
    return subscribe((p) => {
      const el = ref.current;
      if (!el) return;
      const row = getCameraPose(p, dims, { compact }).currentRow;
      const text = row >= 1 ? `Fileira ${row} de ${dims.rows}` : last;
      if (text !== last) {
        el.textContent = text;
        last = text;
      }
      el.style.opacity = String(smoothstep(0.43, 0.47, p) * (1 - smoothstep(0.82, 0.87, p)));
    });
  }, [subscribe, dims, compact]);

  return (
    <p
      ref={ref}
      aria-hidden="true"
      style={{ opacity: 0 }}
      className="pointer-events-none absolute bottom-6 left-1/2 z-10 -translate-x-1/2 rounded-full bg-brand-900/70 px-4 py-1.5 text-sm font-semibold text-brand-100"
    />
  );
}
