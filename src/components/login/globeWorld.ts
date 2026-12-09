import * as THREE from 'three';
import { BUS_LENGTH, createMiniBus } from './miniBus';
import { GLOBE_RADIUS, GlobeRoute, ROUTE_LIFT, buildRibbon, type RouteSample } from './globeGeo';
import { CYCLE_MS, STILL_MS, getJourneyState, type LoopClock } from './journeyLoop';
import type { StageLayout } from './stageLayout';

/** Cores da cena: os tokens da marca (index.css / palette.ts) mais os azuis de espaço do brief do login. */
export const SCENE_COLORS = {
  space: '#050d1b',
  navy: '#0a1630',
  atmosphere: '#2f7fc4',
  cyan: '#13a6b5',
  cyanLight: '#7fe0ea',
  amber: '#f2a900',
} as const;

export interface WorldTextures {
  day: THREE.Texture;
  ocean: THREE.Texture;
}

export interface WorldOptions {
  textures: WorldTextures;
  compact: boolean;
}

export interface WorldUpdate {
  clock: LoopClock;
  reducedMotion: boolean;
}

export interface GlobeWorld {
  root: THREE.Group;
  /** O ônibus (grupo posicionado sobre a rota a cada `update`). */
  bus: THREE.Object3D;
  /** Posiciona o globo e gira a rota para a direção de foco do enquadramento atual. */
  setLayout: (layout: StageLayout) => void;
  update: (u: WorldUpdate) => void;
  dispose: () => void;
}

const SUN = new THREE.Vector3(-2.4, 1.7, 3.6).normalize();
const SWAY_YAW = 0.085; // rad
const SWAY_PITCH = 0.022;
const PULSE_MS = 2600;
const BUS_LEAN = 0.62;
/** O ônibus para com o focinho no marcador (e sai com a traseira na origem), não com o centro em cima dele. */
const END_MARGIN = BUS_LENGTH * 0.5;

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** Halo atmosférico: brilho que sai da borda da Terra (casca por trás) e um leve reflexo na borda (casca por cima). */
function createAtmosphere(radius: number, side: THREE.Side, strength: number, power: number, rim: 'outer' | 'inner'): THREE.ShaderMaterial {
  const rimDot = Math.sqrt(1 - 1 / (radius * radius));
  return new THREE.ShaderMaterial({
    side,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(SCENE_COLORS.atmosphere) },
      uSun: { value: SUN.clone() },
      uStrength: { value: strength },
      uPower: { value: power },
      uRim: { value: rimDot },
      uInner: { value: rim === 'inner' ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform vec3 uSun;
      uniform float uStrength; uniform float uPower; uniform float uRim; uniform float uInner;
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        float d = abs(dot(normalize(vN), normalize(vV)));
        float f = uInner > 0.5 ? pow(1.0 - d, uPower) : pow(clamp(d / uRim, 0.0, 1.0), uPower);
        float lit = mix(0.28, 1.0, smoothstep(-0.35, 0.55, dot(normalize(vW), uSun)));
        gl_FragColor = vec4(uColor * f * lit * uStrength, 1.0);
      }`,
  });
}

/** Marcador de destino no estilo dos apps de mapa: gota âmbar com miolo claro, desenhada em canvas (sem arquivo). */
function createPinTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = 80;
  const cy = 72;
  const r = 56;
  ctx.beginPath();
  ctx.moveTo(cx, 196);
  ctx.bezierCurveTo(cx - 12, 170, cx - r, 128, cx - r, cy);
  ctx.arc(cx, cy, r, Math.PI, 0, false);
  ctx.bezierCurveTo(cx + r, 128, cx + 12, 170, cx, 196);
  ctx.closePath();
  const fill = ctx.createLinearGradient(0, 16, 0, 196);
  fill.addColorStop(0, '#ffc533');
  fill.addColorStop(1, '#e09a00');
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#08172e';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 21, 0, Math.PI * 2);
  ctx.fillStyle = '#fff8e6';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#08172e';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function flatMaterial(color: string, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/**
 * Constrói a cena do login como objetos three puros (sem React): Terra, atmosfera, estrelas, rota, ônibus e marcadores.
 * O React só monta `root` e chama `update` a cada frame; assim a cena é independente de re-renderizações,
 * e `dispose` libera tudo de uma vez.
 */
export function createGlobeWorld({ textures, compact }: WorldOptions): GlobeWorld {
  const root = new THREE.Group();
  const globe = new THREE.Group();
  root.add(globe);

  const disposables: Array<{ dispose: () => void }> = [];
  const own = <T extends { dispose: () => void }>(o: T): T => (disposables.push(o), o);

  // ── Estrelas: poucas, fixas, de brilho variado (determinísticas: sempre o mesmo céu)
  {
    const rnd = mulberry32(20261209);
    const n = compact ? 220 : 380;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const tint = new THREE.Color('#cfe1ff');
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const rr = 40;
      pos.set([rr * s * Math.cos(a), rr * u, rr * s * Math.sin(a)], i * 3);
      const b = 0.25 + Math.pow(rnd(), 3) * 0.75;
      col.set([tint.r * b, tint.g * b, tint.b * b], i * 3);
    }
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = own(new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
    const stars = new THREE.Points(geo, mat);
    stars.renderOrder = -10;
    stars.frustumCulled = false;
    root.add(stars);
  }

  // ── Luzes: sol rasante vindo da esquerda (dá volume e deixa o lado direito no escuro) + preenchimento azul
  const sun = new THREE.DirectionalLight('#fff4e0', 3.4);
  sun.position.copy(SUN).multiplyScalar(10);
  root.add(sun);
  root.add(new THREE.AmbientLight('#35609a', 1.7));

  // ── Terra
  const seg = compact ? [64, 44] : [96, 64];
  const earthGeo = own(new THREE.SphereGeometry(GLOBE_RADIUS, seg[0], seg[1]));
  const earthMat = own(
    new THREE.MeshPhongMaterial({
      map: textures.day,
      color: new THREE.Color(1.3, 1.3, 1.3),
      specularMap: textures.ocean,
      specular: new THREE.Color('#2a4a73'),
      shininess: 48,
    }),
  );
  globe.add(new THREE.Mesh(earthGeo, earthMat));

  const atmoGeoOuter = own(new THREE.SphereGeometry(1.085, 64, 40));
  const atmoGeoInner = own(new THREE.SphereGeometry(1.012, 64, 40));
  globe.add(new THREE.Mesh(atmoGeoOuter, own(createAtmosphere(1.085, THREE.BackSide, 1.0, 2.4, 'outer'))));
  globe.add(new THREE.Mesh(atmoGeoInner, own(createAtmosphere(1.012, THREE.FrontSide, 0.3, 5.0, 'inner'))));

  // ── Rota: linha prevista (fina, apagada) e trecho já percorrido (acende atrás do ônibus)
  const route = new GlobeRoute();
  const planned = buildRibbon(route, 0.012);
  const plannedGlow = buildRibbon(route, 0.024);

  const makeRibbonMesh = (rb: ReturnType<typeof buildRibbon>, mat: THREE.Material, order: number) => {
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(rb.positions, 3));
    geo.setIndex(new THREE.BufferAttribute(rb.indices, 1));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    globe.add(mesh);
    return mesh;
  };

  makeRibbonMesh(plannedGlow, own(flatMaterial(SCENE_COLORS.cyan, 0.1)), 1);
  makeRibbonMesh(planned, own(flatMaterial(SCENE_COLORS.cyanLight, 0.55)), 2);
  const trailGlow = makeRibbonMesh(plannedGlow, own(flatMaterial(SCENE_COLORS.cyan, 0.32)), 3);
  const trail = makeRibbonMesh(planned, own(flatMaterial('#d8fbff', 0.95)), 4);

  // ── Marcadores
  const surfaceZ = new THREE.Vector3(0, 0, 1);
  const origin = route.sample(0);
  const dest = route.sample(1);

  const originGroup = new THREE.Group();
  originGroup.position.copy(origin.position).addScaledVector(origin.normal, 0.0006);
  originGroup.quaternion.setFromUnitVectors(surfaceZ, origin.normal);
  originGroup.add(new THREE.Mesh(own(new THREE.RingGeometry(0.016, 0.022, 40)), own(flatMaterial(SCENE_COLORS.cyanLight, 0.9))));
  originGroup.add(new THREE.Mesh(own(new THREE.CircleGeometry(0.0095, 28)), own(flatMaterial('#ffffff', 1))));
  globe.add(originGroup);

  const destGroup = new THREE.Group();
  destGroup.position.copy(dest.position).addScaledVector(dest.normal, 0.0006);
  destGroup.quaternion.setFromUnitVectors(surfaceZ, dest.normal);
  destGroup.add(new THREE.Mesh(own(new THREE.CircleGeometry(0.012, 28)), own(flatMaterial(SCENE_COLORS.amber, 0.95))));
  const pulseMat = own(flatMaterial(SCENE_COLORS.amber, 0.8));
  const pulse = new THREE.Mesh(own(new THREE.RingGeometry(0.92, 1, 48)), pulseMat);
  const arrivalMat = own(flatMaterial('#ffffff', 0.9));
  const arrivalRing = new THREE.Mesh(own(new THREE.RingGeometry(0.94, 1, 48)), arrivalMat);
  destGroup.add(pulse, arrivalRing);
  globe.add(destGroup);

  const pinTex = createPinTexture();
  let pin: THREE.Sprite | null = null;
  if (pinTex) {
    own(pinTex);
    const pinMat = own(new THREE.SpriteMaterial({ map: pinTex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
    pin = new THREE.Sprite(pinMat);
    pin.center.set(0.5, 0.02);
    pin.scale.set(0.108, 0.135, 1);
    pin.renderOrder = 10;
    globe.add(pin);
  }

  // ── Ônibus
  const bus = createMiniBus();
  own(bus);
  globe.add(bus.group);
  const busScale = bus.group.scale.x;

  // ── Estado reutilizado a cada frame (sem alocações no laço)
  const sample: RouteSample = { position: new THREE.Vector3(), tangent: new THREE.Vector3(), normal: new THREE.Vector3() };
  const fwd = new THREE.Vector3();
  const side = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const pinWorld = new THREE.Vector3();
  const invGlobe = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const baseQ = new THREE.Quaternion();
  const swayQ = new THREE.Quaternion();
  const swayYaw = new THREE.Quaternion();
  const swayPitch = new THREE.Quaternion();
  const AXIS_Y = new THREE.Vector3(0, 1, 0);
  const AXIS_X = new THREE.Vector3(1, 0, 0);
  const midDir = route.sample(0.5).position.clone().normalize();
  const u0 = END_MARGIN / route.total;
  const u1 = 1 - END_MARGIN / route.total;
  let lastTrail = -1;

  globe.quaternion.copy(baseQ.setFromUnitVectors(midDir, new THREE.Vector3(0.1, 0, 0.995).normalize()));

  function setLayout(layout: StageLayout) {
    globe.position.y = layout.globeY;
    baseQ.setFromUnitVectors(midDir, new THREE.Vector3(...layout.focus).normalize());
  }

  function update({ clock, reducedMotion }: WorldUpdate) {
    const elapsed = reducedMotion ? STILL_MS : clock.elapsed;
    const state = getJourneyState(elapsed);

    // O globo oscila devagar (período = 2 ciclos, então o conjunto todo se repete sem deriva)
    if (reducedMotion) {
      globe.quaternion.copy(baseQ);
    } else {
      const k = ((clock.cycles % 2) * CYCLE_MS + clock.elapsed) / (2 * CYCLE_MS);
      swayYaw.setFromAxisAngle(AXIS_Y, Math.sin(k * Math.PI * 2) * SWAY_YAW);
      swayPitch.setFromAxisAngle(AXIS_X, Math.cos(k * Math.PI * 2) * SWAY_PITCH);
      swayQ.copy(swayYaw).multiply(swayPitch);
      globe.quaternion.copy(swayQ).multiply(baseQ);
    }

    // Ônibus: posição e tangente da rota, girado sobre a normal pelo `heading` (meia-volta nas pontas)
    route.sample(u0 + (u1 - u0) * state.progress, sample);
    side.crossVectors(sample.normal, sample.tangent);
    fwd.copy(sample.tangent).multiplyScalar(Math.cos(state.heading)).addScaledVector(side, Math.sin(state.heading)).normalize();
    // Vista de cima o ônibus vira um retângulo: inclina o "para cima" dele um pouco rumo ao alto da tela, de modo que a
    // lateral e a frente apareçam. Em miniatura (poucos pixels) isso lê como ônibus; não há rodas flutuando.
    up.copy(AXIS_Y).applyQuaternion(invGlobe.copy(globe.quaternion).invert()).multiplyScalar(BUS_LEAN).add(sample.normal).normalize();
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    right.crossVectors(up, fwd).normalize();
    basis.makeBasis(right, up, fwd);
    bus.group.quaternion.setFromRotationMatrix(basis);
    bus.group.position.copy(sample.position).addScaledVector(sample.normal, 0.0004);
    const intro = reducedMotion ? 1 : easeOutCubic(clock.activeMs / 900);
    bus.group.visible = intro > 0.002;
    bus.group.scale.setScalar(busScale * Math.max(intro, 0.001));

    // Rota percorrida: revela até o ônibus (e recolhe junto com ele na volta)
    const count = Math.floor((u0 + (u1 - u0) * state.progress) * planned.segments) * 6;
    if (count !== lastTrail) {
      trail.geometry.setDrawRange(0, count);
      trailGlow.geometry.setDrawRange(0, count);
      lastTrail = count;
    }

    // Destino: pulsação contínua do anel e um salto curto do pino quando o ônibus chega
    const ms = reducedMotion ? 0 : clock.activeMs;
    const ph = (ms % PULSE_MS) / PULSE_MS;
    pulse.scale.setScalar(reducedMotion ? 0.036 : 0.016 + 0.06 * ph);
    pulseMat.opacity = reducedMotion ? 0.55 : 0.75 * Math.pow(1 - ph, 1.6);

    const since = state.sinceArrival;
    const burst = since > 0 ? Math.min(1, since / 1400) : 0;
    arrivalRing.scale.setScalar(0.014 + 0.1 * easeOutCubic(burst));
    arrivalMat.opacity = burst > 0 && burst < 1 ? 0.85 * (1 - burst) : 0;
    arrivalRing.visible = arrivalMat.opacity > 0.01;

    if (pin) {
      const hopT = Math.min(1, since / 950);
      const hop = since > 0 && hopT < 1 ? 0.034 * Math.pow(1 - hopT, 1.6) * Math.abs(Math.sin(hopT * Math.PI * 3)) : 0;
      pin.position.copy(dest.position).addScaledVector(dest.normal, ROUTE_LIFT + hop);
      // sem teste de profundidade (para ficar acima do ônibus), então esconde o pino quando o destino vira para trás do globo
      pinWorld.copy(dest.normal).applyQuaternion(globe.quaternion);
      pin.visible = pinWorld.z > 0.06;
    }
  }

  function dispose() {
    disposables.forEach((d) => d.dispose());
    disposables.length = 0;
    root.clear();
  }

  setLayout({ fov: 30, globeY: 0, focus: [0.1, 0, 0.995], diameterPx: 400 });
  return { root, bus: bus.group, setLayout, update, dispose };
}

