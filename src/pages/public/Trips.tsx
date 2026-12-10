import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TripListing } from '../../domain/types';
import { db } from '../../services/firebase';
import { searchTrips } from '../../services/trips';
import { SearchForm } from '../../components/trips/SearchForm';
import { TripRow } from '../../components/trips/TripRow';
import { Alert } from '../../components/ui/Alert';
import { LinkButton } from '../../components/ui/Button';
import { Skeleton } from '../../components/admin/Skeleton';

export function Trips() {
  const [params] = useSearchParams();
  const origin = params.get('origem') ?? '';
  const destination = params.get('destino') ?? '';
  const date = params.get('data') ?? '';
  const hasFilters = Boolean(origin || destination || date);

  const [state, setState] = useState<{ loading: boolean; error: string | null; listings: TripListing[] }>({
    loading: true, error: null, listings: [],
  });

  useEffect(() => {
    let alive = true;
    setState({ loading: true, error: null, listings: [] });
    searchTrips(db, { origin, destination, date })
      .then((listings) => alive && setState({ loading: false, error: null, listings }))
      .catch(() => alive && setState({ loading: false, error: 'Não foi possível carregar as viagens. Tente novamente em instantes.', listings: [] }));
    return () => { alive = false; };
  }, [origin, destination, date]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-brand-800">Viagens programadas</h1>
      <div className="mt-6 rounded-lg border border-line bg-surface p-5">
        <SearchForm key={`${origin}|${destination}|${date}`} initial={{ origin, destination, date }} />
      </div>

      <section className="mt-8" aria-live="polite" aria-busy={state.loading}>
        {state.loading && (
          <div className="rounded-lg border border-line bg-surface px-5">
            <span className="sr-only">Buscando viagens…</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="grid gap-4 border-b border-line py-5 last:border-b-0 sm:grid-cols-[9rem_1fr_auto] sm:items-center">
                <div className="space-y-2"><Skeleton className="h-8 w-24" /><Skeleton className="h-4 w-28" /></div>
                <div className="space-y-2"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>
                <Skeleton className="h-11 w-40" />
              </div>
            ))}
          </div>
        )}
        {state.error && <Alert tone="error">{state.error}</Alert>}
        {!state.loading && !state.error && state.listings.length === 0 && (
          <div className="rounded-lg border border-line bg-surface p-6">
            <p className="text-lg font-semibold text-ink">{hasFilters ? 'Nenhuma viagem com esses filtros' : 'Nenhuma viagem aberta no momento'}</p>
            <p className="mt-1 max-w-[56ch] text-muted">
              {hasFilters
                ? 'Só aparecem viagens abertas a novas reservas. Tente outra data ou veja todas as viagens programadas.'
                : 'Ainda não há viagens abertas a novas reservas. Volte em breve: as novas viagens aparecem aqui assim que forem programadas.'}
            </p>
            {hasFilters && <LinkButton to="/viagens" variant="secondary" size="sm" className="mt-4">Limpar filtros</LinkButton>}
          </div>
        )}
        {state.listings.length > 0 && (
          <ul className="rounded-lg border border-line bg-surface px-5">
            {state.listings.map((l) => <TripRow key={l.trip.id} listing={l} />)}
          </ul>
        )}
      </section>
    </div>
  );
}
