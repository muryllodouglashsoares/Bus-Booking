import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TripListing } from '../../domain/types';
import { db } from '../../services/firebase';
import { searchTrips } from '../../services/trips';
import { SearchForm } from '../../components/trips/SearchForm';
import { TripRow } from '../../components/trips/TripRow';
import { Alert } from '../../components/ui/Alert';

export function Trips() {
  const [params] = useSearchParams();
  const origin = params.get('origem') ?? '';
  const destination = params.get('destino') ?? '';
  const date = params.get('data') ?? '';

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
        {state.loading && <p className="text-muted">Buscando viagens…</p>}
        {state.error && <Alert tone="error">{state.error}</Alert>}
        {!state.loading && !state.error && state.listings.length === 0 && (
          <div className="rounded-lg border border-dashed border-line bg-surface p-8 text-center">
            <p className="text-lg font-semibold text-ink">Nenhuma viagem encontrada</p>
            <p className="mt-1 text-muted">Tente outra data ou remova algum filtro. Só aparecem viagens abertas a novas reservas.</p>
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
