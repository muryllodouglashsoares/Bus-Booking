import { HeroCopy } from './HeroCopy';
import { SceneLoading } from './SceneLoading';

/**
 * Hero sem 3D: aparece enquanto o chunk do WebGL carrega e como fallback (sem WebGL, contexto perdido, erro).
 * Usa o mesmo texto e o mesmo enquadramento do primeiro frame da jornada, para não haver salto de layout.
 */
export function HeroStatic({ loading = false }: { loading?: boolean }) {
  return (
    <section id="jornada" className="relative min-h-dvh overflow-hidden bg-brand-900 text-white">
      <SceneLoading loading={loading} />
      <HeroCopy />
    </section>
  );
}
