import * as THREE from 'three';

/** Raio do globo (unidades da cena). Todo o resto é proporcional a ele. */
export const GLOBE_RADIUS = 1;
/** Elevação da rota sobre a superfície: o bastante para não brigar com a textura (z-fighting), sem "flutuar". */
export const ROUTE_LIFT = 0.0035;

const DEG = Math.PI / 180;

export interface LatLon {
  lat: number;
  lon: number;
}

/**
 * Latitude/longitude → ponto da esfera, na mesma convenção do `SphereGeometry` do three.js
 * (textura equirretangular: lon -180 na borda esquerda, lon 0 em +X). Assim a rota cai exatamente sobre o mapa.
 */
export function latLonToVector({ lat, lon }: LatLon, radius = GLOBE_RADIUS, out = new THREE.Vector3()): THREE.Vector3 {
  const theta = (90 - lat) * DEG;
  const phi = (lon + 180) * DEG;
  return out.set(-radius * Math.cos(phi) * Math.sin(theta), radius * Math.cos(theta), radius * Math.sin(phi) * Math.sin(theta));
}

/**
 * Trajeto conceitual (sul → nordeste do Brasil) por pontos de passagem no interior, para a linha ficar sobre terra firme
 * na resolução da textura. É uma ilustração da ideia da plataforma, não uma linha real de operação.
 */
export const ROUTE_WAYPOINTS: readonly LatLon[] = [
  { lat: -30.03, lon: -51.23 },
  { lat: -25.43, lon: -49.27 },
  { lat: -23.55, lon: -46.63 },
  { lat: -19.92, lon: -43.94 },
  { lat: -14.86, lon: -40.84 },
  { lat: -12.27, lon: -38.97 },
  { lat: -10.0, lon: -37.2 },
  { lat: -7.23, lon: -35.88 },
  { lat: -5.19, lon: -37.34 },
  { lat: -3.8, lon: -38.55 },
];

export interface RouteSample {
  position: THREE.Vector3;
  /** Direção de avanço (unitária, tangente à esfera). */
  tangent: THREE.Vector3;
  /** Normal da superfície (unitária, para fora). */
  normal: THREE.Vector3;
}

/**
 * Rota sobre a esfera, parametrizada por comprimento de arco (u ∈ [0, 1]). A velocidade do ônibus em u é, portanto,
 * uniforme no espaço, qualquer que seja a densidade dos pontos de passagem.
 */
export class GlobeRoute {
  readonly total: number;
  private readonly pts: Float32Array;
  private readonly cum: Float32Array;
  private readonly count: number;

  constructor(waypoints: readonly LatLon[] = ROUTE_WAYPOINTS, readonly radius = GLOBE_RADIUS + ROUTE_LIFT, samples = 720) {
    // Catmull-Rom centrípeta sobre os vetores unitários dos pontos de passagem; cada amostra volta para a esfera.
    const curve = new THREE.CatmullRomCurve3(
      waypoints.map((w) => latLonToVector(w, 1)),
      false,
      'centripetal',
    );
    this.count = samples;
    this.pts = new Float32Array(samples * 3);
    this.cum = new Float32Array(samples);
    const p = new THREE.Vector3();
    const prev = new THREE.Vector3();
    for (let i = 0; i < samples; i++) {
      curve.getPoint(i / (samples - 1), p).normalize().multiplyScalar(radius);
      this.pts.set([p.x, p.y, p.z], i * 3);
      this.cum[i] = i === 0 ? 0 : this.cum[i - 1] + p.distanceTo(prev);
      prev.copy(p);
    }
    this.total = this.cum[samples - 1];
  }

  /** Posição, tangente e normal em `u` (comprimento de arco normalizado, 0…1). */
  sample(u: number, out?: RouteSample): RouteSample {
    const res = out ?? { position: new THREE.Vector3(), tangent: new THREE.Vector3(), normal: new THREE.Vector3() };
    this.positionAt(Math.min(1, Math.max(0, u)), res.position);
    res.normal.copy(res.position).normalize();
    // tangente por diferença central (janela em comprimento de arco), projetada no plano tangente
    const eps = 0.012;
    const a = this.positionAt(Math.max(0, u - eps), new THREE.Vector3());
    const b = this.positionAt(Math.min(1, u + eps), new THREE.Vector3());
    res.tangent.copy(b).sub(a);
    res.tangent.addScaledVector(res.normal, -res.tangent.dot(res.normal)).normalize();
    return res;
  }

  private positionAt(u: number, out: THREE.Vector3): THREE.Vector3 {
    const target = u * this.total;
    let lo = 0;
    let hi = this.count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= target) lo = mid;
      else hi = mid;
    }
    const span = this.cum[hi] - this.cum[lo] || 1;
    const k = (target - this.cum[lo]) / span;
    const i = lo * 3;
    const j = hi * 3;
    out.set(
      this.pts[i] + (this.pts[j] - this.pts[i]) * k,
      this.pts[i + 1] + (this.pts[j + 1] - this.pts[i + 1]) * k,
      this.pts[i + 2] + (this.pts[j + 2] - this.pts[i + 2]) * k,
    );
    // a interpolação linear encurta a corda: devolve o ponto à esfera
    return out.normalize().multiplyScalar(this.radius);
  }
}

export interface Ribbon {
  positions: Float32Array;
  indices: Uint32Array;
  /** Número de segmentos (cada um com 6 índices): base do `setDrawRange` para revelar a rota aos poucos. */
  segments: number;
}

/**
 * Faixa achatada que "abraça" a esfera (dois vértices por amostra, afastados lateralmente na tangente à superfície).
 * Ao contrário de um tubo, parece pintada no mapa, como a linha de rota de um app de navegação, e os índices
 * crescem na ordem do percurso, o que permite revelar o trajeto com `setDrawRange`.
 */
export function buildRibbon(route: GlobeRoute, width: number, segments = 360): Ribbon {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const indices = new Uint32Array(segments * 6);
  const s = route.sample(0);
  const side = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    route.sample(i / segments, s);
    side.crossVectors(s.normal, s.tangent).normalize().multiplyScalar(width / 2);
    const a = i * 6;
    positions.set([s.position.x - side.x, s.position.y - side.y, s.position.z - side.z], a);
    positions.set([s.position.x + side.x, s.position.y + side.y, s.position.z + side.z], a + 3);
    if (i < segments) {
      const v = i * 2;
      indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
    }
  }
  return { positions, indices, segments };
}
