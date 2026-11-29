import type { SVGProps } from 'react';
import { COMPANY } from '../../config';

/**
 * Marca da Rota Certa: um "R" traçado como rota. A haste e a barriga são a estrada; a perna é o trecho final
 * em âmbar e o ponto é o destino. Dois valores de cor (corpo e âmbar), traço único, legível a 16 px.
 * O corpo usa `currentColor`: branco sobre fundos escuros, azul-marinho sobre fundos claros.
 */
export function LogoMark(p: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" width={36} height={36} aria-hidden="true" {...p}>
      <path d="M15 38V11h11.5a7.7 7.7 0 0 1 0 15.4H15" fill="none" stroke="currentColor" strokeWidth={5.6} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M25.5 27 30 32.6" fill="none" stroke="#f2a900" strokeWidth={5.6} strokeLinecap="round" />
      <circle cx="36.4" cy="38.6" r="3.3" fill="#f2a900" />
    </svg>
  );
}

/** Marca + nome. O nome é texto real (acessível e selecionável), em uma só cor. */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="text-xl font-extrabold leading-none tracking-tight">{COMPANY.name}</span>
    </span>
  );
}
