import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../domain/format';
import type { Bus, Trip } from '../../domain/types';
import { db } from '../../services/firebase';
import { countConfirmedReservations, listAllBuses, listTripsAdmin } from '../../services/admin';
import { countOccupiedSeats } from '../../services/seats';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { situationLabel, situationTone, tripSituation } from './tripStatus';

interface Row { trip: Trip; bus: Bus | undefined; reservations: number; available: number | null }

export function Dashboard() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [trips, buses] = await Promise.all([listTripsAdmin(db, 60), listAllBuses(db)]);
        const busById = new Map(buses.map((b) => [b.id, b]));
        const result = await Promise.all(
          trips.map(async (trip): Promise<Row> => {
            const bus = busById.get(trip.busId);
            const [reservations, occupied] = await Promise.all([countConfirmedReservations(db, trip.id), countOccupiedSeats(db, trip.id)]);
            return { trip, bus, reservations, available: bus ? Math.max(bus.seatNumbers.length - occupied, 0) : null };
          }),
        );
        if (alive) setRows(result);
      } catch {
        if (alive) setError('Não foi possível carregar o painel.');
      }
    })();
    return () => { alive = false; };
  }, []);

  return (
    <div>
      <h1 className="text-3xl font-bold text-brand-800">Painel</h1>
      <p className="mt-1 text-muted">Viagens, reservas confirmadas e assentos vagos.</p>

      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}
      {!rows && !error && <p className="mt-6 text-muted">Carregando…</p>}
      {rows && rows.length === 0 && (
        <div className="mt-6 rounded-lg border border-dashed border-line bg-surface p-8 text-center">
          <p className="font-semibold">Nenhuma viagem cadastrada.</p>
          <p className="mt-1 text-muted">Cadastre um ônibus e um motorista e depois crie a primeira viagem.</p>
          <Link to="/admin/viagens/nova" className="mt-3 inline-block font-semibold text-brand-700 underline">Cadastrar viagem</Link>
        </div>
      )}
      {rows && rows.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-line bg-brand-50 text-brand-800">
              <tr>
                <th scope="col" className="px-4 py-3">Partida</th>
                <th scope="col" className="px-4 py-3">Rota</th>
                <th scope="col" className="px-4 py-3">Situação</th>
                <th scope="col" className="px-4 py-3 text-right">Reservas</th>
                <th scope="col" className="px-4 py-3 text-right">Vagos</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ trip, reservations, available, bus }) => {
                const s = tripSituation(trip);
                return (
                  <tr key={trip.id} className="border-b border-line last:border-b-0">
                    <td className="px-4 py-3 tabular-nums">{formatDateTime(trip.departureAt)}</td>
                    <td className="px-4 py-3 font-semibold">{trip.origin} → {trip.destination}</td>
                    <td className="px-4 py-3"><Badge tone={situationTone[s]}>{situationLabel[s]}</Badge></td>
                    <td className="px-4 py-3 text-right tabular-nums">{reservations}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{available ?? '—'}{bus ? ` / ${bus.seatNumbers.length}` : ''}</td>
                    <td className="px-4 py-3 text-right"><Link className="font-semibold text-brand-700 underline" to={`/admin/viagens/${trip.id}/reservas`}>Ver mapa</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
