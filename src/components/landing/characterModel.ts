import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DRIVER } from './seatPlacement';
import type { ArmPose, CharacterSpec } from './passengerPlan';

/**
 * Personagem sentado, 100% procedural (cápsulas e elipsoides com cor por vértice), no mesmo espírito de
 * `busGeometry.createSeatGeometry`: nenhum arquivo para baixar, um único material compartilhado e poucos draw calls.
 *
 * Coordenadas: origem no piso, no centro do assento; o personagem olha para -Z (como os bancos); +X é a sua direita.
 * O corpo é dividido pelo que se mexe:
 *   statics (pelve, pernas, sapatos e bolsa; fixos, em coordenadas do assento)
 *   torso   (tronco + pescoço; pivô na pelve, respira e se ajeita)
 *   head    (cabeça, rosto, cabelo e acessórios; pivô no topo do pescoço)
 *   armL/armR (braço inteiro com cotovelo já dobrado; pivô no ombro)
 * Cada parte vira UMA malha (geometrias mescladas), então um personagem custa 4 draw calls + a parte estática,
 * que `passengerRig` junta entre todos.
 */

type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);

// ── medidas (m) de um adulto sentado; multiplicadas por `spec.build` ───────────────────────────────────────────
const PELVIS = v(0, 0.47, 0.04); // centro da pelve, no assento (almofada em y = 0,40)
const HIP_X = 0.095;
const THIGH = 0.4;
const SHIN = 0.4;
const NECK_TOP_Y = 0.57; // relativo à pelve (coordenadas do tronco)
const SHOULDER = { x: 0.16, y: 0.43 };
const ARM = { upper: 0.29, fore: 0.26, hand: 0.05 };
/** Cabeça levemente maior que a real: lê melhor à distância e dá o ar amigável do restante da cena. */
const HEAD_SCALE = 1.08;
const HEAD = { rx: 0.092, ry: 0.108, rz: 0.1, center: v(0, 0.095, -0.012) }; // relativo ao pivô do pescoço

/** Inclinação do tronco (rad, + = para trás). Passageiros encostam no banco; o motorista se inclina para o volante. */
export const LEAN = { passenger: 0.07, driver: -0.2 } as const;

// ── utilidades de geometria ───────────────────────────────────────────────────────────────────────────────────

function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4): THREE.BufferGeometry {
  if (m) g.applyMatrix4(m);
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

/** Elipsoide de raios `r` centrado em `c`. */
function ball(c: V3, r: V3, color: string, q: THREE.Quaternion = euler(), segs: [number, number] = [14, 10]): THREE.BufferGeometry {
  return paint(new THREE.SphereGeometry(1, segs[0], segs[1]), color, compose(c, q, r));
}

/** Cápsula com as pontas (centros das calotas) em `a` e `b`. `squash` achata a seção (x, z) para dar volume humano. */
function limb(a: V3, b: V3, radius: number, color: string, squash: [number, number] = [1, 1]): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const length = Math.max(1e-4, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), dir.normalize());
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return paint(new THREE.CapsuleGeometry(radius, length, 3, 10), color, compose(mid, q, v(squash[0], 1, squash[1])));
}

const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const out = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return out;
};

// ── cabeça ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Z da superfície do crânio (relativo ao centro da cabeça) em (x, y), para colar os traços do rosto. */
function faceZ(x: number, y: number): number {
  const k = 1 - (x / HEAD.rx) ** 2 - (y / HEAD.ry) ** 2;
  return -HEAD.rz * Math.sqrt(Math.max(0.02, k));
}

/** Calota de cabelo: esfera parcial inclinada para trás, com a linha do cabelo na testa e a nuca coberta. */
function hairCap(color: string, grow: number, theta: number, tilt: number, radii: V3 = v(0.1, 0.116, 0.108)): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, theta);
  return paint(g, color, compose(HEAD.center.clone(), euler(tilt), radii.clone().addScalar(grow)));
}

function buildHead(spec: CharacterSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const C = HEAD.center;
  const rel = (x: number, y: number, z: number): V3 => v(C.x + x, C.y + y, C.z + z);
  const skin = spec.skin;
  const dark = shade(skin, 0.9);
  const hair = spec.hair;
  const lo: [number, number] = [8, 6];

  // crânio, queixo e orelhas
  parts.push(ball(C, v(HEAD.rx, HEAD.ry, HEAD.rz), skin, euler(), [18, 14]));
  parts.push(ball(rel(0, -0.066, -0.03), v(0.056, 0.05, 0.058), skin, euler(), [12, 8]));
  for (const s of [-1, 1]) parts.push(ball(rel(s * 0.094, -0.006, 0.004), v(0.012, 0.024, 0.017), dark, euler(), lo));

  // olhos (esclera + íris), sobrancelhas, nariz e boca
  for (const s of [-1, 1]) {
    const x = s * 0.036;
    const z = faceZ(x, 0.012);
    parts.push(ball(rel(x, 0.012, z + 0.004), v(0.0125, 0.0095, 0.006), '#f3efe9', euler(), lo));
    parts.push(ball(rel(x, 0.012, z - 0.0005), v(0.0072, 0.0072, 0.0042), '#1b1512', euler(), lo));
    parts.push(paint(new THREE.BoxGeometry(0.036, 0.0065, 0.008), shade(hair, 0.85), compose(rel(x, 0.04, faceZ(x, 0.04) + 0.002), euler(0, 0, s * -0.12), ONE)));
  }
  parts.push(ball(rel(0, -0.014, faceZ(0, -0.014) - 0.004), v(0.015, 0.02, 0.016), dark, euler(-0.3), lo));
  const mouthZ = faceZ(0, -0.05) - (spec.beard ? 0.012 : 0);
  parts.push(paint(new THREE.BoxGeometry(0.032, 0.0055, 0.006), '#9c4a4a', compose(rel(0, -0.05, mouthZ + 0.002), euler(), ONE)));

  // cabelo
  const tilt = 0.5;
  switch (spec.hairStyle) {
    case 'short':
      parts.push(hairCap(hair, 0, 1.62, tilt));
      parts.push(ball(rel(0, 0.075, -0.012), v(0.09, 0.05, 0.1), hair, euler(), [10, 6]));
      break;
    case 'buzz':
      parts.push(hairCap(mix(hair, skin, 0.45), -0.006, 1.58, tilt));
      break;
    case 'long':
      parts.push(hairCap(hair, 0, 1.62, tilt));
      parts.push(limb(rel(0, 0.0, 0.07), rel(0, -0.2, 0.085), 0.068, hair, [1.25, 0.72]));
      for (const s of [-1, 1]) parts.push(limb(rel(s * 0.088, 0.0, 0.0), rel(s * 0.092, -0.13, 0.03), 0.024, hair));
      break;
    case 'bun':
      parts.push(hairCap(hair, 0, 1.62, tilt));
      parts.push(ball(rel(0, 0.1, 0.075), v(0.042, 0.042, 0.042), hair, euler(), [10, 8]));
      break;
    case 'curly': {
      parts.push(hairCap(hair, 0.004, 1.6, tilt));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const ring = i % 2 === 0 ? 0.088 : 0.06;
        const y = i % 2 === 0 ? 0.052 : 0.092;
        parts.push(ball(rel(Math.cos(a) * ring, y, Math.sin(a) * ring + 0.012), v(0.04, 0.04, 0.04), hair, euler(), [8, 6]));
      }
      break;
    }
    case 'cap': {
      const hat = mix(spec.shirt, '#1b1d21', 0.35);
      parts.push(hairCap(hair, -0.002, 2.1, 0.62, v(0.1, 0.1, 0.1)));
      parts.push(hairCap(hat, 0.006, 1.5, 0.3, v(0.1, 0.108, 0.11)));
      parts.push(ball(rel(0, 0.046, -0.108), v(0.086, 0.007, 0.07), hat, euler(0.12), [14, 6]));
      break;
    }
    case 'bald':
      parts.push(hairCap(mix(hair, skin, 0.35), 0, 1.62, tilt, v(0.093, 0.109, 0.101)));
      for (const s of [-1, 1]) parts.push(limb(rel(s * 0.084, 0.012, 0.01), rel(s * 0.082, -0.022, 0.05), 0.014, hair));
      break;
  }

  if (spec.beard) {
    parts.push(ball(rel(0, -0.062, -0.022), v(0.08, 0.052, 0.08), hair, euler(), [14, 8]));
    parts.push(paint(new THREE.BoxGeometry(0.044, 0.008, 0.008), shade(hair, 0.9), compose(rel(0, -0.032, faceZ(0, -0.032) - 0.003), euler(), ONE)));
  }
  if (spec.glasses) {
    const frame = '#1c1f26';
    for (const s of [-1, 1]) {
      const x = s * 0.037;
      parts.push(paint(new THREE.TorusGeometry(0.0235, 0.0028, 6, 16), frame, compose(rel(x, 0.012, faceZ(x, 0.012) - 0.003), euler(), ONE)));
      parts.push(paint(new THREE.BoxGeometry(0.004, 0.004, 0.1), frame, compose(rel(s * 0.0925, 0.018, -0.045), euler(), ONE)));
    }
    parts.push(paint(new THREE.BoxGeometry(0.02, 0.004, 0.004), frame, compose(rel(0, 0.02, faceZ(0, 0.02) - 0.003), euler(), ONE)));
  }
  if (spec.headphones) {
    parts.push(paint(new THREE.TorusGeometry(0.106, 0.0075, 6, 22, Math.PI), '#1b1d21', compose(C.clone(), euler(0, 0, 0), ONE)));
    for (const s of [-1, 1]) {
      parts.push(paint(new THREE.CylinderGeometry(0.034, 0.034, 0.026, 12), spec.headphones, compose(rel(s * 0.104, -0.004, 0.004), euler(0, 0, Math.PI / 2), ONE)));
    }
  }
  const head = merge(parts);
  head.scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE);
  return head;
}

// ── tronco ────────────────────────────────────────────────────────────────────────────────────────────────────

function buildTorso(spec: CharacterSpec): THREE.BufferGeometry {
  const { w } = spec.build;
  const shirt = spec.shirt;
  const parts: THREE.BufferGeometry[] = [];
  parts.push(limb(v(0, 0.1, 0), v(0, 0.14, 0), 0.115, shirt, [1.08 * w, 0.88]));
  parts.push(limb(v(0, 0.29, 0), v(0, 0.35, 0), 0.134, shirt, [1.1 * w, 0.8]));
  parts.push(limb(v(0, 0.455, 0.0), v(0, NECK_TOP_Y, 0.0), 0.04, spec.skin));
  parts.push(paint(new THREE.TorusGeometry(0.05, 0.014, 6, 16), shirt, compose(v(0, 0.455, 0.002), euler(Math.PI / 2 - 0.15), ONE)));
  // capuz para quem usa moletom (mangas compridas em tons mais escuros): volume nas costas do pescoço
  if (spec.sleeves === 'long' && new THREE.Color(spec.shirt).getHSL({ h: 0, s: 0, l: 0 }).l < 0.4) {
    parts.push(ball(v(0, 0.47, 0.07), v(0.075, 0.04, 0.05), shade(shirt, 1.08), euler(), [10, 6]));
  }
  return merge(parts);
}

// ── pelve, pernas, sapatos e bolsa (estático, em coordenadas do assento) ───────────────────────────────────────

function buildStatics(spec: CharacterSpec): THREE.BufferGeometry {
  const { w, h } = spec.build;
  const pants = spec.pants;
  const parts: THREE.BufferGeometry[] = [];
  const hip = PELVIS.clone();
  parts.push(limb(v(-0.07 * w, hip.y, hip.z), v(0.07 * w, hip.y, hip.z), 0.115, pants, [1, 0.95]));
  for (const s of [-1, 1]) {
    const hx = s * HIP_X * w;
    const kneeY = hip.y + 0.02;
    const knee = v(hx * 1.1, kneeY, hip.z - THIGH * h);
    const ankle = v(hx * 1.1, kneeY - SHIN * h, knee.z - 0.015);
    parts.push(limb(v(hx, hip.y, hip.z), knee, 0.07, pants));
    parts.push(limb(knee, ankle, 0.052, pants));
    parts.push(ball(knee, v(0.056, 0.056, 0.056), pants, euler(), [10, 8]));
    // sapato: elipsoide apoiado no piso; a ponta aponta para -Z
    parts.push(ball(v(ankle.x, 0.045, ankle.z - 0.058), v(0.052, 0.045, 0.125), spec.shoes, euler(), [12, 8]));
    parts.push(ball(v(ankle.x, 0.012, ankle.z - 0.058), v(0.05, 0.014, 0.123), '#eceff1', euler(), [10, 6]));
  }
  if (spec.bag) {
    parts.push(limb(v(-0.07, 0.62, -0.17), v(0.07, 0.62, -0.17), 0.12, spec.bag, [1, 0.62]));
    parts.push(limb(v(-0.07, 0.74, -0.2), v(0.07, 0.74, -0.2), 0.035, shade(spec.bag, 0.8)));
  }
  return merge(parts);
}

// ── braços: IK de dois ossos resolvido na construção (a pose é fixa; o movimento é só uma oscilação no ombro) ──

/** Onde a mão fica (centro da mão), em coordenadas do assento. `s` = +1 braço direito (+X), -1 esquerdo. */
function handTarget(pose: ArmPose, s: 1 | -1): V3 {
  switch (pose) {
    case 'armrest':
      return v(s * 0.17, 0.58, -0.1);
    case 'lap':
      return v(s * 0.09, 0.585, -0.2);
    case 'phone':
      return v(s * 0.07, 0.86, -0.22);
    case 'cross':
      return s > 0 ? v(-0.1, 0.835, -0.125) : v(0.1, 0.785, -0.15);
    case 'bag':
      return v(s * 0.12, 0.745, -0.225);
    case 'wheel':
      // mãos em "8 e 4 horas" do volante (inclinado): um pouco abaixo e mais perto do que o centro do aro
      return v(s * 0.165, DRIVER.wheelY - 0.077, -(DRIVER.seatFromFront - DRIVER.wheelFromFront) + 0.055);
  }
}

/** Para onde o cotovelo aponta (em coordenadas do tronco): para baixo e um pouco para fora. */
const elbowPole = (pose: ArmPose, s: number): V3 => (pose === 'cross' ? v(0, -1, 0.2) : pose === 'wheel' ? v(s * 0.8, -1, 0.1) : v(-s * 0.35, -1, 0.1));

export interface ArmBuild {
  geometry: THREE.BufferGeometry;
  /** Ombro em coordenadas do tronco: o pivô da malha. */
  shoulder: V3;
}

function buildArm(spec: CharacterSpec, s: 1 | -1, pose: ArmPose, torsoInv: THREE.Matrix4): ArmBuild {
  const { w, h } = spec.build;
  const L1 = ARM.upper * h;
  const L2 = ARM.fore * h;
  const shoulder = v(s * SHOULDER.x * w, SHOULDER.y, 0);
  const target = handTarget(pose, s).applyMatrix4(torsoInv); // alvo da mão, agora em coordenadas do tronco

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
  parts.push(ball(v(0, 0, 0), v(0.05, 0.05, 0.05), sleeve, euler(), [10, 8]));
  if (long) {
    parts.push(limb(v(0, 0, 0), elbow, 0.05, sleeve));
    parts.push(ball(elbow, v(0.047, 0.047, 0.047), sleeve, euler(), [10, 8]));
    parts.push(limb(elbow, wristL.clone().lerp(elbow, 0.12), 0.041, sleeve));
    parts.push(limb(wristL.clone().lerp(elbow, 0.12), wristL, 0.032, skin));
  } else {
    const mid = elbow.clone().multiplyScalar(0.5);
    parts.push(limb(v(0, 0, 0), mid, 0.053, sleeve));
    parts.push(limb(mid, elbow, 0.045, skin));
    parts.push(ball(elbow, v(0.043, 0.043, 0.043), skin, euler(), [10, 8]));
    parts.push(limb(elbow, wristL, 0.037, skin));
  }
  const handQ = new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), handDir);
  parts.push(ball(handC, v(0.04, 0.03, 0.052), skin, handQ, [10, 8]));
  parts.push(ball(handC.clone().add(v(0, 0.012, 0).applyQuaternion(handQ)).add(handDir.clone().multiplyScalar(0.02)), v(0.012, 0.01, 0.03), skin, handQ, [6, 4]));

  const arm = merge(parts);
  arm.applyMatrix4(basis);

  if (pose === 'phone') {
    const hand = handC.clone().applyMatrix4(basis);
    const n = v(0, 0.77, 0.63).normalize(); // a tela olha para o rosto
    const q = new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), n);
    const at = hand.clone().add(n.clone().multiplyScalar(0.012));
    const phone = merge([
      paint(new THREE.BoxGeometry(0.07, 0.14, 0.01), '#15181e', compose(at, q, ONE)),
      paint(new THREE.BoxGeometry(0.06, 0.125, 0.004), '#8fc4f2', compose(at.clone().add(n.clone().multiplyScalar(0.0055)), q, ONE)),
    ]);
    return { geometry: merge([arm, phone]), shoulder };
  }
  return { geometry: arm, shoulder };
}

// ── conjunto ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface CharacterParts {
  statics: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  armL: ArmBuild;
  armR: ArmBuild;
  /** Pivô do tronco (pelve) em coordenadas do assento. */
  pelvis: V3;
  /** Pivô da cabeça (topo do pescoço) em coordenadas do tronco. */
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
