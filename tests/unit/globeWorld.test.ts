import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createGlobeWorld } from '../../src/components/login/globeWorld';
import { CYCLE_MS, LoopClock } from '../../src/components/login/journeyLoop';
import { computeStageLayout } from '../../src/components/login/stageLayout';

const fakeTextures = () => ({ day: new THREE.Texture(), ocean: new THREE.Texture() });

const findBus = (world: ReturnType<typeof createGlobeWorld>): THREE.Object3D => world.bus;

describe('cena do globo (objetos three, sem WebGL)', () => {
  it('o ônibus está no mesmo ponto e na mesma orientação no início de todos os ciclos', () => {
    const world = createGlobeWorld({ textures: fakeTextures(), compact: false });
    world.setLayout(computeStageLayout(654, 900, false));
    const bus = findBus(world);
    const clock = new LoopClock();
    clock.activeMs = 10_000; // introdução já concluída
    world.update({ clock, reducedMotion: false });
    const p0 = bus.position.clone();
    const q0 = bus.quaternion.clone();

    // A oscilação do globo tem período de 2 ciclos e a leve inclinação do ônibus acompanha a câmera: a posição é idêntica
    // em todo ciclo; a orientação, idêntica de 2 em 2 ciclos e, entre ciclos vizinhos, muda menos de ~1°.
    for (let cycle = 1; cycle <= 4; cycle++) {
      clock.elapsed = 0;
      clock.cycles = cycle;
      world.update({ clock, reducedMotion: false });
      expect(bus.position.distanceTo(p0)).toBeLessThan(1e-9);
      const dot = Math.abs(bus.quaternion.dot(q0));
      if (cycle % 2 === 0) expect(dot).toBeGreaterThan(1 - 1e-9);
      else expect(2 * Math.acos(Math.min(1, dot))).toBeLessThan(0.03);
    }
    world.dispose();
  });

  it('o ônibus nunca sai da superfície nem muda de tamanho durante o ciclo', () => {
    const world = createGlobeWorld({ textures: fakeTextures(), compact: false });
    const bus = findBus(world);
    const clock = new LoopClock();
    clock.activeMs = 10_000;
    const scale0 = bus.scale.x;
    let last: THREE.Vector3 | null = null;
    let maxJump = 0;
    for (let t = 0; t < CYCLE_MS; t += 16) {
      clock.elapsed = t;
      world.update({ clock, reducedMotion: false });
      expect(bus.position.length()).toBeGreaterThan(1);
      expect(bus.position.length()).toBeLessThan(1.02);
      expect(bus.scale.x).toBeCloseTo(scale0, 9);
      if (last) maxJump = Math.max(maxJump, bus.position.distanceTo(last));
      last = bus.position.clone();
    }
    // a 16 ms de passo, o deslocamento máximo por quadro é pequeno (a volta é a parte mais rápida)
    expect(maxJump).toBeLessThan(0.02);
    world.dispose();
  });

  it('com movimento reduzido o quadro é estático (não depende do relógio)', () => {
    const world = createGlobeWorld({ textures: fakeTextures(), compact: false });
    const bus = findBus(world);
    const a = new LoopClock();
    world.update({ clock: a, reducedMotion: true });
    const p = bus.position.clone();
    const b = new LoopClock();
    b.advance(80);
    b.elapsed = 12345;
    world.update({ clock: b, reducedMotion: true });
    expect(bus.position.distanceTo(p)).toBe(0);
    world.dispose();
  });

  it('dispose libera geometrias e materiais e esvazia a cena', () => {
    const world = createGlobeWorld({ textures: fakeTextures(), compact: true });
    let disposed = 0;
    world.root.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.addEventListener('dispose', () => disposed++);
    });
    world.dispose();
    expect(disposed).toBeGreaterThan(10);
    expect(world.root.children.length).toBe(0);
  });
});
