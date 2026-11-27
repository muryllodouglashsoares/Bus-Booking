import { describe, expect, it } from 'vitest';
import { MAX_SEATS_PER_RESERVATION, pruneSelection, toggleSeat } from '../../src/domain/selection';

const valid = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

describe('toggleSeat', () => {
  it('seleciona e desmarca múltiplos assentos vagos', () => {
    let sel: number[] = [];
    sel = toggleSeat(sel, 3, new Set(), valid).selected;
    sel = toggleSeat(sel, 1, new Set(), valid).selected;
    sel = toggleSeat(sel, 2, new Set(), valid).selected;
    expect(sel).toEqual([1, 2, 3]);
    sel = toggleSeat(sel, 2, new Set(), valid).selected;
    expect(sel).toEqual([1, 3]);
  });

  it('não permite selecionar assento ocupado', () => {
    const r = toggleSeat([], 4, new Set([4]), valid);
    expect(r.selected).toEqual([]);
    expect(r.rejected).toBe('occupied');
  });

  it('rejeita assentos que não existem no layout do ônibus', () => {
    expect(toggleSeat([], 99, new Set(), valid).rejected).toBe('unknown');
  });

  it('respeita o limite por reserva', () => {
    let sel: number[] = [];
    for (let n = 1; n <= MAX_SEATS_PER_RESERVATION; n++) sel = toggleSeat(sel, n, new Set(), valid).selected;
    const r = toggleSeat(sel, 9, new Set(), valid);
    expect(r.rejected).toBe('limit');
    expect(r.selected).toHaveLength(MAX_SEATS_PER_RESERVATION);
  });
});

describe('pruneSelection', () => {
  it('remove da seleção assentos que ficaram ocupados em tempo real', () => {
    const r = pruneSelection([1, 2, 3], new Set([2]));
    expect(r.selected).toEqual([1, 3]);
    expect(r.removed).toEqual([2]);
  });
});
