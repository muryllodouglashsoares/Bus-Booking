/** Ocupação dos assentos: barra fina com "ocupados / total". O texto carrega a informação; a barra reforça; passa para âmbar quando a viagem está quase lotada (90% ou mais), único caso em que a cor carrega informação. */
export function OccupancyBar({ occupied, total, className = '' }: { occupied: number; total: number; className?: string }) {
  const pct = total > 0 ? Math.min(Math.round((occupied / total) * 100), 100) : 0;
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-semibold tabular-nums text-ops-ink">{occupied}<span className="font-medium text-muted"> / {total} assentos</span></span>
        <span className="tabular-nums text-muted">{pct}%</span>
      </div>
      <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-brand-100">
        <div className={`h-full rounded-full transition-[width] duration-700 ${pct >= 90 ? 'bg-accent-600' : 'bg-ops-cyan-dark'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
