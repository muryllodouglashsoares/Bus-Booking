import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from './palette';

function colored(source: THREE.BufferGeometry, hex: string, m?: THREE.Matrix4): THREE.BufferGeometry {
  // BoxGeometry é indexada e RoundedBoxGeometry não: normaliza para poder mesclar.
  const g = source.index ? source.toNonIndexed() : source;
  if (g !== source) source.dispose();
  if (m) g.applyMatrix4(m);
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

/** Tecido dos bancos: âmbar da marca (o amarelo dos bancos da referência), capa de cabeça em creme. */
const SEAT_FABRIC = { cushion: '#d9a021', back: '#c48d14', headrest: '#ece3c8' } as const;

const T = (x: number, y: number, z: number, rx = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(1, 1, 1));

/** Assento rodoviário com cantos arredondados, encosto levemente reclinado, abas laterais e apoio de cabeça. */
export function createSeatGeometry(): THREE.BufferGeometry {
  const parts = [
    colored(new THREE.BoxGeometry(0.3, 0.24, 0.28), '#0a1218', T(0, 0.12, 0.02)),
    colored(new RoundedBoxGeometry(0.42, 0.14, 0.46, 3, 0.055), SEAT_FABRIC.cushion, T(0, 0.33, 0)),
    colored(new RoundedBoxGeometry(0.42, 0.6, 0.11, 3, 0.05), SEAT_FABRIC.back, T(0, 0.74, 0.21, 0.1)),
    colored(new RoundedBoxGeometry(0.05, 0.42, 0.14, 1, 0.02), PALETTE.brand800, T(-0.215, 0.62, 0.15)),
    colored(new RoundedBoxGeometry(0.05, 0.42, 0.14, 1, 0.02), PALETTE.brand800, T(0.215, 0.62, 0.15)),
    // apoios de braço
    colored(new RoundedBoxGeometry(0.06, 0.05, 0.34, 1, 0.02), PALETTE.brand900, T(-0.2, 0.52, -0.02)),
    colored(new RoundedBoxGeometry(0.06, 0.05, 0.34, 1, 0.02), PALETTE.brand900, T(0.2, 0.52, -0.02)),
    // capa de cabeça clara, como nos rodoviários
    colored(new RoundedBoxGeometry(0.3, 0.15, 0.09, 2, 0.04), SEAT_FABRIC.headrest, T(0, 1.13, 0.235, 0.1)),
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

export interface WheelGeometries {
  tire: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  disc: THREE.BufferGeometry;
  bolt: THREE.BufferGeometry;
  vent: THREE.BufferGeometry;
}

/** Roda em coordenadas locais: eixo = +Y (para fora do ônibus), raio 0,5 m. */
export function createWheelGeometries(): WheelGeometries {
  const V = THREE.Vector2;
  const tread: THREE.Vector2[] = [];
  for (let i = 0; i < 5; i++) {
    const y0 = -0.09 + i * 0.036;
    tread.push(new V(0.515, y0), new V(0.515, y0 + 0.022), new V(0.504, y0 + 0.026), new V(0.504, y0 + 0.034));
  }
  const tire = new THREE.LatheGeometry(
    [new V(0.27, -0.15), new V(0.4, -0.15), new V(0.47, -0.138), new V(0.503, -0.11), new V(0.512, -0.095), ...tread, new V(0.512, 0.095), new V(0.503, 0.11), new V(0.47, 0.138), new V(0.4, 0.15), new V(0.27, 0.15)],
    40,
  );
  const rim = new THREE.LatheGeometry(
    [new V(0.0, 0.178), new V(0.05, 0.178), new V(0.075, 0.168), new V(0.09, 0.14), new V(0.105, 0.122), new V(0.2, 0.116), new V(0.262, 0.124), new V(0.288, 0.152), new V(0.302, 0.158), new V(0.304, 0.14), new V(0.29, 0.0), new V(0.29, -0.12)],
    40,
  );
  const disc = new THREE.LatheGeometry([new V(0, 0.1), new V(0.282, 0.1)], 24);
  const bolt = new THREE.CylinderGeometry(0.017, 0.017, 0.03, 8);
  const vent = new THREE.CircleGeometry(0.036, 12);
  vent.scale(1.9, 1, 1);
  vent.rotateX(-Math.PI / 2);
  return { tire, rim, disc, bolt, vent };
}

export { RoundedBoxGeometry };
