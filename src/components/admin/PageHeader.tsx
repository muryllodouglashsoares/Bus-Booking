import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from '../ui/Icons';

/** Elemento do cabeçalho fixo do layout onde cada página escreve seu título, descrição e ações. */
export const PageHeaderSlotContext = createContext<HTMLElement | null>(null);

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  back?: { to: string; label: string };
  actions?: ReactNode;
}

/** Cabeçalho contextual da página. Renderiza dentro da barra superior do AdminLayout (ou no lugar, se usado fora dele). */
export function PageHeader({ title, description, back, actions }: PageHeaderProps) {
  const slot = useContext(PageHeaderSlotContext);
  const content = (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="mb-0.5 inline-flex items-center gap-1 rounded-sm text-sm font-semibold text-brand-700 transition-colors hover:text-ops-cyan-dark">
            <ArrowLeftIcon width={14} height={14} />{back.label}
          </Link>
        )}
        <h1 className="truncate text-xl font-bold leading-tight tracking-tight text-ops-ink sm:text-2xl">{title}</h1>
        {description && <p className="mt-0.5 max-w-prose text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
  return slot ? createPortal(content, slot) : content;
}
