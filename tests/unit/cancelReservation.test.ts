/**
 * Falhas do cancelamento, com um Firestore simulado: o batch é atômico e a mensagem ao administrador
 * distingue "sem conexão (resultado incerto)", "já cancelada" e falha genérica. Nenhum dado pessoal vai à mensagem.
 */
import { FirebaseError } from 'firebase/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  status: 'confirmed' as string,
  /** Status devolvido a partir da segunda leitura (releitura após a falha do commit). */
  statusOnReread: null as string | null,
  reads: 0,
  commitError: null as unknown,
  batchOps: [] as Array<[string, string]>,
  commits: 0,
}));

vi.mock('firebase/firestore', () => {
  class Timestamp { toDate() { return new Date(); } }
  const ref = (...segments: string[]) => ({ path: segments.join('/') });
  return {
    Timestamp,
    collection: (_db: unknown, ...s: string[]) => ref(...s),
    doc: (_db: unknown, ...s: string[]) => ref(...s),
    serverTimestamp: () => ({ __serverTimestamp: true }),
    getDoc: async () => {
      const status = h.reads++ > 0 && h.statusOnReread ? h.statusOnReread : h.status;
      return {
        id: 'r1',
        exists: () => true,
        data: () => ({ tripId: 'trip-1', seats: [1, 2], passengerName: 'Maria Silva', phone: '+5583999998888', status, createdAt: new Date() }),
      };
    },
    writeBatch: () => {
      const ops: Array<[string, string]> = [];
      return {
        update: (r: { path: string }) => ops.push(['update', r.path]),
        delete: (r: { path: string }) => ops.push(['delete', r.path]),
        set: (r: { path: string }) => ops.push(['set', r.path]),
        commit: async () => {
          h.commits++;
          h.batchOps = ops;
          if (h.commitError) throw h.commitError;
        },
      };
    },
  };
});

const { cancelReservation } = await import('../../src/services/admin');

const db = {} as never;
beforeEach(() => {
  h.status = 'confirmed';
  h.statusOnReread = null;
  h.reads = 0;
  h.commitError = null;
  h.batchOps = [];
  h.commits = 0;
});

describe('cancelReservation', () => {
  it('envia UM batch com a atualização da reserva, a remoção de cada assento e a auditoria', async () => {
    await cancelReservation(db, 'admin-1', 'r1');
    expect(h.commits).toBe(1);
    expect(h.batchOps).toEqual([
      ['update', 'reservations/r1'],
      ['delete', 'trips/trip-1/occupiedSeats/1'],
      ['delete', 'trips/trip-1/occupiedSeats/2'],
      ['set', 'auditLogs/cancel_r1'],
    ]);
  });

  it('reserva já cancelada: recusa antes de gravar qualquer coisa', async () => {
    h.status = 'cancelled';
    await expect(cancelReservation(db, 'admin-1', 'r1')).rejects.toThrow(/já foi cancelada/i);
    expect(h.commits).toBe(0);
  });

  it.each(['unavailable', 'deadline-exceeded'])('falha de conexão (%s): informa que o resultado é incerto e orienta atualizar', async (code) => {
    h.commitError = new FirebaseError(code, 'x');
    const err = await cancelReservation(db, 'admin-1', 'r1').catch((e) => e);
    expect(err.message).toMatch(/sem conexão/i);
    expect(err.message).toMatch(/atualize a lista/i);
  });

  it('recusa do servidor porque outra pessoa cancelou no intervalo: a releitura mostra "já foi cancelada"', async () => {
    h.commitError = new FirebaseError('permission-denied', 'x');
    h.statusOnReread = 'cancelled';
    await expect(cancelReservation(db, 'admin-1', 'r1')).rejects.toThrow(/já foi cancelada/i);
    expect(h.commits).toBe(1); // chegou ao commit: a mensagem vem da releitura, não da checagem inicial
  });

  it('recusa do servidor sem causa identificável: mensagem genérica sem dados pessoais', async () => {
    h.commitError = new FirebaseError('permission-denied', 'x');
    const err = await cancelReservation(db, 'admin-1', 'r1').catch((e) => e);
    expect(err.message).toMatch(/não foi possível cancelar/i);
    expect(err.message).not.toMatch(/Maria|\+55/);
  });
});
