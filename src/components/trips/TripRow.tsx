import type { TripListing } from '../../domain/types';
import { formatDay, formatTime } from '../../domain/format';
import { Badge } from '../ui/Badge';
import { ArrowIcon, BusIcon } from '../ui/Icons';
import { LinkButton } from '../ui/Button';

export function TripRow({ listing }: { listing: TripListing }) {
  const { trip, bus, available, total } = listing;
  const soldOut = available === 0;
  const lowSeats = available > 0 && available <= 5;

  return (
    <li className="grid gap-4 border-b border-line py-5 last:border-b-0 sm:grid-cols-[9rem_1fr_auto] sm:items-center">
      <div>
        <p className="text-3xl font-bold tabular-nums text-brand-800">{formatTime(trip.departureAt)}</p>
        <p className="text-sm capitalize text-muted">{formatDay(trip.departureAt)}</p>
        {trip.arrivalAt && <p className="text-sm text-muted">Chegada prevista {formatTime(trip.arrivalAt)}</p>}
      </div>

      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-ink">
          <span>{trip.origin}</span>
          <ArrowIcon className="text-muted" />
          <span className="sr-only">para</span>
          <span>{trip.destination}</span>
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5"><BusIcon /> {bus.label} · {bus.category}</span>
          <span>{available} de {total} assentos vagos</span>
        </p>
        <div className="mt-2">
          {soldOut ? <Badge tone="danger">Lotada</Badge> : lowSeats ? <Badge tone="warning">Últimas vagas</Badge> : <Badge tone="success">Aberta para reservas</Badge>}
        </div>
      </div>

      <div className="sm:text-right">
        {soldOut ? (
          <span className="text-sm font-semibold text-muted">Sem assentos disponíveis</span>
        ) : (
          <LinkButton to={`/viagens/${trip.id}`}>Escolher assentos</LinkButton>
        )}
      </div>
    </li>
  );
}
