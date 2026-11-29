import type { BusDims } from './busDims';

export type Vec3 = readonly [number, number, number];
export type JourneyPhase = 'hero' | 'approach' | 'entry' | 'aisle' | 'exit' | 'rear';

/**
 * Linha do tempo (progresso do scroll 0…1).
 * hero 0–0.12 · aproximação 0.12–0.32 · entrada pela porta 0.32–0.42 ·
 * corredor + saída pela traseira 0.42–0.92 (um único movimento contínuo; a câmera cruza o vidro traseiro
 * por volta de 0.88) · giro até a traseira com as lanternas acesas 0.92–1.
 */
export const TIMELINE = { heroEnd: 0.12, approachEnd: 0.32, entryEnd: 0.42, aisleEnd: 0.92 } as const;
export const DEFAULT_FOV = 38;

const LOOK_DISTANCE = 6;
const AISLE_PITCH = -0.06;
/** Rampa de aceleração/desaceleração do corredor (fração do trecho). Compartilhada com `progressAtZ`. */
const AISLE_RAMP = 0.08;
const WORLD_UP: Vec3 = [0, 1, 0];

export interface PoseOptions {
  /** Largura/altura da viewport (usado para deslocar o ônibus na tela). */
  aspect?: number;
  fov?: number;
  /** Mobile/estreito: texto no topo e ônibus embaixo. */
  compact?: boolean;
}

export interface CameraPose {
  position: Vec3;
  lookAt: Vec3;
  /** Rotação sutil do ônibus no hero (rad, eixo Y). */
  busYaw: number;
  /** 0…1: lâmpadas do teto e janelas acesas. */
  interiorLight: number;
  /** 0…1: câmera dentro da cabine (liga a luz que acompanha a câmera). */
  cabin: number;
  /** 0…1: fundo/céu escurece. */
  darkness: number;
  /** 0…1: lanternas traseiras acesas. */
  rearGlow: number;
  /** Fileira (1…rows) em que a câmera está durante a travessia; 0 fora dela. */
  currentRow: number;
  phase: JourneyPhase;
}

// ── utilidades numéricas ──────────────────────────────────────────────────────

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function smootherstep(x: number): number {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Velocidade constante no miolo e aceleração/desaceleração suaves nas pontas (derivada contínua). */
export function cruise(u: number, ramp: number): number {
  const t = clamp01(u);
  const v = 1 / (1 - ramp);
  if (t < ramp) return (v * t * t) / (2 * ramp);
  if (t > 1 - ramp) {
    const r = 1 - t;
    return 1 - (v * r * r) / (2 * ramp);
  }
  return v * (ramp / 2 + (t - ramp));
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const length3 = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function normalize(a: Vec3): Vec3 {
  const l = length3(a);
  return l < 1e-9 ? [0, 0, 0] : scale(a, 1 / l);
}

/** Catmull-Rom uniforme (mesma família do `CatmullRomCurve3`), sem depender do three para manter o módulo puro e testável. */
function catmullRom(points: readonly Vec3[], t: number): Vec3 {
  const segments = points.length - 1;
  const x = clamp01(t) * segments;
  const i = Math.min(Math.floor(x), segments - 1);
  const u = x - i;
  const p0 = points[Math.max(i - 1, 0)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(i + 2, points.length - 1)];
  const axis = (k: 0 | 1 | 2): number =>
    0.5 *
    (2 * p1[k] +
      (-p0[k] + p2[k]) * u +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u);
  return [axis(0), axis(1), axis(2)];
}

/** Direção de visão a partir de yaw (0 = +Z, negativo = vira para -X) e pitch. */
function forward(yaw: number, pitch: number): Vec3 {
  const c = Math.cos(pitch);
  return [Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c];
}

function headingTo(from: Vec3, to: Vec3): { yaw: number; pitch: number } {
  const d = sub(to, from);
  return { yaw: Math.atan2(d[0], d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])) };
}

const lookFrom = (pos: Vec3, yaw: number, pitch: number): Vec3 => add(pos, scale(forward(yaw, pitch), LOOK_DISTANCE));

/** Desloca o alvo para o ônibus aparecer em (ndcX, ndcY) da tela, em vez de no centro. */
function applyShift(pos: Vec3, look: Vec3, ndcX: number, ndcY: number, fov: number, aspect: number): Vec3 {
  if (ndcX === 0 && ndcY === 0) return look;
  const toLook = sub(look, pos);
  const dist = length3(toLook);
  if (dist < 1e-6) return look;
  const f = scale(toLook, 1 / dist);
  const right = normalize(cross(f, WORLD_UP));
  const up = cross(right, f);
  const halfH = dist * Math.tan((fov * Math.PI) / 360);
  return sub(sub(look, scale(right, ndcX * halfH * aspect)), scale(up, ndcY * halfH));
}

// ── keyframes (dependem só das dimensões do ônibus) ───────────────────────────

interface Keys {
  approachPos: readonly Vec3[];
  approachLook: readonly Vec3[];
  entryPos: readonly Vec3[];
  entryYaw0: number;
  entryPitch0: number;
  aisleStartZ: number;
  aisleEndZ: number;
  rearPos: readonly Vec3[];
  rearYawEnd: number;
  rearPitchEnd: number;
  shiftHero: readonly [number, number];
  shiftEnd: readonly [number, number];
}

function buildKeys(d: BusDims, compact: boolean): Keys {
  const heroLook: Vec3 = [0, 1.7, (d.frontZ + d.rearZ) / 2];
  // Mobile (tela estreita): visão mais frontal e distante, para a frente do ônibus caber no quadro.
  const heroOffset: Vec3 = compact ? [7.2, 2.6, -27] : [8.5, 2, -17.5];
  const heroPos: Vec3 = add(heroLook, heroOffset);

  // fora da porta dianteira (lado +X), olhando para dentro (yaw = -90°)
  const outside: Vec3 = [3.4, 2.3, d.doorZ];
  const doorLook: Vec3 = [0, 2.3, d.doorZ];
  const bump = (v: Vec3, dy: number): Vec3 => [v[0], v[1] + dy, v[2]];
  const approachPos = [heroPos, bump(lerp3(heroPos, outside, 0.38), 0.3), bump(lerp3(heroPos, outside, 0.75), 0.1), outside];
  const approachLook: Vec3[] = [heroLook, [0.8, 1.9, d.frontZ + 3], [0.3, 2.2, d.doorZ + 0.2], doorLook];

  const startZ = d.doorZ + 0.5;
  const entryPos: Vec3[] = [outside, [1.9, 2.4, d.doorZ], [0.7, 2.5, d.doorZ + 0.28], [0, d.eyeY, startZ]];
  const entryHeading = headingTo(outside, doorLook);

  const exitZ = d.rearZ + 0.6;
  const exitPos: Vec3 = [0, d.eyeY, exitZ];
  const finalPos: Vec3 = [2.7, 1.8, d.rearZ + 5.8];
  const rearPos: Vec3[] = [exitPos, [0.9, 2.4, d.rearZ + 1.5], [2.2, 2.05, d.rearZ + 3.4], finalPos];
  const rearHeading = headingTo(finalPos, [0, 1.75, d.rearZ]);

  return {
    approachPos,
    approachLook,
    entryPos,
    entryYaw0: entryHeading.yaw,
    entryPitch0: entryHeading.pitch,
    aisleStartZ: startZ,
    aisleEndZ: exitZ,
    rearPos,
    rearYawEnd: rearHeading.yaw,
    rearPitchEnd: rearHeading.pitch,
    shiftHero: compact ? [0, -0.36] : [0.3, 0],
    shiftEnd: compact ? [0, -0.26] : [0.3, 0],
  };
}

const keyCache = { normal: new WeakMap<BusDims, Keys>(), compact: new WeakMap<BusDims, Keys>() };

function keysFor(d: BusDims, compact: boolean): Keys {
  const cache = compact ? keyCache.compact : keyCache.normal;
  let keys = cache.get(d);
  if (!keys) {
    keys = buildKeys(d, compact);
    cache.set(d, keys);
  }
  return keys;
}

function rowAt(d: BusDims, z: number): number {
  const first = d.rowZs[0] - d.rowPitch / 2;
  if (z < first) return 0;
  return Math.min(d.rows, Math.floor((z - first) / d.rowPitch) + 1);
}

/**
 * Progresso do scroll (0…1) em que a câmera atinge a coordenada `z` durante a travessia do corredor.
 * Inverte `cruise` por bisseção (é monótona), então serve para ancorar textos em fileiras reais.
 * Fora do corredor, devolve o início/fim do trecho.
 */
export function progressAtZ(dims: BusDims, z: number): number {
  const k = keysFor(dims, false);
  const target = clamp01((z - k.aisleStartZ) / (k.aisleEndZ - k.aisleStartZ));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (cruise(mid, AISLE_RAMP) < target) lo = mid;
    else hi = mid;
  }
  return lerp(TIMELINE.entryEnd, TIMELINE.aisleEnd, (lo + hi) / 2);
}

/**
 * Progresso do scroll em que a câmera cruza a fronteira de fileira `row` (0 = borda dianteira da fileira 1,
 * `rows` = borda traseira da última; aceita frações, ex.: 3.5 é o meio da fileira 4).
 */
export function progressAtRow(dims: BusDims, row: number): number {
  return progressAtZ(dims, dims.rowZs[0] - dims.rowPitch / 2 + row * dims.rowPitch);
}

/** Pose da câmera e estado da cena para um progresso 0…1. Função pura, sem three. */
export function getCameraPose(progress: number, dims: BusDims, opts: PoseOptions = {}): CameraPose {
  const p = clamp01(progress);
  const { aspect = 16 / 9, fov = DEFAULT_FOV, compact = false } = opts;
  const k = keysFor(dims, compact);

  let position: Vec3;
  let lookAt: Vec3;
  let phase: JourneyPhase;
  let currentRow = 0;

  if (p < TIMELINE.approachEnd) {
    const u = clamp01((p - TIMELINE.heroEnd) / (TIMELINE.approachEnd - TIMELINE.heroEnd));
    const e = smootherstep(u);
    position = catmullRom(k.approachPos, e);
    lookAt = catmullRom(k.approachLook, e);
    phase = p < TIMELINE.heroEnd ? 'hero' : 'approach';
  } else if (p < TIMELINE.entryEnd) {
    const e = smootherstep((p - TIMELINE.approachEnd) / (TIMELINE.entryEnd - TIMELINE.approachEnd));
    position = catmullRom(k.entryPos, e);
    const yaw = lerp(k.entryYaw0, 0, smoothstep(0.35, 1, e));
    const pitch = lerp(k.entryPitch0, AISLE_PITCH, smoothstep(0.2, 1, e));
    lookAt = lookFrom(position, yaw, pitch);
    phase = 'entry';
  } else if (p < TIMELINE.aisleEnd) {
    const u = (p - TIMELINE.entryEnd) / (TIMELINE.aisleEnd - TIMELINE.entryEnd);
    const z = lerp(k.aisleStartZ, k.aisleEndZ, cruise(u, AISLE_RAMP));
    // balanço de 1–2 cm e olhar levemente à frente, em função da posição (não do tempo)
    const env = smoothstep(0.42, 0.48, p) * (1 - smoothstep(0.88, 0.92, p));
    position = [0.018 * Math.sin(z * 1.7) * env, dims.eyeY + 0.012 * Math.sin(z * 2.9 + 1) * env, z];
    lookAt = lookFrom(position, 0.035 * Math.sin(z * 0.8) * env, AISLE_PITCH);
    currentRow = rowAt(dims, z);
    phase = z > dims.rowZs[dims.rows - 1] + dims.rowPitch / 2 ? 'exit' : 'aisle';
  } else {
    const e = smootherstep((p - TIMELINE.aisleEnd) / (1 - TIMELINE.aisleEnd));
    position = catmullRom(k.rearPos, e);
    lookAt = lookFrom(position, lerp(0, k.rearYawEnd, e), lerp(AISLE_PITCH, k.rearPitchEnd, e));
    phase = 'rear';
  }

  const wHero = 1 - smoothstep(TIMELINE.heroEnd, 0.3, p);
  const wEnd = smoothstep(0.93, 1, p);
  lookAt = applyShift(
    position,
    lookAt,
    wHero * k.shiftHero[0] + wEnd * k.shiftEnd[0],
    wHero * k.shiftHero[1] + wEnd * k.shiftEnd[1],
    fov,
    aspect,
  );

  return {
    position,
    lookAt,
    busYaw: 0.22 * (1 - smoothstep(0, 0.3, p)),
    interiorLight: smoothstep(0.3, 0.4, p),
    cabin: smoothstep(0.34, 0.42, p) * (1 - smoothstep(0.86, 0.9, p)),
    darkness: 0.85 * smoothstep(0.28, 0.42, p),
    rearGlow: smoothstep(0.84, 0.97, p),
    currentRow,
    phase,
  };
}
