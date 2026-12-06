import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildLayout } from '../../src/domain/layout';
import { createBusDims } from '../../src/components/landing/busDims';
import { SHELL, axleZs } from '../../src/components/landing/busSurface';
import { CHARACTER_COUNT, PASSENGER_COUNT, PASSENGER_PLAN } from '../../src/components/landing/passengerPlan';
import { createMotion, createMotionParams, evaluateMotion } from '../../src/components/landing/passengerMotion';
import { createPassengerRig } from '../../src/components/landing/passengerRig';
import { seatOrigin } from '../../src/components/landing/seatPlacement';

const layout = buildLayout({ rows: 11, left: 2, right: 2 });
const dims = createBusDims(layout.rows);
const passengers = PASSENGER_PLAN.filter((c) => c.seat !== 'driver');
const seated = passengers.map((c) => c.seat as { row: number; col: number });

describe('elenco', () => {
  it('tem exatamente 14 passageiros + 1 motorista = 15', () => {
    expect(passengers).toHaveLength(PASSENGER_COUNT);
    expect(PASSENGER_PLAN.filter((c) => c.seat === 'driver')).toHaveLength(1);
    expect(PASSENGER_PLAN).toHaveLength(CHARACTER_COUNT);
    expect(new Set(PASSENGER_PLAN.map((c) => c.id)).size).toBe(15);
  });

  it('cada passageiro ocupa um assento real e distinto do layout', () => {
    const real = new Set(layout.seats.map((s) => `${s.row}:${s.col}`));
    const used = seated.map((s) => `${s.row}:${s.col}`);
    expect(new Set(used).size).toBe(used.length);
    for (const u of used) expect(real.has(u)).toBe(true);
  });

  it('distribuição orgânica: contagem irregular por fileira, sem lotação e lados equilibrados', () => {
    const perRow = Array.from({ length: layout.rows }, (_, i) => seated.filter((s) => s.row === i + 1).length);
    expect(Math.max(...perRow)).toBeLessThanOrEqual(2);
    expect(new Set(perRow).size).toBeGreaterThanOrEqual(3); // 0, 1 e 2 aparecem
    expect(perRow.some((n) => n === 0)).toBe(true);
    expect(seated.length / layout.seats.length).toBeLessThan(0.4); // a maioria dos bancos fica vazia
    const left = seated.filter((s) => s.col <= layout.aisleAfterColumn).length;
    expect(Math.abs(left - (seated.length - left))).toBeLessThanOrEqual(2);
    // nenhuma região (terço do ônibus) concentra mais de 50% das pessoas
    const third = Math.ceil(layout.rows / 3);
    for (let k = 0; k < 3; k++) {
      const n = seated.filter((s) => Math.floor((s.row - 1) / third) === k).length;
      expect(n).toBeLessThanOrEqual(PASSENGER_COUNT / 2);
    }
  });

  it('ninguém de janela com os pés sobre as caixas de roda', () => {
    for (const s of seated.filter((x) => x.col === 1 || x.col === layout.columns)) {
      const z = seatOrigin(layout, dims, s.row, s.col)[2];
      for (const axle of axleZs(dims)) {
        const feet: [number, number] = [z - 0.6, z - 0.3];
        expect(feet[1] < axle - SHELL.archHalf || feet[0] > axle + SHELL.archHalf, `fileira ${s.row}`).toBe(true);
      }
    }
  });

  it('há variedade visual: roupas, cabelos e tons de pele', () => {
    expect(new Set(PASSENGER_PLAN.map((c) => c.shirt)).size).toBeGreaterThanOrEqual(12);
    expect(new Set(PASSENGER_PLAN.map((c) => c.hairStyle)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(PASSENGER_PLAN.map((c) => c.skin)).size).toBeGreaterThanOrEqual(5);
  });
});

describe('movimento', () => {
  const t = [0, 1.3, 7.7, 20.1];
  const at = (i: number, time: number, amount = 1) => {
    const c = PASSENGER_PLAN[i];
    const p = createMotionParams(c, -1);
    return JSON.parse(JSON.stringify(evaluateMotion(p, time, amount, createMotion())));
  };

  it('cada personagem se move de um jeito próprio (nunca em uníssono)', () => {
    const snaps = PASSENGER_PLAN.map((_, i) => JSON.stringify(at(i, 7.7)));
    expect(new Set(snaps).size).toBe(PASSENGER_PLAN.length);
  });

  it('é sutil: rotações do tronco e dos braços pequenas; cabeça dentro da faixa do humor', () => {
    for (let i = 0; i < PASSENGER_PLAN.length; i++) {
      for (const time of t) {
        const m = at(i, time);
        expect(Math.abs(m.torso.rx)).toBeLessThan(0.05);
        expect(Math.abs(m.torso.rz)).toBeLessThan(0.05);
        expect(Math.abs(m.armL.rx)).toBeLessThan(0.25);
        expect(Math.abs(m.armR.rx)).toBeLessThan(0.25);
        expect(Math.abs(m.torso.breathe - 1)).toBeLessThan(0.02);
      }
    }
  });

  it('com amount 0 (movimento reduzido) a pose é estática', () => {
    for (let i = 0; i < PASSENGER_PLAN.length; i++) expect(at(i, 1, 0)).toEqual(at(i, 99, 0));
  });
});

/** Caixa exata (por vértice, no mundo) de um personagem: `Box3.setFromObject` usaria a caixa da caixa das partes giradas. */
function vertexBox(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) box.expandByPoint(p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
  });
  return box;
}

describe('rig 3D', () => {
  const rig = createPassengerRig(layout, dims);

  it('monta 15 personagens com poucas malhas (61 draw calls)', () => {
    expect(rig.count).toBe(15);
    expect(rig.root.children.filter((c) => c.type === 'Group')).toHaveLength(15);
    let meshes = 0;
    rig.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes++;
    });
    expect(meshes).toBe(15 * 4 + 1);
  });

  it('todos ficam dentro do ônibus, sobre o piso e sem vazar pela carroceria', () => {
    rig.update(3.3, 1);
    rig.root.updateMatrixWorld(true);
    for (const person of rig.root.children.filter((c) => c.type === 'Group')) {
      const box = vertexBox(person);
      expect(box.min.y, person.name).toBeGreaterThan(dims.floorY - 0.02);
      expect(box.max.y, person.name).toBeLessThan(dims.floorY + 1.6);
      // parede interna: meia-largura menos a espessura da parede
      expect(Math.abs(box.min.x), person.name).toBeLessThan(dims.width / 2 - 0.08);
      expect(Math.abs(box.max.x), person.name).toBeLessThan(dims.width / 2 - 0.08);
      expect(box.min.z, person.name).toBeGreaterThan(dims.frontZ);
      expect(box.max.z, person.name).toBeLessThan(dims.rearZ);
    }
  });

  it('libera tudo ao descartar', () => {
    expect(() => rig.dispose()).not.toThrow();
  });
});
