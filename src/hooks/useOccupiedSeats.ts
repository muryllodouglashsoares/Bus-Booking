import { useEffect, useState } from 'react';
import { db } from '../services/firebase';
import { subscribeOccupiedSeats } from '../services/seats';

interface State {
  occupied: ReadonlySet<number>;
  ready: boolean;
  error: string | null;
}

/** Assentos ocupados de uma viagem, atualizados em tempo real pelo Firestore (estado confirmado no banco). */
export function useOccupiedSeats(tripId: string | undefined): State {
  const [state, setState] = useState<State>({ occupied: new Set(), ready: false, error: null });

  useEffect(() => {
    if (!tripId) return;
    setState({ occupied: new Set(), ready: false, error: null });
    return subscribeOccupiedSeats(
      db,
      tripId,
      (numbers) => setState({ occupied: new Set(numbers), ready: true, error: null }),
      () => setState((s) => ({ ...s, error: 'Não foi possível atualizar o mapa em tempo real. Recarregue a página.' })),
    );
  }, [tripId]);

  return state;
}
