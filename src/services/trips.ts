import {
  Timestamp, collection, doc, getDoc, getDocs, limit, orderBy, query, where, type Firestore,
} from 'firebase/firestore';
import type { Bus, Trip, TripListing } from '../domain/types';
import { addDays, normalizeText, parseDateInput } from '../domain/format';
import { busFromData, tripFromData } from './mappers';
import { countOccupiedSeats } from './seats';

export interface SearchFilters {
  origin?: string;
  destination?: string;
  /** YYYY-MM-DD */
  date?: string;
}

export async function getBus(db: Firestore, busId: string): Promise<Bus | null> {
  const snap = await getDoc(doc(db, 'buses', busId));
  return snap.exists() ? busFromData(snap.id, snap.data()) : null;
}

export async function listBuses(db: Firestore): Promise<Bus[]> {
  const snap = await getDocs(collection(db, 'buses'));
  return snap.docs.map((d) => busFromData(d.id, d.data()));
}

export async function getOpenTrip(db: Firestore, tripId: string): Promise<Trip | null> {
  const snap = await getDoc(doc(db, 'trips', tripId));
  if (!snap.exists()) return null;
  const trip = tripFromData(snap.id, snap.data());
  return isTripBookable(trip) ? trip : null;
}

/** Uma viagem só aceita reservas se estiver agendada, aberta e ainda não tiver partido. */
export function isTripBookable(trip: Trip, now: Date = new Date()): boolean {
  return trip.status === 'scheduled' && trip.acceptingReservations && trip.departureAt.getTime() > now.getTime();
}

/** Consulta pública: apenas viagens agendadas, abertas a reservas e futuras. Dados vêm do Firestore. */
export async function searchTrips(db: Firestore, filters: SearchFilters = {}): Promise<TripListing[]> {
  const now = new Date();
  let from = now;
  let to: Date | null = null;

  if (filters.date) {
    const day = parseDateInput(filters.date);
    if (day) {
      to = addDays(day, 1);
      if (to.getTime() <= now.getTime()) return [];
      from = day.getTime() > now.getTime() ? day : now;
    }
  }

  const constraints = [
    where('status', '==', 'scheduled'),
    where('acceptingReservations', '==', true),
    where('departureAt', '>=', Timestamp.fromDate(from)),
    ...(to ? [where('departureAt', '<', Timestamp.fromDate(to))] : []),
    orderBy('departureAt'),
    limit(100),
  ];

  const [tripsSnap, buses] = await Promise.all([getDocs(query(collection(db, 'trips'), ...constraints)), listBuses(db)]);
  const busById = new Map(buses.map((b) => [b.id, b]));
  const origin = filters.origin ? normalizeText(filters.origin) : '';
  const destination = filters.destination ? normalizeText(filters.destination) : '';

  const trips = tripsSnap.docs
    .map((d) => tripFromData(d.id, d.data()))
    .filter((t) => (!origin || normalizeText(t.origin).includes(origin)) && (!destination || normalizeText(t.destination).includes(destination)));

  const listings = await Promise.all(
    trips.map(async (trip): Promise<TripListing | null> => {
      const bus = busById.get(trip.busId);
      if (!bus) return null;
      const occupied = await countOccupiedSeats(db, trip.id);
      const total = bus.seatNumbers.length;
      return { trip, bus, total, available: Math.max(total - occupied, 0) };
    }),
  );
  return listings.filter((l): l is TripListing => l !== null);
}

/** Cidades de origem/destino das próximas viagens abertas (sugestões do formulário de busca). */
export async function listUpcomingCities(db: Firestore): Promise<{ origins: string[]; destinations: string[] }> {
  const snap = await getDocs(
    query(
      collection(db, 'trips'),
      where('status', '==', 'scheduled'),
      where('acceptingReservations', '==', true),
      where('departureAt', '>=', Timestamp.now()),
      orderBy('departureAt'),
      limit(100),
    ),
  );
  const trips = snap.docs.map((d) => tripFromData(d.id, d.data()));
  const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return { origins: uniq(trips.map((t) => t.origin)), destinations: uniq(trips.map((t) => t.destination)) };
}
