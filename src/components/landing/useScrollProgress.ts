import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { clamp01 } from './cameraPath';

export type ProgressListener = (progress: number) => void;
export type Subscribe = (listener: ProgressListener) => () => void;

export interface ScrollProgress {
  /** Progresso 0…1 do trecho. Mutado direto, sem `useState`, para não re-renderizar a cada frame. */
  progressRef: RefObject<number>;
  /** Avisa o listener a cada mudança (e já com o valor atual). Usado para atualizar DOM/canvas de forma imperativa. */
  subscribe: Subscribe;
}

/**
 * Progresso do scroll dentro de um container alto: `clamp((scrollY - top) / (altura - innerHeight))`,
 * calculado em `scroll`/`resize` via `requestAnimationFrame`. Não interfere no scroll (listeners passivos).
 */
export function useScrollProgress(target: RefObject<HTMLElement | null>, enabled = true): ScrollProgress {
  const progressRef = useRef(0);
  const listeners = useRef(new Set<ProgressListener>());

  const subscribe = useCallback<Subscribe>((listener) => {
    listeners.current.add(listener);
    listener(progressRef.current);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    const el = target.current;
    const emit = (value: number) => {
      progressRef.current = value;
      listeners.current.forEach((l) => l(value));
    };
    if (!el || !enabled) {
      if (progressRef.current !== 0) emit(0);
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const range = rect.height - window.innerHeight;
      const next = range > 0 ? clamp01(-rect.top / range) : 0;
      if (next !== progressRef.current) emit(next);
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [target, enabled]);

  return useMemo(() => ({ progressRef, subscribe }), [subscribe]);
}
