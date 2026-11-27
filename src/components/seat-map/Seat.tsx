import type { CSSProperties } from 'react';
import { CheckIcon, LockIcon } from '../ui/Icons';

export type SeatAvailability = 'free' | 'occupied';

interface SeatProps {
  number: number;
  availability: SeatAvailability;
  /** Destaque temporário da seleção do usuário. NÃO é um estado de disponibilidade. */
  selected?: boolean;
  /** No painel administrativo, assentos ocupados podem ser clicados para ver os detalhes da reserva. */
  inspectable?: boolean;
  inspected?: boolean;
  onClick?: () => void;
  style?: CSSProperties;
}

export function Seat({ number, availability, selected = false, inspectable = false, inspected = false, onClick, style }: SeatProps) {
  const occupied = availability === 'occupied';
  const label = `Assento ${number}, ${occupied ? 'ocupado' : 'vago'}${selected ? ', selecionado' : ''}`;

  // Cor nunca é o único sinal: ocupado tem ícone de cadeado; selecionado tem ícone de confirmação.
  const look = occupied
    ? 'border-transparent bg-seat-occupied-bg text-seat-occupied-fg'
    : selected
      ? 'border-accent-600 bg-accent-500 text-brand-900 font-bold'
      : 'border-seat-free-border bg-surface text-brand-800 hover:bg-brand-50';

  return (
    <button
      type="button"
      style={style}
      aria-label={label}
      aria-pressed={occupied ? undefined : selected}
      disabled={occupied && !inspectable}
      onClick={onClick}
      className={`relative flex h-11 w-11 items-center justify-center rounded-t-lg rounded-b-sm border-2 text-sm font-semibold transition-colors ${look} ${
        occupied && !inspectable ? 'cursor-not-allowed' : 'cursor-pointer'
      } ${inspected ? 'ring-2 ring-brand-700 ring-offset-2' : ''}`}
    >
      {occupied ? <LockIcon width={16} height={16} /> : selected ? <CheckIcon width={18} height={18} /> : null}
      <span className={occupied || selected ? 'sr-only' : ''}>{number}</span>
      {(occupied || selected) && (
        <span aria-hidden className="absolute bottom-0.5 right-1 text-[10px] leading-none">{number}</span>
      )}
    </button>
  );
}
