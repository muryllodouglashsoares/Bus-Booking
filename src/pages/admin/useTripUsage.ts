import { useEffect, useState } from 'react';
import type { Trip } from '../../domain/types';
import { listTripsAdmin } from '../../services/admin';
import { db } from '../../services/firebase';
import { isUpcoming, tripSituation } from './tripStatus';

export interface TripUsage {
  /** Viagens futuras (que ainda vão partir) por ônibus. */
  byBus: Map<string, number>;
  /** Viagens futuras por motorista. */
  byDriver: Map<string, number>;
}

/** Quantas viagens futuras cada ônibus e cada motorista têm. Retorna null enquanto carrega ou se a consulta falhar (o dado é complementar). */
export function useTripUsage(): TripUsage | null {
  const [usage, setUsage] = useState<TripUsage | null>(null);
  useEffect(() => {
    let alive = true;
    listTripsAdmin(db)
      .then((trips: Trip[]) => {
        const now = new Date();
        const byBus = new Map<string, number>();
        const byDriver = new Map<string, number>();
        for (const t of trips) {
          if (!isUpcoming(tripSituation(t, now))) continue;
          byBus.set(t.busId, (byBus.get(t.busId) ?? 0) + 1);
          byDriver.set(t.driverId, (byDriver.get(t.driverId) ?? 0) + 1);
        }
        if (alive) setUsage({ byBus, byDriver });
      })
      .catch(() => { /* informação complementar: sem ela a tela continua funcionando */ });
    return () => { alive = false; };
  }, []);
  return usage;
}
