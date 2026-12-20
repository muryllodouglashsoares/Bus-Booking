/**
 * Cancelamento e restauração dos assentos, contra o emulador.
 * Invariantes após um cancelamento bem-sucedido: reserva preservada com status `cancelled`, assentos livres,
 * outras reservas intactas, auditoria presente e sem divergência entre os três. Se algo falha, nada é aplicado.
 */
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { disableNetwork, doc, enableNetwork, getDoc, serverTimestamp, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelReservation } from '../../src/services/admin';
import { createReservation } from '../../src/services/bookings';
import { asFs, bookingInput, expectConsistent, resetAndSeed, seedReservation, seedTrip, snapshotTrip, startEnv, type Contexts } from './helpers';

let ctx: Contexts;
let env: RulesTestEnvironment;
const client = (uid: string) => asFs(env.authenticatedContext(uid));

beforeAll(async () => {
  ctx = await startEnv();
  env = ctx.env;
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await resetAndSeed(env); });

interface CancelBatchOptions {
  /** Assentos cuja ocupação entra no batch (padrão: todos os da reserva). */
  deleteSeats?: number[];
  /** `false` omite o log; um objeto substitui campos do log. */
  audit?: false | Record<string, unknown>;
  /** Operações extras no mesmo batch. */
  extra?: (batch: ReturnType<typeof writeBatch>, db: Firestore) => void;
}

/** Monta manualmente o batch de cancelamento, para provar o que as regras aceitam ou recusam. */
function cancelBatch(db: Firestore, uid: string, id: string, tripId: string, seats: number[], opts: CancelBatchOptions = {}) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'reservations', id), { status: 'cancelled', cancelledAt: serverTimestamp(), cancelledBy: uid });
  for (const s of opts.deleteSeats ?? seats) batch.delete(doc(db, 'trips', tripId, 'occupiedSeats', String(s)));
  if (opts.audit !== false) {
    batch.set(doc(db, 'auditLogs', `cancel_${id}`), {
      action: 'reservation.cancelled', actorUid: uid, targetType: 'reservation', targetId: id, createdAt: serverTimestamp(), meta: { tripId, seats },
      ...opts.audit,
    });
  }
  opts.extra?.(batch, db);
  return batch;
}

describe('cancelamento bem-sucedido', () => {
  it('reserva de UM assento: assento liberado, histórico preservado, auditoria registrada', async () => {
    await seedReservation(env, 'r1', [4]);
    await cancelReservation(ctx.admin(), 'admin-1', 'r1');

    const snap = await expectConsistent(env, 'trip-1');
    expect(snap.seats).toEqual([]);
    expect(snap.reservations).toHaveLength(1);
    expect(snap.reservations[0]).toMatchObject({ id: 'r1', status: 'cancelled', cancelledBy: 'admin-1', seats: [4], passengerName: 'Maria Silva' });
    expect(snap.audits).toEqual(['cancel_r1']);

    const audit = await assertSucceeds(getDoc(doc(ctx.admin(), 'auditLogs', 'cancel_r1')));
    expect(audit.data()).toMatchObject({ action: 'reservation.cancelled', actorUid: 'admin-1', targetType: 'reservation', targetId: 'r1', meta: { tripId: 'trip-1', seats: [4] } });
  });

  it('reserva de MÚLTIPLOS assentos (limite de 6): todos são liberados e as outras reservas permanecem intactas', async () => {
    await seedReservation(env, 'big', [1, 2, 3, 4, 5, 6]);
    await seedReservation(env, 'other', [7, 8]);
    const before = await snapshotTrip(env, 'trip-1');

    await cancelReservation(ctx.admin(), 'admin-1', 'big');

    const snap = await expectConsistent(env, 'trip-1');
    expect(snap.seats).toEqual([{ seat: 7, reservationId: 'other' }, { seat: 8, reservationId: 'other' }]);
    expect(snap.reservations.find((r) => r.id === 'other')).toEqual(before.reservations.find((r) => r.id === 'other'));
    expect(snap.reservations.find((r) => r.id === 'big')).toMatchObject({ status: 'cancelled', seats: [1, 2, 3, 4, 5, 6] });
  });

  it('reserva de outra viagem com o mesmo assento não é afetada', async () => {
    await seedReservation(env, 'a', [1, 2], 'trip-1');
    await seedReservation(env, 'b', [1, 2], 'trip-2');
    await cancelReservation(ctx.admin(), 'admin-1', 'a');
    expect((await expectConsistent(env, 'trip-2')).seats).toEqual([{ seat: 1, reservationId: 'b' }, { seat: 2, reservationId: 'b' }]);
  });

  it('assentos liberados voltam a ser reservados (inclusive por quem tinha a reserva original)', async () => {
    const original = await createReservation(ctx.anon(), bookingInput('trip-1', [1, 2, 3]));
    await cancelReservation(ctx.admin(), 'admin-1', original.id);
    const again = await createReservation(ctx.anon(), bookingInput('trip-1', [3, 2, 1]));
    const snap = await expectConsistent(env, 'trip-1');
    expect(again.id).not.toBe(original.id);
    expect(snap.seats.map((s) => s.reservationId)).toEqual([again.id, again.id, again.id]);
    expect(snap.reservations.map((r) => r.status).sort()).toEqual(['cancelled', 'confirmed']);
  });
});

describe('cancelamento recusado (nada muda)', () => {
  it('reserva já cancelada: mensagem clara e nenhuma alteração (nem nova auditoria)', async () => {
    await seedReservation(env, 'r1', [1, 2]);
    await cancelReservation(ctx.admin(), 'admin-1', 'r1');
    const before = await snapshotTrip(env, 'trip-1');

    await expect(cancelReservation(ctx.admin(), 'admin-1', 'r1')).rejects.toThrow(/já foi cancelada/i);
    // Mesmo contornando o serviço, a regra só aceita confirmed -> cancelled.
    await assertFails(cancelBatch(ctx.admin(), 'admin-1', 'r1', 'trip-1', []).commit());

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it.each([
    ['visitante', () => ctx.anon(), 'x'],
    ['usuário autenticado comum', () => client('user-1'), 'user-1'],
    ['administrador desativado', () => ctx.exAdmin(), 'ex-admin'],
  ])('%s não cancela (pelo serviço nem por batch manual) e nenhum assento é liberado', async (_nome, db, uid) => {
    await seedReservation(env, 'r1', [1, 2]);
    const before = await snapshotTrip(env, 'trip-1');

    await expect(cancelReservation(db(), uid, 'r1')).rejects.toBeTruthy();
    await assertFails(cancelBatch(db(), uid, 'r1', 'trip-1', [1, 2]).commit());

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('liberar assentos diretamente (sem cancelar a reserva) é recusado para todos, inclusive administradores', async () => {
    await seedReservation(env, 'r1', [1, 2]);
    const before = await snapshotTrip(env, 'trip-1');

    for (const db of [ctx.anon(), client('user-1'), ctx.admin(), ctx.exAdmin()]) {
      await assertFails(writeBatch(db).delete(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1')).commit());
    }
    // Nem mesmo com um log de auditoria de cancelamento "de enfeite" e sem alterar o status da reserva.
    const admin = ctx.admin();
    const batch = writeBatch(admin);
    batch.delete(doc(admin, 'trips', 'trip-1', 'occupiedSeats', '1'));
    batch.set(doc(admin, 'auditLogs', 'cancel_r1'), {
      action: 'reservation.cancelled', actorUid: 'admin-1', targetType: 'reservation', targetId: 'r1', createdAt: serverTimestamp(), meta: {},
    });
    await assertFails(batch.commit());

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });
});

describe('falha durante o cancelamento: nenhum estado parcial', () => {
  const seed = async () => {
    await seedReservation(env, 'r1', [1, 2, 3]);
    await seedReservation(env, 'r2', [4]);
    return snapshotTrip(env, 'trip-1');
  };

  it('batch válido montado à mão é aceito (controle: os testes abaixo falham só pelo defeito introduzido)', async () => {
    await seed();
    await assertSucceeds(cancelBatch(ctx.admin(), 'admin-1', 'r1', 'trip-1', [1, 2, 3]).commit());
    await expectConsistent(env, 'trip-1');
  });

  it('cancelar sem remover TODOS os assentos (um assento "preso") é recusado por inteiro', async () => {
    const before = await seed();
    await assertFails(cancelBatch(ctx.admin(), 'admin-1', 'r1', 'trip-1', [1, 2, 3], { deleteSeats: [1, 2] }).commit());
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('cancelar sem remover nenhum assento é recusado por inteiro', async () => {
    const before = await seed();
    await assertFails(cancelBatch(ctx.admin(), 'admin-1', 'r1', 'trip-1', [1, 2, 3], { deleteSeats: [] }).commit());
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('cancelar sem o registro de auditoria é recusado por inteiro', async () => {
    const before = await seed();
    await assertFails(cancelBatch(ctx.admin(), 'admin-1', 'r1', 'trip-1', [1, 2, 3], { audit: false }).commit());
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it.each([
    ['ação diferente', { action: 'trip.updated' }],
    ['alvo de outra reserva', { targetId: 'r2' }],
    ['tipo de alvo diferente', { targetType: 'trip' }],
  ])('auditoria incoerente com o cancelamento (%s) é recusada e nada é aplicado', async (_nome, audit) => {
    const before = await seed();
    await assertFails(cancelBatch(ctx.admin(), 'admin-1', 'r1', 'trip-1', [1, 2, 3], { audit }).commit());
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('uma operação inválida no meio do batch (liberar assento de OUTRA reserva) derruba o cancelamento inteiro', async () => {
    const before = await seed();
    const batch = cancelBatch(ctx.admin(), 'admin-1', 'r1', 'trip-1', [1, 2, 3], {
      extra: (b, db) => b.delete(doc(db, 'trips', 'trip-1', 'occupiedSeats', '4')),
    });
    await assertFails(batch.commit());
    const after = await snapshotTrip(env, 'trip-1');
    expect(after).toEqual(before);
    expect(after.seats.map((s) => s.seat)).toEqual([1, 2, 3, 4]);
  });

  it('cancelamento com identidade falsa (cancelledBy/actorUid diferentes do usuário autenticado) é recusado', async () => {
    const before = await seed();
    await assertFails(cancelBatch(ctx.admin(), 'outro-admin', 'r1', 'trip-1', [1, 2, 3]).commit());
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('sem conexão: o cancelamento falha de forma visível, nada é aplicado e repetir depois funciona', async () => {
    const before = await seed();
    const offline = ctx.admin();
    await disableNetwork(offline);

    await expect(cancelReservation(offline, 'admin-1', 'r1')).rejects.toBeTruthy();
    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);

    await enableNetwork(offline);
    await cancelReservation(offline, 'admin-1', 'r1');
    const snap = await expectConsistent(env, 'trip-1');
    expect(snap.reservations.find((r) => r.id === 'r1')).toMatchObject({ status: 'cancelled' });
    expect(snap.seats).toEqual([{ seat: 4, reservationId: 'r2' }]);
  }, 60_000);
});

describe('cancelamentos concorrentes', () => {
  it('dois administradores cancelam a mesma reserva ao mesmo tempo: um sucesso, uma única auditoria, estado consistente', async () => {
    for (let round = 0; round < 5; round++) {
      const tripId = `double-cancel-${round}`;
      await seedTrip(env, tripId);
      await seedReservation(env, `r${round}`, [1, 2], tripId);

      const results = await Promise.allSettled([
        cancelReservation(client('admin-1'), 'admin-1', `r${round}`),
        cancelReservation(client('admin-1'), 'admin-1', `r${round}`),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled'), `rodada ${round}`).toHaveLength(1);
      const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      // Mensagem tratada (não um erro cru do Firestore): a reserva já foi cancelada pela outra tentativa.
      expect(String(failure?.reason?.message)).toMatch(/já foi cancelada/i);

      const snap = await expectConsistent(env, tripId);
      expect(snap.seats).toEqual([]);
      expect(snap.audits.filter((a) => a === `cancel_r${round}`)).toHaveLength(1);
    }
  });
});
