import type { ReactNode } from 'react';
import { InboxIcon } from '../ui/Icons';

interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  /** Versão enxuta, para dentro de painéis. */
  compact?: boolean;
}

export function EmptyState({ title, description, icon, action, compact = false }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center rounded-lg border border-dashed border-ops-line-strong bg-surface text-center ${compact ? 'px-4 py-8' : 'px-6 py-14'}`}>
      <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-ops-cyan-soft text-ops-cyan-dark">{icon ?? <InboxIcon width={22} height={22} />}</span>
      <p className="mt-4 font-semibold text-ops-ink">{title}</p>
      {description && <p className="mt-1 max-w-[46ch] text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
