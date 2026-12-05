import { gridColumn, gridTracks } from '../../domain/layout';
import type { BusLayout } from '../../domain/types';

/** Miniatura da disposição de assentos de um ônibus (identificação visual do veículo na frota). */
export function MiniSeatMap({ layout }: { layout: BusLayout }) {
  const tracks = gridTracks(layout).map((t) => (t === 'aisle' ? '0.375rem' : '0.5rem')).join(' ');
  return (
    <div aria-hidden className="inline-grid gap-[3px] rounded-t-xl rounded-b-md border border-ops-line-strong bg-ops-bg px-1.5 pb-1.5 pt-2.5" style={{ gridTemplateColumns: tracks, gridAutoRows: '0.5rem' }}>
      {layout.seats.map((s) => (
        <span key={s.number} className="rounded-[2px] bg-ops-800/80" style={{ gridRow: s.row, gridColumn: gridColumn(layout, s.col) }} />
      ))}
    </div>
  );
}
