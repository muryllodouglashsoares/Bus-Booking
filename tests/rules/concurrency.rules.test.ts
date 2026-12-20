/**
 * Concorrência real contra o emulador: vários clientes Firestore independentes disputam os mesmos assentos.
 * O estado final é lido DIRETAMENTE do banco (regras desligadas), não do retorno das Promises.
 *
 * Quando a concorrência admite mais de um resultado válido, os testes não impõem um vencedor: validam as invariantes
 * (ver `invariantViolations` em helpers.ts) e o conjunto de resultados permitidos.
 */
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelReservation } from '../../src/services/admin';
import { createReservation, newReservationId, type ReservationReceipt } from '../../src/services/bookings';
import { asFs, bookingInput, expectConsistent, resetAndSeed, seedReservation, seedTrip, snapshotTrip, startEnv, type Contexts } from './helpers';

let ctx: Contexts;
let env: RulesTestEnvironment;
const client = (uid: string) => asFs(env.authenticatedContext(uid));
const ROUNDS = 10;

beforeAll(async () => {
  ctx = await startEnv();
  env = ctx.env;
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await resetAndSeed(env); });

const fulfilled = (rs: PromiseSettledResult<ReservationReceipt>[]) =>
  rs.filter((r): r is PromiseFulfilledResult<ReservationReceipt> => r.status === 'fulfilled').map((r) => r.value);
const rejected = (rs: PromiseSettledResult<ReservationReceipt>[]) =>
  rs.filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason as { code: string; seats: number[] });

describe('duas reservas simultâneas para o MESMO assento', () => {
  it(`exatamente uma é confirmada, a outra falha de forma controlada (${ROUNDS} rodadas)`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const tripId = `race-same-${round}`;
      await seedTrip(env, tripId);

      const results = await Promise.allSettled([
        createReservation(client('user-a'), bookingInput(tripId, [5], { passengerName: 'Ana Souza' })),
        createReservation(client('user-b'), bookingInput(tripId, [5], { passengerName: 'Bruno Lima' })),
      ]);

      const winners = fulfilled(results);
      const losers = rejected(results);
      expect(winners, `rodada ${round}`).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect(losers[0]).toMatchObject({ code: 'SEATS_UNAVAILABLE', seats: [5] });

      // Estado final lido do banco: uma reserva confirmada e a ocupação aponta para a vencedora.
      const snap = await expectConsistent(env, tripId);
      expect(snap.reservations).toHaveLength(1);
      expect(snap.reservations[0]).toMatchObject({ id: winners[0].id, status: 'confirmed', seats: [5] });
      expect(snap.seats).toEqual([{ seat: 5, reservationId: winners[0].id }]);
    }
  });

  it('com 8 clientes disputando o mesmo assento, só um vence e os 7 restantes recebem SEATS_UNAVAILABLE', async () => {
    await seedTrip(env, 'race-eight');
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => createReservation(client(`user-${i}`), bookingInput('race-eight', [3], { passengerName: `Pessoa Numero${i}` }))),
    );
    expect(fulfilled(results)).toHaveLength(1);
    for (const r of rejected(results)) expect(r.code).toBe('SEATS_UNAVAILABLE');
    const snap = await expectConsistent(env, 'race-eight');
    expect(snap.reservations).toHaveLength(1);
    expect(snap.seats).toEqual([{ seat: 3, reservationId: fulfilled(results)[0].id }]);
  });
});

describe('reservas simultâneas com múltiplos assentos', () => {
  it(`A:[1,2] x B:[2,3]: um único vencedor (qualquer um), sem reserva parcial e sem ocupação duplicada (${ROUNDS} rodadas)`, async () => {
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const tripId = `race-overlap-${round}`;
      await seedTrip(env, tripId);

      const results = await Promise.allSettled([
        createReservation(client('user-a'), bookingInput(tripId, [1, 2], { passengerName: 'Ana Souza' })),
        createReservation(client('user-b'), bookingInput(tripId, [2, 3], { passengerName: 'Bruno Lima' })),
      ]);

      // O assento 2 é comum: ambas confirmarem seria duplicidade; ambas falharem deixaria assentos livres sem motivo.
      const winners = fulfilled(results);
      expect(winners, `rodada ${round}`).toHaveLength(1);
      expect(rejected(results)).toHaveLength(1);
      expect(rejected(results)[0].code).toBe('SEATS_UNAVAILABLE');
      expect(rejected(results)[0].seats).toEqual([2]);
      seen.add(winners[0].passengerName);

      const snap = await expectConsistent(env, tripId);
      // Todo-ou-nada: a ocupação é exatamente o conjunto de assentos da vencedora; o assento exclusivo da perdedora segue livre.
      expect(snap.reservations).toHaveLength(1);
      expect(snap.seats.map((s) => s.seat)).toEqual(winners[0].seats);
    }
    // Informativo (não é exigência): quem venceu pode variar entre rodadas.
    expect(seen.size).toBeGreaterThanOrEqual(1);
  });

  it('A:[1,2], B:[2,3] e C:[3,4]: nenhum par sobreposto é confirmado e a ocupação é a união exata das vencedoras', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const tripId = `race-chain-${round}`;
      await seedTrip(env, tripId);
      const sets = [[1, 2], [2, 3], [3, 4]];
      const results = await Promise.allSettled(
        sets.map((seats, i) => createReservation(client(`user-${i}`), bookingInput(tripId, seats, { passengerName: `Pessoa Numero${i}` }))),
      );
      const winners = fulfilled(results);
      expect(winners.length).toBeGreaterThanOrEqual(1);
      for (const r of rejected(results)) expect(r.code).toBe('SEATS_UNAVAILABLE');

      const snap = await expectConsistent(env, tripId);
      const union = winners.flatMap((w) => w.seats).sort((a, b) => a - b);
      expect(new Set(union).size).toBe(union.length); // sem assento repetido entre vencedoras
      expect(snap.seats.map((s) => s.seat)).toEqual(union);
      expect(snap.reservations.map((r) => r.id).sort()).toEqual(winners.map((w) => w.id).sort());
    }
  });

  it('reservas em assentos disjuntos não se atrapalham: todas são confirmadas', async () => {
    await seedTrip(env, 'race-disjoint');
    const results = await Promise.allSettled([
      createReservation(client('user-a'), bookingInput('race-disjoint', [1, 2])),
      createReservation(client('user-b'), bookingInput('race-disjoint', [3, 4])),
      createReservation(client('user-c'), bookingInput('race-disjoint', [5])),
    ]);
    expect(fulfilled(results)).toHaveLength(3);
    const snap = await expectConsistent(env, 'race-disjoint');
    expect(snap.seats.map((s) => s.seat)).toEqual([1, 2, 3, 4, 5]);
  });

  it('reserva com o limite de 6 assentos disputada por duas pessoas: uma confirma os 6, a outra nenhum', async () => {
    await seedTrip(env, 'race-six');
    const results = await Promise.allSettled([
      createReservation(client('user-a'), bookingInput('race-six', [1, 2, 3, 4, 5, 6])),
      createReservation(client('user-b'), bookingInput('race-six', [6, 5, 4, 3, 2, 1])),
    ]);
    expect(fulfilled(results)).toHaveLength(1);
    const snap = await expectConsistent(env, 'race-six');
    expect(snap.seats).toHaveLength(6);
    expect(new Set(snap.seats.map((s) => s.reservationId)).size).toBe(1);
  });
});

describe('mesma operação enviada mais de uma vez ao mesmo tempo (idempotência)', () => {
  it('duas requisições simultâneas com a MESMA chave resultam em uma única reserva e o mesmo comprovante', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const tripId = `race-idem-${round}`;
      await seedTrip(env, tripId);
      const reservationId = newReservationId(ctx.anon());
      const db = client('user-a');

      const results = await Promise.allSettled([
        createReservation(db, bookingInput(tripId, [1, 2], { reservationId })),
        createReservation(client('user-a'), bookingInput(tripId, [1, 2], { reservationId })),
      ]);

      // Nenhuma das duas pode ser reportada como "assento tomado por outra pessoa": os assentos são da própria operação.
      expect(rejected(results), `rodada ${round}`).toEqual([]);
      expect(new Set(fulfilled(results).map((r) => r.id))).toEqual(new Set([reservationId]));
      const snap = await expectConsistent(env, tripId);
      expect(snap.reservations).toHaveLength(1);
      expect(snap.seats.map((s) => s.seat)).toEqual([1, 2]);
    }
  });
});

describe('reserva concorrente com cancelamento dos mesmos assentos', () => {
  it(`A cancela a reserva [1,2] enquanto B tenta [2,3]: qualquer ordem válida mantém a integridade (${ROUNDS} rodadas)`, async () => {
    const outcomes = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const tripId = `race-cancel-${round}`;
      await seedTrip(env, tripId);
      await seedReservation(env, `orig-${round}`, [1, 2], tripId);

      const [cancel, booking] = await Promise.allSettled([
        cancelReservation(client('admin-1'), 'admin-1', `orig-${round}`),
        createReservation(client('user-b'), bookingInput(tripId, [2, 3], { passengerName: 'Bruno Lima' })),
      ]);

      // O cancelamento é sempre aceito (a reserva estava confirmada e o batch é atômico).
      expect(cancel.status, `rodada ${round}: ${cancel.status === 'rejected' ? String(cancel.reason) : ''}`).toBe('fulfilled');

      const snap = await expectConsistent(env, tripId);
      const original = snap.reservations.find((r) => r.id === `orig-${round}`);
      expect(original).toMatchObject({ status: 'cancelled', seats: [1, 2], cancelledBy: 'admin-1' }); // o histórico permanece
      expect(snap.audits).toContain(`cancel_orig-${round}`);

      if (booking.status === 'fulfilled') {
        // Cancelamento primeiro: B ocupa 2 e 3; o assento 1 ficou livre.
        outcomes.add('cancelou-depois-reservou');
        expect(snap.seats.map((s) => s.seat)).toEqual([2, 3]);
        expect(snap.seats.every((s) => s.reservationId === booking.value.id)).toBe(true);
      } else {
        // B leu o assento 2 ainda ocupado: falha controlada e nada fica ocupado.
        outcomes.add('reserva-recusada');
        expect((booking.reason as { code: string }).code).toBe('SEATS_UNAVAILABLE');
        expect(snap.seats).toEqual([]);
      }
    }
    expect(outcomes.size).toBeGreaterThanOrEqual(1); // quais ordens ocorreram é não determinístico; ambas são válidas
  });

  it('depois que o cancelamento termina, os assentos liberados podem ser reservados e o histórico não é alterado', async () => {
    await seedTrip(env, 'cancel-then-book');
    await seedReservation(env, 'orig', [1, 2], 'cancel-then-book');
    await cancelReservation(client('admin-1'), 'admin-1', 'orig');

    const receipt = await createReservation(client('user-b'), bookingInput('cancel-then-book', [2, 1]));
    const snap = await expectConsistent(env, 'cancel-then-book');
    expect(snap.reservations.map((r) => [r.id, r.status]).sort()).toEqual([['orig', 'cancelled'], [receipt.id, 'confirmed']].sort());
    expect(snap.seats.map((s) => s.reservationId)).toEqual([receipt.id, receipt.id]);
  });

  it('o estado de outra viagem não é afetado por reservas e cancelamentos concorrentes', async () => {
    await seedTrip(env, 'iso-a');
    await seedTrip(env, 'iso-b');
    await seedReservation(env, 'b-res', [1], 'iso-b');
    await Promise.allSettled([
      createReservation(client('user-a'), bookingInput('iso-a', [1, 2])),
      createReservation(client('user-b'), bookingInput('iso-a', [2, 3])),
    ]);
    const b = await expectConsistent(env, 'iso-b');
    expect(b.seats).toEqual([{ seat: 1, reservationId: 'b-res' }]);
    expect((await snapshotTrip(env, 'iso-b')).reservations).toHaveLength(1);
  });
});
