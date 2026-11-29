import { useEffect, useRef, type MouseEvent } from 'react';
import { ArrowIcon } from '../ui/Icons';
import { buttonClass } from '../ui/Button';
import { openingOpacity } from './journeyNarrative';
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
  /** Com `subscribe`, a abertura clareia para transparente conforme o scroll (mesma curva das mensagens da jornada). */
  subscribe?: Subscribe;
}

/** Abertura da landing: mensagem principal, descrição, chamada e fatos reais do serviço. Só opacidade, ligada ao scroll. */
export function HeroCopy({ subscribe }: Props) {
  const scrimRef = useRef<HTMLDivElement>(null);
  const openingRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!subscribe) return;
    return subscribe((p) => {
      const o = openingOpacity(p);
      const opening = openingRef.current;
      const scrim = scrimRef.current;
      if (opening) {
        opening.style.opacity = o.toFixed(3);
        opening.style.visibility = o <= 0.001 ? 'hidden' : 'visible';
      }
      if (scrim) scrim.style.opacity = o.toFixed(3);
    });
  }, [subscribe]);

  return (
    <>
      {/* Garante contraste AA do texto sobre a cena; acompanha o fade do texto. */}
      <div
        ref={scrimRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-[5] h-3/5 w-full bg-linear-to-b from-brand-900 via-brand-900/70 to-transparent lg:h-full lg:w-3/5 lg:bg-linear-to-r"
      />
      <div className="pointer-events-none absolute inset-0 z-10 flex items-start lg:items-center">
        <div className="relative mx-auto w-full max-w-6xl px-4 pt-24 sm:pt-28 lg:pt-0">
          <div ref={openingRef} className="pointer-events-auto max-w-md will-change-[opacity] lg:max-w-xl">
            <h1 className="text-balance text-[clamp(2.25rem,5.2vw,4.25rem)] font-extrabold leading-[1.04] tracking-tight">
              Escolha seu assento. Viaje tranquilo.
            </h1>
            <p className="mt-5 max-w-[34ch] text-lg text-brand-100">Veja o mapa do ônibus e reserve em poucos passos, sem cadastro.</p>
            <a href="#buscar" onClick={goToSearch} className={`${buttonClass('primary')} mt-8`}>
              Consultar viagens <ArrowIcon />
            </a>
            <ul className="mt-8 flex flex-wrap gap-y-1 text-sm text-brand-100/90">
              <li className="pr-5">Confirmação na hora</li>
              <li className="border-l border-white/25 pl-5">Vários assentos de uma vez</li>
            </ul>
            {subscribe && (
              <p className="mt-10 flex items-center gap-3 text-sm text-brand-100/80">
                <span aria-hidden="true" className="h-px w-10 bg-accent-500" />
                Role a página para embarcar
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
