import type { ReactNode } from 'react';
import { TrendingDownIcon, TrendingUpIcon } from '../ui/Icons';

const tones = {
  navy: 'bg-brand-50 text-ops-800',
  cyan: 'bg-ops-cyan-soft text-ops-cyan-dark',
  blue: 'bg-info-bg text-info',
  green: 'bg-success-bg text-success',
  amber: 'bg-accent-100 text-accent-600',
} as const;

export interface StatCardProps {
  icon: ReactNode;
  label: string;
  value: string | number;
  hint?: ReactNode;
  tone?: keyof typeof tones;
  /** Variação percentual em relação ao período anterior. Omitir quando não houver base de comparação. */
  trendPct?: number | null;
  trendLabel?: string;
  /** Posição na fileira, usada só para escalonar a entrada. */
  index?: number;
  compact?: boolean;
  children?: ReactNode;
}

/** Indicador: ícone, número em destaque, descrição auxiliar e, quando houver dados, comparação com o período anterior. */
export function StatCard({ icon, label, value, hint, tone = 'navy', trendPct, trendLabel = 'vs. 7 dias anteriores', index = 0, compact = false, children }: StatCardProps) {
  const up = (trendPct ?? 0) >= 0;
  return (
    <div
      className={`animate-rise rounded-lg border border-line bg-surface shadow-card ${compact ? 'p-4' : 'p-5'}`}
      style={{ animationDelay: `${index * 70}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-muted">{label}</p>
        <span aria-hidden className={`flex size-9 shrink-0 items-center justify-center rounded-md ${tones[tone]}`}>{icon}</span>
      </div>
      <p className={`mt-2 font-bold tabular-nums tracking-tight text-ops-ink ${compact ? 'text-2xl' : 'text-3xl'}`}>{value}</p>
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
