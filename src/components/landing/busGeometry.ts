import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
  cushion: '#d49a1e',
  cushionBolster: '#15294a',
  back: '#c48a16',
  backShell: '#122038',
  headrest: '#ebe5d5',
  headrestPiping: '#f2a900',
  armrest: '#172334',
  pedestal: '#4a5562',
} as const;

const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );

/**
 * Assento rodoviário executivo escultural:
 * perfil anatômico extrudado com chanfros suaves para assento e encosto reclinado,
 * abas laterais de sustentação, apoio de cabeça integrado com capa em linho,
 * concha traseira estrutural, apoios de braço articulados e pedestal metálico.
 */
export function createSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Perfil lateral do assento ergonômico (extrudado ao longo de X, depois centralizado)
  const cushionShape = new THREE.Shape();
  cushionShape.moveTo(-0.22, 0.27);
  cushionShape.quadraticCurveTo(-0.25, 0.34, -0.21, 0.39); // borda frontal elevada para apoio das coxas
  cushionShape.quadraticCurveTo(0.0, 0.37, 0.2, 0.35);
  cushionShape.quadraticCurveTo(0.24, 0.34, 0.23, 0.27);
  cushionShape.closePath();

  const cushionGeo = new THREE.ExtrudeGeometry(cushionShape, {
    depth: 0.35,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 8,
  });
  cushionGeo.rotateY(-Math.PI / 2); // +X do perfil -> +Z (traseira), profundidade em -X
  cushionGeo.translate(0.175, 0, 0);
  parts.push(colored(cushionGeo, SEAT_PALETTE.cushion));

  // Abas laterais de sustentação do assento
  for (const s of [-1, 1]) {
    parts.push(colored(new RoundedBoxGeometry(0.06, 0.11, 0.43, 2, 0.025), SEAT_PALETTE.cushionBolster, T(s * 0.195, 0.34, -0.01)));
  }

  // 2. Perfil anatômico do encosto reclinado (curvatura lombar + ombros)
  const backShape = new THREE.Shape();
  backShape.moveTo(0.14, 0.35);
  backShape.quadraticCurveTo(0.11, 0.56, 0.155, 0.78);
  backShape.quadraticCurveTo(0.185, 0.98, 0.205, 1.15);
  backShape.quadraticCurveTo(0.25, 1.17, 0.275, 1.12);
  backShape.quadraticCurveTo(0.255, 0.85, 0.23, 0.58);
  backShape.quadraticCurveTo(0.22, 0.4, 0.2, 0.34);
  backShape.closePath();

  const backGeo = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.35,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.024,
    bevelSegments: 3,
    curveSegments: 10,
  });
  backGeo.rotateY(-Math.PI / 2);
  backGeo.translate(0.175, 0, 0);
  parts.push(colored(backGeo, SEAT_PALETTE.back));

  // Concha traseira em azul-marinho profundo (dá acabamento automotivo visto de trás)
  parts.push(colored(new RoundedBoxGeometry(0.41, 0.64, 0.045, 2, 0.02), SEAT_PALETTE.backShell, T(0, 0.72, 0.245, 0.11)));

  // Abas laterais ergonômicas do encosto (bolsters)
  for (const s of [-1, 1]) {
    parts.push(colored(new RoundedBoxGeometry(0.055, 0.52, 0.14, 2, 0.024), SEAT_PALETTE.cushionBolster, T(s * 0.205, 0.67, 0.155, 0.11)));
  }

  // 3. Apoio de cabeça anatômico integrado + capa clara de linho + filete âmbar
  parts.push(colored(new RoundedBoxGeometry(0.32, 0.18, 0.105, 3, 0.045), SEAT_PALETTE.headrest, T(0, 1.1, 0.225, 0.11)));
  parts.push(colored(new RoundedBoxGeometry(0.26, 0.022, 0.108, 1, 0.008), SEAT_PALETTE.headrestPiping, T(0, 1.015, 0.215, 0.11)));

  // 4. Apoios de braço esculturais com pivô metálico
  for (const s of [-1, 1]) {
    parts.push(colored(new RoundedBoxGeometry(0.048, 0.042, 0.34, 2, 0.018), SEAT_PALETTE.armrest, T(s * 0.21, 0.54, -0.02, -0.03)));
    parts.push(colored(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 10), SEAT_PALETTE.pedestal, T(s * 0.215, 0.51, 0.12, 0, 0, Math.PI / 2)));
  }

  // 5. Pedestal estrutural em alumínio escovado + base de fixação no piso
  parts.push(colored(new RoundedBoxGeometry(0.11, 0.26, 0.14, 2, 0.02), SEAT_PALETTE.pedestal, T(0, 0.14, 0.04)));
  parts.push(colored(new RoundedBoxGeometry(0.24, 0.028, 0.24, 1, 0.008), '#1a232e', T(0, 0.014, 0.04)));
  parts.push(colored(new RoundedBoxGeometry(0.38, 0.04, 0.26, 1, 0.01), PALETTE.brand900, T(0, 0.26, 0.02)));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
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
      new V(0.37, -0.158),
      new V(0.455, -0.148),
      new V(0.496, -0.125),
      new V(0.511, -0.108),
      ...tread,
      new V(0.511, 0.108),
      new V(0.496, 0.125),
      new V(0.455, 0.148),
      new V(0.37, 0.158),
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

export { RoundedBoxGeometry };
