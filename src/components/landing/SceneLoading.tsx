import { BusIcon } from '../ui/Icons';

/**
 * Ocupa o lugar do ônibus enquanto a cena 3D é preparada (e quando não há 3D, sem o aviso). A mesma posição no
 * hero estático e na jornada evita salto visual. A animação é só de opacidade, que roda fora da thread principal.
 */
export function SceneLoading({ loading }: { loading: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-10 flex flex-col items-center gap-3 lg:inset-y-0 lg:left-auto lg:right-0 lg:w-1/2 lg:justify-center"
    >
      <BusIcon width={240} height={240} strokeWidth={0.8} className={`text-accent-400/80 ${loading ? 'motion-safe:animate-pulse' : ''}`} />
      {loading && <p className="text-sm text-brand-100/80">Preparando o ônibus…</p>}
    </div>
  );
}
