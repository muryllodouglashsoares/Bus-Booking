import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAdminUid } from '../../auth/AuthContext';
import { formatDateTime } from '../../domain/format';
import { formatPhoneDisplay } from '../../domain/validators';
import type { Bus, Reservation, Trip } from '../../domain/types';
import { useOccupiedSeats } from '../../hooks/useOccupiedSeats';
import { cancelReservation, getTripAdmin, listAllBuses, subscribeTripReservations } from '../../services/admin';
import { db } from '../../services/firebase';
import { SeatMap } from '../../components/seat-map/SeatMap';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

/**
 * Mapa administrativo: também mostra somente Vago e Ocupado.
 * Reservas canceladas aparecem apenas no histórico abaixo, nunca como estado do assento.
 */
export function TripReservations() {
  const { tripId } = useParams();
  const uid = useAdminUid();
  const { occupied, ready, error: seatsError } = useOccupiedSeats(tripId);

  const [trip, setTrip] = useState<Trip | null>(null);
  const [bus, setBus] = useState<Bus | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inspected, setInspected] = useState<number | null>(null);
  const [toCancel, setToCancel] = useState<Reservation | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    (async () => {
      try {
        const t = await getTripAdmin(db, tripId);
        const buses = await listAllBuses(db);
        if (!alive) return;
        if (!t) return setLoadError('Viagem não encontrada.');
        setTrip(t);
        setBus(buses.find((b) => b.id === t.busId) ?? null);
      } catch {
        if (alive) setLoadError('Não foi possível carregar a viagem.');
      }
    })();
    const unsubscribe = subscribeTripReservations(db, tripId, setReservations, () => setLoadError('Não foi possível carregar as reservas.'));
    return () => { alive = false; unsubscribe(); };
  }, [tripId]);

  const confirmed = useMemo(() => reservations.filter((r) => r.status === 'confirmed'), [reservations]);
  const history = useMemo(() => reservations.filter((r) => r.status === 'cancelled'), [reservations]);
  const inspectedReservation = inspected == null ? null : confirmed.find((r) => r.seats.includes(inspected)) ?? null;

  async function confirmCancel() {
    if (!toCancel) return;
    setBusy(true);
    try {
      await cancelReservation(db, uid, toCancel.id);
      setMessage({ tone: 'success', text: `Reserva ${toCancel.code} cancelada. Os assentos foram liberados.` });
      setInspected(null);
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não foi possível cancelar a reserva.' });
    } finally {
      setBusy(false);
      setToCancel(null);
    }
  }

  if (loadError && !trip) return <Alert tone="error">{loadError}</Alert>;
  if (!trip || !bus) return <p className="text-muted">Carregando…</p>;

  return (
    <div>
      <Link to="/admin/viagens" className="text-sm font-semibold text-brand-700 underline">← Viagens</Link>
      <h1 className="mt-2 text-3xl font-bold text-brand-800">{trip.origin} → {trip.destination}</h1>
      <p className="text-muted">{formatDateTime(trip.departureAt)} · {bus.label} ({bus.plate})</p>

      <div className="mt-4 space-y-3" aria-live="polite">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        {(seatsError || loadError) && <Alert tone="error">{seatsError ?? loadError}</Alert>}
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_22rem]">
        <section aria-label="Mapa de assentos">
          {ready ? <SeatMap layout={bus.layout} occupied={occupied} onInspectOccupied={setInspected} inspectedSeat={inspected} /> : <p className="text-muted">Carregando mapa…</p>}
        </section>

        <aside className="h-fit rounded-lg border border-line bg-surface p-5" aria-labelledby="detalhe-titulo">
          <h2 id="detalhe-titulo" className="text-lg font-bold text-brand-800">Detalhes do assento</h2>
          {inspected == null && <p className="mt-2 text-sm text-muted">Selecione um assento ocupado no mapa para ver a reserva.</p>}
          {inspected != null && !inspectedReservation && <p className="mt-2 text-sm text-muted">Carregando reserva do assento {inspected}…</p>}
          {inspected != null && inspectedReservation && (
            <>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted">Assento</dt><dd className="text-right font-semibold">{inspected}</dd>
                <dt className="text-muted">Responsável</dt><dd className="text-right font-semibold">{inspectedReservation.passengerName}</dd>
                <dt className="text-muted">Telefone</dt><dd className="text-right font-semibold">{formatPhoneDisplay(inspectedReservation.phone)}</dd>
                <dt className="text-muted">Reserva</dt><dd className="text-right font-mono font-semibold">{inspectedReservation.code}</dd>
                <dt className="text-muted">Data da reserva</dt><dd className="text-right font-semibold">{inspectedReservation.createdAt ? formatDateTime(inspectedReservation.createdAt) : '—'}</dd>
                <dt className="text-muted">Situação</dt><dd className="text-right"><Badge tone="success">Confirmada</Badge></dd>
                <dt className="text-muted">Assentos da reserva</dt><dd className="text-right font-semibold">{inspectedReservation.seats.join(', ')}</dd>
              </dl>
              <p className="mt-2 break-all text-xs text-muted">ID: {inspectedReservation.id}</p>
              <Button variant="danger" className="mt-4 w-full" onClick={() => setToCancel(inspectedReservation)}>Cancelar reserva</Button>
            </>
          )}
        </aside>
      </div>

      <section className="mt-10" aria-labelledby="reservas-titulo">
        <h2 id="reservas-titulo" className="text-xl font-bold text-brand-800">Reservas ({confirmed.length} ativas)</h2>
        {confirmed.length === 0 ? <p className="mt-2 text-muted">Nenhuma reserva ativa nesta viagem.</p> : (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
            {confirmed.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-semibold">{r.passengerName} <span className="font-mono text-sm text-muted">{r.code}</span></p>
                  <p className="text-sm text-muted">{formatPhoneDisplay(r.phone)} · assentos {r.seats.join(', ')}</p>
                </div>
                <Button variant="secondary" onClick={() => setToCancel(r)}>Cancelar</Button>
              </li>
            ))}
          </ul>
        )}

        {history.length > 0 && (
          <>
            <h3 className="mt-8 text-lg font-bold text-brand-800">Histórico de cancelamentos</h3>
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface text-sm">
              {history.map((r) => (
                <li key={r.id} className="px-4 py-3">
                  <p className="font-semibold">{r.passengerName} <span className="font-mono text-muted">{r.code}</span> <Badge tone="danger">Cancelada</Badge></p>
                  <p className="text-muted">Assentos {r.seats.join(', ')} · cancelada em {r.cancelledAt ? formatDateTime(r.cancelledAt) : '—'}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <ConfirmDialog open={toCancel !== null} title="Cancelar reserva?" confirmLabel="Cancelar reserva" busy={busy}
        onConfirm={() => void confirmCancel()} onCancel={() => setToCancel(null)}>
        {toCancel && <p>A reserva {toCancel.code} de {toCancel.passengerName} (assentos {toCancel.seats.join(', ')}) será cancelada e todos os assentos voltarão a ficar vagos. O registro permanece para auditoria.</p>}
      </ConfirmDialog>
    </div>
  );
}
