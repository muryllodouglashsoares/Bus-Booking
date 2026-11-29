import * as THREE from 'three';
import { BUS, type BusDims } from './busDims';

/**
 * Geometria da carroceria do ônibus rodoviário (1 unidade = 1 m; frente em -Z, porta no lado +X).
 *
 * A casca externa parte de uma caixa com cantos arredondados (raios elípticos diferentes na frente, na
 * traseira e no teto) e recebe deformações suaves e contínuas: inclinação do para-brisa, abaulamento da
 * frente, para-choque, coroamento do teto e leve estreitamento para o alto (tumblehome). Como toda a casca e
 * todos os detalhes (molduras, vidros, faróis...) passam pela MESMA função, os decalques acompanham a
 * curvatura sem costuras. As janelas, a porta, as caixas de roda e os para-brisas são recortes reais da
 * malha, alinhados à grade, e a casca interna (forro) repete os mesmos recortes.
 */

export type V3 = [number, number, number];
export interface Sample {
  p: V3;
  n: V3;
}

export const SHELL = {
  bottom: 0.4,
  rx: 0.85,
  ry: 0.42,
  rzFront: 0.6,
  rzRear: 0.45,
  wall: 0.07,
  windowRadius: 0.13,
  doorY0: 0.62,
  doorY1: 2.9,
  archHalf: 0.66,
  archTop: 1.14,
  archRadius: 0.62,
  wheelY: 0.5,
  wheelRadius: 0.5,
  frontGlass: { hx: 1.0, y0: 1.56, y1: 2.74 },
  rearGlass: { hx: 0.95, y0: 1.56, y1: 2.74 },
} as const;

/** Posição Z dos dois eixos (os mesmos usados pelas rodas). */
export const axleZs = (d: BusDims): [number, number] => [d.frontZ + 2.2, d.rearZ - 2.6];

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export class BusSurface {
  readonly hw: number;
  readonly top: number;
  readonly frontZ: number;
  readonly rearZ: number;

  constructor(dims: BusDims) {
    this.hw = dims.width / 2;
    this.top = dims.height;
    this.frontZ = dims.frontZ;
    this.rearZ = dims.rearZ;
  }

  /** Caixa arredondada: leva um ponto da superfície da caixa para a superfície arredondada. */
  private rounded(x: number, y: number, z: number): Sample {
    const { hw, top, frontZ, rearZ } = this;
    const cx = clamp(x, -(hw - SHELL.rx), hw - SHELL.rx);
    const cy = Math.min(y, top - SHELL.ry);
    const cz = clamp(z, frontZ + SHELL.rzFront, rearZ - SHELL.rzRear);
    const dz = z - cz;
    const rz = dz < 0 ? SHELL.rzFront : SHELL.rzRear;
    const qx = (x - cx) / SHELL.rx;
    const qy = (y - cy) / SHELL.ry;
    const qz = dz / rz;
    const len = Math.hypot(qx, qy, qz) || 1;
    return {
      p: [cx + (SHELL.rx * qx) / len, cy + (SHELL.ry * qy) / len, cz + (rz * qz) / len],
      n: normalize([qx / len / SHELL.rx, qy / len / SHELL.ry, qz / len / rz]),
    };
  }

  /** Deformações suaves e monotônicas (sem dobras) aplicadas à casca arredondada. */
  private deform(x: number, y: number, z: number): V3 {
    const { hw, frontZ, rearZ } = this;
    const tf = z - frontZ;
    const tr = rearZ - z;
    const u = x / hw;
    const g = smooth(1.15, 3.1, y);
    const roof = smooth(2.45, 3.2, y);

    const nz =
      z +
      0.3 * g * (1 - smooth(0, 0.7, tf)) - // para-brisa inclinado
      0.22 * (1 - u * u) * (1 - smooth(0, 0.9, tf)) - // frente abaulada em planta
      0.1 * Math.exp(-(((y - 0.64) / 0.17) ** 2)) * (1 - smooth(0.7, 1.25, Math.abs(u) * hw)) * (1 - smooth(0, 0.6, tf)) - // lábio do para-choque
      0.2 * g * (1 - smooth(0, 0.7, tr)) + // traseira inclinada
      0.1 * (1 - u * u) * (1 - smooth(0, 0.8, tr)); // traseira levemente abaulada
    const ny = y - 0.08 * u * u * roof - 0.12 * (1 - smooth(0, 2.6, tf)) * roof - 0.07 * (1 - smooth(0, 2, tr)) * roof;
    const nx =
      x * (1 - 0.035 * smooth(1.5, 3.1, y)) * (1 - 0.05 * (1 - smooth(0, 1.7, tf)) ** 2) * (1 - 0.03 * (1 - smooth(0, 1.2, tr)) ** 2);
    return [nx, ny, nz];
  }

  /** Posição e normal na casca para um ponto (x, y, z) da caixa original. */
  at(x: number, y: number, z: number): Sample {
    const r = this.rounded(x, y, z);
    const p = this.deform(r.p[0], r.p[1], r.p[2]);
    // Normal = cofator do jacobiano da deformação aplicado à normal da casca arredondada.
    const e = 1e-3;
    const col = (i: 0 | 1 | 2): V3 => {
      const a: V3 = [r.p[0], r.p[1], r.p[2]];
      const b: V3 = [r.p[0], r.p[1], r.p[2]];
      a[i] += e;
      b[i] -= e;
      const pa = this.deform(a[0], a[1], a[2]);
      const pb = this.deform(b[0], b[1], b[2]);
      return [(pa[0] - pb[0]) / (2 * e), (pa[1] - pb[1]) / (2 * e), (pa[2] - pb[2]) / (2 * e)];
    };
    const a = col(0);
    const b = col(1);
    const c = col(2);
    const bc = cross(b, c);
    const ca = cross(c, a);
    const ab = cross(a, b);
    const n = normalize([
      bc[0] * r.n[0] + ca[0] * r.n[1] + ab[0] * r.n[2],
      bc[1] * r.n[0] + ca[1] * r.n[1] + ab[1] * r.n[2],
      bc[2] * r.n[0] + ca[2] * r.n[1] + ab[2] * r.n[2],
    ]);
    return { p, n };
  }
}

// ── construtor de malha ───────────────────────────────────────────────────────

export class MeshBuilder {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly idx: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  add(s: Sample, off = 0, invert = false, u = 0, v = 0): number {
    const k = invert ? -1 : 1;
    this.pos.push(s.p[0] + s.n[0] * off, s.p[1] + s.n[1] * off, s.p[2] + s.n[2] * off);
    this.nor.push(s.n[0] * k, s.n[1] * k, s.n[2] * k);
    this.uv.push(u, v);
    return this.count - 1;
  }

  /** Triângulo orientado automaticamente para a normal do primeiro vértice. */
  tri(a: number, b: number, c: number): void {
    const P = this.pos;
    const ux = P[b * 3] - P[a * 3];
    const uy = P[b * 3 + 1] - P[a * 3 + 1];
    const uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3];
    const vy = P[c * 3 + 1] - P[a * 3 + 1];
    const vz = P[c * 3 + 2] - P[a * 3 + 2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const d = cx * this.nor[a * 3] + cy * this.nor[a * 3 + 1] + cz * this.nor[a * 3 + 2];
    if (d >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

type Map2 = (u: number, v: number) => Sample;
type UV = [number, number];

interface RR {
  cu: number;
  cv: number;
  hu: number;
  hv: number;
  r: number;
}
const rr = (u0: number, u1: number, v0: number, v1: number, r: number): RR => ({
  cu: (u0 + u1) / 2,
  cv: (v0 + v1) / 2,
  hu: (u1 - u0) / 2,
  hv: (v1 - v0) / 2,
  r: Math.min(r, (u1 - u0) / 2, (v1 - v0) / 2),
});

/** Perímetro de um retângulo de cantos arredondados (sentido anti-horário), com as retas subdivididas. */
function rrPoints(g: RR, edgeStep = 0.3, arcSeg = 6): UV[] {
  const pts: UV[] = [];
  const corners: Array<[number, number, number]> = [
    [g.cu + g.hu - g.r, g.cv + g.hv - g.r, 0],
    [g.cu - g.hu + g.r, g.cv + g.hv - g.r, Math.PI / 2],
    [g.cu - g.hu + g.r, g.cv - g.hv + g.r, Math.PI],
    [g.cu + g.hu - g.r, g.cv - g.hv + g.r, (3 * Math.PI) / 2],
  ];
  corners.forEach(([cu, cv, a0], i) => {
    if (g.r < 1e-6) pts.push([cu, cv]);
    else for (let k = 0; k <= arcSeg; k++) pts.push([cu + g.r * Math.cos(a0 + (k / arcSeg) * (Math.PI / 2)), cv + g.r * Math.sin(a0 + (k / arcSeg) * (Math.PI / 2))]);
    const next = corners[(i + 1) % 4];
    const last = pts[pts.length - 1];
    const first: UV = g.r < 1e-6 ? [next[0], next[1]] : [next[0] + g.r * Math.cos(next[2]), next[1] + g.r * Math.sin(next[2])];
    const n = Math.ceil(Math.hypot(first[0] - last[0], first[1] - last[1]) / edgeStep);
    for (let k = 1; k < n; k++) pts.push([last[0] + ((first[0] - last[0]) * k) / n, last[1] + ((first[1] - last[1]) * k) / n]);
  });
  return pts;
}

/** Projeta cada ponto, a partir do centro, num retângulo maior (para formar molduras de largura ~constante). */
function expandFrom(pts: UV[], c: UV, hu: number, hv: number, margin: number): UV[] {
  return pts.map(([u, v]) => {
    const dx = u - c[0];
    const dy = v - c[1];
    const t = Math.min((hu + margin) / Math.max(1e-9, Math.abs(dx)), (hv + margin) / Math.max(1e-9, Math.abs(dy)));
    return [c[0] + dx * t, c[1] + dy * t] as UV;
  });
}

function addRing(b: MeshBuilder, map: Map2, inner: UV[], outer: UV[], off: number, invert = false): void {
  const ia = inner.map(([u, v]) => b.add(map(u, v), off, invert));
  const oa = outer.map(([u, v]) => b.add(map(u, v), off, invert));
  const n = ia.length;
  for (let k = 0; k < n; k++) b.quad(ia[k], ia[(k + 1) % n], oa[(k + 1) % n], oa[k]);
}

/** Moldura de borracha em volta de um recorte arredondado (a parte interna do anel é o vão). */
function addFrame(b: MeshBuilder, map: Map2, g: RR, margin: number, off: number, invert = false): void {
  const inner = rrPoints(g);
  addRing(b, map, inner, expandFrom(inner, [g.cu, g.cv], g.hu, g.hv, margin), off, invert);
}

function addPlate(b: MeshBuilder, map: Map2, g: RR, off: number, invert = false, rings = 3): void {
  const base = rrPoints(g, 0.25);
  const ids: number[][] = [];
  for (let k = 0; k < rings; k++) {
    const s = 1 - k / rings;
    ids.push(
      base.map(([u, v]) => {
        const pu = g.cu + (u - g.cu) * s;
        const pv = g.cv + (v - g.cv) * s;
        return b.add(map(pu, pv), off, invert, (pu - (g.cu - g.hu)) / (2 * g.hu), (pv - (g.cv - g.hv)) / (2 * g.hv));
      }),
    );
  }
  const center = b.add(map(g.cu, g.cv), off, invert, 0.5, 0.5);
  const n = base.length;
  for (let k = 0; k < rings - 1; k++) for (let i = 0; i < n; i++) b.quad(ids[k][i], ids[k][(i + 1) % n], ids[k + 1][(i + 1) % n], ids[k + 1][i]);
  for (let i = 0; i < n; i++) b.tri(ids[rings - 1][i], ids[rings - 1][(i + 1) % n], center);
}

function addRibbon(b: MeshBuilder, map: Map2, path: UV[], half: number, off: number): void {
  const ids: Array<[number, number]> = path.map(([u, v], i) => {
    const a = path[Math.max(0, i - 1)];
    const c = path[Math.min(path.length - 1, i + 1)];
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    return [b.add(map(u + nx * half, v + ny * half), off), b.add(map(u - nx * half, v - ny * half), off)];
  });
  for (let i = 0; i < ids.length - 1; i++) b.quad(ids[i][0], ids[i + 1][0], ids[i + 1][1], ids[i][1]);
}

function rectPath(u0: number, u1: number, v0: number, v1: number, step: number, openBottom = false): UV[] {
  const pts: UV[] = [];
  const line = (a: UV, c: UV): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / step));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n]);
  };
  if (openBottom) {
    line([u0, v0], [u0, v1]);
    line([u0, v1], [u1, v1]);
    line([u1, v1], [u1, v0]);
    pts.push([u1, v0]);
  } else {
    line([u0, v0], [u1, v0]);
    line([u1, v0], [u1, v1]);
    line([u1, v1], [u0, v1]);
    line([u0, v1], [u0, v0]);
  }
  return pts;
}

/** Faces internas do vão (espessura da parede) para que o recorte não pareça uma folha de papel. */
function addReveal(b: MeshBuilder, map: Map2, path: UV[], closed: boolean): void {
  const a = path.map(([u, v]) => b.add(map(u, v), 0));
  const c = path.map(([u, v]) => b.add(map(u, v), -SHELL.wall));
  const n = path.length;
  const last = closed ? n : n - 1;
  for (let k = 0; k < last; k++) b.quad(a[k], a[(k + 1) % n], c[(k + 1) % n], c[k]);
}

function stations(keys: number[], step: (mid: number) => number): number[] {
  const k = [...new Set(keys.map((v) => Math.round(v * 1e5) / 1e5))].sort((a, b) => a - b);
  const out = [k[0]];
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    const n = Math.max(1, Math.ceil((b - a) / step((a + b) / 2) - 1e-9));
    for (let j = 1; j <= n; j++) out.push(a + ((b - a) * j) / n);
  }
  return out;
}

interface Rect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
const inRect = (r: Rect, u0: number, u1: number, v0: number, v1: number): boolean =>
  u0 >= r.u0 - 1e-4 && u1 <= r.u1 + 1e-4 && v0 >= r.v0 - 1e-4 && v1 <= r.v1 + 1e-4;

function addGrid(b: MeshBuilder, us: number[], vs: number[], map: Map2, cuts: Rect[], off = 0, invert = false): void {
  const ids: number[][] = us.map((u) => vs.map((v) => b.add(map(u, v), off, invert)));
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < vs.length - 1; j++) {
      if (cuts.some((c) => inRect(c, us[i], us[i + 1], vs[j], vs[j + 1]))) continue;
      b.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
    }
  }
}

// ── peças da carroceria ───────────────────────────────────────────────────────

export type PartName =
  | 'skin'
  | 'liner'
  | 'reveal'
  | 'rubber'
  | 'glass'
  | 'chrome'
  | 'lens'
  | 'drl'
  | 'amber'
  | 'tail'
  | 'sign'
  | 'white'
  | 'black';

export interface BodyParts {
  surface: BusSurface;
  geometries: Record<PartName, THREE.BufferGeometry>;
  /** Âncoras úteis para peças soltas (retrovisores). */
  mirrorAnchor: Sample;
}

/** Monta todas as geometrias da carroceria. Deve ser chamada uma vez por conjunto de dimensões. */
export function buildBodyParts(dims: BusDims): BodyParts {
  const S = new BusSurface(dims);
  const { hw, top, frontZ, rearZ } = S;
  const B: Record<PartName, MeshBuilder> = {
    skin: new MeshBuilder(),
    liner: new MeshBuilder(),
    reveal: new MeshBuilder(),
    rubber: new MeshBuilder(),
    glass: new MeshBuilder(),
    chrome: new MeshBuilder(),
    lens: new MeshBuilder(),
    drl: new MeshBuilder(),
    amber: new MeshBuilder(),
    tail: new MeshBuilder(),
    sign: new MeshBuilder(),
    white: new MeshBuilder(),
    black: new MeshBuilder(),
  };

  const rzF = SHELL.rzFront;
  const rzR = SHELL.rzRear;
  const bandX = hw - SHELL.rx;
  const axles = axleZs(dims);
  const ww = BUS.windowWidth;
  const sideStepZ = (m: number): number => (m < frontZ + rzF || m > rearZ - rzR ? 0.08 : 0.45);
  const stepY = (m: number): number => (m > top - SHELL.ry ? 0.06 : 0.35);

  // recortes em coordenadas (z, y) das laterais
  const windows: Rect[] = dims.rowZs.map((z) => ({ u0: z - ww / 2, u1: z + ww / 2, v0: BUS.windowY0, v1: BUS.windowY1 }));
  const door: Rect = { u0: dims.doorZ - BUS.doorWidth / 2, u1: dims.doorZ + BUS.doorWidth / 2, v0: SHELL.doorY0, v1: SHELL.doorY1 };
  const arches: Rect[] = axles.map((z) => ({ u0: z - SHELL.archHalf, u1: z + SHELL.archHalf, v0: SHELL.bottom, v1: SHELL.archTop }));

  const sideMap = (s: 1 | -1): Map2 => (z, y) => S.at(s * hw, y, z);
  const roofMap: Map2 = (x, z) => S.at(x, top, z);
  const frontMap: Map2 = (x, y) => S.at(x, y, frontZ);
  const rearMap: Map2 = (x, y) => S.at(x, y, rearZ);

  const fg = SHELL.frontGlass;
  const rg = SHELL.rearGlass;
  const frontCut: Rect = { u0: -fg.hx, u1: fg.hx, v0: fg.y0, v1: fg.y1 };
  const rearCut: Rect = { u0: -rg.hx, u1: rg.hx, v0: rg.y0, v1: rg.y1 };

  // grades
  const sideKeysZ = [frontZ, frontZ + rzF, rearZ - rzR, rearZ, ...windows.flatMap((w) => [w.u0, w.u1]), ...arches.flatMap((a) => [a.u0, a.u1])];
  const sideKeysY = [SHELL.bottom, SHELL.doorY0, SHELL.archTop, BUS.windowY0, BUS.windowY1, SHELL.doorY1, top - SHELL.ry, top];
  const faces: Array<{ us: number[]; vs: number[]; map: Map2; cuts: Rect[]; reveals: Array<{ r: Rect; open?: boolean }> }> = [];
  for (const s of [1, -1] as const) {
    const withDoor = s === 1;
    const zs = stations([...sideKeysZ, ...(withDoor ? [door.u0, door.u1] : [])], sideStepZ);
    const cuts = [...windows, ...arches, ...(withDoor ? [door] : [])];
    faces.push({
      us: zs,
      vs: stations(sideKeysY, stepY),
      map: sideMap(s),
      cuts,
      reveals: [...windows.map((r) => ({ r })), ...arches.map((r) => ({ r, open: true })), ...(withDoor ? [{ r: door }] : [])],
    });
  }
  const xKeys = [-hw, -bandX, bandX, hw];
  const stepX = (m: number): number => (Math.abs(m) > bandX ? 0.1 : 0.4);
  faces.push({
    us: stations(xKeys, stepX),
    vs: stations([frontZ, frontZ + rzF, rearZ - rzR, rearZ], sideStepZ),
    map: roofMap,
    cuts: [],
    reveals: [],
  });
  faces.push({
    us: stations([...xKeys, -fg.hx, fg.hx], stepX),
    vs: stations([SHELL.bottom, fg.y0, fg.y1, top - SHELL.ry, top], (m) => (m > top - SHELL.ry ? 0.07 : 0.25)),
    map: frontMap,
    cuts: [frontCut],
    reveals: [{ r: frontCut }],
  });
  faces.push({
    us: stations([...xKeys, -rg.hx, rg.hx], stepX),
    vs: stations([SHELL.bottom, rg.y0, rg.y1, top - SHELL.ry, top], (m) => (m > top - SHELL.ry ? 0.07 : 0.25)),
    map: rearMap,
    cuts: [rearCut],
    reveals: [{ r: rearCut }],
  });

  for (const f of faces) {
    addGrid(B.skin, f.us, f.vs, f.map, f.cuts);
    addGrid(B.liner, f.us, f.vs, f.map, f.cuts, -SHELL.wall, true);
    for (const rv of f.reveals) addReveal(B.reveal, f.map, rectPath(rv.r.u0, rv.r.u1, rv.r.v0, rv.r.v1, 0.2, rv.open), !rv.open);
  }

  // ── janelas laterais ────────────────────────────────────────────────────────
  for (const s of [1, -1] as const) {
    const map = sideMap(s);
    for (const w of windows) {
      const g = rr(w.u0, w.u1, w.v0, w.v1, SHELL.windowRadius);
      addFrame(B.rubber, map, g, 0.035, 0.004);
      addFrame(B.rubber, map, g, 0.035, -SHELL.wall + 0.004, true);
      addPlate(B.glass, map, { ...g, hu: g.hu + 0.012, hv: g.hv + 0.012, r: g.r + 0.01 }, -0.035);
    }
    // caixas de roda: aro de borracha e acabamento
    for (const z of axles) {
      const c: UV = [z, SHELL.wheelY];
      const inner: UV[] = [];
      const outer: UV[] = [];
      const N = 36;
      for (let k = 0; k <= N; k++) {
        const a = Math.PI * 0.04 - (k / N) * (Math.PI * 1.08);
        const du = Math.cos(a);
        const dv = Math.sin(a);
        inner.push([c[0] + SHELL.archRadius * du, c[1] + SHELL.archRadius * dv]);
        const tu = (SHELL.archHalf + 0.05) / Math.max(1e-9, Math.abs(du));
        const tv = (SHELL.archTop + 0.04 - c[1]) / Math.max(1e-9, Math.abs(dv));
        const t = Math.min(tu, tv);
        outer.push([c[0] + du * t, c[1] + dv * t]);
      }
      const clampV = (p: UV): UV => [p[0], Math.max(SHELL.bottom + 0.004, p[1])];
      addRing(B.rubber, map, inner.map(clampV), outer.map(clampV), 0.004);
      const lip = inner.map(([u, v]): UV => [c[0] + (u - c[0]) * 1.012, c[1] + (v - c[1]) * 1.012]);
      addRing(B.chrome, map, inner.map(clampV), lip.map(clampV), 0.007);
    }
    // portas dos bagageiros
    const bayU0 = axles[0] + 0.82;
    const bayU1 = axles[1] - 0.82;
    const bays = 3;
    const gap = 0.07;
    const bw = (bayU1 - bayU0 - gap * (bays - 1)) / bays;
    for (let i = 0; i < bays; i++) {
      const u0 = bayU0 + i * (bw + gap);
      const g = rr(u0, u0 + bw, 0.58, 1.4, 0.05);
      addFrame(B.black, map, g, 0.012, 0.003);
      addPlate(B.chrome, map, rr(u0 + bw / 2 - 0.1, u0 + bw / 2 + 0.1, 1.2, 1.235, 0.017), 0.008, false, 1);
    }
  }

  // ── porta de embarque (lado +X) ──────────────────────────────────────────────
  {
    const map = sideMap(1);
    const dz = dims.doorZ;
    const hwid = BUS.doorWidth / 2;
    addFrame(B.rubber, map, rr(dz - hwid, dz + hwid, SHELL.doorY0, SHELL.doorY1, 0.1), 0.04, 0.004);
    // folhas: painel de pintura embaixo, vidro em cima e uma bandeira contínua no alto
    for (const side of [-1, 1] as const) {
      const u0 = side < 0 ? dz - hwid + 0.02 : dz + 0.012;
      const u1 = side < 0 ? dz - 0.012 : dz + hwid - 0.02;
      addPlate(B.skin, map, rr(u0, u1, SHELL.doorY0 + 0.02, 1.02, 0.04), -0.03, false, 2);
      addPlate(B.glass, map, rr(u0, u1, 1.06, 1.76, 0.05), -0.03, false, 2);
      addPlate(B.chrome, map, rr(side < 0 ? u1 - 0.05 : u0 + 0.01, side < 0 ? u1 - 0.01 : u0 + 0.05, 0.95, 1.5, 0.015), -0.02, false, 1);
    }
    addPlate(B.glass, map, rr(dz - hwid + 0.02, dz + hwid - 0.02, 1.8, SHELL.doorY1 - 0.04, 0.06), -0.03, false, 2);
    addPlate(B.rubber, map, rr(dz - hwid + 0.02, dz + hwid - 0.02, 1.76, 1.8, 0.01), -0.028, false, 1);
    addFrame(B.rubber, map, rr(dz - hwid, dz + hwid, SHELL.doorY0, SHELL.doorY1, 0.1), 0.03, -SHELL.wall + 0.004, true);
  }

  // ── frente ───────────────────────────────────────────────────────────────────
  {
    const map = frontMap;
    const g = rr(-fg.hx, fg.hx, fg.y0, fg.y1, 0.16);
    addFrame(B.rubber, map, g, 0.04, 0.004);
    addFrame(B.rubber, map, g, 0.04, -SHELL.wall + 0.004, true);
    addPlate(B.glass, map, { ...g, hu: g.hu + 0.012, hv: g.hv + 0.012, r: g.r + 0.01 }, -0.035, false, 4);
    // limpadores
    for (const s of [-1, 1]) {
      addRibbon(B.black, map, [[s * 0.05, fg.y0 + 0.06], [s * 0.4, fg.y0 + 0.4], [s * 0.78, fg.y0 + 0.7]].map(([u, v]) => [u, v] as UV), 0.012, -0.03);
    }
    // letreiro de destino (sobre o para-brisa, na curva do teto)
    addPlate(B.rubber, map, rr(-0.74, 0.74, 2.855, 3.045, 0.045), 0.003, false, 2);
    addPlate(B.sign, map, rr(-0.71, 0.71, 2.87, 3.03, 0.035), 0.007, false, 2);
    // luzes de gabarito no alto
    for (let i = -2; i <= 2; i++) addPlate(B.amber, map, rr(i * 0.3 - 0.05, i * 0.3 + 0.05, 3.1, 3.135, 0.015), 0.004, false, 1);

    for (const s of [-1, 1]) {
      const cx = s * 0.8;
      const hu = 0.285;
      const m: Map2 = (u, v) => map(s * u, v);
      const x = Math.abs(cx);
      // conjunto óptico: moldura, lente, projetor e luz diurna em LED
      addPlate(B.rubber, m, rr(x - hu - 0.035, x + hu + 0.035, 0.84, 1.145, 0.1), 0.003, false, 2);
      addPlate(B.lens, m, rr(x - hu, x + hu, 0.875, 1.11, 0.075), 0.008, false, 3);
      addPlate(B.black, m, rr(x - 0.2, x - 0.0, 0.9, 1.085, 0.09), 0.011, false, 2);
      addPlate(B.chrome, m, rr(x - 0.165, x - 0.035, 0.925, 1.06, 0.065), 0.013, false, 2);
      addPlate(B.drl, m, rr(x - 0.15, x - 0.05, 0.945, 1.04, 0.045), 0.016, false, 2);
      addPlate(B.drl, m, rr(x + 0.03, x + hu - 0.02, 1.045, 1.075, 0.014), 0.012, false, 1);
      addPlate(B.amber, m, rr(x + 0.03, x + hu - 0.02, 0.9, 0.935, 0.015), 0.012, false, 1);
      // faróis de neblina no para-choque
      addPlate(B.rubber, m, rr(x - 0.12, x + 0.12, 0.5, 0.64, 0.05), 0.003, false, 2);
      addPlate(B.drl, m, rr(x - 0.085, x + 0.085, 0.53, 0.61, 0.035), 0.007, false, 2);
    }
    // grade inferior e emblema
    addPlate(B.black, map, rr(-0.5, 0.5, 0.62, 0.88, 0.07), 0.004, false, 2);
    for (let i = 0; i < 4; i++) addPlate(B.chrome, map, rr(-0.44, 0.44, 0.65 + i * 0.058, 0.665 + i * 0.058, 0.007), 0.007, false, 1);
    addPlate(B.chrome, map, rr(-0.085, 0.085, 1.2, 1.37, 0.085), 0.006, false, 2);
    addPlate(B.amber, map, rr(-0.06, 0.06, 1.225, 1.345, 0.06), 0.009, false, 2);
    addPlate(B.black, map, rr(-0.28, 0.28, 0.45, 0.5, 0.02), 0.004, false, 1);
  }

  // ── traseira ─────────────────────────────────────────────────────────────────
  {
    const map = rearMap;
    const g = rr(-rg.hx, rg.hx, rg.y0, rg.y1, 0.16);
    addFrame(B.rubber, map, g, 0.04, 0.004);
    addFrame(B.rubber, map, g, 0.04, -SHELL.wall + 0.004, true);
    addPlate(B.glass, map, { ...g, hu: g.hu + 0.012, hv: g.hv + 0.012, r: g.r + 0.01 }, -0.035, false, 4);
    addPlate(B.tail, map, rr(-0.5, 0.5, 2.8, 2.835, 0.015), 0.004, false, 1);
    for (const s of [-1, 1]) {
      const m: Map2 = (u, v) => map(s * u, v);
      addPlate(B.rubber, m, rr(0.56, 1.2, 0.88, 1.2, 0.09), 0.003, false, 2);
      addPlate(B.tail, m, rr(0.6, 1.16, 0.915, 1.165, 0.07), 0.008, false, 3);
      addPlate(B.black, m, rr(0.64, 0.86, 0.95, 1.13, 0.05), 0.011, false, 2);
      addPlate(B.white, m, rr(0.9, 1.02, 0.55, 0.62, 0.025), 0.005, false, 1);
      addPlate(B.amber, m, rr(0.9, 1.1, 0.64, 0.7, 0.025), 0.005, false, 1);
    }
    addPlate(B.black, map, rr(-0.45, 0.45, 0.9, 1.2, 0.05), 0.004, false, 2);
    for (let i = 0; i < 5; i++) addPlate(B.rubber, map, rr(-0.4, 0.4, 0.93 + i * 0.055, 0.955 + i * 0.055, 0.01), 0.007, false, 1);
    addPlate(B.white, map, rr(-0.2, 0.2, 0.62, 0.745, 0.02), 0.004, false, 1);
    addPlate(B.chrome, map, rr(-0.075, 0.075, 1.3, 1.45, 0.075), 0.006, false, 2);
  }

  // ── teto ─────────────────────────────────────────────────────────────────────
  {
    addPlate(B.white, roofMap, rr(-0.42, 0.42, -3.2, -2.5, 0.12), 0.004, false, 2); // escotilha
    addFrame(B.black, roofMap, rr(-0.42, 0.42, -3.2, -2.5, 0.12), 0.02, 0.004);
  }

  const geometries = Object.fromEntries((Object.keys(B) as PartName[]).map((k) => [k, B[k].build()])) as Record<PartName, THREE.BufferGeometry>;
  return { surface: S, geometries, mirrorAnchor: S.at(hw, 2.2, frontZ + 0.55) };
}
