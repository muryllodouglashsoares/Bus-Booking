/**
 * Infraestrutura compartilhada dos testes que exigem o emulador do Firestore (`npm run test:rules`).
 * Tudo roda no projeto fictício `demo-bus-booking`; projetos `demo-*` nunca alcançam o Firebase de produção.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, collection, doc, getDocs, setDoc, type Firestore } from 'firebase/firestore';
import { buildLayout, seatNumbersOf } from '../../src/domain/layout';

export const PROJECT_ID = 'demo-bus-booking';
export const layout = buildLayout({ rows: 2, left: 2, right: 2 }); // 8 assentos (1..8)
export const DAY = 24 * 3600 * 1000;
export const future = () => Timestamp.fromMillis(Date.now() + 7 * DAY);
export const past = () => Timestamp.fromMillis(Date.now() - DAY);

export const asFs = (ctx: { firestore: () => unknown }) => ctx.firestore() as unknown as Firestore;

export interface Contexts {
  env: RulesTestEnvironment;
  anon: () => Firestore;
  user: () => Firestore;
  admin: () => Firestore;
  exAdmin: () => Firestore;
}

/** Cada chamada de `anon()/user()/...` cria um cliente Firestore independente (necessário para concorrência real). */
export async function startEnv(): Promise<Contexts> {
  const env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
  return {
    env,
    anon: () => asFs(env.unauthenticatedContext()),
    user: () => asFs(env.authenticatedContext('user-1')),
    admin: () => asFs(env.authenticatedContext('admin-1')),
    exAdmin: () => asFs(env.authenticatedContext('ex-admin')),
  };
}

const tripBase = { busId: 'bus-1', driverId: 'drv-1', origin: 'Itaporanga', destination: 'João Pessoa', arrivalAt: null };

export type TripKind = 'open' | 'cancelled' | 'closed' | 'past';

export const tripData = (kind: TripKind = 'open') => ({
  ...tripBase,
  departureAt: kind === 'past' ? past() : future(),
  status: kind === 'cancelled' ? 'cancelled' : 'scheduled',
  acceptingReservations: kind === 'open' || kind === 'past',
});

/** Estado inicial previsível (regras desligadas): admin ativo, admin inativo, ônibus, motorista e viagens. */
export async function resetAndSeed(env: RulesTestEnvironment): Promise<void> {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = asFs(ctx);
    await setDoc(doc(db, 'adminUsers', 'admin-1'), { name: 'Admin', active: true });
    await setDoc(doc(db, 'adminUsers', 'ex-admin'), { name: 'Ex-admin', active: false });
    await setDoc(doc(db, 'buses', 'bus-1'), {
      plate: 'ABC1D23', label: 'Ônibus 1', category: 'Convencional', status: 'active', seatNumbers: seatNumbersOf(layout), layout,
    });
    await setDoc(doc(db, 'drivers', 'drv-1'), { name: 'Motorista Teste', active: true });
    await setDoc(doc(db, 'trips', 'trip-1'), tripData('open'));
    await setDoc(doc(db, 'trips', 'trip-2'), tripData('open'));
    await setDoc(doc(db, 'trips', 'trip-cancelled'), tripData('cancelled'));
    await setDoc(doc(db, 'trips', 'trip-closed'), tripData('closed'));
    await setDoc(doc(db, 'trips', 'trip-past'), tripData('past'));
  });
}

/** Cria uma viagem extra (regras desligadas), para rodadas independentes dentro de um mesmo teste. */
export async function seedTrip(env: RulesTestEnvironment, id: string, kind: TripKind = 'open'): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(asFs(ctx), 'trips', id), tripData(kind));
  });
}

/** Insere uma reserva confirmada diretamente (regras desligadas), com os documentos de ocupação correspondentes. */
export async function seedReservation(
  env: RulesTestEnvironment,
  id: string,
  seats: number[],
  tripId = 'trip-1',
  extra: Record<string, unknown> = {},
): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = asFs(ctx);
    await setDoc(doc(db, 'reservations', id), {
      tripId, seats, passengerName: 'Maria Silva', phone: '+5583999998888', status: 'confirmed', createdAt: Timestamp.now(), ...extra,
    });
    for (const s of seats) await setDoc(doc(db, 'trips', tripId, 'occupiedSeats', String(s)), { reservationId: id, createdAt: Timestamp.now() });
  });
}

export const bookingInput = (tripId: string, seats: number[], extra: Record<string, unknown> = {}) => ({
  tripId, seats, passengerName: 'Maria Silva', phone: '(83) 99999-8888', ...extra,
});

export const occupiedIds = async (db: Firestore, tripId: string) =>
  (await getDocs(collection(db, 'trips', tripId, 'occupiedSeats'))).docs.map((d) => d.id).sort();

type ReservationRow = { id: string } & Record<string, unknown>;

interface Snapshot {
  reservations: ReservationRow[];
  seats: Array<{ seat: number; reservationId: string }>;
  audits: string[];
}

/** Lê o estado REAL do banco (regras desligadas) para uma viagem. */
export async function snapshotTrip(env: RulesTestEnvironment, tripId: string): Promise<Snapshot> {
  let result!: Snapshot;
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = asFs(ctx);
    const res = await getDocs(collection(db, 'reservations'));
    const seats = await getDocs(collection(db, 'trips', tripId, 'occupiedSeats'));
    const audits = await getDocs(collection(db, 'auditLogs'));
    result = {
      reservations: res.docs.map((d): ReservationRow => ({ ...d.data(), id: d.id })).filter((r) => r.tripId === tripId),
      seats: seats.docs.map((d) => ({ seat: Number(d.id), reservationId: d.data().reservationId as string })).sort((a, b) => a.seat - b.seat),
      audits: audits.docs.map((d) => d.id).sort(),
    };
  });
  return result;
}

/**
 * Invariantes de consistência (devem valer em QUALQUER estado final, qualquer que tenha sido a ordem das operações):
 *  1. cada documento de ocupação aponta para uma reserva `confirmed` da mesma viagem que lista aquele assento;
 *  2. cada assento de cada reserva `confirmed` tem exatamente um documento de ocupação apontando para ela;
 *  3. nenhum assento aparece em duas reservas `confirmed` da viagem;
 *  4. reserva `cancelled` não ocupa nenhum assento e tem log de auditoria `cancel_{id}`; `confirmed` não tem.
 * Retorna a lista de violações (vazia = consistente).
 */
export function invariantViolations(s: Snapshot): string[] {
  const problems: string[] = [];
  const byId = new Map(s.reservations.map((r) => [r.id, r]));
  const seatOwner = new Map(s.seats.map((x) => [x.seat, x.reservationId]));

  for (const { seat, reservationId } of s.seats) {
    const r = byId.get(reservationId);
    if (!r) problems.push(`assento ${seat} aponta para reserva inexistente (${reservationId})`);
    else if (r.status !== 'confirmed') problems.push(`assento ${seat} ocupado por reserva ${r.status}`);
    else if (!(r.seats as number[]).includes(seat)) problems.push(`assento ${seat} não consta na reserva ${reservationId}`);
  }

  const claimedBy = new Map<number, string>();
  for (const r of s.reservations) {
    const seats = r.seats as number[];
    if (r.status === 'confirmed') {
      for (const seat of seats) {
        if (seatOwner.get(seat) !== r.id) problems.push(`reserva confirmada ${r.id} sem posse do assento ${seat}`);
        const other = claimedBy.get(seat);
        if (other) problems.push(`assento ${seat} em duas reservas confirmadas (${other} e ${r.id})`);
        claimedBy.set(seat, r.id);
      }
      if (s.audits.includes(`cancel_${r.id}`)) problems.push(`reserva confirmada ${r.id} com auditoria de cancelamento`);
    } else {
      for (const seat of seats) if (seatOwner.get(seat) === r.id) problems.push(`reserva cancelada ${r.id} ainda ocupa o assento ${seat}`);
      if (!s.audits.includes(`cancel_${r.id}`)) problems.push(`reserva cancelada ${r.id} sem auditoria`);
      if (!r.cancelledAt || !r.cancelledBy) problems.push(`reserva cancelada ${r.id} sem cancelledAt/cancelledBy`);
    }
  }
  return problems;
}

/** Atalho: lê o estado da viagem e exige que todas as invariantes valham. */
export async function expectConsistent(env: RulesTestEnvironment, tripId: string): Promise<Snapshot> {
  const snap = await snapshotTrip(env, tripId);
  const problems = invariantViolations(snap);
  if (problems.length > 0) throw new Error(`Invariantes violadas em ${tripId}:\n- ${problems.join('\n- ')}`);
  return snap;
}
