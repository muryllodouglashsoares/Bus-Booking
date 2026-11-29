import * as THREE from 'three';

/**
 * Dados e geometria da cidade (puro, determinístico). Eixo da rua = Z; o ônibus roda em x = 0 sobre a faixa
 * da direita do sentido -Z. Tudo é mesclado em poucas malhas (prédios por estilo de fachada, detalhes, vitrines),
 * então a cidade inteira custa poucas chamadas de desenho.
 */

export const STREET = {
  roadLeft: -9,
  roadRight: 5.5,
  sidewalkLeft: -13,
  sidewalkRight: 9.5,
  zMin: -190,
  zMax: 140,
} as const;

/** Estilos de fachada: tamanho (m) de uma célula de janela e da repetição da textura (4×4 células). */
export const FACADE_STYLES = [
  { cellW: 2.0, cellH: 3.6 }, // torre de escritórios (cortina de vidro)
  { cellW: 3.2, cellH: 3.0 }, // residencial
  { cellW: 4.0, cellH: 3.4 }, // concreto com janelas em fita
] as const;

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  private tmp = new THREE.Color();

  quad(p: number[][], n: [number, number, number], uvs: number[][], color: THREE.Color | string): void {
    const c = this.tmp.set(color as THREE.ColorRepresentation);
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i][0], p[i][1], p[i][2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(c.r, c.g, c.b);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Caixa com as 4 laterais (uv em metros/célula) e o topo; `uvFn` define a textura das laterais. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: THREE.Color | string, uvFn?: (u: number, v: number) => [number, number], roofColor?: THREE.Color | string): void {
    const f = uvFn ?? ((): [number, number] => [0.01, 0.99]);
    // +X
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [f(z1, y0), f(z0, y0), f(z0, y1), f(z1, y1)], color);
    // -X
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [f(z0, y0), f(z1, y0), f(z1, y1), f(z0, y1)], color);
    // +Z
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [f(x0, y0), f(x1, y0), f(x1, y1), f(x0, y1)], color);
    // -Z
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [f(x1, y0), f(x0, y0), f(x0, y1), f(x1, y1)], color);
    // topo
    const rc = roofColor ?? color;
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[0.01, 0.99], [0.01, 0.99], [0.01, 0.99], [0.01, 0.99]], rc);
  }

  build(withUv: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (withUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

interface Row {
  edge: number; // x da fachada voltada para a rua
  dir: 1 | -1; // +1: o prédio cresce para +X (lado direito); -1: para -X (lado esquerdo)
  depth: [number, number];
  width: [number, number];
  gap: [number, number];
  height: (r: () => number) => number;
  shops: boolean;
  seed: number;
}

const WALL_TINTS: string[][] = [
  ['#7f95a6', '#6a8497', '#92a6b3', '#5f7a8e'],
  ['#b3a794', '#a39484', '#bcbab2', '#94a1a8', '#ab8872'],
  ['#878d92', '#a09c93', '#6f7c85', '#918780'],
];
const SHOP_COLORS = ['#ffcf86', '#ffe9c4', '#ffb27a', '#bfe3ff', '#ffd9a0', '#3a4a56'];
const AWNING_COLORS = ['#f2a900', '#c24d3a', '#2f6b8c', '#3b7d5a', '#8a5aa8'];

export interface CityGeometry {
  facades: THREE.BufferGeometry[]; // um por estilo
  details: THREE.BufferGeometry; // telhados, marquises (Lambert + cor por vértice)
  shopGlow: THREE.BufferGeometry; // vitrines acesas (Basic + cor por vértice)
}

export function buildCityGeometry(): CityGeometry {
  const facade = [new Builder(), new Builder(), new Builder()];
  const details = new Builder();
  const shopGlow = new Builder();
  const roofGrey = ['#5c6770', '#707b84', '#4d5961'];

  const rows: Row[] = [
    { edge: -14, dir: -1, depth: [14, 22], width: [10, 22], gap: [0, 4], height: (r) => (r() < 0.4 ? 14 + r() * 12 : r() < 0.6 ? 8 + r() * 6 : 28 + r() * 20), shops: true, seed: 11 },
    { edge: -36, dir: -1, depth: [20, 30], width: [16, 30], gap: [4, 12], height: (r) => 40 + r() * 55, shops: false, seed: 23 },
    { edge: 18, dir: 1, depth: [14, 22], width: [10, 22], gap: [0, 4], height: (r) => (r() < 0.35 ? 12 + r() * 10 : r() < 0.6 ? 7 + r() * 5 : 26 + r() * 22), shops: true, seed: 37 },
    { edge: 42, dir: 1, depth: [20, 30], width: [16, 30], gap: [4, 12], height: (r) => 42 + r() * 60, shops: false, seed: 41 },
  ];

  for (const row of rows) {
    const r = rng(row.seed);
    let z = STREET.zMin - r() * 6;
    while (z < STREET.zMax) {
      const style = Math.floor(r() * 3) as 0 | 1 | 2;
      const { cellW, cellH } = FACADE_STYLES[style];
      const w = Math.max(cellW * 3, Math.round((row.width[0] + r() * (row.width[1] - row.width[0])) / cellW) * cellW);
      const d = row.depth[0] + r() * (row.depth[1] - row.depth[0]);
      const h = Math.max(cellH * 3, Math.round(row.height(r) / cellH) * cellH);
      const tint = new THREE.Color(WALL_TINTS[style][Math.floor(r() * WALL_TINTS[style].length)]);
      const uOff = Math.floor(r() * 4) / 4;
      const x0 = row.dir === 1 ? row.edge : row.edge - d;
      const x1 = row.dir === 1 ? row.edge + d : row.edge;
      const z0 = z;
      const z1 = z + w;
      const tileW = cellW * 4;
      const tileH = cellH * 4;
      const uvFn = (u: number, v: number): [number, number] => [u / tileW + uOff, v / tileH];
      const roof = tint.clone().multiplyScalar(0.5);

      // torres altas recuam no topo (silhueta menos "caixa")
      const setback = h > 30 && r() < 0.7;
      const h1 = setback ? Math.round((h * 0.65) / cellH) * cellH : h;
      facade[style].box(x0, x1, 0, h1, z0, z1, tint, uvFn, roof);
      if (setback) {
        const inset = Math.min(3 * cellW, w * 0.2);
        facade[style].box(x0 + (row.dir === 1 ? 0 : inset), x1 - (row.dir === 1 ? inset : 0), h1, h, z0 + inset, z1 - inset, tint, uvFn, roof);
      }
      // casa de máquinas, caixa-d'água e ar-condicionado no telhado
      const top = h;
      const units = 1 + Math.floor(r() * 3);
      for (let k = 0; k < units; k++) {
        const ux = x0 + (x1 - x0) * (0.25 + 0.5 * r());
        const uz = z0 + (z1 - z0) * (0.2 + 0.6 * r());
        const s = 1.2 + r() * 2.2;
        details.box(ux - s, ux + s, top, top + 1 + r() * 1.6, uz - s * 0.8, uz + s * 0.8, roofGrey[Math.floor(r() * 3)]);
      }
      if (h > 35) details.box((x0 + x1) / 2 - 0.15, (x0 + x1) / 2 + 0.15, top, top + 7 + r() * 8, (z0 + z1) / 2 - 0.15, (z0 + z1) / 2 + 0.15, '#3a444c'); // antena

      // vitrines no térreo, voltadas para a rua
      if (row.shops) {
        const faceX = row.dir === 1 ? x0 : x1;
        const nx = row.dir === 1 ? -1 : 1;
        let sz = z0 + 0.6;
        while (sz < z1 - 1.5) {
          const seg = Math.min(z1 - 0.6 - sz, 4 + r() * 4);
          const c = SHOP_COLORS[Math.floor(r() * SHOP_COLORS.length)];
          const xa = faceX + nx * 0.08;
          // vitrine em painéis separados por montantes escuros, cada um com brilho levemente diferente
          const panes = Math.max(1, Math.round(seg / 1.7));
          const pw = seg / panes;
          for (let k = 0; k < panes; k++) {
            const a = sz + k * pw + 0.07;
            const b = sz + (k + 1) * pw - 0.07;
            const pc = new THREE.Color(c).multiplyScalar(0.75 + 0.25 * r());
            shopGlow.quad([[xa, 0.5, nx > 0 ? b : a], [xa, 0.5, nx > 0 ? a : b], [xa, 3.9, nx > 0 ? a : b], [xa, 3.9, nx > 0 ? b : a]], [nx, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], pc);
          }
          const ac = AWNING_COLORS[Math.floor(r() * AWNING_COLORS.length)];
          details.box(Math.min(faceX, faceX + nx * 1.1), Math.max(faceX, faceX + nx * 1.1), 3.9, 4.15, sz, sz + seg, ac);
          sz += seg + 0.5 + r() * 1.2;
        }
      }
      z += w + row.gap[0] + r() * (row.gap[1] - row.gap[0]);
    }
  }

  return { facades: facade.map((b) => b.build(true)), details: details.build(false), shopGlow: shopGlow.build(false) };
}

export interface Placed {
  x: number;
  z: number;
  s: number;
  r: number;
}

/** Postes de iluminação e árvores. `side` -1 = esquerda (sentido oposto), +1 = direita (calçada do embarque). */
export function buildStreetFurniture(compact: boolean): { lamps: Array<{ x: number; z: number; dir: 1 | -1 }>; trees: Placed[] } {
  const lamps: Array<{ x: number; z: number; dir: 1 | -1 }> = [];
  const trees: Placed[] = [];
  const r = rng(77);
  for (let z = STREET.zMin + 4; z < STREET.zMax; z += 20) {
    if (!(z + 2 > -34 && z + 2 < 8)) lamps.push({ x: 6.3, z: z + 2, dir: -1 }); // área do embarque e da câmera do hero fica livre
    lamps.push({ x: -9.9, z: z - 8 + 20, dir: 1 });
  }
  const step = compact ? 14 : 11;
  for (let z = STREET.zMin; z < STREET.zMax; z += step) {
    const jz = z + r() * 3;
    if (!(jz > -40 && jz < 6)) trees.push({ x: 8.7, z: jz, s: 0.85 + r() * 0.4, r: r() * 6 });
    trees.push({ x: -11.4, z: jz + step / 2, s: 0.9 + r() * 0.45, r: r() * 6 });
  }
  return { lamps, trees };
}
