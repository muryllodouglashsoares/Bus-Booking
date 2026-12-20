/**
 * Matriz de autorização do Firestore: coleção x operação x perfil, com testes positivos e negativos no emulador.
 * A mesma matriz está documentada em docs/ARCHITECTURE.md (seção "Modelo de autorização"); mantenha as duas em sincronia.
 *
 * Perfis: visitante (sem login), usuário comum (autenticado sem registro em adminUsers),
 * administrador ativo e administrador desativado (adminUsers/{uid}.active == false).
 */
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { seatNumbersOf } from '../../src/domain/layout';
import { asFs, layout, resetAndSeed, seedReservation, startEnv, tripData, type Contexts } from './helpers';

type Actor = 'visitante' | 'usuário comum' | 'admin ativo' | 'admin desativado';
const ACTORS: Actor[] = ['visitante', 'usuário comum', 'admin ativo', 'admin desativado'];
const UIDS: Record<Actor, string> = { visitante: 'visitante', 'usuário comum': 'user-1', 'admin ativo': 'admin-1', 'admin desativado': 'ex-admin' };

/** [visitante, usuário comum, admin ativo, admin desativado] */
type Allow = readonly [boolean, boolean, boolean, boolean];
const NONE: Allow = [false, false, false, false];
const ALL: Allow = [true, true, true, true];
const ADMIN_ONLY: Allow = [false, false, true, false];

interface Cell { op: string; allow: Allow; run: (db: Firestore, uid: string) => Promise<unknown> }

let ctx: Contexts;
let env: RulesTestEnvironment;
const dbFor = (actor: Actor): Firestore => {
  if (actor === 'visitante') return ctx.anon();
  return asFs(env.authenticatedContext(UIDS[actor]));
};

beforeAll(async () => {
  ctx = await startEnv();
  env = ctx.env;
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await resetAndSeed(env);
  await seedReservation(env, 'r-seed', [1]);
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(asFs(c), 'auditLogs', 'log-seed'), {
      action: 'trip.updated', actorUid: 'admin-1', targetType: 'trip', targetId: 'trip-1', createdAt: Timestamp.now(), meta: {},
    });
  });
});

const validBus = (label = 'Ônibus 1') => ({
  plate: 'ABC1D23', label, category: 'Convencional', status: 'active', seatNumbers: seatNumbersOf(layout), layout,
});

/** Reserva pública válida (assento 5, viagem aberta), em um batch atômico como o do app. */
const publicBooking = (db: Firestore, id: string) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'reservations', id), {
    tripId: 'trip-1', seats: [5], passengerName: 'Maria Silva', phone: '+5583999998888', status: 'confirmed', createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'trips', 'trip-1', 'occupiedSeats', '5'), { reservationId: id, createdAt: serverTimestamp() });
  return batch.commit();
};

/** Cancelamento completo e válido de r-seed. */
const validCancel = (db: Firestore, uid: string) => {
  const batch = writeBatch(db);
  batch.update(doc(db, 'reservations', 'r-seed'), { status: 'cancelled', cancelledAt: serverTimestamp(), cancelledBy: uid });
  batch.delete(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1'));
  batch.set(doc(db, 'auditLogs', 'cancel_r-seed'), {
    action: 'reservation.cancelled', actorUid: uid, targetType: 'reservation', targetId: 'r-seed', createdAt: serverTimestamp(), meta: {},
  });
  return batch.commit();
};

const MATRIX: Record<string, Cell[]> = {
  adminUsers: [
    { op: 'get (próprio documento)', allow: [false, true, true, true], run: (db, uid) => getDoc(doc(db, 'adminUsers', uid)) },
    { op: 'get (documento de admin-1)', allow: ADMIN_ONLY, run: (db) => getDoc(doc(db, 'adminUsers', 'admin-1')) },
    { op: 'list', allow: NONE, run: (db) => getDocs(collection(db, 'adminUsers')) },
    { op: 'create (autopromoção/novo admin)', allow: NONE, run: (db, uid) => setDoc(doc(db, 'adminUsers', uid === 'visitante' ? 'novo' : uid + '-novo'), { name: 'X', active: true }) },
    { op: 'update (alterar o próprio papel)', allow: NONE, run: (db, uid) => setDoc(doc(db, 'adminUsers', uid), { name: 'X', active: true }) },
    { op: 'update (desativar outro admin)', allow: NONE, run: (db) => updateDoc(doc(db, 'adminUsers', 'admin-1'), { active: false }) },
    { op: 'update (reativar admin desativado)', allow: NONE, run: (db) => updateDoc(doc(db, 'adminUsers', 'ex-admin'), { active: true }) },
    { op: 'delete', allow: NONE, run: (db) => deleteDoc(doc(db, 'adminUsers', 'admin-1')) },
  ],
  buses: [
    { op: 'get', allow: ALL, run: (db) => getDoc(doc(db, 'buses', 'bus-1')) },
    { op: 'list', allow: ALL, run: (db) => getDocs(collection(db, 'buses')) },
    { op: 'create', allow: ADMIN_ONLY, run: (db) => setDoc(doc(db, 'buses', 'bus-novo'), validBus()) },
    { op: 'update', allow: ADMIN_ONLY, run: (db) => setDoc(doc(db, 'buses', 'bus-1'), validBus('Renomeado')) },
    { op: 'delete', allow: NONE, run: (db) => deleteDoc(doc(db, 'buses', 'bus-1')) },
  ],
  drivers: [
    { op: 'get', allow: ADMIN_ONLY, run: (db) => getDoc(doc(db, 'drivers', 'drv-1')) },
    { op: 'list', allow: ADMIN_ONLY, run: (db) => getDocs(collection(db, 'drivers')) },
    { op: 'create', allow: ADMIN_ONLY, run: (db) => setDoc(doc(db, 'drivers', 'drv-novo'), { name: 'Novo Motorista', active: true }) },
    { op: 'update', allow: ADMIN_ONLY, run: (db) => setDoc(doc(db, 'drivers', 'drv-1'), { name: 'Motorista Renomeado', active: false }) },
    { op: 'delete', allow: NONE, run: (db) => deleteDoc(doc(db, 'drivers', 'drv-1')) },
  ],
  trips: [
    { op: 'get (agendada e aberta)', allow: ALL, run: (db) => getDoc(doc(db, 'trips', 'trip-1')) },
    { op: 'get (fechada para reservas)', allow: ADMIN_ONLY, run: (db) => getDoc(doc(db, 'trips', 'trip-closed')) },
    { op: 'get (cancelada)', allow: ADMIN_ONLY, run: (db) => getDoc(doc(db, 'trips', 'trip-cancelled')) },
    { op: 'list (consulta pública filtrada)', allow: ALL, run: (db) => getDocs(query(collection(db, 'trips'), where('status', '==', 'scheduled'), where('acceptingReservations', '==', true))) },
    { op: 'list (sem filtro)', allow: ADMIN_ONLY, run: (db) => getDocs(collection(db, 'trips')) },
    { op: 'create', allow: ADMIN_ONLY, run: (db) => setDoc(doc(db, 'trips', 'trip-novo'), tripData('open')) },
    { op: 'update', allow: ADMIN_ONLY, run: (db) => setDoc(doc(db, 'trips', 'trip-1'), { ...tripData('open'), destination: 'Campina Grande' }) },
    { op: 'delete', allow: NONE, run: (db) => deleteDoc(doc(db, 'trips', 'trip-1')) },
  ],
  'trips/{id}/occupiedSeats': [
    { op: 'get', allow: ALL, run: (db) => getDoc(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1')) },
    { op: 'list', allow: ALL, run: (db) => getDocs(collection(db, 'trips', 'trip-1', 'occupiedSeats')) },
    { op: 'create (isolado, sem reserva)', allow: NONE, run: (db) => setDoc(doc(db, 'trips', 'trip-1', 'occupiedSeats', '6'), { reservationId: 'r-seed', createdAt: serverTimestamp() }) },
    { op: 'update (reapontar assento ocupado)', allow: NONE, run: (db) => updateDoc(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1'), { reservationId: 'outra' }) },
    { op: 'delete (liberar sem cancelar a reserva)', allow: NONE, run: (db) => deleteDoc(doc(db, 'trips', 'trip-1', 'occupiedSeats', '1')) },
  ],
  reservations: [
    { op: 'get', allow: ADMIN_ONLY, run: (db) => getDoc(doc(db, 'reservations', 'r-seed')) },
    { op: 'list', allow: ADMIN_ONLY, run: (db) => getDocs(collection(db, 'reservations')) },
    { op: 'create (reserva pública válida, atômica com a ocupação)', allow: ALL, run: (db, uid) => publicBooking(db, `res-${uid}`) },
    { op: 'update (cancelamento completo)', allow: ADMIN_ONLY, run: (db, uid) => validCancel(db, uid) },
    { op: 'update (alterar dados pessoais)', allow: NONE, run: (db) => updateDoc(doc(db, 'reservations', 'r-seed'), { passengerName: 'Outro Nome' }) },
    { op: 'delete', allow: NONE, run: (db) => deleteDoc(doc(db, 'reservations', 'r-seed')) },
  ],
  auditLogs: [
    { op: 'get', allow: ADMIN_ONLY, run: (db) => getDoc(doc(db, 'auditLogs', 'log-seed')) },
    { op: 'list', allow: ADMIN_ONLY, run: (db) => getDocs(collection(db, 'auditLogs')) },
    {
      op: 'create', allow: ADMIN_ONLY,
      run: (db, uid) => setDoc(doc(db, 'auditLogs', 'log-novo'), {
        action: 'trip.updated', actorUid: uid, targetType: 'trip', targetId: 'trip-1', createdAt: serverTimestamp(), meta: {},
      }),
    },
    { op: 'update', allow: NONE, run: (db) => updateDoc(doc(db, 'auditLogs', 'log-seed'), { action: 'adulterado' }) },
    { op: 'delete', allow: NONE, run: (db) => deleteDoc(doc(db, 'auditLogs', 'log-seed')) },
  ],
};

for (const [collectionName, cells] of Object.entries(MATRIX)) {
  describe(`matriz: ${collectionName}`, () => {
    for (const cell of cells) {
      ACTORS.forEach((actor, i) => {
        const allowed = cell.allow[i];
        it(`${cell.op} — ${actor}: ${allowed ? 'PERMITIDO' : 'NEGADO'}`, async () => {
          const result = cell.run(dbFor(actor), UIDS[actor]);
          await (allowed ? assertSucceeds(result) : assertFails(result));
        });
      });
    }
  });
}
