import { describe, expect, it } from 'vitest';
import { createBusDims } from '../../src/components/landing/busDims';
import { BusSurface, buildBodyParts, SHELL, type PartName } from '../../src/components/landing/busSurface';
import { buildCityGeometry, buildStreetFurniture, STREET } from '../../src/components/landing/cityGen';
import { getCameraPose } from '../../src/components/landing/cameraPath';
import { buildLayout } from '../../src/domain/layout';

const dims = createBusDims(buildLayout({ rows: 11, left: 2, right: 2 }).rows);
const parts = buildBodyParts(dims);

/** Centros dos triângulos de uma geometria (o suficiente para saber se há casca num vão). */
function centroids(name: PartName): Array<[number, number, number]> {
  const g = parts.geometries[name];
  const pos = g.getAttribute('position');
  const idx = g.getIndex();
  if (!idx) throw new Error('geometria sem índice');
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < idx.count; i += 3) {
    const v = [0, 1, 2].map((k) => [pos.getX(idx.getX(i + k)), pos.getY(idx.getX(i + k)), pos.getZ(idx.getX(i + k))]);
    out.push([(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3, (v[0][2] + v[1][2] + v[2][2]) / 3]);
  }
  return out;
}

describe('carroceria do ônibus', () => {
  it('gera todas as peças com posições, normais e índices válidos', () => {
    for (const [name, g] of Object.entries(parts.geometries)) {
      const pos = g.getAttribute('position');
      const nor = g.getAttribute('normal');
      expect(pos.count, name).toBeGreaterThan(0);
      for (let i = 0; i < pos.count * 3; i++) {
        expect(Number.isFinite(pos.array[i]), name).toBe(true);
        expect(Number.isFinite(nor.array[i]), name).toBe(true);
      }
      const idx = g.getIndex();
      expect(idx, name).not.toBeNull();
      for (let i = 0; i < (idx?.count ?? 0); i++) expect(idx!.getX(i)).toBeLessThan(pos.count);
    }
  });

  it('mantém a largura e a altura do projeto (a câmera depende delas)', () => {
    const g = parts.geometries.skin;
    g.computeBoundingBox();
    const box = g.boundingBox!;
    expect(box.max.x).toBeCloseTo(dims.width / 2, 1);
    expect(box.min.x).toBeCloseTo(-dims.width / 2, 1);
    expect(box.max.y).toBeCloseTo(dims.height, 1);
    expect(box.min.y).toBeCloseTo(SHELL.bottom, 2);
  });

  it('não é uma caixa: as quinas são arredondadas (normais inclinadas) e a lateral continua reta', () => {
    const s = new BusSurface(dims);
    const roofEdge = s.at(dims.width / 2, dims.height, 0).n;
    expect(roofEdge[0]).toBeGreaterThan(0.3);
    expect(roofEdge[1]).toBeGreaterThan(0.3);
    const frontCorner = s.at(dims.width / 2, 1.2, dims.frontZ).n;
    expect(frontCorner[0]).toBeGreaterThan(0.3);
    expect(frontCorner[2]).toBeLessThan(-0.3);
    const side = s.at(dims.width / 2, 1.0, 0).n;
    expect(side[0]).toBeGreaterThan(0.99);
    for (const p of [s.at(0, 2, dims.frontZ), s.at(0, 2, dims.rearZ), s.at(0.5, dims.height, 0)]) expect(Math.hypot(...p.n)).toBeCloseTo(1, 5);
  });

  it('a deformação não dobra a casca (altura cresce com y ao longo da lateral)', () => {
    const s = new BusSurface(dims);
    for (const x of [-dims.width / 2, dims.width / 2]) {
      for (const z of [dims.frontZ, dims.frontZ + 0.3, 0, dims.rearZ - 0.3, dims.rearZ]) {
        let prev = -Infinity;
        for (let y = SHELL.bottom; y <= dims.height; y += 0.05) {
          const p = s.at(x, y, z).p;
          expect(p[1]).toBeGreaterThan(prev);
          prev = p[1];
        }
      }
    }
  });

  it('deixa livres a porta de embarque e o vidro traseiro por onde a câmera passa', () => {
    const skin = centroids('skin');
    const door = skin.filter(([x, y, z]) => x > 1.0 && y > 1.2 && y < 2.8 && Math.abs(z - dims.doorZ) < 0.4);
    expect(door).toHaveLength(0);
    const rear = skin.filter(([x, y, z]) => Math.abs(x) < 0.6 && y > 1.7 && y < 2.65 && z > dims.rearZ - 0.6);
    expect(rear).toHaveLength(0);
    // a trajetória da câmera na travessia fica dentro do forro (sem atravessar parede)
    for (let p = 0.42; p <= 0.88; p += 0.01) {
      const [x, y, z] = getCameraPose(p, dims).position;
      expect(Math.abs(x)).toBeLessThan(1.1);
      expect(y).toBeLessThan(dims.height - 0.2);
      expect(z).toBeGreaterThan(dims.frontZ);
    }
  });

  it('abre uma janela por fileira em cada lado', () => {
    const glass = centroids('glass').filter(([x, y]) => Math.abs(x) > 1 && y > 1.6 && y < 2.7);
    for (const side of [1, -1]) {
      const zs = glass.filter(([x]) => Math.sign(x) === side).map(([, , z]) => z);
      for (const rowZ of dims.rowZs) expect(zs.some((z) => Math.abs(z - rowZ) < 0.35)).toBe(true);
    }
  });
});

describe('cidade', () => {
  const city = buildCityGeometry();
  const furniture = buildStreetFurniture(false);

  it('é determinística', () => {
    const again = buildCityGeometry();
    expect(again.facades.map((g) => g.getAttribute('position').count)).toEqual(city.facades.map((g) => g.getAttribute('position').count));
  });

  it('não invade a rua nem as calçadas e deixa o ponto de embarque livre', () => {
    for (const g of [...city.facades, city.details]) {
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        expect(x <= STREET.sidewalkLeft + 1.2 + 1e-6 || x >= STREET.sidewalkRight + 1e-6, `x=${x}`).toBe(true);
      }
    }
    expect(furniture.lamps.some((l) => l.x > 0 && l.z > -30 && l.z < 6)).toBe(false);
    expect(furniture.trees.some((t) => t.x > 0 && t.z > -38 && t.z < 5)).toBe(false);
  });
});
