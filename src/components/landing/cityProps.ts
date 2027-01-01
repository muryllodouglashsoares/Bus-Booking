import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './cityGen';

/**
 * Geometrias dos objetos repetidos da cidade (veículos, árvores e mobiliário da praça).
 * Cada uma é mesclada numa única geometria com cor por vértice, para ser instanciada com poucos draw calls.
 */

/** Deixa a geometria sem índice e sem UV, com uma cor única por vértice (pronta para mesclar). */
function paint(source: THREE.BufferGeometry, hex: string, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  if (g !== source) source.dispose();
  if (m) g.applyMatrix4(m);
  if (g.hasAttribute('uv')) g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const arr = new Float32Array(g.getAttribute('position').count * 3);
  for (let i = 0; i < arr.length; i += 3) [arr[i], arr[i + 1], arr[i + 2]] = [c.r, c.g, c.b];
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return out;
}

const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );

/** Extrude um perfil lateral (Z, Y) ao longo de X, centralizado. */
function sideProfile(shape: THREE.Shape, width: number, bevel: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.75,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  return geo;
}

/** Veículo de passeio: carroceria com arcos de roda, cabine envidraçada, colunas, retrovisores e luzes em LED. */
export function createCarGeometries(): { body: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const body = new THREE.Shape();
  body.moveTo(-2.15, 0.34);
  body.lineTo(-2.12, 0.62);
  body.quadraticCurveTo(-1.9, 0.8, -1.12, 0.87);
  body.lineTo(1.5, 0.92);
  body.quadraticCurveTo(2.05, 0.9, 2.14, 0.66);
  body.lineTo(2.14, 0.34);
  body.lineTo(1.77, 0.34);
  body.absarc(1.35, 0.34, 0.42, 0, Math.PI, false);
  body.lineTo(-0.93, 0.34);
  body.absarc(-1.35, 0.34, 0.42, 0, Math.PI, false);
  body.closePath();

  const cabin = new THREE.Shape();
  cabin.moveTo(-1.08, 0.86);
  cabin.quadraticCurveTo(-0.55, 1.36, 0.1, 1.38);
  cabin.lineTo(0.85, 1.36);
  cabin.quadraticCurveTo(1.35, 1.22, 1.68, 0.9);
  cabin.closePath();

  const wheel = (x: number, z: number): THREE.BufferGeometry[] => [
    paint(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18), '#0b0e12', T(x, 0.34, z, 0, 0, Math.PI / 2)),
    paint(new THREE.CylinderGeometry(0.21, 0.21, 0.255, 12), '#aeb8c2', T(x, 0.34, z, 0, 0, Math.PI / 2)),
    paint(new THREE.CylinderGeometry(0.06, 0.06, 0.27, 8), '#3a444f', T(x, 0.34, z, 0, 0, Math.PI / 2)),
  ];

  const bodyGeo = merge([
    paint(sideProfile(body, 1.68, 0.07), '#ffffff'),
    paint(sideProfile(cabin, 1.46, 0.04), '#16222e'),
    // teto e colunas na cor da carroceria
    paint(new RoundedBoxGeometry(1.5, 0.06, 0.98, 1, 0.025), '#ffffff', T(0, 1.405, 0.42)),
    ...[-1, 1].flatMap((s) => [
      paint(new THREE.BoxGeometry(0.02, 0.5, 0.09), '#ffffff', T(s * 0.772, 1.13, 0.32)),
      paint(new RoundedBoxGeometry(0.2, 0.11, 0.14, 1, 0.04), '#ffffff', T(s * 0.89, 0.98, -0.72)),
      paint(new THREE.BoxGeometry(0.01, 0.022, 0.13), '#1a222c', T(s * 0.918, 0.78, 0.05)),
    ]),
    paint(new THREE.BoxGeometry(1.3, 0.16, 0.05), '#0b0e12', T(0, 0.48, -2.22)),
    paint(new THREE.BoxGeometry(0.46, 0.13, 0.03), '#d9dee6', T(0, 0.55, 2.215)),
    ...wheel(-0.79, -1.35),
    ...wheel(0.79, -1.35),
    ...wheel(-0.79, 1.35),
    ...wheel(0.79, 1.35),
  ]);

  const lights = merge([
    paint(new THREE.BoxGeometry(0.38, 0.08, 0.05), '#fff5dc', T(-0.56, 0.68, -2.2)),
    paint(new THREE.BoxGeometry(0.38, 0.08, 0.05), '#fff5dc', T(0.56, 0.68, -2.2)),
    paint(new THREE.BoxGeometry(1.5, 0.06, 0.05), '#ff2a20', T(0, 0.8, 2.2)),
  ]);
  return { body: bodyGeo, lights };
}

/** Massa de folhagem de baixo custo: esfera facetada irregular com normais suaves (não parece cristal). */
function puff(center: THREE.Vector3, radius: THREE.Vector3, detail: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).normalize();
    nor.setXYZ(i, p.x, p.y, p.z);
    p.multiplyScalar(0.86 + 0.22 * Math.abs(Math.sin(p.x * 7.1 + p.y * 5.3 + p.z * 6.2)));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.applyMatrix4(T(center.x, center.y, center.z, 0, 0, 0, radius.x, radius.y, radius.z));
  return geo;
}

/** Escurece a parte de baixo e clareia o topo (oclusão assada). */
function heightShade(g: THREE.BufferGeometry, y0: number, y1: number): void {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const k = 0.62 + 0.55 * THREE.MathUtils.smoothstep(pos.getY(i), y0, y1);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
}

/** Folhas soltas (quadriláteros) sobre a copa: dão silhueta folhada com pouquíssimos triângulos. */
function leafCards(
  clusters: ReadonlyArray<[THREE.Vector3, THREE.Vector3]>,
  count: number,
  size: number,
  seed: number,
  colors: readonly string[],
): THREE.BufferGeometry[] {
  const r = rng(seed);
  const up = new THREE.Vector3(0, 0, 1);
  const dir = new THREE.Vector3();
  return Array.from({ length: count }, (_, i) => {
    const [c, s] = clusters[i % clusters.length];
    dir.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
    const card = new THREE.PlaneGeometry(size, size * 0.62);
    card.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    card.rotateY((r() - 0.5) * 1.4);
    // a folha é iluminada como a massa onde está, não pela própria face
    const nor = card.getAttribute('normal');
    for (let k = 0; k < nor.count; k++) nor.setXYZ(k, dir.x, dir.y, dir.z);
    const out = 0.98 + r() * 0.26;
    card.translate(c.x + dir.x * s.x * out, c.y + dir.y * s.y * out, c.z + dir.z * s.z * out);
    return paint(card, colors[Math.floor(r() * colors.length)]);
  });
}

const LEAF_TONES = ['#b9d6b4', '#98bd9c', '#d3e6c0', '#7fa387'] as const;

/** Árvore urbana: tronco ramificado + copa em aglomerados assimétricos cobertos de folhas. */
export function createTreeGeometries(compact: boolean): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const trunk = merge(
    [
      new THREE.CylinderGeometry(0.11, 0.22, 2.5, 8).applyMatrix4(T(0, 1.25, 0)),
      new THREE.CylinderGeometry(0.055, 0.1, 1.35, 6).applyMatrix4(T(0.32, 2.65, 0.14, 0.18, 0, -0.45)),
      new THREE.CylinderGeometry(0.05, 0.095, 1.25, 6).applyMatrix4(T(-0.3, 2.55, -0.18, -0.22, 0, 0.44)),
      new THREE.CylinderGeometry(0.048, 0.09, 1.15, 6).applyMatrix4(T(-0.1, 2.6, 0.34, 0.46, 0, 0.15)),
      new THREE.CylinderGeometry(0.045, 0.085, 1.1, 6).applyMatrix4(T(0.14, 2.52, -0.32, -0.44, 0, -0.2)),
    ].map((g) => {
      const n = g.toNonIndexed();
      g.dispose();
      n.deleteAttribute('uv');
      return n;
    }),
  );

  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const clusters: Array<[THREE.Vector3, THREE.Vector3]> = [
    [V(0, 3.75, 0), V(1.12, 0.9, 1.12)],
    [V(0.82, 3.38, 0.36), V(0.72, 0.6, 0.7)],
    [V(-0.78, 3.3, -0.42), V(0.7, 0.58, 0.72)],
    [V(-0.36, 3.42, 0.76), V(0.66, 0.56, 0.66)],
    [V(0.42, 3.38, -0.74), V(0.66, 0.55, 0.68)],
    [V(0.2, 4.42, 0.14), V(0.7, 0.58, 0.68)],
    [V(-0.46, 4.12, -0.28), V(0.62, 0.52, 0.62)],
    [V(0.66, 4.02, -0.2), V(0.56, 0.48, 0.58)],
    [V(-0.62, 3.95, 0.4), V(0.54, 0.46, 0.54)],
  ];
  const tones = ['#8fae93', '#7a9a82', '#9dbb9f', '#84a48a'];
  const crown = merge([
    ...clusters.map(([c, s], i) => paint(puff(c, s, 1), tones[i % tones.length])),
    ...leafCards(clusters, compact ? 120 : 280, 0.42, 91, LEAF_TONES),
  ]);
  heightShade(crown, 2.9, 4.9);
  return { trunk, crown };
}

export interface PlazaGeometries {
  rightFloor: THREE.BufferGeometry;
  leftFloor: THREE.BufferGeometry;
  planter: THREE.BufferGeometry;
  shrub: THREE.BufferGeometry;
  bench: THREE.BufferGeometry;
  bollard: THREE.BufferGeometry;
}

/** Faixa de piso com as mesmas proporções de ladrilho da calçada (a textura repete a cada 2 m, 4 m de largura). */
function pavement(x0: number, x1: number, length: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(x1 - x0, length);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * ((x1 - x0) / 4));
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, 0);
  return g;
}

/** Praça entre a calçada direita e os prédios, e o pequeno recuo da calçada esquerda. */
export function createPlazaGeometries(sidewalkRight: number, sidewalkLeft: number, length: number): PlazaGeometries {
  const planter = merge([
    new RoundedBoxGeometry(0.85, 0.46, 2.3, 1, 0.06).applyMatrix4(T(0, 0.23, 0)),
    new RoundedBoxGeometry(0.96, 0.08, 2.42, 1, 0.03).applyMatrix4(T(0, 0.48, 0)),
  ].map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.deleteAttribute('uv');
    return n;
  }));

  const shrubs: Array<[THREE.Vector3, THREE.Vector3]> = [-0.72, -0.24, 0.26, 0.74].map((z, i) => [
    new THREE.Vector3(i % 2 ? 0.08 : -0.06, 0.66 + (i % 2) * 0.07, z),
    new THREE.Vector3(0.34, 0.27 + (i % 2) * 0.08, 0.34),
  ]);
  const shrub = merge([
    ...shrubs.map(([c, s], i) => paint(puff(c, s, 1), i % 2 ? '#8fae93' : '#7a9a82')),
    ...leafCards(shrubs, 44, 0.17, 17, LEAF_TONES),
  ]);
  heightShade(shrub, 0.45, 1.05);

  const bench = merge(
    [
      ...[-0.16, 0, 0.16].map((x) => new THREE.BoxGeometry(0.13, 0.05, 1.9).applyMatrix4(T(x, 0.47, 0))),
      ...[0.66, 0.84].map((y) => new THREE.BoxGeometry(0.05, 0.13, 1.9).applyMatrix4(T(0.27, y, 0, 0, 0, -0.16))),
      ...[-0.78, 0.78].flatMap((z) => [
        new THREE.BoxGeometry(0.46, 0.45, 0.07).applyMatrix4(T(0, 0.22, z)),
        new THREE.BoxGeometry(0.05, 0.5, 0.07).applyMatrix4(T(0.28, 0.68, z, 0, 0, -0.16)),
      ]),
    ].map((g) => {
      const n = g.toNonIndexed();
      g.dispose();
      n.deleteAttribute('uv');
      return n;
    }),
  );

  const bollard = merge(
    [
      new THREE.CylinderGeometry(0.06, 0.07, 0.78, 6).applyMatrix4(T(0, 0.39, 0)),
      new THREE.SphereGeometry(0.075, 6, 4).applyMatrix4(T(0, 0.8, 0)),
    ].map((g) => {
      const n = g.toNonIndexed();
      g.dispose();
      n.deleteAttribute('uv');
      return n;
    }),
  );

  return {
    rightFloor: pavement(sidewalkRight, 18, length),
    leftFloor: pavement(-14, sidewalkLeft, length),
    planter,
    shrub,
    bench,
    bollard,
  };
}
