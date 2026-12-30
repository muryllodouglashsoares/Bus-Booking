import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DRIVER } from './seatPlacement';
import type { ArmPose, CharacterSpec } from './passengerPlan';

/**
 * Passageiros e motorista em estilização contemporânea (proporções adultas realistas, sem aspecto cartunesco).
 * Toda a malha usa cor por vértice com sombreamento sutil de dobra/oclusão e um único material compartilhado.
 *
 * Coordenadas locais do assento: piso em y = 0, olhando para -Z, +X = direita do personagem.
 * Partes: `statics` (pelve, pernas, sapatos, bolsa), `torso` (tronco + ombros + pescoço + gola),
 * `head` (crânio esculpido, mandíbula, traços sutis, cabelo e acessórios) e `armL`/`armR` (braços por IK).
 */

type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);

const PELVIS = v(0, 0.495, 0.04); // acompanha a almofada ergonômica sobre a plataforma (+2,5 cm)
const HIP_X = 0.092;
const THIGH = 0.41;
const SHIN = 0.415;
const NECK_TOP_Y = 0.575;
const SHOULDER = { x: 0.155, y: 0.44 };
const ARM = { upper: 0.29, fore: 0.26, hand: 0.055 };
/** Proporção craniana adulta natural (~7,5 cabeças). */
const HEAD_SCALE = 0.94;
const HEAD = { rx: 0.084, ry: 0.104, rz: 0.094, center: v(0, 0.095, -0.012) };

export const LEAN = { passenger: 0.08, driver: -0.18 } as const;

function paint(source: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  if (g !== source) source.dispose();
  if (m) g.applyMatrix4(m);
  if (g.hasAttribute('uv')) g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const mix = (a: string, b: string, t: number): string => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const shade = (a: string, k: number): string => '#' + new THREE.Color(a).multiplyScalar(k).getHexString();

const compose = (p: V3, q: THREE.Quaternion, s: V3): THREE.Matrix4 => new THREE.Matrix4().compose(p, q, s);
const euler = (x = 0, y = 0, z = 0): THREE.Quaternion => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const ONE = v(1, 1, 1);

function ball(c: V3, r: V3, color: string, q: THREE.Quaternion = euler(), segs: [number, number] = [14, 10]): THREE.BufferGeometry {
  return paint(new THREE.SphereGeometry(1, segs[0], segs[1]), color, compose(c, q, r));
}

/** Segmento anatômico afunilado entre `a` e `b` com calotas suaves. */
function taperedLimb(
  a: V3,
  b: V3,
  rA: number,
  rB: number,
  color: string,
  squash: [number, number] = [1, 1],
): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const length = Math.max(1e-4, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), dir.normalize());
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return paint(new THREE.CylinderGeometry(rB, rA, length, 12), color, compose(mid, q, v(squash[0], 1, squash[1])));
}

function limb(a: V3, b: V3, radius: number, color: string, squash: [number, number] = [1, 1]): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const length = Math.max(1e-4, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), dir.normalize());
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return paint(new THREE.CapsuleGeometry(radius, length, 4, 10), color, compose(mid, q, v(squash[0], 1, squash[1])));
}

const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const out = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return out;
};

// ── cabeça esculpida (proporções realistas, traços sutis e cabelos modelados) ──────────────────────────────────

function faceZ(x: number, y: number): number {
  const k = 1 - (x / HEAD.rx) ** 2 - (y / HEAD.ry) ** 2;
  return -HEAD.rz * Math.sqrt(Math.max(0.03, k));
}

function hairCap(color: string, grow: number, theta: number, tilt: number, radii: V3 = v(0.09, 0.11, 0.1)): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, theta);
  return paint(g, color, compose(HEAD.center.clone(), euler(tilt), radii.clone().addScalar(grow)));
}

function buildHead(spec: CharacterSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const C = HEAD.center;
  const rel = (x: number, y: number, z: number): V3 => v(C.x + x, C.y + y, C.z + z);
  const skin = spec.skin;
  const shadow = shade(skin, 0.88);
  const hair = spec.hair;
  const lo: [number, number] = [8, 6];

  // Crânio esculpido + mandíbula definida + orelhas discretas
  parts.push(ball(C, v(HEAD.rx, HEAD.ry, HEAD.rz), skin, euler(), [20, 14]));
  parts.push(ball(rel(0, -0.056, -0.025), v(0.052, 0.052, 0.062), skin, euler(-0.18), [14, 10]));
  parts.push(ball(rel(0, -0.088, -0.055), v(0.028, 0.022, 0.03), skin, euler(), [10, 6]));
  for (const s of [-1, 1]) parts.push(ball(rel(s * 0.084, -0.008, 0.006), v(0.01, 0.022, 0.014), shadow, euler(0, s * 0.15, 0), lo));

  // Traços faciais sutis e naturais (sem olhos esbugalhados nem nariz redondo)
  for (const s of [-1, 1]) {
    const x = s * 0.031;
    const z = faceZ(x, 0.01);
    // Sombra sutil da órbita + olho estilizado discreto + sobrancelha natural
    parts.push(ball(rel(x, 0.01, z + 0.004), v(0.011, 0.0055, 0.004), '#ece6de', euler(), lo));
    parts.push(ball(rel(x, 0.01, z + 0.001), v(0.0055, 0.0052, 0.0035), '#1d1612', euler(), lo));
    parts.push(
      paint(
        new THREE.BoxGeometry(0.028, 0.0048, 0.006),
        shade(hair, 0.8),
        compose(rel(x, 0.029, faceZ(x, 0.029) + 0.001), euler(0, s * -0.15, s * -0.08), ONE),
      ),
    );
  }
  // Ponte nasal angulada (prisma discreto)
  parts.push(
    paint(
      new THREE.CylinderGeometry(0.004, 0.01, 0.036, 4),
      shadow,
      compose(rel(0, -0.008, faceZ(0, -0.008) - 0.004), euler(-0.32, Math.PI / 4, 0), v(1, 1, 0.85)),
    ),
  );
  // Lábios naturais no tom de pele
  const mouthZ = faceZ(0, -0.048) - (spec.beard ? 0.01 : 0);
  parts.push(
    paint(
      new THREE.BoxGeometry(0.026, 0.0042, 0.005),
      mix(skin, '#7b3e3b', 0.42),
      compose(rel(0, -0.048, mouthZ + 0.002), euler(), ONE),
    ),
  );

  // Cabelo modelado por estilo
  const tilt = 0.48;
  switch (spec.hairStyle) {
    case 'short':
      parts.push(hairCap(hair, 0, 1.6, tilt));
      parts.push(ball(rel(0.01, 0.072, -0.015), v(0.082, 0.042, 0.095), hair, euler(0.1, 0, -0.08), [14, 8]));
      break;
    case 'buzz':
      parts.push(hairCap(mix(hair, skin, 0.42), -0.005, 1.56, tilt));
      break;
    case 'long':
      parts.push(hairCap(hair, 0, 1.62, tilt));
      parts.push(taperedLimb(rel(0, 0.02, 0.068), rel(0, -0.22, 0.082), 0.078, 0.056, hair, [1.18, 0.55]));
      for (const s of [-1, 1]) parts.push(taperedLimb(rel(s * 0.082, 0.01, 0.004), rel(s * 0.086, -0.14, 0.028), 0.024, 0.014, hair));
      break;
    case 'bun':
      parts.push(hairCap(hair, 0, 1.6, tilt));
      parts.push(ball(rel(0, 0.092, 0.076), v(0.036, 0.034, 0.038), hair, euler(-0.2), [12, 8]));
      break;
    case 'curly': {
      parts.push(hairCap(hair, 0.006, 1.62, tilt));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = i % 2 === 0 ? 0.074 : 0.048;
        const y = i % 2 === 0 ? 0.055 : 0.088;
        parts.push(ball(rel(Math.cos(a) * r, y, Math.sin(a) * r + 0.01), v(0.036, 0.03, 0.036), i % 2 === 0 ? hair : shade(hair, 0.92), euler(0, a, 0), [10, 8]));
      }
      break;
    }
    case 'cap': {
      const hat = mix(spec.shirt, '#161a20', 0.4);
      parts.push(hairCap(hair, -0.002, 2.05, 0.6, v(0.09, 0.094, 0.094)));
      parts.push(hairCap(hat, 0.006, 1.48, 0.28, v(0.092, 0.102, 0.104)));
      parts.push(ball(rel(0, 0.042, -0.1), v(0.078, 0.006, 0.068), hat, euler(0.1), [16, 6]));
      break;
    }
    case 'bald':
      parts.push(hairCap(mix(hair, skin, 0.35), 0, 1.6, tilt, v(0.086, 0.105, 0.095)));
      for (const s of [-1, 1]) parts.push(taperedLimb(rel(s * 0.078, 0.01, 0.01), rel(s * 0.076, -0.022, 0.048), 0.012, 0.01, hair));
      break;
  }

  if (spec.beard) {
    parts.push(ball(rel(0, -0.056, -0.024), v(0.072, 0.048, 0.074), hair, euler(-0.15), [14, 8]));
    parts.push(paint(new THREE.BoxGeometry(0.038, 0.006, 0.007), shade(hair, 0.88), compose(rel(0, -0.03, faceZ(0, -0.03) - 0.003), euler(), ONE)));
  }
  if (spec.glasses) {
    const frame = '#1e242d';
    for (const s of [-1, 1]) {
      const x = s * 0.032;
      parts.push(paint(new THREE.TorusGeometry(0.019, 0.0022, 6, 18), frame, compose(rel(x, 0.01, faceZ(x, 0.01) - 0.003), euler(), ONE)));
      parts.push(paint(new THREE.BoxGeometry(0.0032, 0.0032, 0.092), frame, compose(rel(s * 0.084, 0.016, -0.042), euler(), ONE)));
    }
    parts.push(paint(new THREE.BoxGeometry(0.018, 0.003, 0.003), frame, compose(rel(0, 0.016, faceZ(0, 0.016) - 0.003), euler(), ONE)));
  }
  if (spec.headphones) {
    parts.push(paint(new THREE.TorusGeometry(0.096, 0.006, 6, 22, Math.PI), '#181c22', compose(C.clone(), euler(0, 0, 0), ONE)));
    for (const s of [-1, 1]) {
      parts.push(paint(new THREE.CylinderGeometry(0.03, 0.03, 0.022, 14), spec.headphones, compose(rel(s * 0.094, -0.004, 0.004), euler(0, 0, Math.PI / 2), ONE)));
    }
  }
  const head = merge(parts);
  head.scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE);
  return head;
}

// ── tronco anatômico ──────────────────────────────────────────────────────────────────────────────────────────

function buildTorso(spec: CharacterSpec): THREE.BufferGeometry {
  const { w } = spec.build;
  const shirt = spec.shirt;
  const parts: THREE.BufferGeometry[] = [];
  // Cintura e tórax afunilados com ombros naturais
  parts.push(taperedLimb(v(0, 0.03, 0), v(0, 0.25, 0), 0.115 * w, 0.128 * w, shade(shirt, 0.94), [1.14, 0.78]));
  parts.push(taperedLimb(v(0, 0.24, 0), v(0, 0.45, 0), 0.128 * w, 0.142 * w, shirt, [1.18, 0.76]));
  // Trapézio / linha dos ombros
  parts.push(taperedLimb(v(-SHOULDER.x * w, SHOULDER.y - 0.01, 0), v(SHOULDER.x * w, SHOULDER.y - 0.01, 0), 0.052, 0.052, shirt, [1, 0.85]));
  // Pescoço afunilado
  parts.push(taperedLimb(v(0, 0.445, 0.005), v(0, NECK_TOP_Y, 0.0), 0.044, 0.038, spec.skin));
  // Gola da camisa / suéter
  parts.push(paint(new THREE.TorusGeometry(0.049, 0.012, 8, 18), shade(shirt, 0.88), compose(v(0, 0.455, 0.002), euler(Math.PI / 2 - 0.16), ONE)));

  if (spec.sleeves === 'long' && new THREE.Color(spec.shirt).getHSL({ h: 0, s: 0, l: 0 }).l < 0.42) {
    parts.push(ball(v(0, 0.468, 0.068), v(0.072, 0.036, 0.048), shade(shirt, 1.06), euler(), [10, 6]));
  }
  return merge(parts);
}

// ── pelve, pernas, sapatos e bolsa (estático, em coordenadas do assento) ───────────────────────────────────────

function buildStatics(spec: CharacterSpec): THREE.BufferGeometry {
  const { w, h } = spec.build;
  const pants = spec.pants;
  const parts: THREE.BufferGeometry[] = [];
  const hip = PELVIS.clone();
  const floorOff = spec.seat === 'driver' ? 0 : 0.025;

  parts.push(limb(v(-0.07 * w, hip.y, hip.z), v(0.07 * w, hip.y, hip.z), 0.11, shade(pants, 0.92), [1, 0.92]));
  for (const s of [-1, 1]) {
    const hx = s * HIP_X * w;
    const kneeY = hip.y + 0.015;
    const knee = v(hx * 1.08, kneeY, hip.z - THIGH * h);
    const ankle = v(hx * 1.08, Math.max(floorOff + 0.07, kneeY - SHIN * h), knee.z - 0.018);
    parts.push(taperedLimb(v(hx, hip.y, hip.z), knee, 0.074, 0.056, pants));
    parts.push(ball(knee, v(0.056, 0.056, 0.056), pants, euler(), [10, 8]));
    parts.push(taperedLimb(knee, ankle, 0.054, 0.038, shade(pants, 0.95)));
    // Sapato anatômico apoiado no piso
    parts.push(ball(v(ankle.x, floorOff + 0.042, ankle.z - 0.055), v(0.048, 0.038, 0.122), spec.shoes, euler(), [12, 8]));
    parts.push(ball(v(ankle.x, floorOff + 0.014, ankle.z - 0.055), v(0.049, 0.012, 0.124), '#dfe3e8', euler(), [10, 6]));
  }
  if (spec.bag) {
    parts.push(ball(v(0, 0.63, -0.17), v(0.14, 0.15, 0.08), spec.bag, euler(0.08), [12, 8]));
    parts.push(limb(v(-0.07, 0.76, -0.18), v(0.07, 0.76, -0.18), 0.025, shade(spec.bag, 0.78)));
  }
  return merge(parts);
}

// ── braços com IK de dois ossos e mãos esculpidas ─────────────────────────────────────────────────────────────

function handTarget(pose: ArmPose, s: 1 | -1): V3 {
  switch (pose) {
    case 'armrest':
      return v(s * 0.175, 0.59, -0.09);
    case 'lap':
      return v(s * 0.09, 0.6, -0.2);
    case 'phone':
      return v(s * 0.07, 0.87, -0.22);
    case 'cross':
      return s > 0 ? v(-0.1, 0.84, -0.125) : v(0.1, 0.79, -0.15);
    case 'bag':
      return v(s * 0.12, 0.75, -0.22);
    case 'wheel':
      return v(s * 0.165, DRIVER.wheelY - 0.075, -(DRIVER.seatFromFront - DRIVER.wheelFromFront) + 0.055);
  }
}

const elbowPole = (pose: ArmPose, s: number): V3 =>
  pose === 'cross' ? v(0, -1, 0.2) : pose === 'wheel' ? v(s * 0.8, -1, 0.1) : v(-s * 0.22, -1, 0.1);

export interface ArmBuild {
  geometry: THREE.BufferGeometry;
  shoulder: V3;
}

function buildArm(spec: CharacterSpec, s: 1 | -1, pose: ArmPose, torsoInv: THREE.Matrix4): ArmBuild {
  const { w, h } = spec.build;
  const L1 = ARM.upper * h;
  const L2 = ARM.fore * h;
  const shoulder = v(s * SHOULDER.x * w, SHOULDER.y, 0);
  const target = handTarget(pose, s).applyMatrix4(torsoInv);

  const reach = target.clone().sub(shoulder);
  const wristDir = reach.clone().normalize();
  const wrist = target.clone().sub(wristDir.clone().multiplyScalar(ARM.hand * h));
  const toWrist = wrist.clone().sub(shoulder);
  const d = Math.min(L1 + L2 - 0.004, Math.max(Math.abs(L1 - L2) + 0.02, toWrist.length()));
  const z = toWrist.normalize();
  const pole = elbowPole(pose, s);
  const y = pole.clone().sub(z.clone().multiplyScalar(pole.dot(z))).normalize();
  const x = y.clone().cross(z);
  const basis = new THREE.Matrix4().makeBasis(x, y, z);

  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const elbow = v(0, hh, a);
  const wristL = v(0, 0, d);
  const handDir = wristL.clone().sub(elbow).normalize();
  const handC = wristL.clone().add(handDir.clone().multiplyScalar(ARM.hand * h));

  const sleeve = spec.shirt;
  const skin = spec.skin;
  const long = spec.sleeves === 'long';
  const parts: THREE.BufferGeometry[] = [];
  parts.push(ball(v(0, 0, 0), v(0.052, 0.052, 0.052), sleeve, euler(), [10, 8]));
  if (long) {
    parts.push(taperedLimb(v(0, 0, 0), elbow, 0.052, 0.044, sleeve));
    parts.push(ball(elbow, v(0.044, 0.044, 0.044), sleeve, euler(), [10, 8]));
    parts.push(taperedLimb(elbow, wristL.clone().lerp(elbow, 0.12), 0.042, 0.033, sleeve));
    parts.push(taperedLimb(wristL.clone().lerp(elbow, 0.12), wristL, 0.031, 0.027, skin));
  } else {
    const mid = elbow.clone().multiplyScalar(0.54);
    parts.push(taperedLimb(v(0, 0, 0), mid, 0.054, 0.049, sleeve));
    parts.push(taperedLimb(mid, elbow, 0.043, 0.039, skin));
    parts.push(ball(elbow, v(0.039, 0.039, 0.039), skin, euler(), [10, 8]));
    parts.push(taperedLimb(elbow, wristL, 0.038, 0.028, skin));
  }
  const handQ = new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), handDir);
  parts.push(ball(handC, v(0.034, 0.02, 0.048), skin, handQ, [10, 8]));
  parts.push(
    ball(
      handC.clone().add(v(s * -0.015, 0.012, 0).applyQuaternion(handQ)).add(handDir.clone().multiplyScalar(0.012)),
      v(0.01, 0.01, 0.028),
      skin,
      handQ,
      [6, 4],
    ),
  );

  const arm = merge(parts);
  arm.applyMatrix4(basis);

  if (pose === 'phone') {
    const hand = handC.clone().applyMatrix4(basis);
    const n = v(0, 0.77, 0.63).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), n);
    const at = hand.clone().add(n.clone().multiplyScalar(0.012));
    const phone = merge([
      paint(new THREE.BoxGeometry(0.068, 0.136, 0.008), '#141820', compose(at, q, ONE)),
      paint(new THREE.BoxGeometry(0.058, 0.122, 0.004), '#8cc4f5', compose(at.clone().add(n.clone().multiplyScalar(0.005)), q, ONE)),
    ]);
    return { geometry: merge([arm, phone]), shoulder };
  }
  return { geometry: arm, shoulder };
}

export interface CharacterParts {
  statics: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  armL: ArmBuild;
  armR: ArmBuild;
  pelvis: V3;
  neck: V3;
  lean: number;
}

export function buildCharacter(spec: CharacterSpec): CharacterParts {
  const lean = spec.seat === 'driver' ? LEAN.driver : LEAN.passenger;
  const torsoMatrix = compose(PELVIS.clone(), euler(lean), ONE);
  const torsoInv = torsoMatrix.clone().invert();
  return {
    statics: buildStatics(spec),
    torso: buildTorso(spec),
    head: buildHead(spec),
    armL: buildArm(spec, -1, spec.arms.left, torsoInv),
    armR: buildArm(spec, 1, spec.arms.right, torsoInv),
    pelvis: PELVIS.clone(),
    neck: v(0, NECK_TOP_Y, 0),
    lean,
  };
}
