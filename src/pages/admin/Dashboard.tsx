import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDay, formatTime } from '../../domain/format';
import type { Bus, Reservation, Trip } from '../../domain/types';
import { db } from '../../services/firebase';
import { countConfirmedReservations, listAllBuses, listRecentReservations, listTripsAdmin } from '../../services/admin';
import { countOccupiedSeats } from '../../services/seats';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { LinkButton } from '../../components/ui/Button';
import { ActivityIcon, BusIcon, MapIcon, PercentIcon, PlusIcon, RouteIcon, TicketIcon } from '../../components/ui/Icons';
import { PageHeader } from '../../components/admin/PageHeader';
import { Panel } from '../../components/admin/Panel';
import { StatCard } from '../../components/admin/StatCard';
import { DailyBars, RingGauge, SegmentedBar } from '../../components/admin/charts';
import { DataTable, TBody, Td, Th, THead, Tr } from '../../components/admin/DataTable';
import { EmptyState } from '../../components/admin/EmptyState';
import { LoadingRegion, Skeleton, StatCardsSkeleton } from '../../components/admin/Skeleton';
import { OccupancyBar } from '../../components/admin/OccupancyBar';
import { RowActionLink } from '../../components/admin/RowAction';
import {
  compareRecentPeriods, countBySituation, nextDeparture, reservationsByDay, summarizeFleet, summarizeSeats, type TripRow,
} from './dashboardMetrics';
import { situationColor, situationLabel, situationOrder, situationTone, tripSituation } from './tripStatus';

/** As viagens e reservas carregadas são limitadas para manter o painel rápido e dentro do plano gratuito. */
const TRIP_LIMIT = 60;
const RESERVATION_LIMIT = 500;
const CHART_DAYS = 14;
const RECENT_ROWS = 8;

interface Loaded {
  rows: TripRow[];
  buses: Bus[];
  /** null = não foi possível carregar o histórico de reservas (o restante do painel continua funcionando). */
  history: Reservation[] | null;
  now: Date;
}

export function Dashboard() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [trips, buses, history] = await Promise.all([
          listTripsAdmin(db, TRIP_LIMIT),
          listAllBuses(db),
          listRecentReservations(db, RESERVATION_LIMIT).catch(() => null),
        ]);
        const busById = new Map(buses.map((b) => [b.id, b]));
        const rows = await Promise.all(
          trips.map(async (trip: Trip): Promise<TripRow> => {
            const bus = busById.get(trip.busId);
            const [reservations, occupied] = await Promise.all([countConfirmedReservations(db, trip.id), countOccupiedSeats(db, trip.id)]);
            return { trip, bus, reservations, available: bus ? Math.max(bus.seatNumbers.length - occupied, 0) : null };
          }),
        );
        if (alive) setData({ rows, buses, history, now: new Date() });
      } catch {
        if (alive) setError('Não foi possível carregar o painel.');
      }
    })();
    return () => { alive = false; };
  }, []);

  const header = (
    <PageHeader
      title="Painel"
      description="Acompanhe viagens, reservas e a ocupação da frota."
      actions={<LinkButton to="/admin/viagens/nova" size="sm"><PlusIcon width={16} height={16} />Nova viagem</LinkButton>}
    />
  );

  if (error) return <>{header}<Alert tone="error">{error}</Alert></>;
  if (!data) {
    return (
      <>
        {header}
        <LoadingRegion label="Carregando o painel…">
          <div className="space-y-6">
            <StatCardsSkeleton />
            <div className="grid gap-6 lg:grid-cols-[1fr_20rem]"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
          </div>
        </LoadingRegion>
      </>
    );
  }
  if (data.rows.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          title="Nenhuma viagem cadastrada."
          description="Cadastre um ônibus e um motorista e depois crie a primeira viagem."
          icon={<RouteIcon width={22} height={22} />}
          action={<LinkButton to="/admin/viagens/nova" size="sm"><PlusIcon width={16} height={16} />Cadastrar viagem</LinkButton>}
        />
      </>
    );
  }
  return <>{header}<Overview data={data} /></>;
}

function Overview({ data }: { data: Loaded }) {
  const { rows, buses, history, now } = data;

  const stats = useMemo(() => {
    const trips = rows.map((r) => r.trip);
    const bySituation = countBySituation(trips, now);
    return {
      bySituation,
      reservations: rows.reduce((sum, r) => sum + r.reservations, 0),
      seats: summarizeSeats(rows, now),
      fleet: summarizeFleet(buses, trips, now),
      next: nextDeparture(rows, now),
      week: history ? compareRecentPeriods(history, now, { days: 7, fetchLimit: RESERVATION_LIMIT }) : null,
      daily: history ? reservationsByDay(history, CHART_DAYS, now) : null,
    };
  }, [rows, buses, history, now]);

  const truncated = rows.length >= TRIP_LIMIT;
  const dailyTotal = stats.daily?.reduce((s, d) => s + d.count, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard index={0} tone="navy" label="Total de viagens" icon={<RouteIcon width={18} height={18} />}
          value={truncated ? `${TRIP_LIMIT}+` : rows.length}
          hint={truncated ? `Considerando as ${TRIP_LIMIT} mais recentes` : `${stats.bySituation.open} abertas para reservas`} />
        <StatCard index={1} tone="blue" label="Em andamento" icon={<ActivityIcon width={18} height={18} />}
          value={stats.bySituation['in-progress']}
          hint={stats.bySituation['in-progress'] > 0 ? 'Já partiram e ainda não chegaram' : 'Nenhuma viagem em curso agora'} />
        <StatCard index={2} tone="cyan" label="Reservas confirmadas" icon={<TicketIcon width={18} height={18} />}
          value={stats.reservations}
          trendPct={stats.week?.deltaPct ?? null}
          hint={stats.week ? `${stats.week.current} novas nos últimos 7 dias` : 'Histórico de reservas indisponível'} />
        <StatCard index={3} tone="green" label="Ocupação dos assentos" icon={<PercentIcon width={18} height={18} />}
          value={stats.seats.percent == null ? '—' : `${stats.seats.percent}%`}
          hint={stats.seats.percent == null ? 'Sem viagens futuras com ônibus definido' : `${stats.seats.occupied} de ${stats.seats.capacity} assentos em ${stats.seats.trips} ${stats.seats.trips === 1 ? 'viagem futura' : 'viagens futuras'}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Panel title="Reservas por dia" description={`Reservas confirmadas nos últimos ${CHART_DAYS} dias`}
          action={stats.daily && <Badge tone="neutral">{`${dailyTotal} no período`}</Badge>}>
          {stats.daily == null ? (
            <EmptyState compact title="Não foi possível carregar o histórico de reservas." description="Os demais indicadores continuam corretos. Atualize a página para tentar novamente." />
          ) : dailyTotal === 0 ? (
            <EmptyState compact icon={<TicketIcon width={22} height={22} />} title="Nenhuma reserva nos últimos 14 dias." description="Quando houver reservas confirmadas, a evolução diária aparece aqui." />
          ) : (
            <DailyBars data={stats.daily} label={`Reservas confirmadas por dia nos últimos ${CHART_DAYS} dias`} />
          )}
        </Panel>

        <NextDeparture row={stats.next} now={now} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-labelledby="recentes-titulo">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 id="recentes-titulo" className="text-base font-bold text-ops-ink">Viagens recentes</h2>
              <p className="text-sm text-muted">Ordenadas pela data de partida, da mais recente para a mais antiga.</p>
            </div>
            <Link to="/admin/viagens" className="rounded-sm text-sm font-semibold text-brand-700 hover:text-ops-cyan-dark">Ver todas</Link>
          </div>
          <DataTable label="Viagens recentes">
            <THead>
              <Th>Rota</Th><Th>Partida</Th><Th>Situação</Th><Th align="right">Reservas</Th><Th>Assentos</Th><Th align="right" srOnly>Ações</Th>
            </THead>
            <TBody>
              {rows.slice(0, RECENT_ROWS).map(({ trip, reservations, available, bus }) => {
                const s = tripSituation(trip, now);
                const total = bus?.seatNumbers.length ?? null;
                return (
                  <Tr key={trip.id}>
                    <Td>
                      <p className="font-semibold text-ops-ink">{trip.origin} <span aria-hidden className="text-muted">→</span><span className="sr-only">para</span> {trip.destination}</p>
                      {bus && <p className="text-xs text-muted">{bus.label} · {bus.plate}</p>}
                    </Td>
                    <Td label="Partida"><span className="whitespace-nowrap tabular-nums"><span className="font-semibold text-ops-ink">{formatDay(trip.departureAt)}</span> <span className="text-muted">{formatTime(trip.departureAt)}</span></span></Td>
                    <Td label="Situação"><Badge dot tone={situationTone[s]}>{situationLabel[s]}</Badge></Td>
                    <Td label="Reservas" align="right"><span className="font-semibold tabular-nums">{reservations}</span></Td>
                    <Td label="Assentos">
                      {total != null && available != null ? <OccupancyBar className="w-full md:w-36" occupied={total - available} total={total} /> : <span className="text-muted">—</span>}
                    </Td>
                    <Td align="right">
                      <RowActionLink to={`/admin/viagens/${trip.id}/reservas`} label="Ver mapa"><MapIcon width={18} height={18} /></RowActionLink>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </DataTable>
        </section>

        <div className="space-y-6">
          <Panel title="Situação das viagens" description="Distribuição entre as viagens carregadas">
            <SegmentedBar label="Distribuição da situação das viagens"
              segments={situationOrder.map((s) => ({ key: s, label: situationLabel[s], value: stats.bySituation[s], color: situationColor[s] }))} />
          </Panel>
          <Panel title="Disponibilidade da frota" description="Ônibus ativos e viagens futuras"
            action={<Link to="/admin/onibus" className="rounded-sm text-sm font-semibold text-brand-700 hover:text-ops-cyan-dark">Ver frota</Link>}>
            {buses.length === 0 ? (
              <EmptyState compact icon={<BusIcon width={22} height={22} />} title="Nenhum ônibus cadastrado." />
            ) : (
              <>
                <SegmentedBar label="Disponibilidade dos ônibus" segments={[
                  { key: 'scheduled', label: 'Com viagem agendada', value: stats.fleet.scheduled, color: '#19365b' },
                  { key: 'idle', label: 'Disponíveis', value: stats.fleet.idle, color: '#13a6b5' },
                  { key: 'inactive', label: 'Inativos', value: stats.fleet.inactive, color: '#8d9bb0' },
                ]} />
                <p className="mt-4 border-t border-line pt-3 text-sm text-muted">Capacidade dos ônibus ativos: <span className="font-semibold tabular-nums text-ops-ink">{stats.fleet.seats}</span> assentos.</p>
              </>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** A "dobra" escura do painel: a próxima partida, com a ocupação em destaque. */
function NextDeparture({ row, now }: { row: TripRow | null; now: Date }) {
  const total = row?.bus?.seatNumbers.length ?? null;
  const occupied = row && total != null && row.available != null ? total - row.available : null;
  const percent = occupied != null && total ? Math.round((occupied / total) * 100) : null;
  const s = row ? tripSituation(row.trip, now) : null;

  return (
    <section aria-labelledby="proxima-titulo" className="animate-rise relative overflow-hidden rounded-lg bg-ops-900 bg-[radial-gradient(90%_70%_at_100%_0%,rgb(19_166_181/0.32),transparent_65%)] p-5 text-white shadow-pop" style={{ animationDelay: '280ms' }}>
      <h2 id="proxima-titulo" className="text-base font-bold">Próxima partida</h2>
      {!row ? (
        <div className="mt-4">
          <p className="text-sm text-white/70">Nenhuma viagem futura agendada.</p>
          <LinkButton to="/admin/viagens/nova" size="sm" className="mt-4"><PlusIcon width={16} height={16} />Cadastrar viagem</LinkButton>
        </div>
      ) : (
        <>
          <p className="mt-3 text-xl font-bold leading-snug">{row.trip.origin} <span aria-hidden className="text-ops-cyan">→</span><span className="sr-only">para</span> {row.trip.destination}</p>
          <p className="mt-1 text-sm text-white/75"><span className="tabular-nums">{formatDay(row.trip.departureAt)}, {formatTime(row.trip.departureAt)}</span>{row.bus ? ` · ${row.bus.label} (${row.bus.plate})` : ''}</p>
          {s && <p className="mt-2 text-xs font-semibold text-white/80">{situationLabel[s]}</p>}

          <div className="mt-5 flex items-center gap-5">
            {percent != null ? <RingGauge percent={percent} size={104} /> : null}
            <dl className="space-y-2 text-sm">
              <div><dt className="text-white/60">Reservas confirmadas</dt><dd className="text-lg font-bold tabular-nums">{row.reservations}</dd></div>
              {occupied != null && total != null && <div><dt className="text-white/60">Assentos ocupados</dt><dd className="text-lg font-bold tabular-nums">{occupied}<span className="text-sm font-medium text-white/60"> / {total}</span></dd></div>}
            </dl>
          </div>

          <LinkButton to={`/admin/viagens/${row.trip.id}/reservas`} variant="secondary" size="sm" className="mt-5 w-full border-white/25! bg-white/10! text-white! hover:bg-white/20!">
            <MapIcon width={16} height={16} />Ver mapa de assentos
          </LinkButton>
        </>
      )}
    </section>
  );
}
