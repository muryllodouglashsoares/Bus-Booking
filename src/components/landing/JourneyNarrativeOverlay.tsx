import { useEffect, useMemo, useRef } from 'react';
import { ArrowIcon } from '../ui/Icons';
import { buttonClass } from '../ui/Button';
import type { BusDims } from './busDims';
import { goToSearch } from './HeroCopy';
import { buildNarrative, narrativeOpacity } from './journeyNarrative';
import type { Subscribe } from './useScrollProgress';

interface Props {
  subscribe: Subscribe;
  dims: BusDims;
  compact: boolean;
}

/** Deslocamentos (px) de uma mensagem totalmente transparente; somem junto com a opacidade. */
const DRIFT_X = 28;
const DRIFT_Y = 8;

/** Halo escuro e suave atrás do texto (contraste AA sobre o interior sem escurecer a cena inteira). */
const HALO = 'radial-gradient(closest-side, rgb(10 22 48 / 0.74), rgb(10 22 48 / 0.42) 58%, transparent)';

/**
 * Mensagens da jornada como tipografia sobre a cena (HTML real, fora do canvas), alternando entre a direita e a
 * esquerda. No desktop ficam nas laterais, na faixa acima das cabeças dos passageiros; no mobile, no topo, para
 * deixar o corredor livre. A opacidade de cada uma vem de `narrativeOpacity(progresso)`: o texto acompanha
 * exatamente o scroll, e o deslocamento lateral usa a mesma curva (entra pela borda, sai em direção ao centro).
 */
export function JourneyNarrative({ subscribe, dims, compact }: Props) {
  const messages = useMemo(() => buildNarrative(dims, { overlap: compact ? 0.04 : 0.032 }), [dims, compact]);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const last = messages.length - 1;

  useEffect(
    () =>
      subscribe((p) => {
        messages.forEach((m, i) => {
          const el = itemRefs.current[i];
          if (!el) return;
          const o = narrativeOpacity(p, m);
          const leaving = m.fadeOut !== null && p >= m.fadeOut[0];
          const edge = m.side === 'left' ? -1 : 1; // sentido da borda da tela
          const dx = edge * (leaving ? -1 : 1) * (1 - o) * DRIFT_X;
          const dy = (leaving ? -1 : 1) * (1 - o) * DRIFT_Y;
          el.style.opacity = o.toFixed(3);
          el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
          if (i === last) {
            // a chamada final só recebe foco e clique quando já está legível
            el.style.visibility = o <= 0.01 ? 'hidden' : 'visible';
            el.style.pointerEvents = o > 0.5 ? 'auto' : 'none';
          }
        });
      }),
    [subscribe, messages, last],
  );

  return (
    <>
      {messages.map((m, i) => {
        const left = m.side === 'left';
        return (
          <div key={m.id} className="pointer-events-none absolute inset-0 z-10">
            <div className={`flex h-full w-full px-5 pt-24 sm:px-8 sm:pt-28 lg:px-14 lg:pt-[17vh] ${left ? 'justify-start' : 'justify-end'}`}>
              <div
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                style={{ opacity: 0 }}
                className={`relative h-fit max-w-[80%] will-change-[opacity,transform] sm:max-w-[26rem] lg:max-w-[min(30rem,36vw)] ${left ? 'text-left' : 'text-right'}`}
              >
                <div aria-hidden="true" style={{ background: HALO }} className="pointer-events-none absolute -inset-x-[18%] -inset-y-[55%] -z-10" />
                <span aria-hidden="true" className={`mb-4 block h-[3px] w-10 bg-accent-500 ${left ? '' : 'ml-auto'}`} />
                <p className="text-balance text-[1.625rem] font-extrabold leading-[1.1] tracking-tight [text-shadow:0_1px_14px_rgb(10_22_48/0.55)] sm:text-3xl lg:text-[clamp(1.9rem,2.9vw,2.9rem)]">
                  {m.text}
                </p>
                {i === last && (
                  <a href="#buscar" onClick={goToSearch} className={`${buttonClass('primary')} mt-6`}>
                    Consultar viagens <ArrowIcon />
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}
