import { FirebaseError } from 'firebase/app';
import { collection, doc, getDoc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import { BookingError, seatsUnavailableMessage } from '../domain/errors';
import { reservationCode } from '../domain/format';
import { MAX_SEATS_PER_RESERVATION } from '../domain/selection';
import { normalizeName, normalizePhone, validatePassengerName } from '../domain/validators';
import { isTripBookable } from './trips';
import { tripFromData } from './mappers';

export interface CreateReservationInput {
  tripId: string;
  seats: number[];
  passengerName: string;
  phone: string;
}

export interface ReservationReceipt {
  id: string;
  code: string;
  tripId: string;
  seats: number[];
  passengerName: string;
  phone: string;
}

const seatRef = (db: Firestore, tripId: string, seat: number) => doc(db, 'trips', tripId, 'occupiedSeats', String(seat));

/**
 * Confirma uma reserva de forma atômica (tudo ou nada):
 *  1. relê a disponibilidade de TODOS os assentos dentro de uma transação;
 *  2. se algum estiver ocupado, aborta a operação inteira;
 *  3. senão, grava a reserva e um documento de ocupação por assento.
 * As regras do Firestore repetem as validações no servidor e impedem sobrescrever um assento ocupado,
 * então mesmo um cliente adulterado não consegue ocupar o mesmo assento duas vezes.
 */
export async function createReservation(db: Firestore, input: CreateReservationInput): Promise<ReservationReceipt> {
  const nameError = validatePassengerName(input.passengerName);
  if (nameError) throw new BookingError('INVALID_DATA', nameError);
  const phone = normalizePhone(input.phone);
  if (!phone) throw new BookingError('INVALID_DATA', 'Informe um telefone válido com DDD.');

  const seats = [...new Set(input.seats)].sort((a, b) => a - b);
  if (seats.length === 0) throw new BookingError('INVALID_DATA', 'Selecione ao menos um assento.');
  if (seats.length > MAX_SEATS_PER_RESERVATION)
    throw new BookingError('INVALID_DATA', `Cada reserva pode ter até ${MAX_SEATS_PER_RESERVATION} assentos.`);

  const passengerName = normalizeName(input.passengerName);
  const reservationRef = doc(collection(db, 'reservations'));

  try {
    await runTransaction(
      db,
      async (tx) => {
        const snaps = await Promise.all(seats.map((s) => tx.get(seatRef(db, input.tripId, s))));
        const taken = seats.filter((_, i) => snaps[i].exists());
        if (taken.length > 0) throw new BookingError('SEATS_UNAVAILABLE', seatsUnavailableMessage(taken), taken);

        tx.set(reservationRef, {
          tripId: input.tripId,
          seats,
          passengerName,
          phone,
          status: 'confirmed',
          createdAt: serverTimestamp(),
        });
        for (const s of seats) {
          tx.set(seatRef(db, input.tripId, s), { reservationId: reservationRef.id, createdAt: serverTimestamp() });
        }
      },
      { maxAttempts: 5 },
    );
  } catch (error) {
    throw await translateError(db, error, input.tripId, seats);
  }

  return { id: reservationRef.id, code: reservationCode(reservationRef.id), tripId: input.tripId, seats, passengerName, phone };
}

/** Converte erros do Firestore em mensagens claras, descobrindo a causa real de uma negação de permissão. */
async function translateError(db: Firestore, error: unknown, tripId: string, seats: number[]): Promise<BookingError> {
  if (error instanceof BookingError) return error;

  if (error instanceof FirebaseError) {
    if (error.code === 'unavailable' || error.code === 'deadline-exceeded')
      return new BookingError('NETWORK', 'Sem conexão com o servidor. Verifique sua internet e tente novamente.');

    if (error.code === 'permission-denied' || error.code === 'aborted' || error.code === 'failed-precondition') {
      try {
        const [tripSnap, ...seatSnaps] = await Promise.all([
          getDoc(doc(db, 'trips', tripId)),
          ...seats.map((s) => getDoc(seatRef(db, tripId, s))),
        ]);
        const taken = seats.filter((_, i) => seatSnaps[i].exists());
        if (taken.length > 0) return new BookingError('SEATS_UNAVAILABLE', seatsUnavailableMessage(taken), taken);
        if (!tripSnap.exists() || !isTripBookable(tripFromData(tripSnap.id, tripSnap.data())))
          return new BookingError('TRIP_UNAVAILABLE', 'Esta viagem não está mais aceitando reservas.');
      } catch {
        // Se a releitura falhar (ex.: viagem fechada não é legível), tratamos como viagem indisponível.
        return new BookingError('TRIP_UNAVAILABLE', 'Esta viagem não está mais aceitando reservas.');
      }
      return new BookingError('INVALID_DATA', 'Não foi possível confirmar a reserva. Revise os dados e tente novamente.');
    }
  }
  return new BookingError('UNKNOWN', 'Ocorreu um erro inesperado ao confirmar a reserva. Tente novamente.');
}
