/**
 * Regressões e cenários de segurança específicos, além da matriz (authorization.matrix.test.ts).
 * Cada teste prova que o banco permanece INTACTO depois da tentativa recusada.
 */
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelReservation } from '../../src/services/admin';
import { createReservation } from '../../src/services/bookings';
import { asFs, bookingInput, expectConsistent, resetAndSeed, seedReservation, snapshotTrip, startEnv, type Contexts } from './helpers';

let ctx: Contexts;
let env: RulesTestEnvironment;
const client = (uid: string) => asFs(env.authenticatedContext(uid));

beforeAll(async () => {
  ctx = await startEnv();
  env = ctx.env;
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await resetAndSeed(env); });

const reservationDoc = (tripId: string, seats: unknown[], extra: Record<string, unknown> = {}) => ({
  tripId, seats, passengerName: 'Maria Silva', phone: '+5583999998888', status: 'confirmed', createdAt: serverTimestamp(), ...extra,
});
const claim = (b: ReturnType<typeof writeBatch>, db: Firestore, tripId: string, seat: number, reservationId: string) =>
  b.set(doc(db, 'trips', tripId, 'occupiedSeats', String(seat)), { reservationId, createdAt: serverTimestamp() });

describe('regressão: reserva "carona" sobre assento já ocupado', () => {
  // Antes da correção, `existsAfter(assento)` bastava: uma reserva confirmada podia ser criada para um assento que já
  // existia em occupiedSeats (de outra reserva), sem criar a própria ocupação => duas reservas confirmadas para o mesmo assento.
  it('reserva confirmada para assento ocupado por OUTRA reserva, sem tocar na ocupação, é recusada', async () => {
    await seedReservation(env, 'dona', [1]);
    const before = await snapshotTrip(env, 'trip-1');

    const db = client('invasor');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'carona'), reservationDoc('trip-1', [1]));
    await assertFails(batch.commit());

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
    await expectConsistent(env, 'trip-1');
  });

  it('reserva [1,2] que ocupa o assento livre 2 mas "pega carona" no 1 (ocupado por outra) é recusada por inteiro', async () => {
    await seedReservation(env, 'dona', [1]);
    const before = await snapshotTrip(env, 'trip-1');

    const db = client('invasor');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'carona'), reservationDoc('trip-1', [1, 2]));
    claim(batch, db, 'trip-1', 2, 'carona');
    await assertFails(batch.commit());

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('ocupação que aponta para OUTRA reserva já existente não vale como posse', async () => {
    await seedReservation(env, 'dona', [1]);
    const db = client('invasor');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'nova'), reservationDoc('trip-1', [2]));
    claim(batch, db, 'trip-1', 2, 'dona'); // aponta para uma reserva que não lista o assento 2
    await assertFails(batch.commit());
  });
});

describe('criação de reservas inválidas (cliente adulterado)', () => {
  it('assentos duplicados na mesma reserva', async () => {
    const db = client('u');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'dup'), reservationDoc('trip-1', [1, 1]));
    claim(batch, db, 'trip-1', 1, 'dup');
    await assertFails(batch.commit());
  });

  it.each([
    ['assento inexistente no ônibus', [99]],
    ['assento não inteiro', ['1']],
    ['lista vazia', []],
    ['mais de 6 assentos', [1, 2, 3, 4, 5, 6, 7]],
  ])('%s', async (_nome, seats) => {
    const db = client('u');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'inv'), reservationDoc('trip-1', seats as unknown[]));
    for (const s of (seats as unknown[]).slice(0, 6)) if (typeof s === 'number') claim(batch, db, 'trip-1', s, 'inv');
    await assertFails(batch.commit());
    expect((await snapshotTrip(env, 'trip-1')).reservations).toHaveLength(0);
  });

  it.each([
    ['encerrada para reservas', 'trip-closed'],
    ['cancelada', 'trip-cancelled'],
    ['com partida no passado', 'trip-past'],
    ['inexistente', 'trip-nao-existe'],
  ])('viagem %s', async (_nome, tripId) => {
    const db = client('u');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'rv'), reservationDoc(tripId, [1]));
    claim(batch, db, tripId, 1, 'rv');
    await assertFails(batch.commit());
    // Também pelo serviço do app (mensagem tratada, sem vazar detalhes internos).
    await expect(createReservation(client('u2'), bookingInput(tripId, [1]))).rejects.toMatchObject({ name: 'BookingError' });
  });

  it.each([
    ['estado intermediário "pending"', { status: 'pending' }],
    ['já criada como "cancelled"', { status: 'cancelled' }],
    ['campo extra não previsto', { isAdmin: true }],
    ['nome curto demais', { passengerName: 'Al' }],
    ['telefone fora do padrão E.164', { phone: '83999998888' }],
    ['createdAt forjado (data passada)', { createdAt: new Date(2020, 1, 1) }],
  ])('dados inválidos: %s', async (_nome, extra) => {
    const db = client('u');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'dv'), reservationDoc('trip-1', [1], extra));
    claim(batch, db, 'trip-1', 1, 'dv');
    await assertFails(batch.commit());
  });

  it('reserva de 6 assentos (limite de chamadas de acesso das regras) é aceita pelas regras e pelo serviço', async () => {
    const receipt = await createReservation(client('u'), bookingInput('trip-1', [1, 2, 3, 4, 5, 6]));
    const snap = await expectConsistent(env, 'trip-1');
    expect(snap.seats).toHaveLength(6);
    expect(snap.reservations[0].id).toBe(receipt.id);
  });
});

describe('histórico imutável e privilégios de administrador', () => {
  it('administrador não reabre, edita ou apaga uma reserva cancelada', async () => {
    await seedReservation(env, 'r1', [1, 2]);
    await cancelReservation(ctx.admin(), 'admin-1', 'r1');
    const before = await snapshotTrip(env, 'trip-1');
    const admin = ctx.admin();

    await assertFails(updateDoc(doc(admin, 'reservations', 'r1'), { status: 'confirmed' }));
    await assertFails(updateDoc(doc(admin, 'reservations', 'r1'), { passengerName: 'Outro Nome', cancelledAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(admin, 'reservations', 'r1'), { seats: [5] }));
    await assertFails(setDoc(doc(admin, 'reservations', 'r1'), reservationDoc('trip-1', [1, 2])));
    await assertFails(writeBatch(admin).delete(doc(admin, 'reservations', 'r1')).commit());

    expect(await snapshotTrip(env, 'trip-1')).toEqual(before);
  });

  it('o registro de auditoria não pode ser alterado nem apagado, nem por administrador', async () => {
    await seedReservation(env, 'r1', [1]);
    await cancelReservation(ctx.admin(), 'admin-1', 'r1');
    const admin = ctx.admin();
    await assertFails(updateDoc(doc(admin, 'auditLogs', 'cancel_r1'), { actorUid: 'outro' }));
    await assertFails(setDoc(doc(admin, 'auditLogs', 'cancel_r1'), { action: 'x' }));
    await assertFails(writeBatch(admin).delete(doc(admin, 'auditLogs', 'cancel_r1')).commit());
    expect((await getDoc(doc(admin, 'auditLogs', 'cancel_r1'))).data()).toMatchObject({ action: 'reservation.cancelled', actorUid: 'admin-1' });
  });

  it('administrador não forja auditoria em nome de outro administrador', async () => {
    await assertFails(setDoc(doc(ctx.admin(), 'auditLogs', 'forjado'), {
      action: 'trip.updated', actorUid: 'ex-admin', targetType: 'trip', targetId: 'trip-1', createdAt: serverTimestamp(), meta: {},
    }));
  });

  it('administrador não cria, promove, desativa nem exclui outros administradores', async () => {
    const admin = ctx.admin();
    await assertFails(setDoc(doc(admin, 'adminUsers', 'user-1'), { name: 'Promovido', active: true }));
    await assertFails(updateDoc(doc(admin, 'adminUsers', 'ex-admin'), { active: true }));
    await assertFails(updateDoc(doc(admin, 'adminUsers', 'admin-1'), { active: false }));
    await assertFails(getDocs(collection(admin, 'adminUsers')));
  });

  it('desativar um administrador revoga as permissões imediatamente', async () => {
    await seedReservation(env, 'r1', [1]);
    const admin = ctx.admin();
    await assertSucceeds(getDocs(collection(admin, 'reservations')));

    await env.withSecurityRulesDisabled(async (c) => {
      await updateDoc(doc(asFs(c), 'adminUsers', 'admin-1'), { active: false });
    });

    await assertFails(getDocs(collection(admin, 'reservations')));
    await assertFails(cancelReservation(admin, 'admin-1', 'r1'));
    await assertFails(setDoc(doc(admin, 'trips', 'trip-novo'), { busId: 'bus-1', driverId: 'drv-1', origin: 'AA', destination: 'BB', departureAt: new Date(Date.now() + 86_400_000), status: 'scheduled', acceptingReservations: true }));
    expect((await snapshotTrip(env, 'trip-1')).reservations[0]).toMatchObject({ status: 'confirmed' });
  });

  it('ocupação só pode ter os campos previstos e IDs numéricos', async () => {
    const db = client('u');
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'rx'), reservationDoc('trip-1', [1]));
    batch.set(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1'), { reservationId: 'rx', createdAt: serverTimestamp(), nome: 'vazamento' });
    await assertFails(batch.commit());

    const b2 = writeBatch(db);
    b2.set(doc(db, 'reservations', 'ry'), reservationDoc('trip-1', [1]));
    b2.set(doc(db, 'trips', 'trip-1', 'occupiedSeats', 'abc'), { reservationId: 'ry', createdAt: serverTimestamp() });
    await assertFails(b2.commit());
  });
});

describe('privacidade: ocupação pública não expõe dados pessoais', () => {
  it('o documento público de ocupação contém apenas reservationId e createdAt', async () => {
    await createReservation(client('u'), bookingInput('trip-1', [3], { passengerName: 'Maria Silva' }));
    const seats = await getDocs(collection(ctx.anon(), 'trips', 'trip-1', 'occupiedSeats'));
    expect(seats.docs).toHaveLength(1);
    expect(Object.keys(seats.docs[0].data()).sort()).toEqual(['createdAt', 'reservationId']);
    expect(JSON.stringify(seats.docs[0].data())).not.toMatch(/Maria|\+55/);
  });
});
