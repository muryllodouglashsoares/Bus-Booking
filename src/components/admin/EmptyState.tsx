import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  /** O próximo passo. Um estado vazio sem ação só descreve o problema; com ela, orienta. */
  action?: ReactNode;
  /** Versão enxuta, para dentro de painéis (que já têm borda própria). */
  compact?: boolean;
}

/** Alinhado à esquerda, como o resto do painel: diz o que falta, por quê e o que fazer, sem moldura tracejada nem ícone em bolha. */
export function EmptyState({ title, description, icon, action, compact = false }: EmptyStateProps) {
  return (
    <div className={`flex items-start gap-4 ${compact ? 'py-2' : 'rounded-lg border border-line bg-surface px-6 py-8'}`}>
      {icon && <span aria-hidden className="mt-0.5 shrink-0 text-ops-cyan-dark">{icon}</span>}
      <div className="min-w-0">
        <p className="font-semibold text-ops-ink">{title}</p>
        {description && <p className="mt-1 max-w-[52ch] text-sm text-muted">{description}</p>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}
