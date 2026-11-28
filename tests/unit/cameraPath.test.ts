import { describe, expect, it } from 'vitest';
import { createBusDims } from '../../src/components/landing/busDims';
import { TIMELINE, getCameraPose, type CameraPose, type Vec3 } from '../../src/components/landing/cameraPath';
import { buildLayout } from '../../src/domain/layout';

// O ônibus da landing usa o mesmo gerador de layout do produto.
const layout = buildLayout({ rows: 11, left: 2, right: 2 });
const dims = createBusDims(layout.rows);

const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const viewDir = (pose: CameraPose): Vec3 => {
  const d: Vec3 = [pose.lookAt[0] - pose.position[0], pose.lookAt[1] - pose.position[1], pose.lookAt[2] - pose.position[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
};
const angleBetween = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const samples = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let p = from; p <= to + 1e-9; p += step) out.push(p);
  return out;
};

describe('getCameraPose: poses finais', () => {
  it('progresso 0: hero com o ônibus visto por fora, lanternas apagadas e cabine apagada', () => {
    const pose = getCameraPose(0, dims);
    expect(pose.phase).toBe('hero');
    expect(Math.abs(pose.position[0])).toBeGreaterThan(dims.width);
    expect(pose.position[2]).toBeLessThan(dims.frontZ);
    expect(pose.rearGlow).toBe(0);
    expect(pose.interiorLight).toBe(0);
    expect(pose.currentRow).toBe(0);
  });

  it('progresso 1: câmera atrás do ônibus, voltada para a traseira, lanternas acesas', () => {
    const pose = getCameraPose(1, dims);
    expect(pose.phase).toBe('rear');
    expect(pose.position[2]).toBeGreaterThan(dims.rearZ + 3);
    expect(pose.rearGlow).toBe(1);
    expect(pose.interiorLight).toBe(1);
    const toRear: Vec3 = [-pose.position[0], 1.75 - pose.position[1], dims.rearZ - pose.position[2]];
    const l = Math.hypot(...toRear);
    const unit: Vec3 = [toRear[0] / l, toRear[1] / l, toRear[2] / l];
    expect(angleBetween(viewDir(pose), unit)).toBeLessThan(0.35);
  });

  it('é pura e limita o progresso a 0…1', () => {
    expect(getCameraPose(0.5, dims)).toEqual(getCameraPose(0.5, dims));
    expect(getCameraPose(-3, dims)).toEqual(getCameraPose(0, dims));
    expect(getCameraPose(7, dims)).toEqual(getCameraPose(1, dims));
  });

  it('no modo compacto o hero fica mais afastado', () => {
    const wide = getCameraPose(0, dims);
    const compact = getCameraPose(0, dims, { compact: true });
    expect(dist(compact.position, [0, 1.7, 0])).toBeGreaterThan(dist(wide.position, [0, 1.7, 0]));
  });
});

describe('getCameraPose: continuidade', () => {
  it('não dá saltos de posição nem de direção entre progressos próximos', () => {
    let prev = getCameraPose(0, dims);
    for (const p of samples(0.001, 1, 0.001)) {
      const pose = getCameraPose(p, dims);
      expect(dist(pose.position, prev.position)).toBeLessThan(0.25);
      expect(angleBetween(viewDir(pose), viewDir(prev))).toBeLessThan(0.1);
      prev = pose;
    }
  });

  it('é contínua nas fronteiras entre as fases', () => {
    for (const edge of [TIMELINE.heroEnd, TIMELINE.approachEnd, TIMELINE.entryEnd, TIMELINE.aisleEnd]) {
      const a = getCameraPose(edge - 1e-6, dims);
      const b = getCameraPose(edge + 1e-6, dims);
      expect(dist(a.position, b.position)).toBeLessThan(1e-3);
      expect(angleBetween(viewDir(a), viewDir(b))).toBeLessThan(1e-3);
    }
  });
});

describe('getCameraPose: travessia', () => {
  it('a posição fica dentro do comprimento, da largura e da altura do ônibus', () => {
    for (const p of samples(TIMELINE.entryEnd, 0.84, 0.005)) {
      const [x, y, z] = getCameraPose(p, dims).position;
      expect(Math.abs(x)).toBeLessThanOrEqual(dims.width / 2);
      expect(y).toBeGreaterThanOrEqual(dims.floorY);
      expect(y).toBeLessThanOrEqual(dims.height);
      expect(z).toBeGreaterThanOrEqual(dims.frontZ);
      expect(z).toBeLessThanOrEqual(dims.rearZ);
    }
  });

  it('percorre todas as fileiras do layout, em ordem, antes de sair', () => {
    const seen: number[] = [];
    for (const p of samples(TIMELINE.entryEnd, TIMELINE.aisleEnd, 0.0005)) {
      const row = getCameraPose(p, dims).currentRow;
      if (row > 0 && seen[seen.length - 1] !== row) seen.push(row);
    }
    expect(seen).toEqual(Array.from({ length: layout.rows }, (_, i) => i + 1));
  });

  it('mantém ritmo uniforme por fileira no miolo da travessia', () => {
    const start: number[] = [];
    let last = 0;
    for (const p of samples(TIMELINE.entryEnd, TIMELINE.aisleEnd, 0.0001)) {
      const row = getCameraPose(p, dims).currentRow;
      if (row !== last) {
        start[row] = p;
        last = row;
      }
    }
    const spans = [3, 4, 5, 6, 7, 8].map((r) => start[r + 1] - start[r]);
    const mean = spans.reduce((a, b) => a + b, 0) / spans.length;
    for (const s of spans) expect(Math.abs(s - mean) / mean).toBeLessThan(0.03);
  });

  it('entra pela porta (lado +X) e sai pelo vidro traseiro no centro', () => {
    const during = getCameraPose(0.35, dims).position;
    expect(during[0]).toBeGreaterThan(0.8);
    expect(Math.abs(during[2] - dims.doorZ)).toBeLessThan(0.6);
    const exit = getCameraPose(0.9, dims).position;
    expect(Math.abs(exit[0])).toBeLessThan(0.05);
    expect(exit[2]).toBeGreaterThan(dims.rearZ);
  });
});
