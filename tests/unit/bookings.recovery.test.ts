/**
 * Falhas de rede, timeout e idempotência de `createReservation`, contra um Firestore SIMULADO em memória.
 * O simulador reproduz o que o emulador não consegue provocar de forma determinística: a gravação ser aplicada no
 * servidor e a resposta nunca chegar ao cliente. (Os mesmos cenários com o emulador real estão em tests/rules.)
 */
import { FirebaseError } from 'firebase/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeRef { path: string; id: string }
type Store = Map<string, Record<string, unknown>>;

const h = vi.hoisted(() => {
  const store: Store = new Map();
  const faults = {
    /** Erro lançado ao ler dentro da transação (antes de qualquer gravação). */
    readError: null as unknown,
    /** Erro lançado no commit ANTES de o servidor aplicar a gravação. */
    commitErrorBefore: null as unknown,
    /** Erro lançado no commit DEPOIS de o servidor aplicar a gravação (resposta perdida). */
    commitErrorAfter: null as unknown,
    /** Falha das leituras avulsas (getDoc) feitas para verificar o resultado. */
    verifyError: null as unknown,
    /** Releitura servida apenas pelo cache local. */
    verifyFromCache: false,
    /** Executado depois das leituras e antes do commit: simula OUTRA tentativa gravando no meio. */
    afterReads: null as null | (() => void),
    transactionRuns: 0,
  };
  let counter = 0;
  return { store, faults, nextId: () => `auto${String(++counter).padStart(16, '0')}` };
});

vi.mock('firebase/firestore', () => {
  const ref = (path: string): FakeRef => ({ path, id: path.split('/').pop() as string });
  const snap = (r: FakeRef, fromCache = false) => {
    const data = h.store.get(r.path);
    return { id: r.id, exists: () => data !== undefined, data: () => data, metadata: { fromCache } };
  };
  return {
    collection: (_db: unknown, path: string) => ({ __collection: path }),
    doc: (a: unknown, ...segments: string[]) => {
      const col = (a as { __collection?: string }).__collection;
      return col && segments.length === 0 ? ref(`${col}/${h.nextId()}`) : ref(segments.join('/'));
    },
    serverTimestamp: () => ({ __serverTimestamp: true }),
    getDoc: async (r: FakeRef) => {
      if (h.faults.verifyError) throw h.faults.verifyError;
      return snap(r, h.faults.verifyFromCache);
    },
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      h.faults.transactionRuns++;
      const writes: Array<[string, Record<string, unknown>]> = [];
      const tx = {
        get: async (r: FakeRef) => {
          if (h.faults.readError) throw h.faults.readError;
          return snap(r);
        },
        set: (r: FakeRef, data: Record<string, unknown>) => { writes.push([r.path, data]); },
      };
      await fn(tx);
      h.faults.afterReads?.();
      if (h.faults.commitErrorBefore) throw h.faults.commitErrorBefore;
      for (const [path, data] of writes) {
        // Equivalente às regras: não existe update de ocupação nem de reserva por clientes públicos.
        if (h.store.has(path)) throw new FirebaseError('permission-denied', 'Missing or insufficient permissions.');
        h.store.set(path, data);
      }
      if (h.faults.commitErrorAfter) throw h.faults.commitErrorAfter;
    },
  };
});

const { createReservation, newReservationId } = await import('../../src/services/bookings');
const { BookingError } = await import('../../src/domain/errors');

const db = {} as never;
const unavailable = () => new FirebaseError('unavailable', 'The service is currently unavailable.');
const deadline = () => new FirebaseError('deadline-exceeded', 'Deadline exceeded');
const input = (seats: number[], reservationId?: string) => ({
  tripId: 'trip-1', seats, passengerName: 'Maria Silva', phone: '(83) 99999-8888', reservationId,
});
const seatDoc = (n: number) => `trips/trip-1/occupiedSeats/${n}`;
const reservations = () => [...h.store.keys()].filter((k) => k.startsWith('reservations/'));
const seatKeys = () => [...h.store.keys()].filter((k) => k.includes('/occupiedSeats/')).sort();

beforeEach(() => {
  h.store.clear();
  Object.assign(h.faults, { readError: null, commitErrorBefore: null, commitErrorAfter: null, verifyError: null, verifyFromCache: false, afterReads: null, transactionRuns: 0 });
});

describe('reserva sem falhas', () => {
  it('grava a reserva e um documento de ocupação por assento, apontando para a reserva', async () => {
    const receipt = await createReservation(db, input([3, 1]));
    expect(receipt.seats).toEqual([1, 3]);
    expect(reservations()).toEqual([`reservations/${receipt.id}`]);
    expect(seatKeys()).toEqual([seatDoc(1), seatDoc(3)]);
    expect(h.store.get(seatDoc(1))).toMatchObject({ reservationId: receipt.id });
  });

  it('usa a chave de idempotência informada como ID da reserva', async () => {
    const id = newReservationId(db);
    const receipt = await createReservation(db, input([2], id));
    expect(receipt.id).toBe(id);
    expect(h.store.has(`reservations/${id}`)).toBe(true);
  });

  it('recusa chave com formato inválido antes de qualquer acesso ao banco', async () => {
    await expect(createReservation(db, input([2], 'a/b'))).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(h.faults.transactionRuns).toBe(0);
  });
});

describe('falha de conexão ANTES do envio da gravação', () => {
  it('devolve NETWORK, não grava nada e não deixa confirmação falsa', async () => {
    h.faults.readError = unavailable();
    const err = await createReservation(db, input([4])).catch((e) => e);
    expect(err).toBeInstanceOf(BookingError);
    expect(err.code).toBe('NETWORK');
    expect(err.message).toMatch(/nada foi reservado/i);
    expect(h.store.size).toBe(0);
  });

  it('nova tentativa com a mesma chave, depois que a conexão volta, cria exatamente uma reserva', async () => {
    const id = newReservationId(db);
    h.faults.readError = unavailable();
    await expect(createReservation(db, input([4], id))).rejects.toMatchObject({ code: 'NETWORK' });
    h.faults.readError = null;
    const receipt = await createReservation(db, input([4], id));
    expect(receipt.id).toBe(id);
    expect(reservations()).toHaveLength(1);
    expect(seatKeys()).toEqual([seatDoc(4)]);
  });
});

describe('falha durante o envio da gravação (resultado incerto)', () => {
  it('gravação NÃO aplicada e releitura no servidor sem a reserva: OUTCOME_UNKNOWN (não afirma que falhou)', async () => {
    h.faults.commitErrorBefore = deadline();
    const err = await createReservation(db, input([5])).catch((e) => e);
    expect(err.code).toBe('OUTCOME_UNKNOWN');
    expect(err.message).toMatch(/não será duplicada/i);
    expect(h.store.size).toBe(0);
  });

  it('gravação aplicada e resposta perdida: a releitura prova a reserva e o comprovante é devolvido', async () => {
    h.faults.commitErrorAfter = deadline();
    const receipt = await createReservation(db, input([5, 6]));
    expect(receipt.seats).toEqual([5, 6]);
    expect(reservations()).toEqual([`reservations/${receipt.id}`]);
    expect(seatKeys()).toEqual([seatDoc(5), seatDoc(6)]);
  });

  it('gravação aplicada, resposta perdida e sem conexão para verificar: OUTCOME_UNKNOWN; repetir com a mesma chave NÃO duplica', async () => {
    const id = newReservationId(db);
    h.faults.commitErrorAfter = unavailable();
    h.faults.verifyError = unavailable();
    await expect(createReservation(db, input([7], id))).rejects.toMatchObject({ code: 'OUTCOME_UNKNOWN' });
    expect(reservations()).toHaveLength(1); // o servidor aplicou, mesmo o cliente não sabendo

    Object.assign(h.faults, { commitErrorAfter: null, verifyError: null });
    const receipt = await createReservation(db, input([7], id)); // replay idempotente
    expect(receipt.id).toBe(id);
    expect(reservations()).toHaveLength(1);
    expect(seatKeys()).toEqual([seatDoc(7)]);
  });

  it('releitura vinda só do cache local não é aceita como prova', async () => {
    h.faults.commitErrorAfter = unavailable();
    h.faults.verifyFromCache = true;
    await expect(createReservation(db, input([8]))).rejects.toMatchObject({ code: 'OUTCOME_UNKNOWN' });
  });

  it('se outra pessoa ocupou o assento enquanto a resposta se perdia: SEATS_UNAVAILABLE', async () => {
    h.store.set(seatDoc(9), { reservationId: 'outraReserva' });
    h.faults.commitErrorBefore = unavailable();
    // Com a ocupação de outra reserva a transação já aborta antes do commit.
    await expect(createReservation(db, input([9]))).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE', seats: [9] });
  });
});

describe('idempotência', () => {
  it('a mesma operação repetida (duplo clique / reenvio) devolve o mesmo comprovante e não cria outra reserva', async () => {
    const id = newReservationId(db);
    const first = await createReservation(db, input([1, 2], id));
    const again = await createReservation(db, input([1, 2], id));
    expect(again).toEqual(first);
    expect(reservations()).toHaveLength(1);
    expect(seatKeys()).toEqual([seatDoc(1), seatDoc(2)]);
  });

  it('corrida do duplo envio: se a outra tentativa (mesma chave) gravou no meio e esta foi recusada, os assentos são nossos e o comprovante é devolvido', async () => {
    const id = newReservationId(db);
    h.faults.afterReads = () => {
      h.store.set(`reservations/${id}`, { status: 'confirmed' });
      h.store.set(seatDoc(1), { reservationId: id });
      h.store.set(seatDoc(2), { reservationId: id });
    };
    const receipt = await createReservation(db, input([1, 2], id));
    expect(receipt.id).toBe(id);
    expect(reservations()).toHaveLength(1);
  });

  it('corrida com OUTRA pessoa (chave diferente): a recusada recebe SEATS_UNAVAILABLE, nunca um comprovante', async () => {
    h.faults.afterReads = () => { h.store.set(seatDoc(1), { reservationId: 'outraPessoa' }); };
    await expect(createReservation(db, input([1, 2], newReservationId(db)))).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE', seats: [1] });
  });

  it('chaves diferentes para os mesmos assentos NÃO são tratadas como a mesma operação: a segunda falha', async () => {
    await createReservation(db, input([1, 2], newReservationId(db)));
    await expect(createReservation(db, input([1, 2], newReservationId(db)))).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE', seats: [1, 2] });
    expect(reservations()).toHaveLength(1);
  });

  it('a chave de uma reserva existente não ocupa assentos adicionais nem reaproveita assentos de terceiros', async () => {
    const id = newReservationId(db);
    await createReservation(db, input([1, 2], id));
    await createReservation(db, input([5], newReservationId(db)));

    // Mesma chave, outro conjunto de assentos: operação diferente, nada é gravado.
    await expect(createReservation(db, input([2, 3], id))).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE', seats: [2] });
    // Mesma chave com assento de OUTRA reserva: falha e informa o assento tomado por terceiros.
    await expect(createReservation(db, input([1, 5], id))).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE', seats: [5] });
    expect(seatKeys()).toEqual([seatDoc(1), seatDoc(2), seatDoc(5)]);
    expect(reservations()).toHaveLength(2);
  });
});
