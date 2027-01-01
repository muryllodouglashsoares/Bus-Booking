export type HardwareTier = 'high' | 'medium' | 'low';

export interface QualityProfile {
  tier: HardwareTier;
  dpr: [number, number];
  antialias: boolean;
  shadows: boolean;
  idleFps: number;
}

export interface HardwareSignals {
  compact: boolean;
  reducedMotion: boolean;
  cores?: number;
  memoryGb?: number;
  renderer?: string;
}

const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|software|microsoft basic render/i;
const LOW_END_GPU_RE = /mali-4|mali-t|adreno\s*[34]\d\d|powervr|intel.*uhd\s*600|hd\s*graphics\s*[45]\d\d/i;

/**
 * Classifica a capacidade gráfica sem depender apenas da resolução da tela:
 * combina núcleos de CPU, memória do dispositivo, string do renderer WebGL e modo compacto/movimento reduzido.
 */
export function resolveQualityProfile(s: HardwareSignals): QualityProfile {
  const renderer = s.renderer ?? '';
  const cores = s.cores ?? 4;
  const memory = s.memoryGb ?? 4;

  if (s.reducedMotion || SOFTWARE_RENDERER_RE.test(renderer) || LOW_END_GPU_RE.test(renderer) || cores <= 2 || memory <= 2) {
    return {
      tier: 'low',
      dpr: [1, 1.15],
      antialias: false,
      shadows: false,
      idleFps: 20,
    };
  }

  if (s.compact || cores <= 4 || memory <= 4) {
    return {
      tier: 'medium',
      dpr: [1, 1.5],
      antialias: !s.compact,
      shadows: false,
      idleFps: s.compact ? 24 : 30,
    };
  }

  return {
    tier: 'high',
    dpr: [1, 2],
    antialias: true,
    shadows: true,
    idleFps: 30,
  };
}

let cachedRenderer: string | undefined;

function probeGpuRenderer(): string {
  if (cachedRenderer !== undefined) return cachedRenderer;
  cachedRenderer = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const val = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        if (typeof val === 'string') cachedRenderer = val;
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    cachedRenderer = '';
  }
  return cachedRenderer;
}

export function detectQualityProfile(compact: boolean, reducedMotion: boolean): QualityProfile {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  return resolveQualityProfile({
    compact,
    reducedMotion,
    cores: nav?.hardwareConcurrency,
    memoryGb: nav?.deviceMemory,
    renderer: typeof document !== 'undefined' ? probeGpuRenderer() : '',
  });
}
