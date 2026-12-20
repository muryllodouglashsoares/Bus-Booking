import { FirebaseError } from 'firebase/app';
import {
  Timestamp, collection, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc,
  where, writeBatch, getCountFromServer, limit, type Firestore, type Unsubscribe,
} from 'firebase/firestore';
import type { Bus, BusLayout, BusStatus, Driver, Reservation, Trip, TripStatus } from '../domain/types';
import { seatNumbersOf } from '../domain/layout';
import { busFromData, driverFromData, reservationFromData, tripFromData } from './mappers';

// ---------- Acesso administrativo ----------

/**
 * O painel só é liberado se existir um documento ativo em adminUsers/{uid} (criado pelo Console do Firebase).
 * Falhas de rede/serviço são propagadas: "não consegui verificar" é diferente de "não é administrador".
 */
export async function checkIsAdmin(db: Firestore, uid: string): Promise<boolean> {
  const snap = await getDoc(doc(db, 'adminUsers', uid));
  return snap.exists() && snap.data().active === true;
}

function auditEntry(action: string, actorUid: string, targetType: string, targetId: string, meta: Record<string, unknown> = {}) {
  return { action, actorUid, targetType, targetId, createdAt: serverTimestamp(), meta };
}

// ---------- Ônibus ----------

export interface NewBusInput {
  plate: string;
  label: string;
  category: string;
  layout: BusLayout;
}

export async function listAllBuses(db: Firestore): Promise<Bus[]> {
  const snap = await getDocs(query(collection(db, 'buses'), orderBy('label')));
  return snap.docs.map((d) => busFromData(d.id, d.data()));
}

export async function createBus(db: Firestore, actorUid: string, input: NewBusInput): Promise<string> {
  const ref = doc(collection(db, 'buses'));
  const batch = writeBatch(db);
  batch.set(ref, {
    plate: input.plate.trim().toUpperCase(),
    label: input.label.trim(),
    category: input.category.trim(),
    status: 'active' satisfies BusStatus,
    seatNumbers: seatNumbersOf(input.layout),
    layout: input.layout,
  });
  batch.set(doc(collection(db, 'auditLogs')), auditEntry('bus.created', actorUid, 'bus', ref.id));
  await batch.commit();
  return ref.id;
}

export async function setBusStatus(db: Firestore, actorUid: string, bus: Bus, status: BusStatus): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'buses', bus.id), {
    plate: bus.plate, label: bus.label, category: bus.category, status, seatNumbers: bus.seatNumbers, layout: bus.layout,
  });
  batch.set(doc(collection(db, 'auditLogs')), auditEntry('bus.status_changed', actorUid, 'bus', bus.id, { status }));
  await batch.commit();
}

// ---------- Motoristas ----------

export async function listDrivers(db: Firestore): Promise<Driver[]> {
  const snap = await getDocs(query(collection(db, 'drivers'), orderBy('name')));
  return snap.docs.map((d) => driverFromData(d.id, d.data()));
}

export async function createDriver(db: Firestore, name: string): Promise<void> {
  await setDoc(doc(collection(db, 'drivers')), { name: name.trim(), active: true });
}

export async function setDriverActive(db: Firestore, driverId: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, 'drivers', driverId), { active });
}

// ---------- Viagens ----------

export interface TripInput {
  busId: string;
  driverId: string;
  origin: string;
  destination: string;
  departureAt: Date;
  arrivalAt: Date | null;
  acceptingReservations: boolean;
  status: TripStatus;
}

const tripData = (t: TripInput) => ({
  busId: t.busId,
  driverId: t.driverId,
  origin: t.origin.trim(),
  destination: t.destination.trim(),
  departureAt: Timestamp.fromDate(t.departureAt),
  arrivalAt: t.arrivalAt ? Timestamp.fromDate(t.arrivalAt) : null,
  status: t.status,
  acceptingReservations: t.acceptingReservations,
});

export async function listTripsAdmin(db: Firestore, max = 200): Promise<Trip[]> {
  const snap = await getDocs(query(collection(db, 'trips'), orderBy('departureAt', 'desc'), limit(max)));
  return snap.docs.map((d) => tripFromData(d.id, d.data()));
}

export async function getTripAdmin(db: Firestore, tripId: string): Promise<Trip | null> {
  const snap = await getDoc(doc(db, 'trips', tripId));
  return snap.exists() ? tripFromData(snap.id, snap.data()) : null;
}

export async function createTrip(db: Firestore, actorUid: string, input: TripInput): Promise<string> {
  const ref = doc(collection(db, 'trips'));
  const batch = writeBatch(db);
  batch.set(ref, tripData(input));
  batch.set(doc(collection(db, 'auditLogs')), auditEntry('trip.created', actorUid, 'trip', ref.id));
  await batch.commit();
  return ref.id;
}

export async function updateTrip(db: Firestore, actorUid: string, tripId: string, input: TripInput): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'trips', tripId), tripData(input));
  batch.set(doc(collection(db, 'auditLogs')), auditEntry('trip.updated', actorUid, 'trip', tripId));
  await batch.commit();
}

/** Cancela a viagem (não apaga). As reservas existentes permanecem registradas para o administrador tratar. */
export async function cancelTrip(db: Firestore, actorUid: string, trip: Trip): Promise<void> {
  await updateTrip(db, actorUid, trip.id, { ...trip, status: 'cancelled', acceptingReservations: false });
}

export async function countConfirmedReservations(db: Firestore, tripId: string): Promise<number> {
  const snap = await getCountFromServer(
    query(collection(db, 'reservations'), where('tripId', '==', tripId), where('status', '==', 'confirmed')),
  );
  return snap.data().count;
}

// ---------- Reservas ----------

/**
 * Reservas mais recentes de todas as viagens (somente leitura, somente administradores), usadas pelo gráfico do painel.
 * Ordena por um único campo (createdAt), então não exige índice composto.
 */
export async function listRecentReservations(db: Firestore, max = 500): Promise<Reservation[]> {
  const snap = await getDocs(query(collection(db, 'reservations'), orderBy('createdAt', 'desc'), limit(max)));
  return snap.docs.map((d) => reservationFromData(d.id, d.data()));
}

/** Todas as reservas da viagem (confirmadas e canceladas), em tempo real. Somente administradores. */
export function subscribeTripReservations(
  db: Firestore,
  tripId: string,
  onData: (reservations: Reservation[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'reservations'), where('tripId', '==', tripId)),
    (snap) => {
      const list = snap.docs.map((d) => reservationFromData(d.id, d.data()));
      list.sort((a, b) => (b.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER) - (a.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER));
      onData(list);
    },
    onError,
  );
}

/**
 * Cancela uma reserva de forma atômica: marca como cancelada (o registro permanece para auditoria),
 * libera todos os assentos e grava o log — tudo no mesmo batch. As regras exigem os três juntos.
 */
export async function cancelReservation(db: Firestore, actorUid: string, reservationId: string): Promise<void> {
  const ref = doc(db, 'reservations', reservationId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Reserva não encontrada.');
  const reservation = reservationFromData(snap.id, snap.data());
  if (reservation.status !== 'confirmed') throw new Error('Esta reserva já foi cancelada.');

  const batch = writeBatch(db);
  batch.update(ref, { status: 'cancelled', cancelledAt: serverTimestamp(), cancelledBy: actorUid });
  for (const seat of reservation.seats) {
    batch.delete(doc(db, 'trips', reservation.tripId, 'occupiedSeats', String(seat)));
  }
  batch.set(
    doc(db, 'auditLogs', `cancel_${reservationId}`),
    auditEntry('reservation.cancelled', actorUid, 'reservation', reservationId, { tripId: reservation.tripId, seats: reservation.seats }),
  );
  try {
    await batch.commit();
  } catch (error) {
    throw await cancelFailure(ref, error);
  }
}

/**
 * Traduz a falha do batch de cancelamento. O batch é atômico: se falhou, nada foi aplicado — exceto quando a resposta se
 * perdeu (conexão), caso em que o resultado é incerto. Cancelar de novo é seguro: a regra só aceita confirmed -> cancelled.
 */
async function cancelFailure(ref: ReturnType<typeof doc>, error: unknown): Promise<Error> {
  const code = error instanceof FirebaseError ? error.code : '';
  if (code === 'unavailable' || code === 'deadline-exceeded')
    return new Error('Sem conexão com o servidor. Não foi possível confirmar o cancelamento: atualize a lista para ver a situação atual e tente de novo, se preciso.');
  if (code === 'permission-denied' || code === 'aborted' || code === 'failed-precondition') {
    try {
      const snap = await getDoc(ref);
      if (snap.exists() && snap.data().status === 'cancelled') return new Error('Esta reserva já foi cancelada.');
    } catch {
      // Sem releitura: usa a mensagem genérica abaixo.
    }
    return new Error('Não foi possível cancelar a reserva. Atualize a lista e tente novamente.');
  }
  return error instanceof Error ? error : new Error('Não foi possível cancelar a reserva.');
}
