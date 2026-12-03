/**
 * Testes de integração das regras do Firestore e da operação real de reserva/cancelamento,
 * executados no emulador (`npm run test:rules`). Não testam apenas a interface.
 */
import { readFileSync } from 'node:fs';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch, type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BookingError } from '../../src/domain/errors';
import { buildLayout, seatNumbersOf } from '../../src/domain/layout';
import { cancelReservation } from '../../src/services/admin';
import { createReservation } from '../../src/services/bookings';

let env: RulesTestEnvironment;

const layout = buildLayout({ rows: 2, left: 2, right: 2 }); // 8 assentos
const DAY = 24 * 3600 * 1000;
const future = () => Timestamp.fromMillis(Date.now() + 7 * DAY);
const past = () => Timestamp.fromMillis(Date.now() - DAY);

const asFs = (ctx: { firestore: () => unknown }) => ctx.firestore() as unknown as Firestore;
const anon = () => asFs(env.unauthenticatedContext());
const user = () => asFs(env.authenticatedContext('user-1'));
const admin = () => asFs(env.authenticatedContext('admin-1'));

const input = (tripId: string, seats: number[]) => ({ tripId, seats, passengerName: 'Maria Silva', phone: '(83) 99999-8888' });
const occupiedIds = async (db: Firestore, tripId: string) =>
  (await getDocs(collection(db, 'trips', tripId, 'occupiedSeats'))).docs.map((d) => d.id).sort();

const tripBase = { busId: 'bus-1', driverId: 'drv-1', origin: 'Itaporanga', destination: 'João Pessoa', arrivalAt: null };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-bus-booking',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = asFs(ctx);
    await setDoc(doc(db, 'adminUsers', 'admin-1'), { name: 'Admin', active: true });
    await setDoc(doc(db, 'buses', 'bus-1'), {
      plate: 'ABC1D23', label: 'Ônibus 1', category: 'Convencional', status: 'active', seatNumbers: seatNumbersOf(layout), layout,
    });
    await setDoc(doc(db, 'trips', 'trip-1'), { ...tripBase, departureAt: future(), status: 'scheduled', acceptingReservations: true });
    await setDoc(doc(db, 'trips', 'trip-2'), { ...tripBase, departureAt: future(), status: 'scheduled', acceptingReservations: true });
    await setDoc(doc(db, 'trips', 'trip-cancelled'), { ...tripBase, departureAt: future(), status: 'cancelled', acceptingReservations: false });
    await setDoc(doc(db, 'trips', 'trip-closed'), { ...tripBase, departureAt: future(), status: 'scheduled', acceptingReservations: false });
    await setDoc(doc(db, 'trips', 'trip-past'), { ...tripBase, departureAt: past(), status: 'scheduled', acceptingReservations: true });
  });
});

describe('reserva', () => {
  it('reserva um único assento e o torna ocupado', async () => {
    const receipt = await createReservation(anon(), input('trip-1', [3]));
    expect(receipt.code).toMatch(/^RSV-[A-Z0-9]{8}$/);
    expect(receipt.phone).toBe('+5583999998888');
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['3']);
  });

  it('reserva múltiplos assentos em uma única operação', async () => {
    const receipt = await createReservation(anon(), input('trip-1', [4, 1, 2]));
    expect(receipt.seats).toEqual([1, 2, 4]);
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['1', '2', '4']);
  });

  it('rejeita assento já ocupado com mensagem clara', async () => {
    await createReservation(anon(), input('trip-1', [5]));
    const err = await createReservation(user(), input('trip-1', [5])).catch((e) => e);
    expect(err).toBeInstanceOf(BookingError);
    expect(err.code).toBe('SEATS_UNAVAILABLE');
    expect(err.seats).toEqual([5]);
    expect(err.message).toMatch(/assento 5/i);
  });

  it('duas reservas simultâneas do mesmo assento: apenas uma é confirmada', async () => {
    const attempts = Array.from({ length: 8 }, (_, i) =>
      createReservation(i % 2 ? anon() : user(), { ...input('trip-1', [6]), passengerName: `Pessoa Numero${i}` }),
    );
    const results = await Promise.allSettled(attempts);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results) {
      if (r.status === 'rejected') expect(r.reason.code).toBe('SEATS_UNAVAILABLE');
    }
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['6']);
    await env.withSecurityRulesDisabled(async (ctx) => {
      const reservations = await getDocs(collection(asFs(ctx), 'reservations'));
      expect(reservations.size).toBe(1);
    });
  });

  it('falha parcial: se um dos assentos estiver ocupado, a operação inteira falha e nenhum assento é ocupado', async () => {
    await createReservation(anon(), input('trip-1', [4]));
    const err = await createReservation(user(), input('trip-1', [3, 4])).catch((e) => e);
    expect(err.code).toBe('SEATS_UNAVAILABLE');
    expect(err.seats).toEqual([4]);
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['4']);
  });

  it('o mesmo assento pode ser reservado em outra viagem (disponibilidade é por viagem)', async () => {
    await createReservation(anon(), input('trip-1', [2]));
    await createReservation(anon(), input('trip-2', [2]));
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['2']);
    expect(await occupiedIds(anon(), 'trip-2')).toEqual(['2']);
  });

  it.each(['trip-cancelled', 'trip-closed', 'trip-past'])('não aceita reservas em viagem indisponível (%s)', async (tripId) => {
    const err = await createReservation(anon(), input(tripId, [1])).catch((e) => e);
    expect(err).toBeInstanceOf(BookingError);
    expect(err.code).toBe('TRIP_UNAVAILABLE');
    expect(await occupiedIds(admin(), tripId)).toEqual([]);
  });

  it('valida nome, telefone e quantidade de assentos antes de gravar', async () => {
    await expect(createReservation(anon(), { ...input('trip-1', [1]), phone: '123' })).rejects.toMatchObject({ code: 'INVALID_DATA' });
    await expect(createReservation(anon(), { ...input('trip-1', [1]), passengerName: 'Ana' })).rejects.toMatchObject({ code: 'INVALID_DATA' });
    await expect(createReservation(anon(), input('trip-1', []))).rejects.toMatchObject({ code: 'INVALID_DATA' });
  });
});

describe('regras do Firestore contra clientes adulterados', () => {
  const reservationDoc = (seats: number[], extra: Record<string, unknown> = {}) => ({
    tripId: 'trip-1', seats, passengerName: 'Maria Silva', phone: '+5583999998888', status: 'confirmed', createdAt: serverTimestamp(), ...extra,
  });

  it('nega reserva com 2 assentos que ocupa só 1 (assento "fantasma")', async () => {
    const db = anon();
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'r1'), reservationDoc([1, 2]));
    batch.set(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1'), { reservationId: 'r1', createdAt: serverTimestamp() });
    await assertFails(batch.commit());
  });

  it('nega ocupar assento sem reserva correspondente', async () => {
    await assertFails(setDoc(doc(anon(), 'trips', 'trip-1', 'occupiedSeats', '1'), { reservationId: 'x', createdAt: serverTimestamp() }));
  });

  it('nega sobrescrever um assento já ocupado', async () => {
    await createReservation(anon(), input('trip-1', [1]));
    const db = anon();
    const batch = writeBatch(db);
    batch.set(doc(db, 'reservations', 'r2'), reservationDoc([1]));
    batch.set(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1'), { reservationId: 'r2', createdAt: serverTimestamp() });
    await assertFails(batch.commit());
  });

  it('nega assento que não existe no ônibus, mais de 6 assentos e telefone inválido', async () => {
    for (const [seats, extra] of [[[99], {}], [[1, 2, 3, 4, 5, 6, 7], {}], [[1], { phone: '999' }]] as const) {
      const db = anon();
      const batch = writeBatch(db);
      batch.set(doc(db, 'reservations', 'rx'), reservationDoc([...seats], extra));
      for (const s of seats.slice(0, 6)) batch.set(doc(db, 'trips', 'trip-1', 'occupiedSeats', String(s)), { reservationId: 'rx', createdAt: serverTimestamp() });
      await assertFails(batch.commit());
    }
  });
});

describe('acesso e cancelamento', () => {
  it('público e usuários comuns não leem dados pessoais das reservas', async () => {
    const { id } = await createReservation(anon(), input('trip-1', [1]));
    await assertFails(getDoc(doc(anon(), 'reservations', id)));
    await assertFails(getDoc(doc(user(), 'reservations', id)));
    await assertFails(getDocs(collection(anon(), 'reservations')));
    await assertSucceeds(getDoc(doc(admin(), 'reservations', id)));
  });

  it('acesso não autorizado: não administradores não cancelam nem liberam assentos', async () => {
    const { id } = await createReservation(anon(), input('trip-1', [1, 2]));
    await expect(cancelReservation(anon(), 'x', id)).rejects.toBeTruthy();
    await expect(cancelReservation(user(), 'user-1', id)).rejects.toBeTruthy();
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['1', '2']);
  });

  it('o painel só reconhece administradores ativos (adminUsers é somente leitura do próprio documento)', async () => {
    await assertSucceeds(getDoc(doc(admin(), 'adminUsers', 'admin-1')));
    await assertFails(getDoc(doc(admin(), 'adminUsers', 'outro')));
    await assertFails(setDoc(doc(user(), 'adminUsers', 'user-1'), { name: 'Eu', active: true }));
    await assertFails(setDoc(doc(admin(), 'adminUsers', 'admin-2'), { name: 'Novo', active: true }));
  });

  it('administrador desativado (active=false) perde o acesso às operações administrativas', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(asFs(ctx), 'adminUsers', 'ex-admin'), { name: 'Ex-admin', active: false });
      await setDoc(doc(asFs(ctx), 'reservations', 'r1'), { tripId: 'trip-1', seats: [1], passengerName: 'Maria Silva', phone: '+5583999998888', status: 'confirmed' });
    });
    const exAdmin = asFs(env.authenticatedContext('ex-admin'));
    await assertFails(getDoc(doc(exAdmin, 'reservations', 'r1')));
    await assertFails(setDoc(doc(exAdmin, 'drivers', 'd1'), { name: 'Motorista', active: true }));
    await assertFails(setDoc(doc(exAdmin, 'adminUsers', 'ex-admin'), { name: 'Ex-admin', active: true }));
  });

  it('cancelamento libera todos os assentos, mantém o histórico e registra auditoria', async () => {
    const { id } = await createReservation(anon(), input('trip-1', [1, 2, 3]));
    await createReservation(anon(), input('trip-1', [4]));
    await cancelReservation(admin(), 'admin-1', id);

    // Assentos liberados; a outra reserva continua ativa; mapa nunca tem estado "cancelado".
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['4']);
    const seatDocs = await getDocs(collection(anon(), 'trips', 'trip-1', 'occupiedSeats'));
    for (const d of seatDocs.docs) expect(JSON.stringify(d.data()).toLowerCase()).not.toContain('cancel');

    // Histórico permanece com status de cancelamento.
    const snap = await getDoc(doc(admin(), 'reservations', id));
    expect(snap.exists()).toBe(true);
    expect(snap.data()).toMatchObject({ status: 'cancelled', cancelledBy: 'admin-1', seats: [1, 2, 3], passengerName: 'Maria Silva' });
    expect(snap.data()?.cancelledAt).toBeTruthy();

    // Auditoria registrada.
    const audit = await getDoc(doc(admin(), 'auditLogs', `cancel_${id}`));
    expect(audit.data()).toMatchObject({ action: 'reservation.cancelled', actorUid: 'admin-1', targetId: id });
  });

  it('assentos liberados podem ser reservados novamente', async () => {
    const { id } = await createReservation(anon(), input('trip-1', [1, 2]));
    await cancelReservation(admin(), 'admin-1', id);
    await createReservation(user(), input('trip-1', [2, 1]));
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['1', '2']);
  });

  it('não é possível cancelar duas vezes a mesma reserva', async () => {
    const { id } = await createReservation(anon(), input('trip-1', [1]));
    await cancelReservation(admin(), 'admin-1', id);
    await expect(cancelReservation(admin(), 'admin-1', id)).rejects.toThrow(/já foi cancelada/i);
  });

  it('administrador não consegue liberar assento sem cancelar a reserva', async () => {
    await createReservation(anon(), input('trip-1', [1]));
    await assertFails(writeBatch(admin()).delete(doc(admin(), 'trips', 'trip-1', 'occupiedSeats', '1')).commit());
    expect(await occupiedIds(anon(), 'trip-1')).toEqual(['1']);
  });
});

describe('consulta pública de viagens', () => {
  it('só lista viagens agendadas e abertas a reservas', async () => {
    const { query, where, getDocs: gd, collection: col } = await import('firebase/firestore');
    const snap = await assertSucceeds(
      gd(query(col(anon(), 'trips'), where('status', '==', 'scheduled'), where('acceptingReservations', '==', true))),
    );
    expect(snap.docs.map((d) => d.id).sort()).toEqual(['trip-1', 'trip-2', 'trip-past']);
    await assertFails(getDoc(doc(anon(), 'trips', 'trip-cancelled')));
    await assertFails(getDoc(doc(anon(), 'trips', 'trip-closed')));
  });

  it('o público não cria nem altera viagens, ônibus ou motoristas', async () => {
    await assertFails(setDoc(doc(anon(), 'trips', 'novo'), { ...tripBase, departureAt: future(), status: 'scheduled', acceptingReservations: true }));
    await assertFails(setDoc(doc(user(), 'buses', 'bus-x'), { plate: 'X' }));
    await assertFails(getDoc(doc(anon(), 'drivers', 'drv-1')));
  });

  it('administrador cria viagem válida e a regra recusa dados inválidos', async () => {
    const db = admin();
    await assertSucceeds(setDoc(doc(db, 'trips', 'nova'), { ...tripBase, departureAt: future(), status: 'scheduled', acceptingReservations: true }));
    await assertFails(setDoc(doc(db, 'trips', 'ruim'), { ...tripBase, busId: 'inexistente', departureAt: future(), status: 'scheduled', acceptingReservations: true }));
    await assertFails(setDoc(doc(db, 'trips', 'ruim2'), { ...tripBase, departureAt: future(), status: 'qualquer', acceptingReservations: true }));
  });
});
