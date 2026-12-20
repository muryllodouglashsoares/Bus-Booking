import { normalizeName, normalizePhone } from './validators';

/**
 * Assinatura de uma operação lógica de reserva. A chave de idempotência (ID da reserva) só pode ser
 * reutilizada enquanto a assinatura não mudar: com outros assentos, nome ou telefone é outra operação
 * e precisa de outra chave.
 */
export function reservationSignature(input: { tripId: string; seats: readonly number[]; passengerName: string; phone: string }): string {
  const seats = [...new Set(input.seats)].sort((a, b) => a - b);
  return JSON.stringify([input.tripId, seats, normalizeName(input.passengerName), normalizePhone(input.phone) ?? input.phone.trim()]);
}

/** Formato aceito para IDs de reserva geradas pelo cliente (IDs automáticos do Firestore têm 20 caracteres alfanuméricos). */
export const RESERVATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
