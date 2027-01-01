import * as THREE from 'three';
import { BUS, type BusDims } from './busDims';

/**
 * Geometria refinada da carroceria do ônibus rodoviário (1 unidade = 1 m; frente em -Z, porta no lado +X).
 *
 * Casca escultural contínua com cantos elípticos diferenciados (frente aerodinâmica, para-brisa inclinado,
 * abaulamento do nariz, cintura pronunciada, teto abaulado e traseira com leve afunilamento), combinada com
 * vidros panorâmicos rentes à lataria (vidro colado) com vidros de cabine à frente, frisos metálicos, caixas de roda alargadas,
 * conjunto óptico frontal/traseiro em múltiplos elementos, portas de bagageiro com rebaixos e aerofólio traseiro.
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
  rzRear: 0.48,
  wall: 0.075,
  windowRadius: 0.1,
  doorY0: 0.6,
  doorY1: 2.9,
  archHalf: 0.68,
  archTop: 1.15,
  archRadius: 0.62,
  wheelY: 0.5,
  wheelRadius: 0.5,
  frontGlass: { hx: 1.04, y0: 1.5, y1: 2.74 },
  rearGlass: { hx: 0.96, y0: 1.56, y1: 2.72 },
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

  /** Caixa arredondada com raios elípticos diferenciados para frente, traseira e teto. */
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

  /** Deformações esculturais contínuas: frente aerodinâmica, linha de cintura, teto abaulado e traseira afilada. */
  private deform(x: number, y: number, z: number): V3 {
    const { hw, frontZ, rearZ } = this;
    const tf = z - frontZ;
    const tr = rearZ - z;
    const u = x / hw;
    const g = smooth(1.12, 3.12, y);
    const roof = smooth(2.45, 3.2, y);

    // Vinco sutil na linha de cintura (y ~ 1.44m) ao longo das laterais
    const beltCrease = 0.012 * Math.exp(-(((y - 1.44) / 0.06) ** 2)) * smooth(0.4, 1.4, tf) * smooth(0.4, 1.4, tr);

    const nz =
      z +
      0.31 * g * (1 - smooth(0, 0.58, tf)) - // inclinação aerodinâmica do para-brisa (encerra antes da porta)
      0.24 * (1 - u * u) * (1 - smooth(0, 0.85, tf)) - // curvatura em planta da frente
      0.09 * Math.exp(-(((y - 0.6) / 0.16) ** 2)) * (1 - smooth(0.75, 1.25, Math.abs(u) * hw)) * (1 - smooth(0, 0.6, tf)) - // lábio do para-choque dianteiro
      0.18 * g * (1 - smooth(0, 0.75, tr)) + // inclinação sutil da traseira
      0.11 * (1 - u * u) * (1 - smooth(0, 0.85, tr)) + // abaulamento da traseira
      0.055 * Math.exp(-(((y - 0.6) / 0.15) ** 2)) * (1 - smooth(0.75, 1.25, Math.abs(u) * hw)) * (1 - smooth(0, 0.55, tr)); // para-choque traseiro

    const ny = y - 0.07 * u * u * roof - 0.12 * (1 - smooth(0, 2.6, tf)) * roof - 0.06 * (1 - smooth(0, 1.9, tr)) * roof;

    const nx =
      x *
        (1 - 0.036 * smooth(1.48, 3.12, y)) *
        (1 - 0.055 * (1 - smooth(0, 1.75, tf)) ** 2) *
        (1 - 0.035 * (1 - smooth(0, 1.3, tr)) ** 2) +
      Math.sign(x) * beltCrease;

    return [nx, ny, nz];
  }

  /** Posição e normal na casca para um ponto (x, y, z) da caixa original. */
  at(x: number, y: number, z: number): Sample {
    const r = this.rounded(x, y, z);
    const p = this.deform(r.p[0], r.p[1], r.p[2]);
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

function rrPoints(g: RR, edgeStep = 0.28, arcSeg = 6): UV[] {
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

/** Faixa aberta entre dois contornos com o mesmo número de pontos. */
function addStrip(b: MeshBuilder, map: Map2, inner: UV[], outer: UV[], off: number, invert = false): void {
  const ia = inner.map(([u, v]) => b.add(map(u, v), off, invert));
  const oa = outer.map(([u, v]) => b.add(map(u, v), off, invert));
  for (let k = 0; k < ia.length - 1; k++) b.quad(ia[k], ia[k + 1], oa[k + 1], oa[k]);
}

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

function rectPath(u0: number, u1: number, v0: number, v1: number, step: number): UV[] {
  const pts: UV[] = [];
  const line = (a: UV, c: UV): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / step));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n]);
  };
  line([u0, v0], [u1, v0]);
  line([u1, v0], [u1, v1]);
  line([u1, v1], [u0, v1]);
  line([u0, v1], [u0, v0]);
  return pts;
}

function addReveal(b: MeshBuilder, map: Map2, path: UV[], closed: boolean): void {
  const a = path.map(([u, v]) => b.add(map(u, v), 0));
  const c = path.map(([u, v]) => b.add(map(u, v), -SHELL.wall));
  const n = path.length;
  const last = closed ? n : n - 1;
  for (let k = 0; k < last; k++) b.quad(a[k], a[(k + 1) % n], c[(k + 1) % n], c[k]);
}

/** Fecha os cantos do recorte retangular da caixa de roda e aplica moldura arredondada por cima do pneu. */
function addWheelArch(B: Record<PartName, MeshBuilder>, map: Map2, z: number): void {
  const c: UV = [z, SHELL.wheelY];
  const start = Math.atan2(SHELL.bottom - c[1], SHELL.archHalf); // o arco termina nos cantos inferiores do recorte
  const corner = Math.atan2(SHELL.archTop - c[1], SHELL.archHalf);
  const N = 36;
  const angles = [...Array.from({ length: N + 1 }, (_, k) => start + (k / N) * (Math.PI - 2 * start)), corner, Math.PI - corner].sort((a, b) => a - b);
  const circle = (r: number): UV[] => angles.map((a) => [c[0] + r * Math.cos(a), Math.max(SHELL.bottom, c[1] + r * Math.sin(a))]);
  const cutEdge = angles.map((a): UV => {
    const du = Math.cos(a);
    const dv = Math.sin(a);
    const tu = SHELL.archHalf / Math.max(1e-9, Math.abs(du));
    const tv = (dv >= 0 ? SHELL.archTop - c[1] : c[1] - SHELL.bottom) / Math.max(1e-9, Math.abs(dv));
    const t = Math.min(tu, tv);
    return [c[0] + du * t, c[1] + dv * t];
  });
  const inner = circle(SHELL.archRadius);
  addStrip(B.skin, map, inner, cutEdge, 0);
  addStrip(B.liner, map, inner, cutEdge, -SHELL.wall, true);
  addReveal(B.reveal, map, inner, false);
  addStrip(B.rubber, map, inner, circle(SHELL.archRadius + 0.078), 0.014);
  addStrip(B.chrome, map, inner, circle(SHELL.archRadius + 0.013), 0.018);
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
  | 'black'
  /** Acabamento interno das janelas (alumínio acetinado). */
  | 'trim'
  /** Placas de identificação da frota (textura própria, sem imitar placa oficial). */
  | 'plate'
  /** Revestimento em tecido da parte baixa da cabine. */
  | 'fabric';

export interface BodyParts {
  surface: BusSurface;
  geometries: Record<PartName, THREE.BufferGeometry>;
}

/** Monta todas as geometrias da carroceria em um único passe determinístico. */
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
    trim: new MeshBuilder(),
    plate: new MeshBuilder(),
    fabric: new MeshBuilder(),
  };

  const rzF = SHELL.rzFront;
  const rzR = SHELL.rzRear;
  const bandX = hw - SHELL.rx;
  const axles = axleZs(dims);
  const ww = BUS.windowWidth;
  const sideStepZ = (m: number): number => (m < frontZ + rzF || m > rearZ - rzR ? 0.08 : 0.45);
  const stepY = (m: number): number => (m > top - SHELL.ry ? 0.06 : 0.35);

  const windows: Rect[] = dims.rowZs.map((z) => ({ u0: z - ww / 2, u1: z + ww / 2, v0: BUS.windowY0, v1: BUS.windowY1 }));
  const door: Rect = { u0: dims.doorZ - BUS.doorWidth / 2, u1: dims.doorZ + BUS.doorWidth / 2, v0: SHELL.doorY0, v1: SHELL.doorY1 };
  // Vidros da cabine: fecham o trecho cego entre a frente e a 1ª fileira (dois do lado do motorista, um após a porta).
  const rowStart = windows[0].u0;
  const cabWindow = (u0: number, u1: number): Rect => ({ u0, u1, v0: BUS.windowY0, v1: BUS.windowY1 });
  const sideWindows: Record<1 | -1, Rect[]> = {
    1: [cabWindow(door.u1 + 0.18, rowStart - 0.16), ...windows],
    [-1]: [cabWindow(frontZ + 0.95, frontZ + 1.7), cabWindow(frontZ + 1.8, rowStart - 0.16), ...windows],
  };
  const arches: Rect[] = axles.map((z) => ({ u0: z - SHELL.archHalf, u1: z + SHELL.archHalf, v0: SHELL.bottom, v1: SHELL.archTop }));

  const sideMap = (s: 1 | -1): Map2 => (z, y) => S.at(s * hw, y, z);
  const roofMap: Map2 = (x, z) => S.at(x, top, z);
  const frontMap: Map2 = (x, y) => S.at(x, y, frontZ);
  const rearMap: Map2 = (x, y) => S.at(x, y, rearZ);

  const fg = SHELL.frontGlass;
  const rg = SHELL.rearGlass;
  const frontCut: Rect = { u0: -fg.hx, u1: fg.hx, v0: fg.y0, v1: fg.y1 };
  const rearCut: Rect = { u0: -rg.hx, u1: rg.hx, v0: rg.y0, v1: rg.y1 };

  const sideKeysZ = [frontZ, frontZ + rzF, rearZ - rzR, rearZ, ...arches.flatMap((a) => [a.u0, a.u1])];
  const sideKeysY = [SHELL.bottom, SHELL.doorY0, SHELL.archTop, 1.44, BUS.windowY0, BUS.windowY1, SHELL.doorY1, top - SHELL.ry, top];
  const faces: Array<{ us: number[]; vs: number[]; map: Map2; cuts: Rect[]; reveals: Rect[] }> = [];
  for (const s of [1, -1] as const) {
    const withDoor = s === 1;
    const zs = stations([...sideKeysZ, ...sideWindows[s].flatMap((w) => [w.u0, w.u1]), ...(withDoor ? [door.u0, door.u1] : [])], sideStepZ);
    const cuts = [...sideWindows[s], ...arches, ...(withDoor ? [door] : [])];
    faces.push({
      us: zs,
      vs: stations(sideKeysY, stepY),
      map: sideMap(s),
      cuts,
      reveals: [...sideWindows[s], ...(withDoor ? [door] : [])],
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
    reveals: [frontCut],
  });
  faces.push({
    us: stations([...xKeys, -rg.hx, rg.hx], stepX),
    vs: stations([SHELL.bottom, rg.y0, rg.y1, top - SHELL.ry, top], (m) => (m > top - SHELL.ry ? 0.07 : 0.25)),
    map: rearMap,
    cuts: [rearCut],
    reveals: [rearCut],
  });

  for (const f of faces) {
    addGrid(B.skin, f.us, f.vs, f.map, f.cuts);
    addGrid(B.liner, f.us, f.vs, f.map, f.cuts, -SHELL.wall, true);
    for (const r of f.reveals) addReveal(B.reveal, f.map, rectPath(r.u0, r.u1, r.v0, r.v1, 0.2), true);
  }

  // ── laterais: vidros colados panorâmicos, frisos metálicos, caixas de roda e bagageiros ──────────────────────
  const winZ1 = windows[windows.length - 1].u1 + 0.18;

  for (const s of [1, -1] as const) {
    const map = sideMap(s);
    const glazing = sideWindows[s];
    const winZ0 = glazing[0].u0 - 0.1;

    // Friso metálico inferior e superior contínuo enquadrando a faixa de vidro colado
    addPlate(B.chrome, map, rr(winZ0, winZ1, BUS.windowY0 - 0.055, BUS.windowY0 - 0.03, 0.008), 0.005, false, 1);
    addPlate(B.chrome, map, rr(winZ0, winZ1, BUS.windowY1 + 0.03, BUS.windowY1 + 0.052, 0.008), 0.005, false, 1);

    // Calha do teto: filete metálico que separa a lateral da cobertura, com sombra logo abaixo
    const rail = rectPath(frontZ + 0.75, rearZ - 0.6, 2.86, 2.86, 0.2).filter((_, i, all) => i < all.length / 2);
    addRibbon(B.chrome, map, rail, 0.011, 0.007);
    addRibbon(B.black, map, rail.map(([u, v]): UV => [u, v - 0.026]), 0.009, 0.004);

    // Banda preta contínua atrás dos pilares + vidro rente à lataria com frita cerâmica
    for (const w of glazing) {
      const g = rr(w.u0, w.u1, w.v0, w.v1, SHELL.windowRadius);
      // Frita cerâmica preta rente e moldura externa rente (efeito vidro colado)
      addFrame(B.black, map, g, 0.055, 0.003);
      addFrame(B.rubber, map, g, 0.032, -SHELL.wall + 0.004, true);
      // Por dentro: moldura acetinada saliente no forro e guarnição de borracha junto ao vidro
      addFrame(B.trim, map, g, 0.058, -SHELL.wall - 0.006, true);
      addFrame(B.rubber, map, g, 0.014, -SHELL.wall - 0.009, true);
      // Vidro levemente recuado (-0.012 m) com borda escurecida
      addPlate(B.glass, map, { ...g, hu: g.hu + 0.014, hv: g.hv + 0.014, r: g.r + 0.01 }, -0.014);
    }

    // Pilares externos em vidro preto brilhante entre janelas (sensação de peça única contínua)
    for (let i = 0; i < glazing.length - 1; i++) {
      const p0 = glazing[i].u1 + 0.005;
      const p1 = glazing[i + 1].u0 - 0.005;
      if (p1 > p0 + 0.01) {
        addPlate(B.black, map, rr(p0, p1, BUS.windowY0 - 0.028, BUS.windowY1 + 0.028, 0.005), 0.0035, false, 1);
      }
    }

    // Caixas de roda: o recorte da malha é retangular; os cantos são fechados com a própria pintura (e forro),
    // deixando um arco limpo com moldura de borracha e filete cromado.
    for (const z of axles) addWheelArch(B, map, z);

    // Portas dos bagageiros com junta em baixo-relevo, maçanetas embutidas e luzes de posição laterais
    const bayU0 = axles[0] + 0.82;
    const bayU1 = axles[1] - 0.82;
    const bays = 3;
    const gap = 0.065;
    const bw = (bayU1 - bayU0 - gap * (bays - 1)) / bays;
    for (let i = 0; i < bays; i++) {
      const u0 = bayU0 + i * (bw + gap);
      const g = rr(u0, u0 + bw, 0.54, 1.38, 0.045);
      addFrame(B.black, map, g, 0.01, 0.003);
      addPlate(B.chrome, map, rr(u0 + bw / 2 - 0.11, u0 + bw / 2 + 0.11, 1.22, 1.255, 0.015), 0.008, false, 1);
      addPlate(B.black, map, rr(u0 + bw / 2 - 0.07, u0 + bw / 2 + 0.07, 1.23, 1.245, 0.006), 0.01, false, 1);
    }

    // Marcadores âmbar laterais na saia inferior
    for (let z = frontZ + 1.1; z <= rearZ - 1.0; z += 2.6) {
      addPlate(B.black, map, rr(z - 0.055, z + 0.055, 0.455, 0.49, 0.01), 0.003, false, 1);
      addPlate(B.amber, map, rr(z - 0.042, z + 0.042, 0.462, 0.483, 0.007), 0.006, false, 1);
    }
  }

  // ── revestimento interno: tecido até o peitoril, corrimão de alumínio e painel traseiro ──────────────────────
  {
    const z0 = windows[0].u0 - 0.5;
    const z1 = windows[windows.length - 1].u1 + 0.3;
    for (const s of [1, -1] as const) {
      const map = sideMap(s);
      addGrid(B.fabric, stations([z0, z1], () => 0.6), [0.9, 1.22, 1.38, 1.5], map, [], -SHELL.wall - 0.01, true);
      addGrid(B.trim, stations([z0, z1], () => 0.6), [1.5, 1.535], map, [], -SHELL.wall - 0.018, true);
    }
    addGrid(B.fabric, stations([-1, 1], () => 0.1), stations([0.5, 1.46], () => 0.1), rearMap, [], -SHELL.wall - 0.022, true);
    addFrame(B.trim, rearMap, rr(-rg.hx, rg.hx, rg.y0, rg.y1, 0.14), 0.06, -SHELL.wall - 0.006, true);
  }

  // ── porta de embarque (lado +X): batente limpo, escada iluminada e vão livre para a câmera ──────────────────
  {
    const map = sideMap(1);
    const dz = dims.doorZ;
    const hwid = BUS.doorWidth / 2;
    addFrame(B.black, map, rr(dz - hwid, dz + hwid, SHELL.doorY0, SHELL.doorY1, 0.09), 0.045, 0.004);
    addFrame(B.rubber, map, rr(dz - hwid, dz + hwid, SHELL.doorY0, SHELL.doorY1, 0.09), 0.03, -SHELL.wall + 0.004, true);
    // Friso vertical cromado na borda da coluna da porta e botão de acionamento externo
    addPlate(B.chrome, map, rr(dz + hwid + 0.04, dz + hwid + 0.075, 1.18, 1.32, 0.012), 0.005, false, 1);
    addPlate(B.amber, map, rr(dz + hwid + 0.05, dz + hwid + 0.065, 1.24, 1.26, 0.005), 0.008, false, 1);
  }

  // ── frente automotiva contemporânea ───────────────────────────────────────────────────────────────────────────
  {
    const map = frontMap;
    const g = rr(-fg.hx, fg.hx, fg.y0, fg.y1, 0.14);
    // Frita cerâmica preta larga no para-brisa panorâmico + vedação interna
    addFrame(B.black, map, g, 0.065, 0.004);
    addFrame(B.rubber, map, g, 0.035, -SHELL.wall + 0.004, true);
    addPlate(B.glass, map, { ...g, hu: g.hu + 0.015, hv: g.hv + 0.015, r: g.r + 0.01 }, -0.016, false, 4);

    // Letreiro de destino LED integrado sob a testeira preta do teto
    addPlate(B.black, map, rr(-0.84, 0.84, 2.81, 3.04, 0.055), 0.004, false, 2);
    addPlate(B.sign, map, rr(-0.76, 0.76, 2.845, 3.005, 0.03), 0.008, false, 2);
    addPlate(B.lens, map, rr(-0.8, 0.8, 2.83, 3.02, 0.04), 0.012, false, 2);

    // 5 luzes de gabarito em LED no alto da testa
    for (let i = -2; i <= 2; i++) {
      addPlate(B.black, map, rr(i * 0.32 - 0.055, i * 0.32 + 0.055, 3.095, 3.135, 0.012), 0.003, false, 1);
      addPlate(B.amber, map, rr(i * 0.32 - 0.042, i * 0.32 + 0.042, 3.102, 3.128, 0.008), 0.006, false, 1);
    }

    // Barra cromada horizontal no nariz, sob o logotipo
    addPlate(B.chrome, map, rr(-0.5, 0.5, 1.2, 1.224, 0.01), 0.006, false, 2);
    addPlate(B.amber, map, rr(-0.09, 0.09, 1.206, 1.218, 0.005), 0.009, false, 1);

    // Conjunto óptico horizontal: máscara fumê, três módulos de LED, lâmina DRL e seta âmbar
    for (const s of [-1, 1]) {
      const m: Map2 = (u, v) => map(s * u, v);
      addPlate(B.black, m, rr(0.5, 1.15, 0.9, 1.12, 0.07), 0.004, false, 2);
      addPlate(B.lens, m, rr(0.52, 1.13, 0.915, 1.105, 0.055), 0.008, false, 3);
      for (const px of [0.62, 0.74, 0.86]) {
        addPlate(B.chrome, m, rr(px - 0.05, px + 0.05, 0.95, 1.035, 0.016), 0.011, false, 1);
        addPlate(B.drl, m, rr(px - 0.036, px + 0.036, 0.966, 1.019, 0.01), 0.014, false, 1);
      }
      addPlate(B.amber, m, rr(0.96, 1.085, 0.958, 1.026, 0.02), 0.012, false, 1);
      addPlate(B.drl, m, rr(0.54, 1.11, 1.064, 1.084, 0.008), 0.014, false, 1);

      // Faróis de neblina no para-choque
      addPlate(B.black, m, rr(0.68, 1.0, 0.53, 0.63, 0.04), 0.004, false, 2);
      addPlate(B.chrome, m, rr(0.76, 0.93, 0.552, 0.61, 0.025), 0.007, false, 1);
      addPlate(B.drl, m, rr(0.775, 0.915, 0.566, 0.596, 0.014), 0.01, false, 1);
    }

    // Grade frontal inferior com 4 lâminas acetinadas
    addPlate(B.black, map, rr(-0.46, 0.46, 0.6, 0.86, 0.06), 0.004, false, 2);
    for (let i = 0; i < 4; i++) {
      addPlate(B.chrome, map, rr(-0.41, 0.41, 0.64 + i * 0.056, 0.652 + i * 0.056, 0.005), 0.008, false, 1);
    }
    // Placa de identificação da frota (u espelhado: visto de frente, +X fica à esquerda)
    addPlate(B.plate, (u, v) => map(-u, v), rr(-0.2, 0.2, 0.488, 0.585, 0.012), 0.012, false, 2);

    // Splitter inferior escovado
    addPlate(B.chrome, map, rr(-0.62, 0.62, 0.435, 0.475, 0.016), 0.007, false, 2);
  }

  // ── traseira escultural ──────────────────────────────────────────────────────────────────────────────────────
  {
    const map = rearMap;
    const g = rr(-rg.hx, rg.hx, rg.y0, rg.y1, 0.14);
    addFrame(B.black, map, g, 0.065, 0.004);
    addFrame(B.rubber, map, g, 0.035, -SHELL.wall + 0.004, true);
    addPlate(B.glass, map, { ...g, hu: g.hu + 0.015, hv: g.hv + 0.015, r: g.r + 0.01 }, -0.016, false, 4);

    // Terceiro freio (brake light) integrado no aerofólio superior
    addPlate(B.black, map, rr(-0.52, 0.52, 2.79, 2.845, 0.018), 0.004, false, 1);
    addPlate(B.tail, map, rr(-0.46, 0.46, 2.802, 2.833, 0.012), 0.007, false, 1);

    // Lanternas traseiras em L (assinatura LED vermelha + seta âmbar + luz de ré)
    for (const s of [-1, 1]) {
      const m: Map2 = (u, v) => map(s * u, v);
      addPlate(B.black, m, rr(0.54, 1.18, 0.86, 1.24, 0.075), 0.004, false, 2);
      addPlate(B.lens, m, rr(0.565, 1.155, 0.885, 1.215, 0.06), 0.008, false, 3);
      // Lâmina LED vermelha em formato L/C
      addPlate(B.tail, m, rr(0.59, 1.12, 1.12, 1.18, 0.025), 0.012, false, 2);
      addPlate(B.tail, m, rr(1.04, 1.12, 0.92, 1.18, 0.025), 0.012, false, 2);
      // Seta âmbar + luz de ré cristalina integradas
      addPlate(B.amber, m, rr(0.6, 0.96, 0.96, 1.02, 0.02), 0.012, false, 1);
      addPlate(B.white, m, rr(0.6, 0.96, 0.905, 0.945, 0.015), 0.012, false, 1);
      // Refletores inferiores no para-choque
      addPlate(B.tail, m, rr(0.84, 1.08, 0.56, 0.61, 0.018), 0.005, false, 1);
    }

    // Aletas de ventilação do motor + placa iluminada + emblema traseiro
    addPlate(B.black, map, rr(-0.46, 0.46, 0.88, 1.22, 0.055), 0.004, false, 2);
    for (let i = 0; i < 5; i++) {
      addPlate(B.chrome, map, rr(-0.41, 0.41, 0.915 + i * 0.056, 0.933 + i * 0.056, 0.007), 0.008, false, 1);
    }
    addPlate(B.black, map, rr(-0.23, 0.23, 0.58, 0.75, 0.025), 0.004, false, 1);
    addPlate(B.plate, map, rr(-0.2, 0.2, 0.617, 0.714, 0.012), 0.009, false, 2);
    addPlate(B.chrome, map, rr(-0.085, 0.085, 1.31, 1.46, 0.075), 0.006, false, 2);
    addPlate(B.amber, map, rr(-0.045, 0.045, 1.345, 1.425, 0.04), 0.009, false, 2);
  }

  // ── teto: escotilha de emergência com moldura vedada ──────────────────────────────────────────────────────────
  {
    addPlate(B.white, roofMap, rr(-0.44, 0.44, -3.25, -2.5, 0.12), 0.005, false, 2);
    addFrame(B.black, roofMap, rr(-0.44, 0.44, -3.25, -2.5, 0.12), 0.028, 0.005);
  }

  const geometries = Object.fromEntries((Object.keys(B) as PartName[]).map((k) => [k, B[k].build()])) as Record<PartName, THREE.BufferGeometry>;
  return { surface: S, geometries };
}
