import { hasAisle } from '../../domain/layout';
import type { BusLayout } from '../../domain/types';
import type { BusDims } from './busDims';

/** Largura de cada assento e do corredor (m). Fonte única para os bancos do `BusModel` e para quem senta neles. */
export const SEAT_W = 0.45;
export const AISLE_W = 0.5;

/** Posto do motorista (lado esquerdo, frente do ônibus). Distâncias medidas a partir da borda dianteira. */
export const DRIVER = { x: -0.7, seatFromFront: 1.5, wheelFromFront: 0.8, wheelY: 0.93, wheelTilt: -0.62 } as const;

/** Centro X do assento da coluna `col` (1…columns). Negativo à esquerda do corredor, positivo à direita (lado da porta). */
export function seatX(layout: BusLayout, col: number): number {
  const left = layout.aisleAfterColumn;
  const half = hasAisle(layout) ? AISLE_W / 2 : 0;
  return col <= left ? -(half + (left - col) * SEAT_W + SEAT_W / 2) : half + (col - left - 1) * SEAT_W + SEAT_W / 2;
}

export type Vec3Tuple = [number, number, number];

/** Origem (no piso, no centro do assento) de um assento de passageiro, em coordenadas do ônibus. */
export function seatOrigin(layout: BusLayout, dims: BusDims, row: number, col: number): Vec3Tuple {
  return [seatX(layout, col), dims.floorY, dims.rowZs[row - 1]];
}

/** Origem do assento do motorista, em coordenadas do ônibus. */
export function driverOrigin(dims: BusDims): Vec3Tuple {
  return [DRIVER.x, dims.floorY, dims.frontZ + DRIVER.seatFromFront];
}
