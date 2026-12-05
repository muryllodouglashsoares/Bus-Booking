import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAdminUid } from '../../auth/AuthContext';
import { formatDateTime, normalizeText } from '../../domain/format';
import { formatPhoneDisplay } from '../../domain/validators';
import type { Bus, Reservation, Trip } from '../../domain/types';
import { useOccupiedSeats } from '../../hooks/useOccupiedSeats';
import { cancelReservation, getTripAdmin, listAllBuses, subscribeTripReservations } from '../../services/admin';
import { db } from '../../services/firebase';
import { SeatMap } from '../../components/seat-map/SeatMap';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button, LinkButton } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { BanIcon, CalendarIcon, PencilIcon, PercentIcon, TicketIcon, UsersIcon } from '../../components/ui/Icons';
import { DataTable, TBody, Td, Th, THead, Tr } from '../../components/admin/DataTable';
import { EmptyState } from '../../components/admin/EmptyState';
import { PageHeader } from '../../components/admin/PageHeader';
import { Panel } from '../../components/admin/Panel';
import { PlateChip } from '../../components/admin/PlateChip';
import { RowActionButton } from '../../components/admin/RowAction';
import { SearchInput } from '../../components/admin/SearchInput';
import { LoadingRegion, Skeleton, StatCardsSkeleton } from '../../components/admin/Skeleton';
import { StatCard } from '../../components/admin/StatCard';
import { situationLabel, situationTone, tripSituation } from './tripStatus';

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
  const [search, setSearch] = useState('');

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
  const visibleConfirmed = useMemo(() => {
    const q = normalizeText(search);
    const digits = search.replace(/\D/g, '');
    if (!q) return confirmed;
    return confirmed.filter((r) =>
      normalizeText(`${r.passengerName} ${r.code}`).includes(q) || (digits.length > 0 && r.phone.replace(/\D/g, '').includes(digits)));
  }, [confirmed, search]);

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

  const back = { to: '/admin/viagens', label: 'Viagens' };
  if (loadError && !trip) return <><PageHeader title="Mapa e reservas" back={back} /><Alert tone="error">{loadError}</Alert></>;
  if (!trip || !bus) {
    return (
      <>
        <PageHeader title="Mapa e reservas" back={back} />
        <LoadingRegion label="Carregando a viagem…"><div className="space-y-6"><StatCardsSkeleton /><Skeleton className="h-96" /></div></LoadingRegion>
      </>
    );
  }

  const situation = tripSituation(trip);
  const total = bus.seatNumbers.length;
  const taken = occupied.size;
  const pct = total > 0 ? Math.round((taken / total) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${trip.origin} → ${trip.destination}`}
        description={<span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1"><span className="tabular-nums">{formatDateTime(trip.departureAt)}</span><span>{bus.label}</span><PlateChip plate={bus.plate} /></span>}
        back={back}
        actions={<>
          <Badge dot tone={situationTone[situation]}>{situationLabel[situation]}</Badge>
          <LinkButton to={`/admin/viagens/${trip.id}/editar`} variant="secondary" size="sm"><PencilIcon width={16} height={16} />Editar viagem</LinkButton>
        </>}
      />

      <div aria-live="polite" className="space-y-3 empty:hidden">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        {(seatsError || loadError) && <Alert tone="error">{seatsError ?? loadError}</Alert>}
      </div>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard compact index={0} tone="cyan" label="Reservas ativas" value={confirmed.length} icon={<TicketIcon width={18} height={18} />} />
        <StatCard compact index={1} tone="navy" label="Assentos ocupados" value={ready ? taken : '—'} hint={`de ${total} assentos`} icon={<UsersIcon width={18} height={18} />} />
        <StatCard compact index={2} tone="green" label="Assentos vagos" value={ready ? Math.max(total - taken, 0) : '—'} icon={<CalendarIcon width={18} height={18} />} />
        <StatCard compact index={3} tone="blue" label="Ocupação" value={ready ? `${pct}%` : '—'} icon={<PercentIcon width={18} height={18} />} />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="Mapa de assentos" description="Selecione um assento ocupado para ver os dados da reserva.">
          <section aria-label="Mapa de assentos" className="rounded-lg bg-ops-bg p-4 sm:p-6">
            {ready ? <SeatMap layout={bus.layout} occupied={occupied} onInspectOccupied={setInspected} inspectedSeat={inspected} /> : <Skeleton className="mx-auto h-96 max-w-sm" />}
          </section>
        </Panel>

        <aside className="rounded-lg border border-line bg-surface p-5 shadow-card lg:sticky lg:top-28" aria-labelledby="detalhe-titulo">
          <h2 id="detalhe-titulo" className="text-base font-bold text-ops-ink">Detalhes do assento</h2>
          {inspected == null && <p className="mt-2 text-sm text-muted">Selecione um assento ocupado no mapa para ver a reserva.</p>}
          {inspected != null && !inspectedReservation && <p className="mt-2 text-sm text-muted">Carregando reserva do assento {inspected}…</p>}
          {inspected != null && inspectedReservation && (
            <>
              <div className="mt-4 flex items-center gap-3 rounded-md bg-ops-cyan-soft p-3">
                <span aria-hidden className="flex size-11 items-center justify-center rounded-md bg-ops-800 text-lg font-bold text-white tabular-nums">{inspected}</span>
                <div className="min-w-0"><p className="text-xs text-muted">Assento {inspected}</p><p className="truncate font-semibold text-ops-ink">{inspectedReservation.passengerName}</p><p className="text-sm tabular-nums text-muted">{formatPhoneDisplay(inspectedReservation.phone)}</p></div>
              </div>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
                <dt className="text-muted">Reserva</dt><dd className="text-right font-mono font-semibold">{inspectedReservation.code}</dd>
                <dt className="text-muted">Data da reserva</dt><dd className="text-right font-semibold">{inspectedReservation.createdAt ? formatDateTime(inspectedReservation.createdAt) : '—'}</dd>
                <dt className="text-muted">Situação</dt><dd className="text-right"><Badge dot tone="success">Confirmada</Badge></dd>
                <dt className="text-muted">Assentos da reserva</dt><dd className="text-right font-semibold">{inspectedReservation.seats.join(', ')}</dd>
              </dl>
              <p className="mt-3 break-all text-xs text-muted">ID: {inspectedReservation.id}</p>
              <Button variant="danger" className="mt-4 w-full" onClick={() => setToCancel(inspectedReservation)}><BanIcon width={18} height={18} />Cancelar reserva</Button>
            </>
          )}
        </aside>
      </div>

      <section aria-labelledby="reservas-titulo" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="reservas-titulo" className="text-base font-bold text-ops-ink">Reservas ({confirmed.length} ativas)</h2>
            <p className="text-sm text-muted">Passageiros com assentos confirmados nesta viagem.</p>
          </div>
          {confirmed.length > 0 && <SearchInput className="w-full sm:w-72" label="Buscar reserva por nome, telefone ou código" placeholder="Nome, telefone ou código" value={search} onChange={setSearch} />}
        </div>

        {confirmed.length === 0 ? (
          <EmptyState compact icon={<TicketIcon width={22} height={22} />} title="Nenhuma reserva ativa nesta viagem." description="As reservas feitas no site aparecem aqui assim que são confirmadas." />
        ) : visibleConfirmed.length === 0 ? (
          <EmptyState compact title="Nenhuma reserva encontrada." description="Nenhuma reserva corresponde à busca."
            action={<Button variant="secondary" size="sm" onClick={() => setSearch('')}>Limpar busca</Button>} />
        ) : (
          <DataTable label="Reservas ativas">
            <THead><Th>Passageiro</Th><Th>Telefone</Th><Th>Assentos</Th><Th align="right" srOnly>Ações</Th></THead>
            <TBody>
              {visibleConfirmed.map((r) => (
                <Tr key={r.id}>
                  <Td><p className="font-semibold text-ops-ink">{r.passengerName}</p><p className="font-mono text-xs text-muted">{r.code}</p></Td>
                  <Td label="Telefone"><span className="tabular-nums">{formatPhoneDisplay(r.phone)}</span></Td>
                  <Td label="Assentos"><span className="font-semibold tabular-nums">{r.seats.join(', ')}</span></Td>
                  <Td align="right"><RowActionButton tone="danger" label="Cancelar" onClick={() => setToCancel(r)}><BanIcon width={18} height={18} /></RowActionButton></Td>
                </Tr>
              ))}
            </TBody>
          </DataTable>
        )}

        {history.length > 0 && (
          <div className="pt-4">
            <h3 className="text-base font-bold text-ops-ink">Histórico de cancelamentos</h3>
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface text-sm shadow-card">
              {history.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3.5">
                  <div>
                    <p className="font-semibold text-ops-ink">{r.passengerName} <span className="font-mono text-xs font-normal text-muted">{r.code}</span></p>
                    <p className="text-muted">Assentos {r.seats.join(', ')} · cancelada em {r.cancelledAt ? formatDateTime(r.cancelledAt) : '—'}</p>
                  </div>
                  <Badge dot tone="danger">Cancelada</Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <ConfirmDialog open={toCancel !== null} title="Cancelar reserva?" confirmLabel="Cancelar reserva" busy={busy}
        onConfirm={() => void confirmCancel()} onCancel={() => setToCancel(null)}>
        {toCancel && <p>A reserva {toCancel.code} de {toCancel.passengerName} (assentos {toCancel.seats.join(', ')}) será cancelada e todos os assentos voltarão a ficar vagos. O registro permanece para auditoria.</p>}
      </ConfirmDialog>
    </div>
  );
}
