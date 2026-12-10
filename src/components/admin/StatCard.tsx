import type { ReactNode } from 'react';
import { TrendingDownIcon, TrendingUpIcon } from '../ui/Icons';

/**
 * Faixa de indicadores: uma única superfície dividida em células por filetes, em vez de quatro cartões soltos.
 * É uma leitura de operação (como o quadro de um terminal), não uma grade de widgets. Cada célula é um `<StatCard>`.
 */
export function StatStrip({ className = 'grid-cols-2 xl:grid-cols-4', children }: { className?: string; children: ReactNode }) {
  return <div className={`grid gap-px overflow-hidden rounded-lg border border-line bg-line shadow-card ${className}`}>{children}</div>;
}

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: ReactNode;
  /** Variação percentual em relação ao período anterior. Omitir quando não houver base de comparação. */
  trendPct?: number | null;
  trendLabel?: string;
  children?: ReactNode;
}

/** Célula da faixa: rótulo, número em destaque e uma linha de contexto. Sem ícone decorativo: o rótulo já diz o que é. */
export function StatCard({ label, value, hint, trendPct, trendLabel = 'vs. 7 dias anteriores', children }: StatCardProps) {
  const up = (trendPct ?? 0) >= 0;
  return (
    <div className="bg-surface px-5 py-4">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight text-ops-ink">{value}</p>
      {trendPct != null && (
        <p className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold ${up ? 'text-success' : 'text-danger'}`}>
          {up ? <TrendingUpIcon width={14} height={14} /> : <TrendingDownIcon width={14} height={14} />}
          {up ? '+' : ''}{trendPct}% <span className="font-medium text-muted">{trendLabel}</span>
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {children}
    </div>
  );
}
