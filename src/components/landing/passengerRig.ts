import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BusLayout } from '../../domain/types';
import type { BusDims } from './busDims';
import { buildCharacter } from './characterModel';
import { PASSENGER_PLAN } from './passengerPlan';
import { createMotion, createMotionParams, evaluateMotion, type Motion, type MotionParams } from './passengerMotion';
import { driverOrigin, seatOrigin } from './seatPlacement';

interface Rig {
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  lean: number;
  motion: MotionParams;
}

export interface PassengerRig {
  root: THREE.Group;
  /** Quantidade de personagens (14 passageiros + motorista). */
  count: number;
  /** Aplica a pose do instante `t` (s). `amount` 0…1 escala o movimento; 0 = pose-base. */
  update: (t: number, amount: number) => void;
  /** Acompanha a luz interna do ônibus (0…1), como os bancos. */
  setLight: (interiorLight: number) => void;
  dispose: () => void;
}

/**
 * Monta os 15 personagens como grafo three imperativo (sem React por personagem; nada é re-renderizado por frame).
 * Um material compartilhado; todas as pelves/pernas/sapatos de todos viram UMA malha estática; cada personagem
 * tem apenas 4 malhas animadas (tronco, cabeça e dois braços). Total: 61 draw calls para 15 pessoas.
 */
export function createPassengerRig(layout: BusLayout, dims: BusDims): PassengerRig {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    emissive: new THREE.Color('#ffd9a0'),
    emissiveIntensity: 0.02,
  });
  const root = new THREE.Group();
  root.name = 'passageiros';
  const owned: THREE.BufferGeometry[] = [];
  const statics: THREE.BufferGeometry[] = [];
  const rigs: Rig[] = [];

  const mesh = (g: THREE.BufferGeometry): THREE.Mesh => {
    owned.push(g);
    return new THREE.Mesh(g, material);
  };

  for (const spec of PASSENGER_PLAN) {
    const origin = spec.seat === 'driver' ? driverOrigin(dims) : seatOrigin(layout, dims, spec.seat.row, spec.seat.col);
    const side = spec.seat === 'driver' || spec.seat.col <= layout.aisleAfterColumn ? -1 : 1;
    const parts = buildCharacter(spec);

    parts.statics.translate(...origin);
    statics.push(parts.statics);

    const person = new THREE.Group();
    person.name = spec.id;
    person.position.set(...origin);

    const torso = new THREE.Group();
    torso.position.copy(parts.pelvis);
    torso.rotation.x = parts.lean;
    torso.add(mesh(parts.torso));

    const head = new THREE.Group();
    head.position.copy(parts.neck);
    head.add(mesh(parts.head));

    const armL = mesh(parts.armL.geometry);
    armL.position.copy(parts.armL.shoulder);
    const armR = mesh(parts.armR.geometry);
    armR.position.copy(parts.armR.shoulder);

    torso.add(head, armL, armR);
    person.add(torso);
    root.add(person);
    rigs.push({ torso, head, armL, armR, lean: parts.lean, motion: createMotionParams(spec, side) });
  }

  const merged = mergeGeometries(statics, false);
  statics.forEach((g) => g.dispose());
  root.add(mesh(merged));

  const m: Motion = createMotion();
  return {
    root,
    count: rigs.length,
    update(t, amount) {
      for (const r of rigs) {
        evaluateMotion(r.motion, t, amount, m);
        r.torso.rotation.set(r.lean + m.torso.rx, m.torso.ry, m.torso.rz);
        const b = m.torso.breathe;
        r.torso.scale.set(1 + (b - 1) * 0.5, 1 + (b - 1) * 0.4, b);
        r.head.rotation.set(m.head.rx, m.head.ry, m.head.rz);
        r.armL.rotation.set(m.armL.rx, 0, m.armL.rz);
        r.armR.rotation.set(m.armR.rx, 0, m.armR.rz);
      }
    },
    setLight(interiorLight) {
      material.emissiveIntensity = 0.02 + 0.03 * interiorLight;
    },
    dispose() {
      owned.forEach((g) => g.dispose());
      material.dispose();
    },
  };
}
