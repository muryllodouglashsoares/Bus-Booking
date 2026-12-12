import { useEffect, useState, useSyncExternalStore } from 'react';
import { STOPS, statusText, stopsDone, type LoadTracker } from './loadProgress';

/**
 * Linha de embarque: ocupa o lugar do ônibus enquanto a cena 3D é preparada (desenho no Figma "Rota Certa — tela de
 * carregamento da jornada 3D"). Um risco do ônibus parado sobre a rota; cada parada da rota é uma etapa real
 * (`loadProgress.ts`) e só muda quando a etapa termina. Não há porcentagem nem tempo simulado.
 *
 * Só `transform` e `opacity` se movem (as faixas do trecho em andamento e a saída), então a animação continua no
 * compositor mesmo quando a thread principal está ocupada montando a cena. Quando a cena fica pronta, a rota se
 * completa e o bloco some no mesmo lugar onde o ônibus 3D entra (`BusJourney`).
 */

/** Mesmo risco do Figma: carroceria, janelas, porta, para-brisa, faixa âmbar e rodas. viewBox 520×146. */
function BusOutline({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 146" fill="none" className={className}>
      <g stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke">
        <path d="M14 34Q14 16 32 16H462Q492 16 500 44L508 106Q510 122 494 122H32Q14 122 14 106Z" />
        <rect x="40" y="32" width="330" height="42" rx="6" />
        <path d="M106 32V74M172 32V74M238 32V74M304 32V74" />
        <rect x="386" y="32" width="34" height="80" rx="4" />
        <path d="M436 32H478Q488 32 492 44L498 74H436Z" />
      </g>
      <path d="M14 90H386M420 90H507" stroke="#f2a900" strokeOpacity={0.6} strokeWidth={2} />
      <g stroke="currentColor" strokeWidth={1.5} fill="#0a1630">
        <circle cx="112" cy="122" r="22" />
        <circle cx="446" cy="122" r="22" />
        <circle cx="112" cy="122" r="7" />
        <circle cx="446" cy="122" r="7" />
      </g>
    </svg>
  );
}

/**
 * Pontos da rota: 0 é a origem (marco de saída) e 1…5 são as paradas. Cada etapa é o trecho que chega à sua parada:
 * enquanto ela roda, as faixas andam nesse trecho; quando termina, a parada acende.
 */
const POINTS = STOPS.length;
const LAST = STOPS.length - 1;
/** Posição horizontal do ponto `p` (os pontos ficam 8 px para dentro das pontas da linha). */
const at = (p: number) => `calc(8px + (100% - 16px) * ${p / POINTS})`;

function stopClass(i: number, done: number): string {
  const size = i === LAST ? 'h-3.5 w-3.5' : i === done ? 'h-3 w-3' : 'h-2.5 w-2.5';
  const look = i < done ? 'border-accent-500 bg-accent-500' : i === done ? 'border-accent-500 bg-brand-900' : 'border-brand-500 bg-brand-900';
  return `${size} ${look}`;
}

interface Props {
  tracker: LoadTracker;
}

export function SceneLoading({ tracker }: Props) {
  const state = useSyncExternalStore(tracker.subscribe, tracker.get, tracker.get);
  const done = stopsDone(state.step);
  const ready = state.step === 'ready';
  // Depois da saída o bloco desmonta; uma nova preparação (`run` diferente) o traz de volta.
  const [exitedRun, setExitedRun] = useState<number | null>(null);

  // Garantia caso `transitionend` não chegue (aba em segundo plano): mesma duração da saída, com folga.
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setExitedRun(state.run), 1200);
    return () => window.clearTimeout(id);
  }, [ready, state.run]);

  if (ready && exitedRun === state.run) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[4] flex items-end lg:items-center">
      <div className="mx-auto flex w-full max-w-6xl justify-end px-4 pb-10 lg:pb-0">
        <div
          onTransitionEnd={(e) => {
            // este bloco só transiciona a opacidade; os filhos (risco, paradas) disparam eventos próprios
            if (ready && e.target === e.currentTarget) setExitedRun(state.run);
          }}
          className={`w-full transition-opacity duration-[450ms] ease-out lg:w-[min(520px,40vw)] ${ready ? 'opacity-0 delay-200' : 'opacity-100'}`}
        >
          <BusOutline
            className={`block w-full text-brand-500 transition-opacity duration-300 [@media(max-height:44rem)]:max-lg:hidden ${ready ? 'opacity-0' : 'opacity-100'}`}
          />

          {/* a rota: trecho a percorrer, trecho percorrido (escala de 0 a 1) e o trecho em andamento com faixas em movimento */}
          <div className="relative mt-[18px] h-4">
            <div className="absolute inset-x-2 top-[7px] h-0.5 bg-brand-500/55" />
            <div
              className="absolute left-2 top-[7px] h-0.5 origin-left bg-accent-500 transition-transform duration-300 ease-out"
              style={{ width: 'calc(100% - 16px)', transform: `scaleX(${done / POINTS})` }}
            />
            {done < POINTS && (
              <div className="absolute top-[7px] h-0.5 overflow-hidden" style={{ left: at(done), width: `calc((100% - 16px) / ${POINTS})` }}>
                <div className="lane-dashes -ml-[17px] h-full w-[calc(100%+17px)] motion-safe:animate-lane" />
              </div>
            )}
            {/* marco de saída */}
            <span className="absolute left-2 top-[3px] h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-accent-500" />
            {STOPS.map((name, i) => (
              <span
                key={name}
                className={`absolute top-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-colors duration-300 ${stopClass(i, done)}`}
                style={{ left: at(i + 1) }}
              />
            ))}
          </div>

          {/* rótulos das paradas: no celular saem, e o nome da etapa fica no texto de estado */}
          <ol className="relative mt-2 hidden h-[18px] text-[13px] leading-[18px] font-medium lg:block">
            {STOPS.map((name, i) => (
              <li
                key={name}
                className={`absolute whitespace-nowrap transition-colors duration-300 ${i === LAST ? 'right-0' : '-translate-x-1/2'} ${
                  i < done ? 'text-brand-100' : i === done ? 'font-semibold text-white' : 'text-brand-300'
                }`}
                style={i === LAST ? undefined : { left: at(i + 1) }}
              >
                {name}
              </li>
            ))}
          </ol>

          <p className="mt-4 text-[17px] leading-6 font-semibold text-white lg:mt-6">{ready ? 'Tudo pronto' : 'Preparando o embarque'}</p>
          <p className="mt-0.5 text-[15px] leading-[22px] text-brand-100 tabular-nums">{statusText(state)}</p>
        </div>
      </div>
    </div>
  );
}
