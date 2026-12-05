import { formatDay } from '../../domain/format';

/* Gráficos leves, sem biblioteca: barras em HTML/CSS (escalam com a largura) e um anel em SVG. */

export interface BarDatum { date: Date; count: number }

/** Barras por dia. Cada barra tem título (dia e quantidade) e há uma lista equivalente para leitores de tela. */
export function DailyBars({ data, label }: { data: BarDatum[]; label: string }) {
  const max = Math.max(...data.map((d) => d.count), 1);
  const ticks = max <= 6 ? [max, 0] : [max, Math.round(max / 2), 0];
  return (
    <figure className="m-0">
      <div className="flex gap-3">
        <div aria-hidden className="flex h-44 flex-col justify-between pb-0 text-right text-[11px] tabular-nums text-muted">
          {ticks.map((t, i) => <span key={i} className="leading-none">{t}</span>)}
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="absolute inset-x-0 top-0 flex h-44 flex-col justify-between">
            {ticks.map((_, i) => <span key={i} className="block border-t border-dashed border-ops-line" />)}
          </div>
          <div role="img" aria-label={label} className="relative grid h-44 grid-flow-col auto-cols-fr items-end gap-1.5 sm:gap-2.5">
            {data.map((d) => {
              const h = d.count === 0 ? 0 : Math.max((d.count / max) * 100, 4);
              return (
                <div key={d.date.getTime()} title={`${formatDay(d.date)}: ${d.count}`} className="group relative flex h-full items-end">
                  <div className="w-full origin-bottom animate-grow rounded-t-md bg-gradient-to-t from-ops-800 to-ops-cyan transition-[filter] group-hover:brightness-110" style={{ height: `${h}%` }} />
                  {d.count > 0 && (
                    <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-sm bg-ops-900 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white opacity-0 transition-opacity group-hover:opacity-100" style={{ bottom: `calc(${h}% + 4px)` }}>{d.count}</span>
                  )}
                </div>
              );
            })}
          </div>
          <div aria-hidden className="mt-2 grid grid-flow-col auto-cols-fr gap-1.5 sm:gap-2.5">
            {data.map((d, i) => (
              <span key={d.date.getTime()} className={`text-center text-[11px] tabular-nums text-muted ${i % 2 === 0 || i === data.length - 1 ? '' : 'max-sm:invisible'}`}>{String(d.date.getDate()).padStart(2, '0')}</span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="sr-only">
        <ul>{data.map((d) => <li key={d.date.getTime()}>{formatDay(d.date)}: {d.count} {d.count === 1 ? 'reserva' : 'reservas'}</li>)}</ul>
      </figcaption>
    </figure>
  );
}

/** Anel de percentual. O número fica no centro (texto real) e o arco só o reforça. */
export function RingGauge({ percent, size = 128, track = 'rgb(255 255 255 / 0.14)', color = '#13a6b5', textClass = 'text-white' }: { percent: number; size?: number; track?: string; color?: string; textClass?: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(percent, 100));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" aria-hidden className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke={track} strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="transition-[stroke-dashoffset] duration-1000" />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center text-2xl font-bold tabular-nums ${textClass}`}>{pct}%</span>
    </div>
  );
}

export interface Segment { key: string; label: string; value: number; color: string }

/** Barra empilhada com legenda. Segmentos zerados não são desenhados, mas continuam na legenda com o valor 0. */
export function SegmentedBar({ segments, label }: { segments: Segment[]; label: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div>
      <div role="img" aria-label={label} className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-brand-100">
        {segments.filter((s) => s.value > 0).map((s) => (
          <span key={s.key} title={`${s.label}: ${s.value}`} className="block h-full first:rounded-l-full last:rounded-r-full" style={{ flexGrow: s.value, background: s.color }} />
        ))}
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {segments.map((s) => (
          <li key={s.key} className={`flex items-center justify-between gap-3 ${s.value === 0 ? 'text-muted' : 'text-ops-ink'}`}>
            <span className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full" style={{ background: s.color }} />{s.label}</span>
            <span className="font-semibold tabular-nums">{s.value}{total > 0 && s.value > 0 && <span className="ml-1.5 font-normal text-muted">{Math.round((s.value / total) * 100)}%</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
