import type { TripListing } from '../../domain/types';
import { formatDay, formatTime } from '../../domain/format';
import { Badge } from '../ui/Badge';
import { BusIcon } from '../ui/Icons';
import { LinkButton } from '../ui/Button';

export function TripRow({ listing }: { listing: TripListing }) {
  const { trip, bus, available, total } = listing;
  const soldOut = available === 0;
  const lowSeats = available > 0 && available <= 5;
  const occupiedPct = total > 0 ? Math.round(((total - available) / total) * 100) : 0;

  return (
    <li className="grid gap-4 border-b border-line py-5 last:border-b-0 sm:grid-cols-[9rem_1fr_auto] sm:items-center">
      <div>
        <p className="text-3xl font-bold tabular-nums text-brand-800">{formatTime(trip.departureAt)}</p>
        <p className="text-sm text-muted first-letter:uppercase">{formatDay(trip.departureAt)}</p>
        {trip.arrivalAt && <p className="text-sm text-muted">Chegada prevista {formatTime(trip.arrivalAt)}</p>}
      </div>

      <div className="min-w-0">
        {/* Origem e destino na linguagem de rota: anel na partida, ponto âmbar na chegada (mesmos marcadores do painel e do login). */}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-semibold text-ink">
          <span>{trip.origin}</span>
          <span aria-hidden className="flex w-16 shrink-0 items-center">
            <span className="size-2.5 shrink-0 rounded-full border-2 border-brand-700" />
            <span className="h-0.5 flex-1 bg-brand-300" />
            <span className="size-2.5 shrink-0 rounded-full bg-accent-500" />
          </span>
          <span className="sr-only">para</span>
          <span>{trip.destination}</span>
        </p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted"><BusIcon /> {bus.label} · {bus.category}</p>
        <div className="mt-3 flex max-w-xs items-center gap-3">
          <div aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-100">
            <div className={`h-full rounded-full ${lowSeats || soldOut ? 'bg-accent-600' : 'bg-brand-700'}`} style={{ width: `${occupiedPct}%` }} />
          </div>
          <span className="whitespace-nowrap text-sm tabular-nums text-muted">{available} de {total} assentos vagos</span>
        </div>
        {/* Só exceções ganham selo: "aberta para reservas" valia para quase toda linha e não informava nada. */}
        {(soldOut || lowSeats) && (
          <div className="mt-2">{soldOut ? <Badge tone="danger">Lotada</Badge> : <Badge tone="warning">Últimas vagas</Badge>}</div>
        )}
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
