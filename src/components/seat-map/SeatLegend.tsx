import { LockIcon } from '../ui/Icons';

/** Legenda simples: somente os dois estados de disponibilidade. */
export function SeatLegend() {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink" aria-label="Legenda do mapa de assentos">
      <li className="flex items-center gap-2">
        <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-t-md rounded-b-sm border-2 border-seat-free-border bg-surface" />
        Vago
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-t-md rounded-b-sm bg-seat-occupied-bg text-seat-occupied-fg">
          <LockIcon width={12} height={12} />
        </span>
        Ocupado
      </li>
    </ul>
  );
}
