import { describe, expect, it } from 'vitest';
import type { Bus, Reservation, Trip } from '../../src/domain/types';
import {
  compareRecentPeriods, countBySituation, nextDeparture, reservationsByDay, summarizeFleet, summarizeSeats, type TripRow,
} from '../../src/pages/admin/dashboardMetrics';
import { tripSituation } from '../../src/pages/admin/tripStatus';

const NOW = new Date(2026, 11, 5, 12, 0); // 5/12/2026 12:00 (fuso local)
const at = (daysAgo: number, hour = 10) => new Date(2026, 11, 5 - daysAgo, hour, 0);

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 't1', busId: 'b1', driverId: 'd1', origin: 'A', destination: 'B',
  departureAt: new Date(2026, 11, 10, 8, 0), arrivalAt: null, status: 'scheduled', acceptingReservations: true, ...over,
});
const bus = (over: Partial<Bus> = {}): Bus => ({
  id: 'b1', plate: 'ABC1D23', label: 'Ônibus 1', category: 'Convencional', status: 'active',
  seatNumbers: Array.from({ length: 40 }, (_, i) => i + 1), layout: { rows: 10, columns: 4, aisleAfterColumn: 2, seats: [], structure: [] }, ...over,
});
const reservation = (createdAt: Date | null, over: Partial<Reservation> = {}): Reservation => ({
  id: 'r', code: 'RSV-1', tripId: 't1', seats: [1], passengerName: 'Ana', phone: '+5583999998888',
  status: 'confirmed', createdAt, cancelledAt: null, cancelledBy: null, ...over,
});

describe('tripSituation', () => {
  it('mantém as situações existentes', () => {
    expect(tripSituation(trip(), NOW)).toBe('open');
    expect(tripSituation(trip({ acceptingReservations: false }), NOW)).toBe('closed-reservations');
    expect(tripSituation(trip({ status: 'cancelled' }), NOW)).toBe('cancelled');
    expect(tripSituation(trip({ status: 'completed' }), NOW)).toBe('ended');
    expect(tripSituation(trip({ departureAt: at(1) }), NOW)).toBe('ended');
  });
  it('só considera "em andamento" quando já partiu e a chegada prevista ainda não passou', () => {
    expect(tripSituation(trip({ departureAt: at(0, 8), arrivalAt: at(0, 18) }), NOW)).toBe('in-progress');
    expect(tripSituation(trip({ departureAt: at(0, 8), arrivalAt: at(0, 10) }), NOW)).toBe('ended');
    expect(tripSituation(trip({ departureAt: at(0, 8), arrivalAt: at(0, 18), status: 'cancelled' }), NOW)).toBe('cancelled');
  });
});

describe('reservationsByDay', () => {
  it('conta só reservas confirmadas, por dia, em ordem cronológica', () => {
    const data = reservationsByDay([
      reservation(at(0)), reservation(at(0, 9)), reservation(at(2)), reservation(at(2), { status: 'cancelled' }),
      reservation(at(30)), reservation(null),
    ], 14, NOW);
    expect(data).toHaveLength(14);
    expect(data[13].count).toBe(2);
    expect(data[11].count).toBe(1);
    expect(data.reduce((s, d) => s + d.count, 0)).toBe(3);
    expect(data[0].date.getTime()).toBeLessThan(data[13].date.getTime());
  });
});

describe('compareRecentPeriods', () => {
  const list = [reservation(at(0)), reservation(at(1)), reservation(at(2)), reservation(at(8)), reservation(at(9))];
  it('calcula a variação contra os 7 dias anteriores', () => {
    expect(compareRecentPeriods(list, NOW, { fetchLimit: 500 })).toEqual({ current: 3, previous: 2, deltaPct: 50 });
  });
  it('não mostra variação sem base de comparação', () => {
    expect(compareRecentPeriods([reservation(at(0))], NOW, { fetchLimit: 500 }).deltaPct).toBeNull();
  });
  it('não mostra variação quando a consulta foi truncada antes do período anterior', () => {
    expect(compareRecentPeriods([reservation(at(0)), reservation(at(1)), reservation(at(8))], NOW, { fetchLimit: 3 }).deltaPct).toBeNull();
  });
});

describe('indicadores do painel', () => {
  const rows: TripRow[] = [
    { trip: trip({ id: 'a' }), bus: bus(), reservations: 5, available: 30 },
    { trip: trip({ id: 'b', departureAt: new Date(2026, 11, 7, 8, 0) }), bus: bus(), reservations: 1, available: 38 },
    { trip: trip({ id: 'c', departureAt: at(3) }), bus: bus(), reservations: 9, available: 0 },
    { trip: trip({ id: 'd' }), bus: undefined, reservations: 0, available: null },
  ];
  it('ocupação considera apenas viagens futuras com ônibus', () => {
    expect(summarizeSeats(rows, NOW)).toEqual({ occupied: 12, capacity: 80, trips: 2, percent: 15 });
    expect(summarizeSeats([], NOW).percent).toBeNull();
  });
  it('próxima partida é a futura mais próxima', () => {
    expect(nextDeparture(rows, NOW)?.trip.id).toBe('b');
    expect(nextDeparture([rows[2]], NOW)).toBeNull();
  });
  it('distribui as viagens por situação', () => {
    const counts = countBySituation(rows.map((r) => r.trip), NOW);
    expect(counts.open).toBe(3);
    expect(counts.ended).toBe(1);
  });
  it('resume a disponibilidade da frota', () => {
    const buses = [bus(), bus({ id: 'b2' }), bus({ id: 'b3', status: 'inactive' })];
    expect(summarizeFleet(buses, rows.map((r) => r.trip), NOW)).toEqual({ active: 2, inactive: 1, scheduled: 1, idle: 1, seats: 80 });
  });
});
