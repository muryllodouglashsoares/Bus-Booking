import type { Trip } from '../../domain/types';
import { formatDay, formatTime } from '../../domain/format';
import { formatPhoneDisplay } from '../../domain/validators';

interface Props {
  trip: Trip;
  bus?: { label: string; category: string } | null;
  seats: readonly number[];
  passengerName?: string;
  phone?: string;
}

/** Resumo reutilizado na seleção, no formulário e na confirmação. */
export function BookingSummary({ trip, bus, seats, passengerName, phone }: Props) {
  const rows: Array<[string, string]> = [
    ['Origem', trip.origin],
    ['Destino', trip.destination],
    ['Data', formatDay(trip.departureAt)],
    ['Partida', formatTime(trip.departureAt)],
  ];
  if (trip.arrivalAt) rows.push(['Chegada prevista', formatTime(trip.arrivalAt)]);
  if (bus) rows.push(['Ônibus', `${bus.label} · ${bus.category}`]);
  rows.push(['Assentos', seats.length ? [...seats].sort((a, b) => a - b).join(', ') : 'Nenhum selecionado']);
  if (passengerName) rows.push(['Responsável', passengerName]);
  if (phone) rows.push(['Telefone', formatPhoneDisplay(phone)]);

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="text-right font-semibold text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
