import { Timestamp, type DocumentData } from 'firebase/firestore';
import type { Bus, Driver, Reservation, Trip } from '../domain/types';
import { reservationCode } from '../domain/format';

export function toDate(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  throw new Error('Data inválida no documento.');
}

const toDateOrNull = (value: unknown): Date | null => (value ? toDate(value) : null);

export function busFromData(id: string, d: DocumentData): Bus {
  return {
    id,
    plate: d.plate,
    label: d.label,
    category: d.category,
    status: d.status,
    seatNumbers: d.seatNumbers,
    layout: d.layout,
  };
}

export function driverFromData(id: string, d: DocumentData): Driver {
  return { id, name: d.name, active: d.active };
}

export function tripFromData(id: string, d: DocumentData): Trip {
  return {
    id,
    busId: d.busId,
    driverId: d.driverId,
    origin: d.origin,
    destination: d.destination,
    departureAt: toDate(d.departureAt),
    arrivalAt: toDateOrNull(d.arrivalAt),
    status: d.status,
    acceptingReservations: d.acceptingReservations,
  };
}

export function reservationFromData(id: string, d: DocumentData): Reservation {
  return {
    id,
    code: reservationCode(id),
    tripId: d.tripId,
    seats: d.seats,
    passengerName: d.passengerName,
    phone: d.phone,
    status: d.status,
    createdAt: toDateOrNull(d.createdAt),
    cancelledAt: toDateOrNull(d.cancelledAt),
    cancelledBy: d.cancelledBy ?? null,
  };
}
