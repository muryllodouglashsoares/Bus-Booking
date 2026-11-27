/** Máximo de assentos por reserva. As regras do Firestore têm o mesmo limite (veja firestore.rules). */
export const MAX_SEATS_PER_RESERVATION = 6;

export type RejectReason = 'occupied' | 'limit' | 'unknown';

export interface ToggleResult {
  selected: number[];
  rejected?: RejectReason;
}

/** Marca/desmarca um assento vago. Assentos ocupados ou inexistentes no layout são rejeitados. */
export function toggleSeat(
  selected: readonly number[],
  seat: number,
  occupied: ReadonlySet<number>,
  validSeats: ReadonlySet<number>,
  max: number = MAX_SEATS_PER_RESERVATION,
): ToggleResult {
  if (!validSeats.has(seat)) return { selected: [...selected], rejected: 'unknown' };
  if (occupied.has(seat)) return { selected: [...selected], rejected: 'occupied' };
  if (selected.includes(seat)) return { selected: selected.filter((s) => s !== seat) };
  if (selected.length >= max) return { selected: [...selected], rejected: 'limit' };
  return { selected: [...selected, seat].sort((a, b) => a - b) };
}

/** Remove da seleção os assentos que ficaram ocupados (atualização em tempo real). */
export function pruneSelection(
  selected: readonly number[],
  occupied: ReadonlySet<number>,
): { selected: number[]; removed: number[] } {
  const removed = selected.filter((s) => occupied.has(s));
  return { selected: selected.filter((s) => !occupied.has(s)), removed };
}
