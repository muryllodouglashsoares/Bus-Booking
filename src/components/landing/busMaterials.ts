import * as THREE from 'three';
import { COMPANY } from '../../config';
import type { BusDims } from './busDims';
import type { PartName } from './busSurface';
import { PALETTE } from './palette';

const C_TAIL_OFF = new THREE.Color('#4a0d10');
const C_TAIL_ON = new THREE.Color('#ff2b24');
const C_LAMP_OFF = new THREE.Color('#3b3326');
const C_LAMP_ON = new THREE.Color('#ffe7b8');

export function createGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Trama fina do tecido dos bancos, usada só como relevo (bump). Em tons de cinza, repete em cada face. */
function createWeaveTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 4) {
      for (let x = 0; x < 64; x += 4) {
        const over = ((x + y) / 4) % 2 === 0;
        ctx.fillStyle = over ? '#b4b4b4' : '#4c4c4c';
        ctx.fillRect(x, y, 3, 3);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 7);
  return texture;
}

/** Letreiro de LED (âmbar, com grade de pontos) do alto do para-brisa. */
function createSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#050607';
    ctx.fillRect(0, 0, 512, 80);
    ctx.fillStyle = '#ffb21f';
    ctx.font = '700 52px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(COMPANY.name.toUpperCase(), 256, 42);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    for (let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 1.4, 80);
    for (let y = 0; y < 80; y += 4) ctx.fillRect(0, y, 512, 1.4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // visto de frente, +X fica à esquerda da tela: espelha a textura em U
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(-1, 1);
  texture.offset.set(1, 0);
  return texture;
}

/** Pintura automotiva: o esquema de cores é calculado no shader a partir da posição na carroceria. */
function createPaint(dims: BusDims): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.36,
    metalness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.15,
  });
  const uniforms = {
    uPearl: { value: new THREE.Color('#e8eef2') },
    uBlue: { value: new THREE.Color(PALETTE.brand500) },
    uDeep: { value: new THREE.Color(PALETTE.brand800) },
    uAccent: { value: new THREE.Color(PALETTE.accent500) },
    uBand: { value: new THREE.Color('#0d1a24') },
    uZ: { value: new THREE.Vector2(dims.frontZ, dims.rearZ) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBodyPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBodyPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vBodyPos;
uniform vec3 uPearl; uniform vec3 uBlue; uniform vec3 uDeep; uniform vec3 uAccent; uniform vec3 uBand; uniform vec2 uZ;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float ax = abs(vBodyPos.x);
  float y = vBodyPos.y;
  float z = vBodyPos.z;
  vec3 c = mix(uBlue, uBlue * 1.25, smoothstep(0.9, 1.5, y));
  c = mix(uDeep, c, smoothstep(0.62, 0.8, y));
  // faixa âmbar que sobe em direção à traseira, com um fio fino abaixo dela
  float t = smoothstep(uZ.x + 2.8, uZ.y - 0.6, z);
  float yc = 1.0 + 0.44 * t * t;
  float w = 0.09 * (1.0 - 0.5 * t);
  float sideMask = smoothstep(0.95, 1.12, ax);
  float stripe = (1.0 - smoothstep(w, w + 0.012, abs(y - yc))) * sideMask;
  float fine = (1.0 - smoothstep(0.016, 0.026, abs(y - (yc - 0.17 - 0.06 * t)))) * sideMask;
  c = mix(c, uAccent, max(stripe, fine * 0.85));
  // pilares escuros entre as janelas e teto em pérola
  float band = smoothstep(1.48, 1.55, y) * (1.0 - smoothstep(2.7, 2.76, y));
  c = mix(c, uBand, band);
  c = mix(c, uPearl, smoothstep(2.74, 2.84, y));
  // para-choques em cinza-grafite
  float bump = (1.0 - smoothstep(0.86, 0.98, y)) * ((1.0 - smoothstep(uZ.x + 0.15, uZ.x + 0.7, z)) + smoothstep(uZ.y - 0.7, uZ.y - 0.15, z));
  c = mix(c, vec3(0.045, 0.06, 0.07), clamp(bump, 0.0, 1.0));
  diffuseColor.rgb = c;
}`,
      );
  };
  mat.customProgramCacheKey = () => 'bus-paint-v1';
  return mat;
}

export interface BusMaterials {
  parts: Record<PartName, THREE.Material>;
  tail: THREE.MeshBasicMaterial;
  ceiling: THREE.MeshBasicMaterial;
  rackLed: THREE.MeshBasicMaterial;
  liner: THREE.MeshLambertMaterial;
  seat: THREE.MeshStandardMaterial;
  paint: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  dark: THREE.MeshLambertMaterial;
  plastic: THREE.MeshStandardMaterial;
  tailHalo: THREE.SpriteMaterial;
  headHalo: THREE.SpriteMaterial;
  groundGlow: THREE.MeshBasicMaterial;
  drl: THREE.MeshBasicMaterial;
  dispose: () => void;
  /** Atualiza lanternas, lâmpadas, brilho do interior e das luzes dianteiras (só materiais, sem re-render). */
  update: (rearGlow: number, interiorLight: number, darkness: number) => void;
}

export function createBusMaterials(dims: BusDims): BusMaterials {
  const glow = createGlowTexture();
  const sign = createSignTexture();
  const paint = createPaint(dims);
  const tail = new THREE.MeshBasicMaterial({ color: C_TAIL_OFF, toneMapped: false });
  const ceiling = new THREE.MeshBasicMaterial({ color: C_LAMP_OFF });
  const rackLed = new THREE.MeshBasicMaterial({ color: '#4a5560' });
  const drl = new THREE.MeshBasicMaterial({ color: '#f2faff', toneMapped: false });
  const liner = new THREE.MeshLambertMaterial({ color: '#d2dbe0', emissive: new THREE.Color('#ffe0b0'), emissiveIntensity: 0.05 });
  const weave = createWeaveTexture();
  const seat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, bumpMap: weave, bumpScale: 0.4, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0.02 });
  const metal = new THREE.MeshStandardMaterial({ color: '#c9d1d7', metalness: 1, roughness: 0.2, side: THREE.DoubleSide });
  const tire = new THREE.MeshStandardMaterial({ color: '#0d1114', roughness: 0.92, metalness: 0 });
  const dark = new THREE.MeshLambertMaterial({ color: '#0a1218' });
  const plastic = new THREE.MeshStandardMaterial({ color: '#10181e', roughness: 0.45, metalness: 0.2 });
  const tailHalo = new THREE.SpriteMaterial({ map: glow, color: '#ff2a1f', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
  const headHalo = new THREE.SpriteMaterial({ map: glow, color: '#fff1c9', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false });
  const groundGlow = new THREE.MeshBasicMaterial({ map: glow, color: '#ff2a1f', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false });

  const parts: Record<PartName, THREE.Material> = {
    skin: paint,
    liner,
    reveal: new THREE.MeshLambertMaterial({ color: '#06090c', side: THREE.DoubleSide }),
    rubber: new THREE.MeshStandardMaterial({ color: '#0a0f13', roughness: 0.55, metalness: 0.15 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#0c2230',
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 0.75,
      clearcoat: 0.4,
      clearcoatRoughness: 0.03,
    }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d4dbe0', metalness: 1, roughness: 0.16, envMapIntensity: 1.3 }),
    lens: new THREE.MeshPhysicalMaterial({ color: '#9db6c4', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.88, envMapIntensity: 1.6, clearcoat: 1 }),
    drl,
    amber: new THREE.MeshBasicMaterial({ color: '#ffae1f', toneMapped: false }),
    tail,
    sign: new THREE.MeshBasicMaterial({ map: sign, toneMapped: false }),
    white: new THREE.MeshStandardMaterial({ color: '#e7ecef', roughness: 0.5, metalness: 0.05 }),
    black: new THREE.MeshStandardMaterial({ color: '#06090c', roughness: 0.5, metalness: 0.2 }),
  };

  const owned: Array<{ dispose: () => void }> = [glow, sign, weave, paint, tail, ceiling, rackLed, liner, seat, metal, tire, dark, plastic, tailHalo, headHalo, groundGlow, drl, ...Object.values(parts)];

  return {
    parts,
    tail,
    ceiling,
    rackLed,
    liner,
    seat,
    paint,
    metal,
    tire,
    dark,
    plastic,
    tailHalo,
    headHalo,
    groundGlow,
    drl,
    dispose: () => owned.forEach((o) => o.dispose()),
    update: (rearGlow, interiorLight, darkness) => {
      tail.color.copy(C_TAIL_OFF).lerp(C_TAIL_ON, rearGlow);
      ceiling.color.copy(C_LAMP_OFF).lerp(C_LAMP_ON, 0.4 + 0.6 * interiorLight);
      rackLed.color.set('#4a5560').lerp(new THREE.Color('#bfe6ff'), 0.35 + 0.65 * interiorLight);
      tailHalo.opacity = rearGlow * 0.9;
      groundGlow.opacity = rearGlow * 0.5;
      headHalo.opacity = 0.25 + 0.45 * darkness;
      liner.emissiveIntensity = 0.05 + 0.13 * interiorLight;
      seat.emissiveIntensity = 0.02 + 0.03 * interiorLight;
    },
  };
}
