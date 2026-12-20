import { describe, expect, it } from 'vitest';
import { RESERVATION_ID_PATTERN, reservationSignature } from '../../src/domain/attempt';

const base = { tripId: 'trip-1', seats: [2, 1], passengerName: 'Maria  Silva', phone: '(83) 99999-8888' };

describe('assinatura da operação de reserva (chave de idempotência)', () => {
  it('é a mesma para a mesma operação lógica, mesmo com ordem de assentos, espaços e máscara de telefone diferentes', () => {
    const same = { ...base, seats: [1, 2, 2], passengerName: ' Maria Silva ', phone: '+55 83 99999-8888' };
    expect(reservationSignature(same)).toBe(reservationSignature(base));
  });

  it.each([
    ['viagem', { tripId: 'trip-2' }],
    ['assentos', { seats: [1, 3] }],
    ['nome', { passengerName: 'Maria Souza' }],
    ['telefone', { phone: '(83) 98888-7777' }],
  ])('muda quando %s muda (outra operação exige outra chave)', (_campo, change) => {
    expect(reservationSignature({ ...base, ...change })).not.toBe(reservationSignature(base));
  });
});

describe('formato da chave de reserva', () => {
  it('aceita IDs automáticos do Firestore', () => {
    expect(RESERVATION_ID_PATTERN.test('aB3dE5gH7jK9mN1pQ3sT')).toBe(true);
  });

  it.each(['', 'a/b', '../trips/x', 'com espaço', 'a'.repeat(129)])('recusa %j (evita caminhos arbitrários no Firestore)', (id) => {
    expect(RESERVATION_ID_PATTERN.test(id)).toBe(false);
  });
});
