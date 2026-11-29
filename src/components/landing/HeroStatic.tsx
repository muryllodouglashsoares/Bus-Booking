import { BusIcon } from '../ui/Icons';
import { HeroCopy } from './HeroCopy';

/**
 * Hero sem 3D: aparece enquanto o chunk do WebGL carrega e como fallback (sem WebGL, contexto perdido, erro).
 * Usa o mesmo texto e o mesmo enquadramento do primeiro frame da jornada, para não haver salto de layout.
 */
export function HeroStatic() {
  return (
    <section id="jornada" className="relative min-h-dvh overflow-hidden bg-brand-900 text-white">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-10 flex justify-center lg:inset-y-0 lg:bottom-auto lg:left-auto lg:right-0 lg:w-1/2 lg:items-center"
      >
        <BusIcon width={240} height={240} strokeWidth={0.8} className="text-accent-400/80" />
      </div>
      <HeroCopy />
    </section>
  );
}
