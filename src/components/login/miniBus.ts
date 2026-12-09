import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Comprimento do ônibus na escala do globo (R = 1). Exagerado de propósito: precisa ser lido a poucos pixels. */
export const BUS_LENGTH = 0.17;

export interface MiniBus {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Ônibus rodoviário em miniatura, voltado para +Z, com o piso em y = 0 e a base centrada na origem.
 * Mesmas cores da marca (corpo azul, faixa âmbar). Poucas malhas com geometria compartilhada: custa quase nada por frame.
 */
export function createMiniBus(): MiniBus {
  const s = BUS_LENGTH / 0.11; // o modelo foi desenhado com 0,11 de comprimento
  const geos: THREE.BufferGeometry[] = [];
  const g = <T extends THREE.BufferGeometry>(geo: T): T => (geos.push(geo), geo);

  const body = g(new RoundedBoxGeometry(0.04, 0.034, 0.11, 3, 0.009));
  const roof = g(new RoundedBoxGeometry(0.034, 0.006, 0.09, 2, 0.003));
  const windowStrip = g(new THREE.BoxGeometry(0.0414, 0.011, 0.082));
  const windshield = g(new THREE.BoxGeometry(0.031, 0.012, 0.003));
  const stripe = g(new THREE.BoxGeometry(0.0412, 0.0038, 0.104));
  const wheel = g(new THREE.CylinderGeometry(0.0062, 0.0062, 0.0046, 12).rotateZ(Math.PI / 2));
  const lamp = g(new THREE.BoxGeometry(0.008, 0.004, 0.002));
  const shadow = g(new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2));

  const mats = {
    body: new THREE.MeshPhongMaterial({ color: '#2c55a0', shininess: 50, specular: '#8fb0e6' }),
    roof: new THREE.MeshPhongMaterial({ color: '#e8eef8', shininess: 30 }),
    glass: new THREE.MeshPhongMaterial({ color: '#0a1630', shininess: 90, specular: '#9fd4ff' }),
    amber: new THREE.MeshPhongMaterial({ color: '#f2a900', shininess: 30 }),
    tire: new THREE.MeshPhongMaterial({ color: '#0b1020', shininess: 8 }),
    head: new THREE.MeshBasicMaterial({ color: '#fff3c4', toneMapped: false }),
    tail: new THREE.MeshBasicMaterial({ color: '#ff5a4a', toneMapped: false }),
    shadow: new THREE.MeshBasicMaterial({ color: '#02060f', transparent: true, opacity: 0.38, depthWrite: false }),
  };

  const group = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  const baseY = 0.0105; // folga das rodas
  add(body, mats.body, 0, baseY + 0.017, 0);
  add(roof, mats.roof, 0, baseY + 0.0355, -0.002);
  add(windowStrip, mats.glass, 0, baseY + 0.0235, 0.002);
  add(windshield, mats.glass, 0, baseY + 0.0235, 0.0552);
  add(stripe, mats.amber, 0, baseY + 0.0075, 0);
  for (const x of [-0.0205, 0.0205]) for (const z of [-0.034, 0.034]) add(wheel, mats.tire, x, 0.0062, z);
  for (const x of [-0.012, 0.012]) {
    add(lamp, mats.head, x, baseY + 0.008, 0.0557);
    add(lamp, mats.tail, x, baseY + 0.008, -0.0557);
  }
  const sh = add(shadow, mats.shadow, 0, 0.0004, 0);
  sh.scale.set(0.058, 1, 0.14);
  sh.renderOrder = 5;

  group.scale.setScalar(s);

  return {
    group,
    dispose() {
      geos.forEach((geo) => geo.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
}
