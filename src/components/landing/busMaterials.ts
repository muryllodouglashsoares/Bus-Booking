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
    g.addColorStop(0.22, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Trama fina do tecido dos bancos, usada como relevo (bump). */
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
        ctx.fillStyle = over ? '#b0b0b0' : '#505050';
        ctx.fillRect(x, y, 3, 3);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  return texture;
}

/** Piso amadeirado escuro / composto antiderrapante para o corredor executivo. */
function createAisleFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#262d36';
    ctx.fillRect(0, 0, 256, 512);
    const cols = 4;
    const cw = 256 / cols;
    for (let c = 0; c < cols; c++) {
      const shade = 36 + ((c * 7) % 10);
      ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 13})`;
      ctx.fillRect(c * cw + 2, 0, cw - 4, 512);
      // veios sutis longitudinais
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      for (let k = 0; k < 14; k++) {
        const x = c * cw + 5 + ((k * 13 + c * 17) % (cw - 12));
        ctx.fillRect(x, 0, 1.5, 512);
      }
      // junta escura entre tábuas
      ctx.fillStyle = 'rgba(8,12,18,0.65)';
      ctx.fillRect(c * cw, 0, 2, 512);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 10);
  texture.anisotropy = 4;
  return texture;
}

/** Painel digital do cockpit do motorista. */
function createDashClusterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, 256, 96);
    // dois mostradores circulares + tela central de rota
    for (const cx of [52, 204]) {
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, 50, 28, Math.PI * 0.75, Math.PI * 2.25);
      ctx.stroke();
      ctx.strokeStyle = '#f2a900';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, 50);
      ctx.lineTo(cx + 14, 34);
      ctx.stroke();
    }
    ctx.fillStyle = '#0e1b30';
    ctx.fillRect(98, 22, 60, 52);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(98, 22, 60, 52);
    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ROTA', 128, 44);
    ctx.fillStyle = '#f2a900';
    ctx.fillText('82 km/h', 128, 60);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Identificação discreta e elegante da Rota Certa na lateral/traseira do ônibus. */
function createWordmarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 96);
    // Monograma "R" estilizado + nome institucional em prata acetinada
    ctx.strokeStyle = '#e8eef5';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(42, 68);
    ctx.lineTo(42, 24);
    ctx.lineTo(62, 24);
    ctx.arc(62, 37, 13, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(42, 50);
    ctx.stroke();

    ctx.strokeStyle = '#f2a900';
    ctx.beginPath();
    ctx.moveTo(60, 51);
    ctx.lineTo(71, 63);
    ctx.stroke();

    ctx.fillStyle = '#f2a900';
    ctx.beginPath();
    ctx.arc(80, 70, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#eef3f9';
    ctx.font = '700 42px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(COMPANY.name.toUpperCase(), 108, 50);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Sombra suave de contato sob o chassi do ônibus (ancora o veículo ao asfalto em qualquer hardware). */
function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 256);
    const g = ctx.createRadialGradient(64, 128, 18, 64, 128, 64);
    g.addColorStop(0, 'rgba(4,7,12,0.82)');
    g.addColorStop(0.6, 'rgba(4,7,12,0.45)');
    g.addColorStop(1, 'rgba(4,7,12,0)');
    ctx.save();
    ctx.scale(1, 2);
    ctx.translate(0, -64);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Letreiro de LED (âmbar, com grade de pontos) do alto do para-brisa. */
function createSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#040507';
    ctx.fillRect(0, 0, 512, 80);
    ctx.fillStyle = '#ffb82e';
    ctx.font = '700 48px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(COMPANY.name.toUpperCase(), 256, 42);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    for (let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 1.4, 80);
    for (let y = 0; y < 80; y += 4) ctx.fillRect(0, y, 512, 1.4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(-1, 1);
  texture.offset.set(1, 0);
  return texture;
}

/** Pintura automotiva metálica bicolor Rota Certa com verniz (clearcoat) e faixas integradas. */
function createPaint(dims: BusDims): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.22,
    metalness: 0.34,
    clearcoat: 1,
    clearcoatRoughness: 0.045,
    envMapIntensity: 1.05,
  });
  const uniforms = {
    uPearl: { value: new THREE.Color('#eaeff5') },
    uBlue: { value: new THREE.Color('#1d4488') },
    uDeep: { value: new THREE.Color('#0c1e42') },
    uAccent: { value: new THREE.Color(PALETTE.accent500) },
    uSilver: { value: new THREE.Color('#cdd7e3') },
    uBand: { value: new THREE.Color('#0a1019') },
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
uniform vec3 uPearl; uniform vec3 uBlue; uniform vec3 uDeep; uniform vec3 uAccent; uniform vec3 uSilver; uniform vec3 uBand; uniform vec2 uZ;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float ax = abs(vBodyPos.x);
  float y = vBodyPos.y;
  float z = vBodyPos.z;
  // Base azul-marinho metálica na saia e azul institucional acima da cintura
  vec3 c = mix(uDeep, uBlue, smoothstep(0.58, 0.92, y));
  c = mix(c, uBlue * 1.15, smoothstep(1.05, 1.44, y));

  // Faixa fluida âmbar-ouro e filete prata acetinado integrados à curvatura lateral
  float t = smoothstep(uZ.x + 2.5, uZ.y - 0.5, z);
  float yc = 1.02 + 0.36 * t * t;
  float w = 0.052 * (1.0 - 0.35 * t);
  float sideMask = smoothstep(0.95, 1.12, ax);
  float stripe = (1.0 - smoothstep(w, w + 0.008, abs(y - yc))) * sideMask;
  float silverLine = (1.0 - smoothstep(0.011, 0.018, abs(y - (yc + 0.075)))) * sideMask;
  c = mix(c, uSilver, silverLine * 0.9);
  c = mix(c, uAccent, stripe);

  // Banda negra contínua dos vidros panorâmicos restrita às laterais (não escurece a testa frontal/traseira) e teto pérola
  float bandY = smoothstep(1.47, 1.52, y) * (1.0 - smoothstep(2.74, 2.79, y));
  float bandZ = smoothstep(uZ.x + 0.72, uZ.x + 0.92, z) * (1.0 - smoothstep(uZ.y - 0.85, uZ.y - 0.65, z));
  float band = bandY * bandZ * sideMask;
  c = mix(c, uBand, band);
  // Testa superior acima do para-brisa em azul-marinho escuro elegante e teto pérola metálico
  float frontBrow = (1.0 - smoothstep(uZ.x + 0.65, uZ.x + 1.05, z)) * smoothstep(2.7, 2.84, y);
  c = mix(c, uPearl, smoothstep(2.76, 2.88, y) * (1.0 - frontBrow * 0.65));

  // Para-choques integrados em grafite automotivo fosco-acetinado
  float bump = (1.0 - smoothstep(0.82, 0.92, y)) * ((1.0 - smoothstep(uZ.x + 0.14, uZ.x + 0.65, z)) + smoothstep(uZ.y - 0.65, uZ.y - 0.14, z));
  c = mix(c, vec3(0.055, 0.072, 0.095), clamp(bump, 0.0, 1.0));
  diffuseColor.rgb = c;
}`,
      );
  };
  mat.customProgramCacheKey = () => 'bus-paint-v2';
  return mat;
}

export interface BusMaterials {
  parts: Record<PartName, THREE.Material>;
  tail: THREE.MeshBasicMaterial;
  ceiling: THREE.MeshBasicMaterial;
  rackLed: THREE.MeshBasicMaterial;
  liner: THREE.MeshStandardMaterial;
  seat: THREE.MeshStandardMaterial;
  paint: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  plastic: THREE.MeshStandardMaterial;
  aisleFloor: THREE.MeshStandardMaterial;
  dashCluster: THREE.MeshBasicMaterial;
  wordmark: THREE.MeshBasicMaterial;
  partitionGlass: THREE.MeshPhysicalMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  tailHalo: THREE.SpriteMaterial;
  headHalo: THREE.SpriteMaterial;
  groundGlow: THREE.MeshBasicMaterial;
  drl: THREE.MeshBasicMaterial;
  dispose: () => void;
  update: (rearGlow: number, interiorLight: number, darkness: number) => void;
}

export function createBusMaterials(dims: BusDims): BusMaterials {
  const glow = createGlowTexture();
  const sign = createSignTexture();
  const weave = createWeaveTexture();
  const floorTex = createAisleFloorTexture();
  const dashTex = createDashClusterTexture();
  const wordmarkTex = createWordmarkTexture();
  const contactTex = createContactShadowTexture();

  const paint = createPaint(dims);
  const tail = new THREE.MeshBasicMaterial({ color: C_TAIL_OFF, toneMapped: false });
  const ceiling = new THREE.MeshBasicMaterial({ color: C_LAMP_OFF });
  const rackLed = new THREE.MeshBasicMaterial({ color: '#4a5560' });
  const drl = new THREE.MeshBasicMaterial({ color: '#f4faff', toneMapped: false });
  const liner = new THREE.MeshStandardMaterial({
    color: '#d8e0e6',
    roughness: 0.78,
    metalness: 0.04,
    emissive: new THREE.Color('#ffe2b8'),
    emissiveIntensity: 0.04,
  });
  const seat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.76,
    metalness: 0.04,
    bumpMap: weave,
    bumpScale: 0.35,
    emissive: new THREE.Color('#ffd9a0'),
    emissiveIntensity: 0.015,
  });
  const metal = new THREE.MeshStandardMaterial({ color: '#d5dde5', metalness: 0.94, roughness: 0.16, envMapIntensity: 1.35, side: THREE.DoubleSide });
  const tire = new THREE.MeshStandardMaterial({ color: '#111519', roughness: 0.88, metalness: 0.02 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0d141c', roughness: 0.65, metalness: 0.18 });
  const plastic = new THREE.MeshStandardMaterial({ color: '#131b24', roughness: 0.42, metalness: 0.22 });
  const aisleFloor = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62, metalness: 0.06, color: '#cbd3dc' });
  const dashCluster = new THREE.MeshBasicMaterial({ map: dashTex, toneMapped: false });
  const wordmark = new THREE.MeshBasicMaterial({ map: wordmarkTex, transparent: true, depthWrite: false, opacity: 0.92 });
  const partitionGlass = new THREE.MeshPhysicalMaterial({
    color: '#1b3850',
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    clearcoat: 0.8,
  });
  const contactShadow = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.88,
  });

  const tailHalo = new THREE.SpriteMaterial({ map: glow, color: '#ff2b1f', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
  const headHalo = new THREE.SpriteMaterial({ map: glow, color: '#fff3d4', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.32, toneMapped: false });
  const groundGlow = new THREE.MeshBasicMaterial({ map: glow, color: '#ff2b1f', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false });

  const parts: Record<PartName, THREE.Material> = {
    skin: paint,
    liner,
    reveal: new THREE.MeshStandardMaterial({ color: '#080c12', roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide }),
    rubber: new THREE.MeshStandardMaterial({ color: '#0d1218', roughness: 0.58, metalness: 0.1 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#0e2638',
      roughness: 0.03,
      metalness: 0.04,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.25,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      reflectivity: 0.9,
    }),
    chrome: new THREE.MeshStandardMaterial({ color: '#dce3ea', metalness: 0.96, roughness: 0.14, envMapIntensity: 1.4 }),
    lens: new THREE.MeshPhysicalMaterial({ color: '#9eb8c8', roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.82, envMapIntensity: 1.6, clearcoat: 1 }),
    drl,
    amber: new THREE.MeshBasicMaterial({ color: '#ffb324', toneMapped: false }),
    tail,
    sign: new THREE.MeshBasicMaterial({ map: sign, toneMapped: false }),
    white: new THREE.MeshStandardMaterial({ color: '#e6ecf2', roughness: 0.34, metalness: 0.12 }),
    black: new THREE.MeshStandardMaterial({ color: '#090e15', roughness: 0.32, metalness: 0.25 }),
  };

  const owned: Array<{ dispose: () => void }> = [
    glow,
    sign,
    weave,
    floorTex,
    dashTex,
    wordmarkTex,
    contactTex,
    paint,
    tail,
    ceiling,
    rackLed,
    liner,
    seat,
    metal,
    tire,
    dark,
    plastic,
    aisleFloor,
    dashCluster,
    wordmark,
    partitionGlass,
    contactShadow,
    tailHalo,
    headHalo,
    groundGlow,
    drl,
    ...Object.values(parts),
  ];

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
    aisleFloor,
    dashCluster,
    wordmark,
    partitionGlass,
    contactShadow,
    tailHalo,
    headHalo,
    groundGlow,
    drl,
    dispose: () => owned.forEach((o) => o.dispose()),
    update: (rearGlow, interiorLight, darkness) => {
      tail.color.copy(C_TAIL_OFF).lerp(C_TAIL_ON, rearGlow);
      ceiling.color.copy(C_LAMP_OFF).lerp(C_LAMP_ON, 0.35 + 0.65 * interiorLight);
      rackLed.color.set('#55606c').lerp(new THREE.Color('#ffe7c2'), 0.35 + 0.65 * interiorLight);
      tailHalo.opacity = rearGlow * 0.65;
      groundGlow.opacity = rearGlow * 0.42;
      headHalo.opacity = 0.18 + 0.28 * darkness;
      liner.emissiveIntensity = 0.04 + 0.11 * interiorLight;
      seat.emissiveIntensity = 0.015 + 0.025 * interiorLight;
    },
  };
}
