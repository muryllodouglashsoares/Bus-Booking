import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

const cls = (tone: 'default' | 'danger') =>
  `inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-sm font-semibold transition-colors md:size-9 md:px-0 ${
    tone === 'danger' ? 'text-danger hover:bg-danger-bg' : 'text-brand-700 hover:bg-brand-50 hover:text-ops-cyan-dark'
  }`;

/** Ação de linha: só o ícone a partir de `md` (com dica de ferramenta); em telas pequenas mostra também o texto. */
export function RowActionLink({ label, children, ...props }: LinkProps & { label: string; children: ReactNode }) {
  return <Link title={label} aria-label={label} className={cls('default')} {...props}>{children}<span className="md:sr-only">{label}</span></Link>;
}

export function RowActionButton({ label, tone = 'default', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'default' | 'danger'; children: ReactNode }) {
  return <button type="button" title={label} aria-label={label} className={cls(tone)} {...props}>{children}<span className="md:sr-only">{label}</span></button>;
}
