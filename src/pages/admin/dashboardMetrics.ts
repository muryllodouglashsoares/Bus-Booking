import { addDays, toDateInput } from '../../domain/format';
import type { Bus, Reservation, Trip } from '../../domain/types';
import { isUpcoming, situationOrder, tripSituation, type TripSituation } from './tripStatus';

/** Uma viagem com os números já consultados (reservas confirmadas e assentos vagos). */
export interface TripRow {
  trip: Trip;
  bus: Bus | undefined;
  reservations: number;
  available: number | null;
}

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export interface DayBucket { date: Date; count: number }

/** Reservas confirmadas criadas em cada um dos últimos `days` dias (incluindo hoje), em ordem cronológica. */
export function reservationsByDay(reservations: readonly Reservation[], days: number, now: Date): DayBucket[] {
  const today = startOfDay(now);
  const buckets = Array.from({ length: days }, (_, i) => ({ date: addDays(today, i - (days - 1)), count: 0 }));
  const byKey = new Map(buckets.map((b) => [toDateInput(b.date), b]));
  for (const r of reservations) {
    if (r.status !== 'confirmed' || !r.createdAt) continue;
    const bucket = byKey.get(toDateInput(r.createdAt));
    if (bucket) bucket.count += 1;
  }
  return buckets;
}

export interface PeriodComparison {
  current: number;
  previous: number;
  /** Variação percentual; null quando não há base de comparação confiável. */
  deltaPct: number | null;
}

/**
 * Compara os últimos `days` dias com os `days` anteriores. Só devolve a variação quando o histórico carregado
 * realmente cobre o período anterior (a consulta é limitada a `fetchLimit` reservas) e quando há base (> 0).
 */
export function compareRecentPeriods(
  reservations: readonly Reservation[],
  now: Date,
  options: { days?: number; fetchLimit: number },
): PeriodComparison {
  const days = options.days ?? 7;
  const currentStart = addDays(startOfDay(now), -(days - 1));
  const previousStart = addDays(currentStart, -days);

  let current = 0;
  let previous = 0;
  let oldest: Date | null = null;
  for (const r of reservations) {
    if (r.createdAt && (!oldest || r.createdAt < oldest)) oldest = r.createdAt;
    if (r.status !== 'confirmed' || !r.createdAt) continue;
    if (r.createdAt >= currentStart) current += 1;
    else if (r.createdAt >= previousStart) previous += 1;
  }

  const coversPrevious = reservations.length < options.fetchLimit || (oldest !== null && oldest <= previousStart);
  const deltaPct = coversPrevious && previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
  return { current, previous, deltaPct };
}

export interface SeatSummary {
  occupied: number;
  capacity: number;
  trips: number;
  /** 0 a 100; null quando não há viagens futuras com ônibus definido. */
  percent: number | null;
}

/** Ocupação dos assentos nas viagens que ainda vão partir. */
export function summarizeSeats(rows: readonly TripRow[], now: Date): SeatSummary {
  let occupied = 0;
  let capacity = 0;
  let trips = 0;
  for (const { trip, bus, available } of rows) {
    if (!isUpcoming(tripSituation(trip, now)) || !bus || available == null) continue;
    const total = bus.seatNumbers.length;
    capacity += total;
    occupied += Math.max(total - available, 0);
    trips += 1;
  }
  return { occupied, capacity, trips, percent: capacity > 0 ? Math.round((occupied / capacity) * 100) : null };
}

export function countBySituation(trips: readonly Trip[], now: Date): Record<TripSituation, number> {
  const counts = Object.fromEntries(situationOrder.map((s) => [s, 0])) as Record<TripSituation, number>;
  for (const trip of trips) counts[tripSituation(trip, now)] += 1;
  return counts;
}

/** Próxima viagem a partir (a mais próxima no tempo entre as que ainda não partiram e não foram canceladas). */
export function nextDeparture(rows: readonly TripRow[], now: Date): TripRow | null {
  let next: TripRow | null = null;
  for (const row of rows) {
    if (!isUpcoming(tripSituation(row.trip, now))) continue;
    if (!next || row.trip.departureAt < next.trip.departureAt) next = row;
  }
  return next;
}

export interface FleetSummary {
  active: number;
  inactive: number;
  /** Ônibus ativos escalados em ao menos uma viagem futura. */
  scheduled: number;
  /** Ônibus ativos sem viagem futura. */
  idle: number;
  /** Total de assentos dos ônibus ativos. */
  seats: number;
}

export function summarizeFleet(buses: readonly Bus[], trips: readonly Trip[], now: Date): FleetSummary {
  const scheduledBusIds = new Set(trips.filter((t) => isUpcoming(tripSituation(t, now))).map((t) => t.busId));
  const activeBuses = buses.filter((b) => b.status === 'active');
  const scheduled = activeBuses.filter((b) => scheduledBusIds.has(b.id)).length;
  return {
    active: activeBuses.length,
    inactive: buses.length - activeBuses.length,
    scheduled,
    idle: activeBuses.length - scheduled,
    seats: activeBuses.reduce((sum, b) => sum + b.seatNumbers.length, 0),
  };
}
