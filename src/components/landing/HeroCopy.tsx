import { useEffect, useRef, type MouseEvent } from 'react';
import { COMPANY } from '../../config';
import { ArrowIcon } from '../ui/Icons';
import { buttonClass } from '../ui/Button';
import { smoothstep } from './cameraPath';
import type { Subscribe } from './useScrollProgress';

/** Leva o foco e o scroll até a busca de viagens (`#buscar`). */
export function goToSearch(e: MouseEvent<HTMLAnchorElement>): void {
  const target = document.getElementById('buscar');
  if (!target) return;
  e.preventDefault();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  target.focus({ preventScroll: true });
}

interface Props {
  /** Com `subscribe`, o texto some conforme o scroll e o bloco final aparece no fim da jornada. */
  subscribe?: Subscribe;
}

export function HeroCopy({ subscribe }: Props) {
  const scrimRef = useRef<HTMLDivElement>(null);
  const openingRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!subscribe) return;
    return subscribe((p) => {
      const out = smoothstep(0.1, 0.28, p);
      const closeIn = smoothstep(0.94, 1, p);
      const opening = openingRef.current;
      const closing = closingRef.current;
      const scrim = scrimRef.current;
      if (opening) {
        opening.style.opacity = String(1 - out);
        opening.style.transform = `translate3d(${(-out * 48).toFixed(1)}px, 0, 0)`;
        opening.style.visibility = out >= 0.99 ? 'hidden' : 'visible';
      }
      if (closing) {
        closing.style.opacity = String(closeIn);
        closing.style.transform = `translate3d(0, ${((1 - closeIn) * 16).toFixed(1)}px, 0)`;
        closing.style.visibility = closeIn < 0.02 ? 'hidden' : 'visible';
      }
      if (scrim) scrim.style.opacity = String(Math.max(1 - out, closeIn));
    });
  }, [subscribe]);

  return (
    <>
      {/* Garante contraste AA do texto sobre a cena; acompanha o fade do texto. */}
      <div
        ref={scrimRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-[5] h-3/5 w-full bg-linear-to-b from-brand-800 via-brand-800/70 to-transparent lg:h-full lg:w-3/5 lg:bg-linear-to-r"
      />
      <div className="pointer-events-none absolute inset-0 z-10 flex items-start lg:items-center">
        <div className="relative mx-auto w-full max-w-6xl px-4 pt-10 sm:pt-14 lg:pt-0">
          <div ref={openingRef} className="pointer-events-auto max-w-md will-change-[opacity,transform] lg:max-w-lg">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent-400">{COMPANY.name}</p>
            <h1 className="mt-3 text-4xl font-extrabold leading-tight sm:text-5xl">Escolha seu assento. Viaje tranquilo.</h1>
            <p className="mt-4 text-lg text-brand-100">Veja o mapa do ônibus e reserve em poucos passos, sem cadastro.</p>
            <a href="#buscar" onClick={goToSearch} className={`${buttonClass('primary')} mt-7`}>
              Consultar viagens <ArrowIcon />
            </a>
            {subscribe && <p className="mt-8 text-sm text-brand-300">Role a página para embarcar</p>}
          </div>

          {subscribe && (
            <div
              ref={closingRef}
              style={{ opacity: 0, visibility: 'hidden' }}
              className="pointer-events-auto absolute left-4 top-10 max-w-md will-change-[opacity,transform] sm:top-14 lg:top-1/2 lg:-translate-y-1/2"
            >
              <p className="text-sm font-semibold uppercase tracking-widest text-accent-400">{COMPANY.name}</p>
              <p className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">Sua viagem começa no mapa de assentos.</p>
              <a href="#buscar" onClick={goToSearch} className={`${buttonClass('primary')} mt-7`}>
                Escolher meu assento <ArrowIcon />
              </a>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
