import type { ReactNode } from 'react';

/**
 * Tabela responsiva: a partir de `md` é uma tabela comum; abaixo disso cada linha vira um cartão em que cada
 * célula mostra seu rótulo (data-label). Assim nada é cortado nem exige rolagem horizontal.
 */
export function DataTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-card">
      <table aria-label={label} className="w-full border-collapse text-left text-sm max-md:block">{children}</table>
    </div>
  );
}

export const THead = ({ children }: { children: ReactNode }) => (
  <thead className="border-b border-line bg-ops-bg/70 max-md:hidden"><tr>{children}</tr></thead>
);

export function Th({ children, align = 'left', srOnly = false }: { children: ReactNode; align?: 'left' | 'right'; srOnly?: boolean }) {
  return (
    <th scope="col" className={`px-4 py-3 text-xs font-semibold text-muted ${align === 'right' ? 'text-right' : ''}`}>
      {srOnly ? <span className="sr-only">{children}</span> : children}
    </th>
  );
}

export const TBody = ({ children }: { children: ReactNode }) => <tbody className="max-md:block">{children}</tbody>;

export const Tr = ({ children, muted = false }: { children: ReactNode; muted?: boolean }) => (
  <tr className={`border-b border-line transition-colors last:border-b-0 hover:bg-ops-bg/60 max-md:flex max-md:flex-col max-md:gap-2 max-md:p-4 ${muted ? 'text-muted' : ''}`}>{children}</tr>
);

interface TdProps {
  children: ReactNode;
  /** Rótulo mostrado ao lado do valor em telas pequenas. Sem rótulo, a célula ocupa a linha inteira (identificação da linha). */
  label?: string;
  align?: 'left' | 'right';
  className?: string;
}

export function Td({ children, label, align = 'left', className = '' }: TdProps) {
  return (
    <td
      data-label={label}
      className={`px-4 py-3.5 align-middle md:before:hidden ${align === 'right' ? 'md:text-right' : ''} ${
        label ? 'max-md:flex max-md:items-center max-md:justify-between max-md:gap-4 max-md:p-0 before:text-xs before:font-semibold before:text-muted before:content-[attr(data-label)]' : 'max-md:p-0'
      } ${className}`}
    >
      {children}
    </td>
  );
}
