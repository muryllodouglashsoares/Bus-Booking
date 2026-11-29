import { useEffect, useMemo, useRef } from 'react';
import { ArrowIcon } from '../ui/Icons';
import { buttonClass } from '../ui/Button';
import type { BusDims } from './busDims';
import { clamp01, getCameraPose, smoothstep } from './cameraPath';
import { goToSearch } from './HeroCopy';
import { buildNarrative, narrativeOpacity } from './journeyNarrative';
import type { Subscribe } from './useScrollProgress';

interface Props {
  subscribe: Subscribe;
  dims: BusDims;
  compact: boolean;
}

/** Deslocamento vertical máximo (px) de uma mensagem totalmente transparente; some junto com a opacidade. */
const DRIFT_PX = 10;

/**
 * Mensagens da jornada como tipografia sobre a cena (HTML real, fora do canvas). Todas ocupam a mesma região; a
 * opacidade de cada uma vem de `narrativeOpacity(progresso)`, então o texto acompanha exatamente o scroll.
 * Abaixo, uma linha de rota marca a posição da câmera ao longo das fileiras.
 */
export function JourneyNarrative({ subscribe, dims, compact }: Props) {
  const messages = useMemo(() => buildNarrative(dims, { overlap: compact ? 0.04 : 0.032 }), [dims, compact]);
  const scrimRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const routeRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const last = messages.length - 1;

  useEffect(() => {
    const firstEdge = dims.rowZs[0] - dims.rowPitch / 2;
    let lastRow = 0;
    return subscribe((p) => {
      let total = 0;
      messages.forEach((m, i) => {
        const el = itemRefs.current[i];
        if (!el) return;
        const o = narrativeOpacity(p, m);
        total += o;
        const leaving = m.fadeOut !== null && p >= m.fadeOut[0];
        el.style.opacity = o.toFixed(3);
        el.style.transform = `translate3d(0, ${((leaving ? -1 : 1) * (1 - o) * DRIFT_PX).toFixed(1)}px, 0)`;
        if (i === last) {
          // a chamada final só recebe foco e clique quando já está legível
          el.style.visibility = o <= 0.01 ? 'hidden' : 'visible';
          el.style.pointerEvents = o > 0.5 ? 'auto' : 'none';
        }
      });
      if (scrimRef.current) scrimRef.current.style.opacity = Math.min(1, total).toFixed(3);

      const pose = getCameraPose(p, dims, { compact });
      if (pose.currentRow > 0) lastRow = pose.currentRow;
      const frac = clamp01((pose.position[2] - firstEdge) / (dims.rows * dims.rowPitch));
      if (labelRef.current && lastRow > 0) labelRef.current.textContent = `Fileira ${lastRow} de ${dims.rows}`;
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${frac.toFixed(4)})`;
      if (routeRef.current) routeRef.current.style.opacity = (smoothstep(0.43, 0.47, p) * (1 - smoothstep(0.82, 0.87, p))).toFixed(3);
    });
  }, [subscribe, messages, dims, compact, last]);

  return (
    <>
      {/* Contraste do texto sobre o interior; acompanha a presença das mensagens. */}
      <div
        ref={scrimRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-3/5 bg-linear-to-t from-brand-900/90 via-brand-900/55 to-transparent"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
        <div className="mx-auto w-full max-w-6xl px-4 pb-10 sm:pb-14 lg:pb-16">
          <div className="grid items-end">
            {messages.map((m, i) => (
              <div
                key={m.id}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                style={{ opacity: 0 }}
                className="col-start-1 row-start-1 will-change-[opacity,transform]"
              >
                <p className="max-w-[20ch] text-balance text-[clamp(1.75rem,4.4vw,3.5rem)] font-extrabold leading-[1.08] tracking-tight sm:max-w-[24ch]">
                  {m.text}
                </p>
                {i === last && (
                  <a href="#buscar" onClick={goToSearch} className={`${buttonClass('primary')} mt-6`}>
                    Consultar viagens <ArrowIcon />
                  </a>
                )}
              </div>
            ))}
          </div>
          {/* linha de rota: uma marca por fileira, preenchida até onde a câmera já passou */}
          <div ref={routeRef} aria-hidden="true" style={{ opacity: 0 }} className="mt-8 flex max-w-sm items-center gap-4">
            <span ref={labelRef} className="w-28 shrink-0 text-sm tabular-nums text-brand-100/90" />
            <span className="relative h-0.5 flex-1 bg-white/25">
              <span ref={fillRef} className="absolute inset-0 origin-left bg-accent-500" style={{ transform: 'scaleX(0)' }} />
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
