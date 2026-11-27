import { gridColumn, gridTracks } from '../../domain/layout';
import type { BusLayout, StructureKind } from '../../domain/types';
import { SteeringIcon } from '../ui/Icons';
import { Seat } from './Seat';
import { SeatLegend } from './SeatLegend';

interface SeatMapProps {
  layout: BusLayout;
  occupied: ReadonlySet<number>;
  selected?: ReadonlySet<number>;
  /** Mapa público: marcar/desmarcar assentos vagos. */
  onToggle?: (seat: number) => void;
  /** Mapa administrativo: clicar em um assento ocupado para ver a reserva. */
  onInspectOccupied?: (seat: number) => void;
  inspectedSeat?: number | null;
}

const structureLabel: Record<StructureKind, string> = { driver: 'Motorista', door: 'Porta', stairs: 'Escada' };

/**
 * Mapa superior do ônibus, construído dinamicamente a partir do layout salvo no banco:
 * frente, cabine do motorista, corredor, fileiras e numeração individual.
 */
export function SeatMap({ layout, occupied, selected, onToggle, onInspectOccupied, inspectedSeat = null }: SeatMapProps) {
  const tracks = gridTracks(layout)
    .map((t) => (t === 'aisle' ? 'var(--aisle-size)' : 'var(--seat-size)'))
    .join(' ');

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="w-full overflow-x-auto pb-2">
        <div
          role="group"
          aria-label="Mapa de assentos do ônibus"
          className="mx-auto w-fit rounded-t-[56px] rounded-b-2xl border-2 border-brand-700 bg-surface px-5 pb-6 pt-4"
          style={{ ['--seat-size' as string]: '2.75rem', ['--aisle-size' as string]: '1.75rem' }}
        >
          <div className="mb-4 flex flex-col items-center gap-1">
            <div aria-hidden className="h-2 w-3/4 rounded-full bg-brand-100" />
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Frente do ônibus</span>
          </div>

          <div className="grid gap-x-2 gap-y-2" style={{ gridTemplateColumns: tracks, gridAutoRows: 'var(--seat-size)' }}>
            {layout.structure.map((item, i) => (
              <div
                key={`${item.kind}-${i}`}
                title={structureLabel[item.kind]}
                className="flex flex-col items-center justify-center rounded-md border border-dashed border-brand-300 bg-brand-50 text-[10px] font-semibold uppercase text-brand-700"
                style={{ gridRow: item.row + 1, gridColumn: gridColumn(layout, item.col) }}
              >
                {item.kind === 'driver' ? <SteeringIcon width={16} height={16} /> : null}
                <span>{structureLabel[item.kind]}</span>
              </div>
            ))}

            {layout.seats.map((seat) => {
              const isOccupied = occupied.has(seat.number);
              return (
                <Seat
                  key={seat.number}
                  number={seat.number}
                  availability={isOccupied ? 'occupied' : 'free'}
                  selected={!isOccupied && Boolean(selected?.has(seat.number))}
                  inspectable={isOccupied && Boolean(onInspectOccupied)}
                  inspected={inspectedSeat === seat.number}
                  onClick={() => (isOccupied ? onInspectOccupied?.(seat.number) : onToggle?.(seat.number))}
                  style={{ gridRow: seat.row + 1, gridColumn: gridColumn(layout, seat.col) }}
                />
              );
            })}
          </div>
        </div>
      </div>
      <SeatLegend />
    </div>
  );
}
