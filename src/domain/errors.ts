/**
 * - NETWORK:          a falha ocorreu ANTES do envio da gravação: nada foi registrado.
 * - OUTCOME_UNKNOWN:  a gravação foi enviada, mas a resposta não chegou e a releitura não provou o resultado.
 *                     A reserva pode ou não existir; repetir com a mesma chave de idempotência é seguro.
 */
export type BookingErrorCode =
  | 'SEATS_UNAVAILABLE'
  | 'TRIP_UNAVAILABLE'
  | 'INVALID_DATA'
  | 'NETWORK'
  | 'OUTCOME_UNKNOWN'
  | 'UNKNOWN';

export class BookingError extends Error {
  readonly code: BookingErrorCode;
  readonly seats: number[];

  constructor(code: BookingErrorCode, message: string, seats: number[] = []) {
    super(message);
    this.name = 'BookingError';
    this.code = code;
    this.seats = seats;
  }
}

export function seatsUnavailableMessage(seats: number[]): string {
  if (seats.length === 1) return `O assento ${seats[0]} acabou de ser reservado por outra pessoa. Escolha outro assento.`;
  return `Os assentos ${seats.join(', ')} acabaram de ser reservados por outra pessoa. Escolha outros assentos.`;
}
