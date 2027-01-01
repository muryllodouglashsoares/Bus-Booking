import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BusDims } from './busDims';
import type { BusSurface, V3 } from './busSurface';
import { PALETTE } from './palette';

function colored(source: THREE.BufferGeometry, hex: string, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  if (g !== source) source.dispose();
  if (m) g.applyMatrix4(m);
  if (g.hasAttribute('uv')) g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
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

const SEAT_PALETTE = {
  cushion: '#c99018',
  insert: '#8d620f',
  seam: '#6d4a0a',
  bolster: '#15294a',
  back: '#bd8413',
  backShell: '#122038',
  pocket: '#0d182c',
  headrest: '#182e53',
  linen: '#ddd6c4',
  piping: '#f2a900',
  armrest: '#172334',
  pedestal: '#4a5562',
} as const;

const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );

/** Extrude um perfil lateral (Z, Y) ao longo de X, centralizado. */
function sideExtrude(shape: THREE.Shape, depth: number, bevel: number, curveSegments: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.78,
    bevelSegments: 2,
    curveSegments,
  });
  geo.rotateY(-Math.PI / 2); // +X do perfil -> +Z (traseira), profundidade em -X
  geo.translate(depth / 2, 0, 0);
  return geo;
}

/** Curva da face do encosto (lombar + ombros), usada pelo encosto e pelo painel central. */
function backFront(): THREE.Vector2[] {
  const V = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(x, y);
  return [
    ...new THREE.QuadraticBezierCurve(V(0.14, 0.35), V(0.11, 0.56), V(0.155, 0.78)).getPoints(10),
    ...new THREE.QuadraticBezierCurve(V(0.155, 0.78), V(0.185, 0.98), V(0.205, 1.15)).getPoints(8).slice(1),
  ];
}

/** Z da face do encosto na altura `y` (interpolação da curva). */
function backFrontZ(points: readonly THREE.Vector2[], y: number): number {
  const i = points.findIndex((p) => p.y >= y);
  if (i <= 0) return points[0].x;
  const a = points[i - 1];
  const b = points[i];
  return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
}

/** Sombra de contato assada na cor: escurece o encontro entre assento e encosto. */
function shadeCrevice(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const d = Math.hypot(pos.getY(i) - 0.38, pos.getZ(i) - 0.14);
    const k = 0.66 + 0.34 * THREE.MathUtils.smoothstep(d, 0.02, 0.26);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
}

/** UV por projeção planar (em metros), para a trama do tecido aparecer como relevo. */
function boxUVs(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    [a, b, c].forEach((p, k) => {
      const [u, v] = ax >= ay && ax >= az ? [p.z, p.y] : ay >= az ? [p.x, p.z] : [p.x, p.y];
      uv[(i + k) * 2] = u;
      uv[(i + k) * 2 + 1] = v;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Poltrona rodoviária executiva: perfil anatômico para assento e encosto reclinado, painel central costurado,
 * abas de sustentação, apoio de cabeça com abas laterais e capa de linho, bolso traseiro,
 * apoios de braço articulados e pedestal metálico. Uma única geometria, instanciada em todos os assentos.
 */
export function createSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: string, m?: THREE.Matrix4): void => {
    parts.push(colored(g, hex, m));
  };

  // 1. Assento: borda frontal elevada para apoio das coxas
  const cushionShape = new THREE.Shape();
  cushionShape.moveTo(-0.22, 0.27);
  cushionShape.quadraticCurveTo(-0.25, 0.34, -0.21, 0.39);
  cushionShape.quadraticCurveTo(0.0, 0.37, 0.2, 0.35);
  cushionShape.quadraticCurveTo(0.24, 0.34, 0.23, 0.27);
  cushionShape.closePath();
  add(sideExtrude(cushionShape, 0.35, 0.03, 8), SEAT_PALETTE.cushion);
  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.06, 0.11, 0.43, 2, 0.025), SEAT_PALETTE.bolster, T(s * 0.195, 0.34, -0.01));

  // 2. Encosto reclinado
  const front = backFront();
  const backShape = new THREE.Shape();
  backShape.moveTo(0.14, 0.35);
  backShape.quadraticCurveTo(0.11, 0.56, 0.155, 0.78);
  backShape.quadraticCurveTo(0.185, 0.98, 0.205, 1.15);
  backShape.quadraticCurveTo(0.25, 1.17, 0.275, 1.12);
  backShape.quadraticCurveTo(0.255, 0.85, 0.23, 0.58);
  backShape.quadraticCurveTo(0.22, 0.4, 0.2, 0.34);
  backShape.closePath();
  add(sideExtrude(backShape, 0.35, 0.028, 8), SEAT_PALETTE.back);

  // Painel central em tom mais fundo, acompanhando a curva, com duas costuras horizontais
  const ys = Array.from({ length: 11 }, (_, i) => 0.45 + i * 0.049);
  const insert = new THREE.Shape(
    [...ys.map((y) => new THREE.Vector2(backFrontZ(front, y) - 0.034, y)), ...[...ys].reverse().map((y) => new THREE.Vector2(backFrontZ(front, y) - 0.012, y))],
  );
  add(sideExtrude(insert, 0.2, 0.006, 1), SEAT_PALETTE.insert);
  for (const y of [0.61, 0.77]) add(new THREE.BoxGeometry(0.212, 0.008, 0.008), SEAT_PALETTE.seam, T(0, y, backFrontZ(front, y) - 0.036));

  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.055, 0.52, 0.14, 2, 0.024), SEAT_PALETTE.bolster, T(s * 0.205, 0.67, 0.155, 0.11));

  // Concha traseira, bolso de revistas e friso
  add(new RoundedBoxGeometry(0.41, 0.64, 0.045, 1, 0.02), SEAT_PALETTE.backShell, T(0, 0.72, 0.245, 0.11));
  add(new RoundedBoxGeometry(0.3, 0.19, 0.026, 1, 0.01), SEAT_PALETTE.pocket, T(0, 0.58, 0.262, 0.11));
  add(new THREE.BoxGeometry(0.3, 0.012, 0.03), SEAT_PALETTE.pedestal, T(0, 0.674, 0.274, 0.11));

  // 3. Apoio de cabeça com abas, capa de linho e vivo âmbar
  add(new RoundedBoxGeometry(0.28, 0.2, 0.095, 2, 0.042), SEAT_PALETTE.headrest, T(0, 1.095, 0.202, 0.11));
  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.05, 0.17, 0.085, 1, 0.022), SEAT_PALETTE.headrest, T(s * 0.152, 1.09, 0.178, 0.11, s * 0.45));
  add(new RoundedBoxGeometry(0.19, 0.115, 0.016, 1, 0.006), SEAT_PALETTE.linen, T(0, 1.108, 0.152, 0.11));
  add(new THREE.BoxGeometry(0.19, 0.012, 0.018), SEAT_PALETTE.piping, T(0, 1.044, 0.145, 0.11));

  // 4. Apoios de braço com pivô metálico
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.048, 0.042, 0.34, 2, 0.018), SEAT_PALETTE.armrest, T(s * 0.21, 0.54, -0.02, -0.03));
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 10), SEAT_PALETTE.pedestal, T(s * 0.215, 0.51, 0.12, 0, 0, Math.PI / 2));
  }

  // 5. Pedestal em alumínio e base de fixação no piso
  add(new RoundedBoxGeometry(0.11, 0.26, 0.14, 1, 0.02), SEAT_PALETTE.pedestal, T(0, 0.14, 0.04));
  add(new RoundedBoxGeometry(0.24, 0.028, 0.24, 1, 0.008), '#1a232e', T(0, 0.014, 0.04));
  add(new RoundedBoxGeometry(0.38, 0.04, 0.26, 1, 0.01), PALETTE.brand900, T(0, 0.26, 0.02));

  const merged = mergeAndDispose(parts);
  shadeCrevice(merged);
  boxUVs(merged);
  return merged;
}

/** Cortina plissada recolhida, presa por uma faixa na altura do peitoril. Plano em YZ (a janela fica em ±X). */
export function createCurtainGeometry(): THREE.BufferGeometry {
  const height = 1.12;
  const g = new THREE.PlaneGeometry(0.19, height, 20, 8);
  g.rotateY(Math.PI / 2);
  const pos = g.getAttribute('position');
  const color = new Float32Array(pos.count * 3);
  const cloth = new THREE.Color('#1c3158');
  const band = new THREE.Color('#c88f12');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const tie = Math.exp(-(((y + 0.24) / 0.11) ** 2)); // estrangulamento na faixa
    const fold = Math.sin((z / 0.19) * Math.PI * 10);
    pos.setZ(i, z * (1 - 0.4 * tie));
    pos.setX(i, 0.016 * fold * (1 - 0.6 * tie));
    const c = Math.abs(y + 0.24) < 0.045 ? band : cloth;
    const k = 0.82 + 0.3 * Math.abs(fold);
    color[i * 3] = c.r * k;
    color[i * 3 + 1] = c.g * k;
    color[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

/** Meia-coroa escura atrás de cada pneu: impede que se enxergue a cabine pela folga da caixa de roda. */
export function createFenderLinerGeometry(halfWidth: number, wheelY: number, axles: readonly number[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of axles) {
    for (const s of [-1, 1]) {
      const ring = new THREE.RingGeometry(0.505, 0.66, 28, 1, 0, Math.PI);
      ring.rotateY((s * Math.PI) / 2);
      ring.translate(s * (halfWidth - 0.2), wheelY, z);
      parts.push(ring);
    }
  }
  return mergeAndDispose(parts);
}

export interface WheelGeometries {
  tire: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  disc: THREE.BufferGeometry;
  bolt: THREE.BufferGeometry;
  hub: THREE.BufferGeometry;
}

/**
 * Roda rodoviária comercial 295/80R22.5 em coordenadas locais: eixo = +Y (para fora do ônibus), raio 0,5 m.
 * Aro em alumínio forjado com 10 janelas ovais reais de ventilação perfuradas em 3D, cubo central e 10 porcas sextavadas.
 */
export function createWheelGeometries(): WheelGeometries {
  const V = THREE.Vector2;
  const tread: THREE.Vector2[] = [];
  for (let i = 0; i < 6; i++) {
    const y0 = -0.105 + i * 0.035;
    tread.push(new V(0.514, y0), new V(0.514, y0 + 0.023), new V(0.502, y0 + 0.026), new V(0.502, y0 + 0.033));
  }
  const tire = new THREE.LatheGeometry(
    [
      new V(0.272, -0.155),
      new V(0.322, -0.157),
      new V(0.336, -0.168),
      new V(0.352, -0.157),
      new V(0.4, -0.157),
      new V(0.414, -0.165),
      new V(0.43, -0.151),
      new V(0.455, -0.148),
      new V(0.496, -0.125),
      new V(0.511, -0.108),
      ...tread,
      new V(0.511, 0.108),
      new V(0.496, 0.125),
      new V(0.455, 0.148),
      new V(0.43, 0.151),
      new V(0.414, 0.165),
      new V(0.4, 0.157),
      new V(0.352, 0.157),
      new V(0.336, 0.168),
      new V(0.322, 0.157),
      new V(0.272, 0.155),
    ],
    44,
  );

  // Barril externo profundo da roda forjada
  const barrel = new THREE.LatheGeometry(
    [
      new V(0.265, 0.145),
      new V(0.295, 0.152),
      new V(0.304, 0.146),
      new V(0.304, 0.132),
      new V(0.285, 0.118),
      new V(0.278, 0.075),
      new V(0.278, -0.12),
      new V(0.295, -0.135),
      new V(0.295, -0.148),
    ],
    44,
  );

  // Face perfurada do aro com 10 janelas reais de resfriamento (Shape com holes!)
  const faceShape = new THREE.Shape();
  faceShape.absarc(0, 0, 0.274, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, 0.092, 0, Math.PI * 2, true);
  faceShape.holes.push(bore);

  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    const cx = Math.cos(a) * 0.205;
    const cy = Math.sin(a) * 0.205;
    const hole = new THREE.Path();
    hole.absellipse(cx, cy, 0.025, 0.017, 0, Math.PI * 2, true, a + Math.PI / 2);
    faceShape.holes.push(hole);
  }

  const face = new THREE.ExtrudeGeometry(faceShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 16,
  });
  face.rotateX(-Math.PI / 2);
  face.translate(0, 0.088, 0);

  const bNon = barrel.index ? barrel.toNonIndexed() : barrel;
  const fNon = face.index ? face.toNonIndexed() : face;
  if (bNon.hasAttribute('uv')) bNon.deleteAttribute('uv');
  if (fNon.hasAttribute('uv')) fNon.deleteAttribute('uv');
  const rim = mergeGeometries([bNon, fNon], false);
  barrel.dispose();
  face.dispose();
  if (bNon !== barrel) bNon.dispose();
  if (fNon !== face) fNon.dispose();

  // Disco/tambor de freio escuro visível através das 10 aberturas
  const disc = new THREE.LatheGeometry([new V(0, 0.068), new V(0.272, 0.068), new V(0.272, -0.05)], 28);

  // Cubo central forjado saliente
  const hub = new THREE.LatheGeometry(
    [
      new V(0.0, 0.172),
      new V(0.048, 0.172),
      new V(0.072, 0.158),
      new V(0.086, 0.125),
      new V(0.108, 0.108),
      new V(0.114, 0.09),
    ],
    28,
  );

  // Porca sextavada real (6 lados)
  const bolt = new THREE.CylinderGeometry(0.016, 0.019, 0.032, 6);

  return { tire, rim, disc, bolt, hub };
}

/**
 * Carenagem aerodinâmica do ar-condicionado de teto com perfil chanfrado e grelha lateral.
 */
export function createHvacGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.35, 0);
  s.quadraticCurveTo(-1.22, 0.24, -0.78, 0.26);
  s.lineTo(0.95, 0.25);
  s.quadraticCurveTo(1.3, 0.22, 1.38, 0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.06,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 3,
    curveSegments: 10,
  });
  // perfil desenhado em (Z, Y), extrudado em +Z -> rotacionar para X ser profundidade e Z ser comprimento
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.53, 0.08, 0);
  return geo;
}

/**
 * Prateleira contínua de bagageiro interno com borda curva elevada e perfil aerodinâmico.
 */
export function createRackProfileGeometry(length: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(-0.34, 0.02);
  s.quadraticCurveTo(-0.39, 0.04, -0.38, 0.1);
  s.lineTo(-0.34, 0.1);
  s.quadraticCurveTo(-0.34, 0.055, -0.3, 0.05);
  s.lineTo(0, 0.04);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geo.translate(0, 0, -length / 2);
  return geo;
}

/**
 * Carcaça escultural do retrovisor externo rodoviário ("orelhão") com dupla seção (espelho principal + convexo).
 */
export function createMirrorHousingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new RoundedBoxGeometry(0.21, 0.38, 0.11, 3, 0.048);
  parts.push(main);
  const topCap = new RoundedBoxGeometry(0.19, 0.08, 0.125, 2, 0.03);
  topCap.translate(0, 0.15, -0.01);
  parts.push(topCap);
  const non = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (g.hasAttribute('uv')) g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(non, false);
  parts.forEach((p) => p.dispose());
  non.forEach((p) => p.dispose());
  return merged;
}

function mergeAndDispose(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

const tube = (points: THREE.Vector3[], radius: number, segments = 24): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 8, false);

/** Posição dos retrovisores ("orelhões"), pendurados à frente das quinas superiores. */
export function mirrorPosition(dims: BusDims, side: 1 | -1): V3 {
  return [side * (dims.width / 2 + 0.2), 2.17, dims.frontZ - 0.02];
}

/** Braços curvos que saem das quinas do teto e descem até as carcaças (os dois lados numa geometria). */
export function createMirrorArmGeometry(surface: BusSurface, dims: BusDims): THREE.BufferGeometry {
  const parts = ([1, -1] as const).map((s) => {
    const root = surface.at(s * (surface.hw - 0.16), 2.74, surface.frontZ);
    const [x, y, z] = mirrorPosition(dims, s);
    return tube(
      [
        new THREE.Vector3(...root.p),
        new THREE.Vector3(s * (surface.hw + 0.03), 2.8, root.p[2] - 0.2),
        new THREE.Vector3(x, 2.64, z + 0.02),
        new THREE.Vector3(x, y + 0.18, z),
      ],
      0.024,
    );
  });
  return mergeAndDispose(parts);
}

/** Dois limpadores pantográficos acompanhando a curvatura do para-brisa. */
export function createWiperGeometry(surface: BusSurface): THREE.BufferGeometry {
  const onGlass = (x: number, y: number, lift: number): THREE.Vector3 => {
    const s = surface.at(x, y, surface.frontZ);
    return new THREE.Vector3(s.p[0] + s.n[0] * lift, s.p[1] + s.n[1] * lift, s.p[2] + s.n[2] * lift);
  };
  const path = (from: [number, number], to: [number, number], lift: number): THREE.Vector3[] =>
    [0, 0.25, 0.5, 0.75, 1].map((t) => onGlass(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, lift));
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(tube(path([s * 0.8, 1.47], [s * 0.44, 1.63], 0.028), 0.01, 12)); // braço
    parts.push(tube(path([s * 0.12, 1.57], [s * 0.74, 1.7], 0.012), 0.012, 16)); // palheta, recolhida na base
  }
  return mergeAndDispose(parts);
}

/** Para-barros atrás das quatro rodas. */
export function createMudFlapGeometry(dims: BusDims, axles: readonly number[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of axles) {
    for (const s of [-1, 1]) {
      const flap = new THREE.BoxGeometry(0.34, 0.34, 0.025);
      flap.translate(s * (dims.width / 2 - 0.23), 0.37, z + 0.57);
      parts.push(flap);
    }
  }
  return mergeAndDispose(parts);
}

/** Aletas laterais da carenagem de ar-condicionado (coordenadas locais do grupo do teto). */
export function createLouvreGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const slat = new THREE.BoxGeometry(0.014, 0.1, 0.07);
      slat.translate(s * 0.612, 0.19, -0.62 + i * 0.15);
      parts.push(slat);
    }
  }
  return mergeAndDispose(parts);
}

export interface DoorLeafGeometries {
  frame: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  panel: THREE.BufferGeometry;
  hardware: THREE.BufferGeometry;
}

/** Dobradiça da folha: canto dianteiro do vão. A folha abre para fora e para a frente, sem cruzar a entrada. */
export const DOOR_LEAF = { width: 0.98, swing: (105 * Math.PI) / 180, offsetX: 0.05 } as const;

function roundedShape(u0: number, u1: number, v0: number, v1: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(u0 + r, v0);
  s.lineTo(u1 - r, v0);
  s.quadraticCurveTo(u1, v0, u1, v0 + r);
  s.lineTo(u1, v1 - r);
  s.quadraticCurveTo(u1, v1, u1 - r, v1);
  s.lineTo(u0 + r, v1);
  s.quadraticCurveTo(u0, v1, u0, v1 - r);
  s.lineTo(u0, v0 + r);
  s.quadraticCurveTo(u0, v0, u0 + r, v0);
  return s;
}

/**
 * Folha da porta pantográfica. Coordenadas locais: +Z ao longo da folha (0 = dobradiça), +X = face externa
 * com a porta fechada, Y absoluto. O painel inferior é gerado em coordenadas "de carroceria" (x = meia largura,
 * z = `paintZ` + u) para receber a mesma pintura da lateral; a cena compensa o deslocamento.
 */
export function createDoorLeafGeometry(halfWidth: number, paintZ: number): DoorLeafGeometries {
  const w = DOOR_LEAF.width;
  const frameShape = roundedShape(0.06, w, 0.66, 2.86, 0.07);
  frameShape.holes.push(roundedShape(0.13, w - 0.07, 1.46, 2.77, 0.08));
  const frame = new THREE.ExtrudeGeometry(frameShape, { depth: 0.04, bevelEnabled: false, curveSegments: 6 });
  frame.rotateY(-Math.PI / 2);
  frame.translate(0.02, 0, 0);

  const glass = new THREE.ShapeGeometry(roundedShape(0.125, w - 0.065, 1.455, 2.775, 0.08), 6);
  glass.rotateY(-Math.PI / 2);

  const panel = new RoundedBoxGeometry(0.016, 0.62, w - 0.2, 1, 0.007);
  panel.translate(halfWidth, 1.03, paintZ + (w + 0.06) / 2);

  const rail = (y: number): THREE.BufferGeometry => tube([new THREE.Vector3(-0.01, y, 0), new THREE.Vector3(-0.01, y, 0.09)], 0.016, 4);
  const hardware = mergeAndDispose([
    tube([new THREE.Vector3(-0.01, 0.82, 0), new THREE.Vector3(-0.01, 2.7, 0)], 0.018, 4), // coluna da dobradiça
    rail(0.95),
    rail(2.55),
    tube([new THREE.Vector3(-0.07, 1.2, w - 0.12), new THREE.Vector3(-0.07, 1.75, w - 0.12)], 0.014, 6), // puxador interno
    tube([new THREE.Vector3(0.03, 1.5, w - 0.04), new THREE.Vector3(0.03, 1.7, w - 0.04)], 0.012, 4), // maçaneta externa
  ]);

  return { frame, glass, panel, hardware };
}

export { RoundedBoxGeometry };
