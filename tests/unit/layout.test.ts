import { describe, expect, it } from 'vitest';
import { buildLayout, gridColumn, gridTracks, hasAisle, seatNumbersOf, validateLayout, validateLayoutOptions } from '../../src/domain/layout';

describe('buildLayout', () => {
  it('gera um ônibus 2+2 com numeração sequencial', () => {
    const layout = buildLayout({ rows: 11, left: 2, right: 2 });
    expect(layout.seats).toHaveLength(44);
    expect(seatNumbersOf(layout)).toEqual(Array.from({ length: 44 }, (_, i) => i + 1));
    expect(layout.aisleAfterColumn).toBe(2);
    expect(validateLayout(layout)).toEqual([]);
  });

  it('suporta configurações diferentes (2+1) sem presumir a quantidade de assentos', () => {
    const a = buildLayout({ rows: 10, left: 2, right: 1 });
    const b = buildLayout({ rows: 12, left: 2, right: 2 });
    expect(a.seats).toHaveLength(30);
    expect(b.seats).toHaveLength(48);
  });

  it('remove assentos do lado direito na fileira da porta central', () => {
    const layout = buildLayout({ rows: 8, left: 2, right: 2, doorRow: 4 });
    expect(layout.seats).toHaveLength(8 * 4 - 2);
    expect(layout.seats.filter((s) => s.row === 4).map((s) => s.col)).toEqual([1, 2]);
    expect(layout.structure.filter((s) => s.kind === 'door')).toHaveLength(2);
  });

  it('inclui cabine do motorista e porta dianteira na fileira 0', () => {
    const layout = buildLayout({ rows: 3, left: 2, right: 2 });
    expect(layout.structure).toContainEqual({ kind: 'driver', row: 0, col: 1 });
    expect(layout.structure).toContainEqual({ kind: 'door', row: 0, col: 4 });
  });

  it('rejeita opções inválidas', () => {
    expect(validateLayoutOptions({ rows: 0, left: 2, right: 2 }).length).toBeGreaterThan(0);
    expect(validateLayoutOptions({ rows: 5, left: 2, right: 0, doorRow: 3 }).length).toBeGreaterThan(0);
    expect(() => buildLayout({ rows: 21, left: 2, right: 2 })).toThrow();
  });
});

describe('grade do corredor', () => {
  it('reserva uma trilha para o corredor entre as colunas', () => {
    const layout = buildLayout({ rows: 2, left: 2, right: 2 });
    expect(hasAisle(layout)).toBe(true);
    expect(gridTracks(layout)).toEqual(['seat', 'seat', 'aisle', 'seat', 'seat']);
    expect([1, 2, 3, 4].map((c) => gridColumn(layout, c))).toEqual([1, 2, 4, 5]);
  });

  it('não cria corredor quando só há assentos de um lado', () => {
    const layout = buildLayout({ rows: 2, left: 2, right: 0 });
    expect(hasAisle(layout)).toBe(false);
    expect(gridTracks(layout)).toEqual(['seat', 'seat']);
  });
});

describe('validateLayout', () => {
  it('detecta números duplicados e posições fora do layout', () => {
    const layout = buildLayout({ rows: 2, left: 2, right: 2 });
    layout.seats.push({ number: 1, row: 1, col: 1 });
    layout.seats.push({ number: 99, row: 50, col: 1 });
    expect(validateLayout(layout).length).toBeGreaterThanOrEqual(3);
  });
});
