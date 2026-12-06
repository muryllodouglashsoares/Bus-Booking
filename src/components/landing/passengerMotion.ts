import type { CharacterSpec, HeadMood } from './passengerPlan';

/**
 * Movimento ocioso dos personagens: função pura do tempo (s). Cada personagem tem frequências, fases e amplitudes
 * próprias, sorteadas de `spec.seed`, então nunca respiram nem viram a cabeça juntos. Os valores são DELTAS sobre
 * a pose-base (a pose do modelo), e todos pequenos: o objetivo é parecer gente viva, não animação.
 */

export interface Motion {
  /** Rotação do tronco (rad) e escala de respiração. */
  torso: { rx: number; ry: number; rz: number; breathe: number };
  /** Rotação absoluta da cabeça (rad): base do humor + movimento. */
  head: { rx: number; ry: number; rz: number };
  /** Delta de rotação do ombro (rad) de cada braço. */
  armL: { rx: number; rz: number };
  armR: { rx: number; rz: number };
}

export interface MotionParams {
  breathHz: number;
  breathPhase: number;
  swayAmp: number;
  swayHz: [number, number];
  swayPhase: [number, number];
  head: { base: { rx: number; ry: number; rz: number }; amp: { rx: number; ry: number; rz: number }; hz: [number, number, number]; phase: [number, number, number] };
  armAmp: number;
  armHz: [number, number];
  armPhase: [number, number];
  /** Inquietação ocasional (ajeitar-se, mexer no celular): um braço se move por ~1 s a cada `fidgetPeriod`. */
  fidget: { period: number; phase: number; arm: 'left' | 'right'; size: number };
  /** Olhadelas rápidas (motorista no retrovisor): amplitude do giro e período. */
  glance: { size: number; period: number; phase: number } | null;
}

const TAU = Math.PI * 2;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Postura-base e faixa de movimento da cabeça por humor. `side`: -1 janela/lado esquerdo, +1 direito. */
function headMood(mood: HeadMood, side: number): { base: { rx: number; ry: number; rz: number }; amp: { rx: number; ry: number; rz: number } } {
  switch (mood) {
    case 'window': // olha a paisagem; yaw + gira o rosto para -X
      return { base: { rx: 0.02, ry: -side * 0.85, rz: 0 }, amp: { rx: 0.03, ry: 0.07, rz: 0.015 } };
    case 'aisle':
      return { base: { rx: 0, ry: side * 0.55, rz: 0 }, amp: { rx: 0.03, ry: 0.12, rz: 0.02 } };
    case 'phone': // cabeça baixa (rx < 0 olha para baixo)
      return { base: { rx: -0.42, ry: 0.05, rz: 0 }, amp: { rx: 0.035, ry: 0.07, rz: 0.02 } };
    case 'sleep': // cabeça caída e inclinada contra a janela
      return { base: { rx: -0.3, ry: -side * 0.18, rz: -side * 0.2 }, amp: { rx: 0.012, ry: 0.015, rz: 0.012 } };
    case 'road':
      return { base: { rx: -0.05, ry: 0, rz: 0 }, amp: { rx: 0.015, ry: 0.05, rz: 0.01 } };
    case 'look':
      return { base: { rx: 0, ry: 0, rz: 0 }, amp: { rx: 0.04, ry: 0.26, rz: 0.03 } };
  }
}

/** `side`: lado do corredor do passageiro (-1 esquerdo, +1 direito); decide para onde "janela" e "corredor" apontam. */
export function createMotionParams(spec: CharacterSpec, side: number): MotionParams {
  const r = rng(spec.seed);
  const range = (a: number, b: number): number => a + (b - a) * r();
  const m = headMood(spec.head, side);
  const sleeper = spec.head === 'sleep';
  const driver = spec.head === 'road';
  return {
    breathHz: range(0.2, 0.3) * (sleeper ? 0.8 : 1),
    breathPhase: range(0, TAU),
    swayAmp: range(0.008, 0.016) * (sleeper ? 0.5 : 1),
    swayHz: [range(0.05, 0.09), range(0.11, 0.17)],
    swayPhase: [range(0, TAU), range(0, TAU)],
    head: {
      base: { ...m.base, ry: m.base.ry + (spec.head === 'look' || spec.head === 'phone' ? range(-0.12, 0.12) : 0) },
      amp: { rx: m.amp.rx * range(0.8, 1.2), ry: m.amp.ry * range(0.8, 1.2), rz: m.amp.rz * range(0.8, 1.2) },
      hz: [range(0.05, 0.08), range(0.09, 0.14), range(0.04, 0.07)],
      phase: [range(0, TAU), range(0, TAU), range(0, TAU)],
    },
    armAmp: range(0.012, 0.024),
    armHz: [range(0.07, 0.12), range(0.08, 0.13)],
    armPhase: [range(0, TAU), range(0, TAU)],
    fidget: { period: range(6, 11), phase: range(0, 1), arm: r() < 0.5 ? 'left' : 'right', size: range(0.07, 0.13) },
    glance: driver ? { size: range(0.4, 0.55), period: range(9, 13), phase: range(0, 1) } : null,
  };
}

/** Suave: soma de dois senos incomensuráveis, em [-1, 1], sem repetição perceptível. */
const wobble = (t: number, hz: number, phase: number): number => 0.62 * Math.sin(TAU * hz * t + phase) + 0.38 * Math.sin(TAU * hz * 1.73 * t + phase * 1.9 + 1.3);

/** Pulso 0…1 que ocorre uma vez por período e dura ~1 s (curva em sino, derivada nula nas pontas). */
function pulse(t: number, period: number, phase: number, duration = 1.1): number {
  const x = (((t / period + phase) % 1) + 1) % 1; // 0…1 dentro do período
  const w = duration / period;
  if (x > w) return 0;
  const s = Math.sin((x / w) * Math.PI);
  return s * s;
}

/**
 * Pose do instante `t`. `amount` 0…1 escala todo o movimento (0 = pose-base, para `prefers-reduced-motion`).
 * Escreve em `out` para não alocar objetos a cada frame.
 */
export function evaluateMotion(p: MotionParams, t: number, amount: number, out: Motion): Motion {
  const k = amount;
  const breath = Math.sin(TAU * p.breathHz * t + p.breathPhase);
  out.torso.breathe = 1 + 0.012 * breath * k;
  out.torso.rx = (0.008 * breath + p.swayAmp * 0.6 * wobble(t, p.swayHz[0], p.swayPhase[0])) * k;
  out.torso.rz = p.swayAmp * wobble(t, p.swayHz[1], p.swayPhase[1]) * k;
  out.torso.ry = p.swayAmp * 0.8 * wobble(t, p.swayHz[0] * 1.3, p.swayPhase[1]) * k;

  const h = p.head;
  const glance = p.glance ? pulse(t, p.glance.period, p.glance.phase, 1.6) * p.glance.size : 0;
  out.head.rx = h.base.rx + h.amp.rx * wobble(t, h.hz[0], h.phase[0]) * k - 0.4 * out.torso.rx * k;
  out.head.ry = h.base.ry + h.amp.ry * wobble(t, h.hz[1], h.phase[1]) * k + glance * k;
  out.head.rz = h.base.rz + h.amp.rz * wobble(t, h.hz[2], h.phase[2]) * k;

  const f = pulse(t, p.fidget.period, p.fidget.phase) * p.fidget.size * k;
  out.armL.rx = p.armAmp * wobble(t, p.armHz[0], p.armPhase[0]) * k + (p.fidget.arm === 'left' ? -f : 0);
  out.armL.rz = 0.6 * p.armAmp * wobble(t, p.armHz[1], p.armPhase[1] + 1) * k;
  out.armR.rx = p.armAmp * wobble(t, p.armHz[1], p.armPhase[0] + 2) * k + (p.fidget.arm === 'right' ? -f : 0);
  out.armR.rz = 0.6 * p.armAmp * wobble(t, p.armHz[0], p.armPhase[1] + 3) * k;
  return out;
}

export const createMotion = (): Motion => ({
  torso: { rx: 0, ry: 0, rz: 0, breathe: 1 },
  head: { rx: 0, ry: 0, rz: 0 },
  armL: { rx: 0, rz: 0 },
  armR: { rx: 0, rz: 0 },
});
