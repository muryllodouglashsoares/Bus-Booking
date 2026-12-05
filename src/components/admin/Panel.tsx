import type { ReactNode } from 'react';

interface PanelProps {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  /** Remove o espaçamento interno (tabelas e listas ocupam a largura toda). */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}

/** Superfície padrão da área administrativa: cartão branco com borda discreta e sombra suave. */
export function Panel({ title, description, action, flush = false, className = '', children }: PanelProps) {
  return (
    <section className={`rounded-lg border border-line bg-surface shadow-card ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            {title && <h2 className="text-base font-bold text-ops-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}
