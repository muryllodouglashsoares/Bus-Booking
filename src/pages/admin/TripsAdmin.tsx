import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAdminUid } from '../../auth/AuthContext';
import { formatDay, formatTime, normalizeText } from '../../domain/format';
import type { Trip } from '../../domain/types';
import { cancelTrip, listTripsAdmin } from '../../services/admin';
import { db } from '../../services/firebase';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button, LinkButton } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ActivityIcon, BanIcon, CalendarIcon, MapIcon, PencilIcon, PlusIcon, RouteIcon } from '../../components/ui/Icons';
import { DataTable, TBody, Td, Th, THead, Tr } from '../../components/admin/DataTable';
import { EmptyState } from '../../components/admin/EmptyState';
import { FilterTabs, type FilterOption } from '../../components/admin/FilterTabs';
import { PageHeader } from '../../components/admin/PageHeader';
import { RowActionButton, RowActionLink } from '../../components/admin/RowAction';
import { SearchInput } from '../../components/admin/SearchInput';
import { LoadingRegion, RowsSkeleton, StatCardsSkeleton } from '../../components/admin/Skeleton';
import { StatCard } from '../../components/admin/StatCard';
import { situationLabel, situationTone, tripSituation, type TripSituation } from './tripStatus';

type Filter = 'all' | TripSituation;

const filterOptions: FilterOption<Filter>[] = [
  { value: 'all', label: 'Todas' },
  { value: 'open', label: 'Abertas' },
  { value: 'closed-reservations', label: 'Reservas fechadas' },
  { value: 'in-progress', label: 'Em andamento' },
  { value: 'ended', label: 'Encerradas' },
  { value: 'cancelled', label: 'Canceladas' },
];

export function TripsAdmin() {
  const uid = useAdminUid();
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [toCancel, setToCancel] = useState<Trip | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    try {
      setTrips(await listTripsAdmin(db));
    } catch {
      setError('Não foi possível carregar as viagens.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function confirmCancel() {
    if (!toCancel) return;
    setBusy(true);
    setSuccess(null);
    try {
      await cancelTrip(db, uid, toCancel);
      setSuccess(`Viagem ${toCancel.origin} → ${toCancel.destination} cancelada.`);
      setToCancel(null);
      await load();
    } catch {
      setError('Não foi possível cancelar a viagem.');
      setToCancel(null);
    } finally {
      setBusy(false);
    }
  }

  const now = useMemo(() => new Date(), [trips]);
  const summary = useMemo(() => {
    const list = trips ?? [];
    const situations = list.map((t) => tripSituation(t, now));
    const count = (s: TripSituation) => situations.filter((x) => x === s).length;
    return { total: list.length, open: count('open'), inProgress: count('in-progress'), done: count('ended') + count('cancelled') };
  }, [trips, now]);

  const visible = useMemo(() => {
    const q = normalizeText(search);
    return (trips ?? []).filter((t) => {
      if (filter !== 'all' && tripSituation(t, now) !== filter) return false;
      return !q || normalizeText(`${t.origin} ${t.destination}`).includes(q);
    });
  }, [trips, search, filter, now]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Viagens"
        description="Cadastre, acompanhe e cancele as viagens e abra o mapa de assentos de cada uma."
        actions={<LinkButton to="/admin/viagens/nova" size="sm"><PlusIcon width={16} height={16} />Nova viagem</LinkButton>}
      />

      <div aria-live="polite" className="space-y-3 empty:hidden">
        {error && <Alert tone="error">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}
      </div>

      {!trips && !error && (
        <LoadingRegion label="Carregando as viagens…"><div className="space-y-6"><StatCardsSkeleton /><RowsSkeleton /></div></LoadingRegion>
      )}

      {trips && trips.length === 0 && (
        <EmptyState title="Nenhuma viagem cadastrada." icon={<RouteIcon width={22} height={22} />}
          description="Crie a primeira viagem para abrir reservas. É preciso ter ao menos um ônibus e um motorista cadastrados."
          action={<LinkButton to="/admin/viagens/nova" size="sm"><PlusIcon width={16} height={16} />Nova viagem</LinkButton>} />
      )}

      {trips && trips.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard compact index={0} tone="navy" label="Total de viagens" value={summary.total} icon={<RouteIcon width={18} height={18} />} />
            <StatCard compact index={1} tone="green" label="Abertas para reservas" value={summary.open} icon={<CalendarIcon width={18} height={18} />} />
            <StatCard compact index={2} tone="blue" label="Em andamento" value={summary.inProgress} icon={<ActivityIcon width={18} height={18} />} />
            <StatCard compact index={3} tone="amber" label="Encerradas ou canceladas" value={summary.done} icon={<BanIcon width={18} height={18} />} />
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput className="lg:w-80" label="Buscar viagem por origem ou destino" placeholder="Buscar por origem ou destino" value={search} onChange={setSearch} />
            <FilterTabs label="Filtrar por situação" options={filterOptions} value={filter} onChange={setFilter} />
          </div>

          {visible.length === 0 ? (
            <EmptyState title="Nenhuma viagem encontrada." description="Nenhuma viagem corresponde à busca e ao filtro escolhidos."
              action={<Button variant="secondary" size="sm" onClick={() => { setSearch(''); setFilter('all'); }}>Limpar filtros</Button>} />
          ) : (
            <DataTable label="Viagens cadastradas">
              <THead>
                <Th>Rota</Th><Th>Partida</Th><Th>Chegada prevista</Th><Th>Situação</Th><Th align="right" srOnly>Ações</Th>
              </THead>
              <TBody>
                {visible.map((t) => {
                  const s = tripSituation(t, now);
                  return (
                    <Tr key={t.id} muted={s === 'cancelled'}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-50 text-ops-800"><RouteIcon width={18} height={18} /></span>
                          <p className="font-semibold text-ops-ink">{t.origin} <span aria-hidden className="text-muted">→</span><span className="sr-only">para</span> {t.destination}</p>
                        </div>
                      </Td>
                      <Td label="Partida"><span className="tabular-nums"><span className="font-semibold text-ops-ink">{formatDay(t.departureAt)}</span> <span className="text-muted">{formatTime(t.departureAt)}</span></span></Td>
                      <Td label="Chegada prevista">{t.arrivalAt ? <span className="tabular-nums text-muted">{formatDay(t.arrivalAt)} {formatTime(t.arrivalAt)}</span> : <span className="text-muted">—</span>}</Td>
                      <Td label="Situação"><Badge dot tone={situationTone[s]}>{situationLabel[s]}</Badge></Td>
                      <Td align="right">
                        <div className="flex flex-wrap items-center gap-1 md:justify-end">
                          <RowActionLink to={`/admin/viagens/${t.id}/reservas`} label="Mapa e reservas"><MapIcon width={18} height={18} /></RowActionLink>
                          <RowActionLink to={`/admin/viagens/${t.id}/editar`} label="Editar"><PencilIcon width={18} height={18} /></RowActionLink>
                          {t.status === 'scheduled' && (
                            <RowActionButton tone="danger" label="Cancelar viagem" onClick={() => setToCancel(t)}><BanIcon width={18} height={18} /></RowActionButton>
                          )}
                        </div>
                      </Td>
                    </Tr>
                  );
                })}
              </TBody>
            </DataTable>
          )}
          <p className="text-sm text-muted">
            {visible.length === trips.length ? `${trips.length} ${trips.length === 1 ? 'viagem' : 'viagens'}` : `Mostrando ${visible.length} de ${trips.length} viagens`}
            {trips.length >= 200 && ' (as 200 mais recentes)'}.
          </p>
        </>
      )}

      <ConfirmDialog open={toCancel !== null} title="Cancelar viagem?" confirmLabel="Cancelar viagem" busy={busy}
        onConfirm={() => void confirmCancel()} onCancel={() => setToCancel(null)}>
        {toCancel && <p>A viagem {toCancel.origin} → {toCancel.destination} deixará de aceitar reservas e sairá da consulta pública. As reservas existentes continuam registradas.</p>}
      </ConfirmDialog>
    </div>
  );
}
