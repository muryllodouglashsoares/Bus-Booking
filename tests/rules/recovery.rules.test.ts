/**
 * Falhas de rede, repetição de requisições e idempotência contra o emulador (cliente Firestore real).
 * O cenário "gravação aplicada, resposta perdida" não é provocável de forma determinística no emulador; ele é
 * coberto com um Firestore simulado em tests/unit/bookings.recovery.test.ts.
 */
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelReservation } from '../../src/services/admin';
import { createReservation, newReservationId } from '../../src/services/bookings';
import { asFs, bookingInput, expectConsistent, occupiedIds, resetAndSeed, seedReservation, snapshotTrip, startEnv, type Contexts } from './helpers';

let ctx: Contexts;
let env: RulesTestEnvironment;
const client = (uid: string) => asFs(env.authenticatedContext(uid));

/**
 * Cliente cujo servidor é inalcançável (porta local sem nada escutando): simula a rede caída.
 * `disableNetwork()` NÃO serve aqui: transações do SDK não passam pela camada que ele desliga.
 */
let deadCount = 0;
function unreachableClient(): Firestore {
  const app = initializeApp({ projectId: 'demo-bus-booking' }, `dead-${deadCount++}`);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 1);
  return db;
}

beforeAll(async () => {
  ctx = await startEnv();
  env = ctx.env;
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await resetAndSeed(env); });

describe('falha de conexão durante a confirmação', () => {
  it('sem conexão: mensagem compreensível, nada é gravado, o mapa segue coerente e repetir com a mesma chave funciona', async () => {
    const db = client('user-a');
    const key = newReservationId(db);
    const occupiedBefore = await occupiedIds(ctx.anon(), 'trip-1');

    const err = await createReservation(unreachableClient(), bookingInput('trip-1', [2, 3], { reservationId: key })).catch((e) => e);
    expect(err).toMatchObject({ name: 'BookingError', code: 'NETWORK' });
    expect(err.message).toMatch(/sem conexão/i);
    expect(err.message).toMatch(/nada foi reservado/i);

    // Nenhuma reserva fantasma e nenhum assento ocupado.
    expect((await snapshotTrip(env, 'trip-1')).reservations).toHaveLength(0);
    expect(await occupiedIds(ctx.anon(), 'trip-1')).toEqual(occupiedBefore);

    // "Reconecta": o mesmo pedido, com a mesma chave, por um cliente que alcança o servidor.
    const receipt = await createReservation(db, bookingInput('trip-1', [2, 3], { reservationId: key }));
    expect(receipt.id).toBe(key);
    const snap = await expectConsistent(env, 'trip-1');
    expect(snap.reservations).toHaveLength(1);
    expect(snap.seats.map((s) => s.seat)).toEqual([2, 3]);
  }, 90_000);
});

describe('repetição de requisição e idempotência', () => {
  it('reenviar a MESMA operação (mesma chave) devolve o mesmo comprovante e não cria outra reserva', async () => {
    const key = newReservationId(ctx.anon());
    const first = await createReservation(client('user-a'), bookingInput('trip-1', [1, 2], { reservationId: key }));
    const again = await createReservation(client('user-a'), bookingInput('trip-1', [2, 1], { reservationId: key }));

    expect(again).toEqual(first);
    const snap = await expectConsistent(env, 'trip-1');
    expect(snap.reservations).toHaveLength(1);
    expect(snap.reservations[0]).toMatchObject({ id: key, status: 'confirmed', seats: [1, 2] });
    expect(snap.seats).toEqual([{ seat: 1, reservationId: key }, { seat: 2, reservationId: key }]);
  });

  it('sem chave, duas chamadas iguais NÃO duplicam assentos: a segunda recebe SEATS_UNAVAILABLE (ocupação é exclusiva)', async () => {
    await createReservation(client('user-a'), bookingInput('trip-1', [1, 2]));
    await expect(createReservation(client('user-a'), bookingInput('trip-1', [1, 2]))).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE' });
    expect((await expectConsistent(env, 'trip-1')).reservations).toHaveLength(1);
  });

  it('a mesma chave com OUTROS assentos não é a mesma operação: é recusada e nada muda', async () => {
    const key = newReservationId(ctx.anon());
    await createReservation(client('user-a'), bookingInput('trip-1', [1, 2], { reservationId: key }));
    const before = await snapshotTrip(env, 'trip-1');

    await expect(createReservation(client('user-a'), bookingInput('trip-1', [2, 3], { reservationId: key }))).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE', seats: [2] });
    await expect(createReservation(client('user-a'), bookingInput('trip-1', [3], { reservationId: key }))).rejects.toBeTruthy();

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('a chave de uma reserva alheia não permite alterá-la nem ocupar assentos extras', async () => {
    const key = newReservationId(ctx.anon());
    await createReservation(client('user-a'), bookingInput('trip-1', [1, 2], { reservationId: key, passengerName: 'Ana Souza' }));
    const before = await snapshotTrip(env, 'trip-1');

    // Outra pessoa conhece a chave (ela é pública em occupiedSeats) e tenta sobrescrever dados ou acrescentar assentos.
    const intruder = client('user-b');
    await expect(createReservation(intruder, bookingInput('trip-1', [1, 2, 3], { reservationId: key, passengerName: 'Invasor Teste' }))).rejects.toBeTruthy();
    await expect(createReservation(intruder, bookingInput('trip-1', [4], { reservationId: key, passengerName: 'Invasor Teste' }))).rejects.toBeTruthy();

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
    expect(before.reservations[0]).toMatchObject({ passengerName: 'Ana Souza', seats: [1, 2] });
  });

  it('limitação conhecida: repetir a mesma chave e os mesmos assentos devolve um comprovante montado localmente, sem alterar a reserva original', async () => {
    const key = newReservationId(ctx.anon());
    await createReservation(client('user-a'), bookingInput('trip-1', [1, 2], { reservationId: key, passengerName: 'Ana Souza' }));
    const before = await snapshotTrip(env, 'trip-1');

    // O servidor não consegue autenticar o chamador (o público não lê reservas), então a resposta é só "estes assentos são desta chave".
    const echoed = await createReservation(client('user-b'), bookingInput('trip-1', [1, 2], { reservationId: key, passengerName: 'Outra Pessoa' }));
    expect(echoed.id).toBe(key);
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before); // nada foi escrito
    expect(before.reservations[0]).toMatchObject({ passengerName: 'Ana Souza' });
  });

  it('chave de uma reserva que o administrador já cancelou não ressuscita a reserva nem ocupa assentos', async () => {
    const key = newReservationId(ctx.anon());
    await createReservation(client('user-a'), bookingInput('trip-1', [1, 2], { reservationId: key }));
    await cancelReservation(ctx.admin(), 'admin-1', key);
    const before = await snapshotTrip(env, 'trip-1');

    await expect(createReservation(client('user-a'), bookingInput('trip-1', [1, 2], { reservationId: key }))).rejects.toMatchObject({ name: 'BookingError' });
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
    await expectConsistent(env, 'trip-1');

    // Uma nova operação (nova chave) para os mesmos assentos funciona normalmente.
    const again = await createReservation(client('user-a'), bookingInput('trip-1', [1, 2]));
    expect(again.id).not.toBe(key);
    await expectConsistent(env, 'trip-1');
  });

  it('chave com formato inválido (caminho arbitrário) é recusada antes de acessar o banco', async () => {
    await seedReservation(env, 'existente', [8]);
    const before = await snapshotTrip(env, 'trip-1');
    await expect(createReservation(client('user-a'), bookingInput('trip-1', [1], { reservationId: 'trips/trip-1' }))).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });
});
