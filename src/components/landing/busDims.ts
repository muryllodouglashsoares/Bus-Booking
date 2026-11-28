/** Dimensões do ônibus procedural. 1 unidade = 1 m; frente em -Z, traseira em +Z, porta no lado +X. */
export const BUS = {
  width: 2.5,
  height: 3.2,
  floorY: 0.9,
  eyeHeight: 1.6,
  wall: 0.08,
  liner: 0.012,
  roof: 0.1,
  baseY: 0.45,
  rowPitch: 0.92,
  frontPad: 2.6,
  rearPad: 1.2,
  doorWidth: 1.05,
  doorFromFront: 1.1,
  windowY0: 1.62,
  windowY1: 2.68,
  windowWidth: 0.7,
} as const;

export interface BusDims {
  rows: number;
  length: number;
  width: number;
  height: number;
  floorY: number;
  /** Altura dos olhos de quem está em pé dentro do ônibus (piso + 1,6 m). */
  eyeY: number;
  frontZ: number;
  rearZ: number;
  /** Centro de cada fileira de bancos, da frente para trás (índice 0 = fileira 1). */
  rowZs: readonly number[];
  rowPitch: number;
  /** Centro da porta dianteira (lado +X). */
  doorZ: number;
}

/** Calcula as dimensões a partir do número de fileiras do `BusLayout`, para o interior bater com o produto. */
export function createBusDims(rows: number): BusDims {
  if (!Number.isInteger(rows) || rows < 1) throw new Error('Número de fileiras inválido.');
  const length = BUS.frontPad + rows * BUS.rowPitch + BUS.rearPad;
  const frontZ = -length / 2;
  return {
    rows,
    length,
    width: BUS.width,
    height: BUS.height,
    floorY: BUS.floorY,
    eyeY: BUS.floorY + BUS.eyeHeight,
    frontZ,
    rearZ: length / 2,
    rowZs: Array.from({ length: rows }, (_, i) => frontZ + BUS.frontPad + (i + 0.5) * BUS.rowPitch),
    rowPitch: BUS.rowPitch,
    doorZ: frontZ + BUS.doorFromFront,
  };
}
