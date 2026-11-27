import type { BusLayout, LayoutSeat, LayoutStructure } from './types';

export interface LayoutOptions {
  rows: number;
  /** Assentos à esquerda do corredor, por fileira. */
  left: number;
  /** Assentos à direita do corredor, por fileira (0 = sem corredor). */
  right: number;
  /** Fileira com porta central (remove os assentos do lado direito). */
  doorRow?: number | null;
}

export const LAYOUT_LIMITS = { maxRows: 20, maxSide: 3, maxSeats: 80 } as const;

export function validateLayoutOptions(o: LayoutOptions): string[] {
  const errors: string[] = [];
  const int = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
  if (!int(o.rows) || o.rows < 1 || o.rows > LAYOUT_LIMITS.maxRows)
    errors.push(`Fileiras deve ser um inteiro entre 1 e ${LAYOUT_LIMITS.maxRows}.`);
  if (!int(o.left) || o.left < 1 || o.left > LAYOUT_LIMITS.maxSide)
    errors.push(`Assentos à esquerda deve ser entre 1 e ${LAYOUT_LIMITS.maxSide}.`);
  if (!int(o.right) || o.right < 0 || o.right > LAYOUT_LIMITS.maxSide)
    errors.push(`Assentos à direita deve ser entre 0 e ${LAYOUT_LIMITS.maxSide}.`);
  if (errors.length) return errors;
  if (o.doorRow != null) {
    if (!int(o.doorRow) || o.doorRow < 2 || o.doorRow > o.rows)
      errors.push('A fileira da porta deve estar entre 2 e o total de fileiras.');
    if (o.right < 1) errors.push('A porta central exige assentos à direita do corredor.');
  }
  const removed = o.doorRow != null ? o.right : 0;
  const total = o.rows * (o.left + o.right) - removed;
  if (total > LAYOUT_LIMITS.maxSeats) errors.push(`O ônibus pode ter no máximo ${LAYOUT_LIMITS.maxSeats} assentos.`);
  if (total < 1) errors.push('O ônibus precisa de ao menos um assento.');
  return errors;
}

/** Gera um layout padrão (frente em cima, numeração por fileira da esquerda para a direita). */
export function buildLayout(opts: LayoutOptions): BusLayout {
  const errors = validateLayoutOptions(opts);
  if (errors.length) throw new Error(errors.join(' '));

  const { rows, left, right } = opts;
  const doorRow = opts.doorRow ?? null;
  const columns = left + right;

  const seats: LayoutSeat[] = [];
  let next = 1;
  for (let row = 1; row <= rows; row++) {
    for (let col = 1; col <= columns; col++) {
      if (doorRow === row && col > left) continue;
      seats.push({ number: next++, row, col });
    }
  }

  const structure: LayoutStructure[] = [
    { kind: 'driver', row: 0, col: 1 },
    { kind: 'door', row: 0, col: columns },
  ];
  if (doorRow != null) structure.push({ kind: 'door', row: doorRow, col: left + 1 });

  return { rows, columns, aisleAfterColumn: left, seats, structure };
}

export function seatNumbersOf(layout: BusLayout): number[] {
  return layout.seats.map((s) => s.number).sort((a, b) => a - b);
}

/** Verifica a consistência de um layout vindo do banco. Retorna a lista de problemas (vazia = válido). */
export function validateLayout(layout: BusLayout): string[] {
  const errors: string[] = [];
  const numbers = new Set<number>();
  const positions = new Set<string>();
  for (const s of layout.seats) {
    if (!Number.isInteger(s.number) || s.number < 1) errors.push(`Número de assento inválido: ${s.number}`);
    if (numbers.has(s.number)) errors.push(`Número de assento duplicado: ${s.number}`);
    numbers.add(s.number);
    if (s.row < 1 || s.row > layout.rows || s.col < 1 || s.col > layout.columns)
      errors.push(`Assento ${s.number} fora dos limites do layout`);
    const key = `${s.row}:${s.col}`;
    if (positions.has(key)) errors.push(`Duas posições iguais na fileira ${s.row}, coluna ${s.col}`);
    positions.add(key);
  }
  return errors;
}

export function hasAisle(layout: BusLayout): boolean {
  return layout.aisleAfterColumn > 0 && layout.aisleAfterColumn < layout.columns;
}

/** Converte a coluna lógica (1..columns) na trilha da grade CSS, considerando a trilha do corredor. */
export function gridColumn(layout: BusLayout, col: number): number {
  return col <= layout.aisleAfterColumn || !hasAisle(layout) ? col : col + 1;
}

/** Larguras das trilhas da grade: assentos e corredor. */
export function gridTracks(layout: BusLayout): Array<'seat' | 'aisle'> {
  const tracks: Array<'seat' | 'aisle'> = [];
  for (let c = 1; c <= layout.columns; c++) {
    tracks.push('seat');
    if (hasAisle(layout) && c === layout.aisleAfterColumn) tracks.push('aisle');
  }
  return tracks;
}
