import { FirebaseError } from 'firebase/app';
import { collection, doc, getDoc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import { RESERVATION_ID_PATTERN } from '../domain/attempt';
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
  /**
   * Chave de idempotência = ID do documento da reserva (veja `newReservationId`).
   * Reutilize a MESMA chave ao repetir a MESMA operação (timeout, falha de rede, duplo clique);
   * use outra chave se assentos, nome ou telefone mudarem. Sem chave, uma nova é gerada a cada chamada.
   */
  reservationId?: string;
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

/** Gera uma chave de idempotência (ID automático e aleatório do Firestore, sem rede). */
export function newReservationId(db: Firestore): string {
  return doc(collection(db, 'reservations')).id;
}

/**
 * Confirma uma reserva de forma atômica (tudo ou nada):
 *  1. relê a disponibilidade de TODOS os assentos dentro de uma transação;
 *  2. se algum estiver ocupado por OUTRA reserva, aborta a operação inteira;
 *  3. se todos já pertencem a esta mesma chave, a operação já foi executada antes (resposta perdida): devolve o comprovante sem gravar;
 *  4. senão, grava a reserva e um documento de ocupação por assento.
 * As regras do Firestore repetem as validações no servidor e impedem sobrescrever um assento ocupado,
 * então mesmo um cliente adulterado não consegue ocupar o mesmo assento duas vezes.
 *
 * Falhas de conexão: se ocorrerem antes do envio da gravação, nada foi registrado (`NETWORK`). Se ocorrerem durante
 * o envio, o resultado é incerto: o serviço relê os assentos no servidor e confirma a reserva só se encontrar a
 * própria chave; caso contrário devolve `OUTCOME_UNKNOWN`, e repetir com a mesma chave nunca duplica a reserva.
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
  if (input.reservationId !== undefined && !RESERVATION_ID_PATTERN.test(input.reservationId))
    throw new BookingError('INVALID_DATA', 'Chave da reserva inválida.');

  const passengerName = normalizeName(input.passengerName);
  const reservationRef = input.reservationId ? doc(db, 'reservations', input.reservationId) : doc(collection(db, 'reservations'));
  const receipt: ReservationReceipt = {
    id: reservationRef.id, code: reservationCode(reservationRef.id), tripId: input.tripId, seats, passengerName, phone,
  };

  // `true` somente depois que a função da transação terminou de ler e a gravação (commit) pode ter sido enviada.
  let commitSent = false;
  try {
    await runTransaction(
      db,
      async (tx) => {
        commitSent = false;
        const snaps = await Promise.all(seats.map((s) => tx.get(seatRef(db, input.tripId, s))));
        const taken = seats.filter((_, i) => snaps[i].exists());
        if (taken.length > 0) {
          const { foreign } = classifySeats(seats, snaps, reservationRef.id);
          if (foreign.length > 0) throw new BookingError('SEATS_UNAVAILABLE', seatsUnavailableMessage(foreign), foreign);
          // Todos os assentos já pertencem a esta chave: a operação foi executada antes (replay idempotente).
          if (taken.length === seats.length) return;
          // Só alguns: a mesma chave foi reutilizada com outro conjunto de assentos. Não é a mesma operação.
          throw new BookingError('SEATS_UNAVAILABLE', seatsUnavailableMessage(taken), taken);
        }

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
        commitSent = true;
      },
      { maxAttempts: 5 },
    );
  } catch (error) {
    const resolved = await resolveFailure(db, error, { tripId: input.tripId, seats, reservationId: reservationRef.id, commitSent });
    if (resolved === 'confirmed') return receipt; // executada no servidor; só a resposta se perdeu
    throw resolved;
  }

  return receipt;
}

interface FailureContext {
  tripId: string;
  seats: number[];
  reservationId: string;
  commitSent: boolean;
}

const CONNECTIVITY_CODES = new Set(['unavailable', 'deadline-exceeded']);
/** Códigos em que, depois do envio da gravação, não se sabe se o servidor a aplicou. */
const AMBIGUOUS_CODES = new Set(['unavailable', 'deadline-exceeded', 'internal', 'unknown', 'cancelled']);

/** Separa os assentos já ocupados entre os que pertencem a esta chave (`mine`) e os de outras reservas (`foreign`). */
function classifySeats(seats: number[], snaps: Array<{ exists(): boolean; data(): unknown }>, reservationId: string) {
  const owner = (i: number) => (snaps[i].data() as { reservationId?: string } | undefined)?.reservationId;
  return {
    mine: seats.filter((_, i) => snaps[i].exists() && owner(i) === reservationId),
    foreign: seats.filter((_, i) => snaps[i].exists() && owner(i) !== reservationId),
  };
}

const unknownOutcome = () =>
  new BookingError(
    'OUTCOME_UNKNOWN',
    'Não conseguimos confirmar se sua reserva foi registrada. Verifique a conexão e toque em Confirmar novamente: se ela já tiver sido registrada, não será duplicada.',
  );

/** Converte erros do Firestore em mensagens claras, descobrindo a causa real de uma negação de permissão. */
async function resolveFailure(db: Firestore, error: unknown, ctx: FailureContext): Promise<BookingError | 'confirmed'> {
  if (error instanceof BookingError) return error;

  if (error instanceof FirebaseError) {
    if (ctx.commitSent && AMBIGUOUS_CODES.has(error.code)) return resolveUnknownOutcome(db, ctx);

    if (CONNECTIVITY_CODES.has(error.code))
      return new BookingError('NETWORK', 'Sem conexão com o servidor. Nada foi reservado. Verifique sua internet e tente novamente.');

    if (error.code === 'permission-denied' || error.code === 'aborted' || error.code === 'failed-precondition') {
      try {
        const [tripSnap, ...seatSnaps] = await Promise.all([
          getDoc(doc(db, 'trips', ctx.tripId)),
          ...ctx.seats.map((s) => getDoc(seatRef(db, ctx.tripId, s))),
        ]);
        const taken = ctx.seats.filter((_, i) => seatSnaps[i].exists());
        if (taken.length > 0) {
          // Duplo envio da MESMA operação: a outra tentativa gravou primeiro e esta foi recusada. Os assentos são nossos.
          const { foreign } = classifySeats(ctx.seats, seatSnaps, ctx.reservationId);
          if (foreign.length === 0 && taken.length === ctx.seats.length && !seatSnaps.some((s) => s.metadata.fromCache)) return 'confirmed';
          return new BookingError('SEATS_UNAVAILABLE', seatsUnavailableMessage(foreign.length > 0 ? foreign : taken), foreign.length > 0 ? foreign : taken);
        }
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

/**
 * A gravação foi enviada e a resposta não chegou. Os documentos de ocupação são públicos e guardam o ID da reserva,
 * então a releitura no SERVIDOR prova o resultado quando consegue ser feita:
 *  - todos os assentos com a nossa chave => a reserva existe;
 *  - algum assento com outra chave       => a nossa gravação não pode mais ser aplicada (assento tomado);
 *  - nenhum assento / releitura impossível / dado vindo só do cache => resultado desconhecido (a gravação ainda
 *    pode chegar ao servidor; repetir com a mesma chave é seguro).
 */
async function resolveUnknownOutcome(db: Firestore, ctx: FailureContext): Promise<BookingError | 'confirmed'> {
  try {
    const snaps = await Promise.all(ctx.seats.map((s) => getDoc(seatRef(db, ctx.tripId, s))));
    if (snaps.some((s) => s.metadata.fromCache)) return unknownOutcome();

    const { foreign } = classifySeats(ctx.seats, snaps, ctx.reservationId);
    if (foreign.length > 0) return new BookingError('SEATS_UNAVAILABLE', seatsUnavailableMessage(foreign), foreign);
    if (snaps.every((s) => s.exists())) return 'confirmed';
  } catch {
    // Sem conexão para verificar.
  }
  return unknownOutcome();
}
