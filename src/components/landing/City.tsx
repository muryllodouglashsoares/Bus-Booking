import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGlowTexture } from './busMaterials';
import { STREET, buildCityGeometry, buildStreetFurniture, rng } from './cityGen';
import { createAsphaltTextures, createFacadeTextures, createShelterTotemTexture, createSidewalkTexture, createStopSignTexture } from './cityTextures';

/**
 * Ambiente urbano cinematográfico em hora azul:
 * asfalto com textura e rugosidade de rodagem, calçadas intertravadas com faixa tátil,
 * edificações em múltiplos níveis, árvores orgânicas com troncos ramificados e copas em camadas,
 * postes de LED, abrigo de vidro e aço com totem Rota Certa, semáforos e carros modernos.
 */

export interface CityApi {
  update: (travel: number, darkness: number) => void;
}

interface Props {
  compact: boolean;
  apiRef: MutableRefObject<CityApi | null>;
}

const LEN = 520;
const MID_Z = -25;
const CAR_WRAP = { min: -130, span: 260 };

function setMatrices(mesh: THREE.InstancedMesh | null, m: THREE.Matrix4[]): void {
  if (!mesh) return;
  m.forEach((x, i) => mesh.setMatrixAt(i, x));
  mesh.instanceMatrix.needsUpdate = true;
}

function Inst({
  geometry,
  material,
  matrices,
  colors,
  castShadow = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
  colors?: THREE.Color[];
  castShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    setMatrices(ref.current, matrices);
    if (colors && ref.current) {
      colors.forEach((c, i) => ref.current?.setColorAt(i, c));
      if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    }
  }, [matrices, colors]);
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} frustumCulled={false} castShadow={castShadow} />;
}

/** Veículos modernos de tráfego com capô escultural, cabine inclinada, rodas com aro metálico e barras de LED. */
function createCarGeometries(): { body: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const paint = (source: THREE.BufferGeometry, hex: string, m?: THREE.Matrix4): THREE.BufferGeometry => {
    const g = source.index ? source.toNonIndexed() : source;
    if (g !== source) source.dispose();
    if (m) g.applyMatrix4(m);
    if (g.hasAttribute('uv')) g.deleteAttribute('uv');
    const c = new THREE.Color(hex);
    const arr = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < arr.length; i += 3) [arr[i], arr[i + 1], arr[i + 2]] = [c.r, c.g, c.b];
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

  // Perfil lateral de sedã/crossover contemporâneo
  const hull = new THREE.Shape();
  hull.moveTo(-2.15, 0.28);
  hull.lineTo(-2.12, 0.62);
  hull.quadraticCurveTo(-1.85, 0.8, -1.08, 0.86);
  hull.quadraticCurveTo(-0.52, 1.32, 0.12, 1.36);
  hull.lineTo(1.05, 1.32);
  hull.quadraticCurveTo(1.65, 1.02, 2.08, 0.84);
  hull.lineTo(2.14, 0.34);
  hull.closePath();

  const mainShell = new THREE.ExtrudeGeometry(hull, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 8,
  });
  mainShell.rotateY(-Math.PI / 2);
  mainShell.translate(0.83, 0, 0);

  const wheel = (x: number, z: number) => [
    paint(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16), '#0b0e12', T(x, 0.34, z, 0, 0, Math.PI / 2)),
    paint(new THREE.CylinderGeometry(0.21, 0.21, 0.235, 14), '#aeb8c2', T(x, 0.34, z, 0, 0, Math.PI / 2)),
  ];

  const body = mergeGeometries([
    paint(mainShell, '#ffffff'),
    // Área envidraçada escurecida
    paint(new RoundedBoxGeometry(1.5, 0.4, 2.1, 2, 0.14), '#13202c', T(0, 1.11, 0.18)),
    // Teto na cor da carroceria
    paint(new RoundedBoxGeometry(1.42, 0.06, 1.55, 2, 0.025), '#ffffff', T(0, 1.34, 0.2)),
    ...wheel(-0.84, -1.35),
    ...wheel(0.84, -1.35),
    ...wheel(-0.84, 1.35),
    ...wheel(0.84, 1.35),
  ]);

  const lights = mergeGeometries([
    // Faróis dianteiros LED e barra DRL
    paint(new THREE.BoxGeometry(0.36, 0.09, 0.05), '#fff5dc', T(-0.58, 0.68, -2.18)),
    paint(new THREE.BoxGeometry(0.36, 0.09, 0.05), '#fff5dc', T(0.58, 0.68, -2.18)),
    // Barra traseira contínua em LED vermelho
    paint(new THREE.BoxGeometry(1.48, 0.08, 0.05), '#ff2a20', T(0, 0.78, 2.17)),
  ]);
  return { body, lights };
}

/** Árvore urbana orgânica: tronco com ramificação em 4 galhos + copa formada por 7 massas folhosas variadas. */
function createTreeGeometries(): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const prep = (source: THREE.BufferGeometry, m?: THREE.Matrix4, col?: string): THREE.BufferGeometry => {
    const g = source.index ? source.toNonIndexed() : source;
    if (g !== source) source.dispose();
    if (m) g.applyMatrix4(m);
    if (g.hasAttribute('uv')) g.deleteAttribute('uv');
    if (col) {
      const c = new THREE.Color(col);
      const n = g.getAttribute('position').count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]] = [c.r, c.g, c.b];
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    return g;
  };
  const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

  const trunkParts: THREE.BufferGeometry[] = [
    prep(new THREE.CylinderGeometry(0.11, 0.22, 2.5, 8), T(0, 1.25, 0)),
    prep(new THREE.CylinderGeometry(0.055, 0.1, 1.35, 7), T(0.32, 2.65, 0.14, 0.18, 0, -0.45)),
    prep(new THREE.CylinderGeometry(0.05, 0.095, 1.25, 7), T(-0.3, 2.55, -0.18, -0.22, 0, 0.44)),
    prep(new THREE.CylinderGeometry(0.048, 0.09, 1.15, 7), T(-0.1, 2.6, 0.34, 0.46, 0, 0.15)),
    prep(new THREE.CylinderGeometry(0.045, 0.085, 1.1, 7), T(0.14, 2.52, -0.32, -0.44, 0, -0.2)),
  ];
  const trunk = mergeGeometries(trunkParts, false);
  trunkParts.forEach((p) => p.dispose());

  // Copa orgânica composta por 7 aglomerados assimétricos de folhagem com variação tonal sutil
  const puffs: Array<[number, number, number, number, number, number, string]> = [
    [0, 3.85, 0, 1.35, 1.05, 1.35, '#9ab59f'],
    [0.72, 3.42, 0.35, 0.98, 0.82, 0.96, '#87a68e'],
    [-0.68, 3.35, -0.42, 0.95, 0.8, 0.98, '#7e9b84'],
    [-0.28, 3.52, 0.68, 0.92, 0.78, 0.9, '#a4bfa8'],
    [0.36, 3.46, -0.66, 0.9, 0.76, 0.92, '#82a088'],
    [0.18, 4.38, 0.12, 0.88, 0.72, 0.86, '#b0c9b4'],
    [-0.32, 4.2, -0.22, 0.78, 0.65, 0.8, '#95b29a'],
  ];
  const crownParts = puffs.map(([x, y, z, sx, sy, sz, col]) => {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const wobble = 0.9 + 0.16 * Math.sin(px * 4.3 + py * 3.9 + pz * 5.1);
      pos.setXYZ(i, px * wobble, py * wobble, pz * wobble);
    }
    geo.computeVertexNormals();
    return prep(geo, T(x, y, z, 0, x * 1.3, 0, sx, sy, sz), col);
  });
  const crown = mergeGeometries(crownParts, false);
  crownParts.forEach((p) => p.dispose());

  return { trunk, crown };
}

export default function City({ compact, apiRef }: Props) {
  const group = useRef<THREE.Group>(null);
  const carsBody = useRef<THREE.InstancedMesh>(null);
  const carsLights = useRef<THREE.InstancedMesh>(null);

  const data = useMemo(() => {
    const geo = buildCityGeometry();
    const furniture = buildStreetFurniture(compact);
    const facadeTex = createFacadeTextures();
    const glow = createGlowTexture();
    const asphalt = createAsphaltTextures();
    asphalt.map.repeat.set(14.5 / 8, LEN / 8);
    asphalt.roughness.repeat.set(14.5 / 8, LEN / 8);
    const walk = createSidewalkTexture();
    walk.repeat.set(4 / 2, LEN / 2);
    const cars = createCarGeometries();
    const tree = createTreeGeometries();
    const stopSign = createStopSignTexture();
    const totemTex = createShelterTotemTexture();
    return { geo, furniture, facadeTex, glow, asphalt, walk, cars, tree, stopSign, totemTex };
  }, [compact]);

  const mats = useMemo(() => {
    const facades = data.facadeTex.map(
      (t) => new THREE.MeshLambertMaterial({ map: t.map, emissiveMap: t.emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.65, vertexColors: true }),
    );
    return {
      facades,
      details: new THREE.MeshLambertMaterial({ vertexColors: true }),
      shop: new THREE.MeshBasicMaterial({ vertexColors: true, color: '#cfcfcf' }),
      road: new THREE.MeshStandardMaterial({
        map: data.asphalt.map,
        roughnessMap: data.asphalt.roughness,
        roughness: 0.85,
        metalness: 0.06,
        color: '#b6c0c8',
        envMapIntensity: 0.45,
      }),
      walk: new THREE.MeshStandardMaterial({ map: data.walk, color: '#c4cdd6', roughness: 0.9, metalness: 0.02 }),
      curb: new THREE.MeshStandardMaterial({ color: '#7d8893', roughness: 0.85 }),
      tactile: new THREE.MeshStandardMaterial({ color: '#d4a32a', roughness: 0.8 }),
      ground: new THREE.MeshLambertMaterial({ color: '#0c1620' }),
      grass: new THREE.MeshLambertMaterial({ color: '#142b1d' }),
      white: new THREE.MeshBasicMaterial({ color: '#ced6dc' }),
      yellow: new THREE.MeshBasicMaterial({ color: '#dba92c' }),
      stud: new THREE.MeshBasicMaterial({ color: '#ffe5a3', toneMapped: false }),
      pole: new THREE.MeshStandardMaterial({ color: '#242d36', roughness: 0.52, metalness: 0.58 }),
      lampHead: new THREE.MeshBasicMaterial({ color: '#ffe5b0', toneMapped: false }),
      halo: new THREE.PointsMaterial({
        map: data.glow,
        color: '#ffcf8f',
        size: 3.1,
        sizeAttenuation: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.82,
        toneMapped: false,
      }),
      pool: new THREE.MeshBasicMaterial({
        map: data.glow,
        color: '#ffc67d',
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
      trunk: new THREE.MeshStandardMaterial({ color: '#382a20', roughness: 0.92 }),
      leaves: new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.86, metalness: 0.02 }),
      grate: new THREE.MeshStandardMaterial({ color: '#1e262e', roughness: 0.6, metalness: 0.4 }),
      car: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.42, envMapIntensity: 1.05 }),
      carLights: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      signal: new THREE.MeshBasicMaterial({ color: '#ff3b2f', toneMapped: false }),
      signalDim: new THREE.MeshBasicMaterial({ color: '#16241a' }),
      signalGreen: new THREE.MeshBasicMaterial({ color: '#35e07a', toneMapped: false }),
      sign: new THREE.MeshLambertMaterial({ color: '#1d4488' }),
      shelter: new THREE.MeshStandardMaterial({ color: '#18212d', roughness: 0.45, metalness: 0.68 }),
      shelterGlass: new THREE.MeshPhysicalMaterial({
        color: '#9db7d6',
        roughness: 0.06,
        metalness: 0,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        clearcoat: 0.8,
      }),
      wood: new THREE.MeshStandardMaterial({ color: '#6b492e', roughness: 0.78 }),
      stopSign: new THREE.MeshBasicMaterial({ map: data.stopSign, color: '#cbd5e8' }),
      totem: new THREE.MeshBasicMaterial({ map: data.totemTex, toneMapped: false }),
    };
  }, [data]);

  const shared = useMemo(() => {
    const m4 = () => new THREE.Matrix4();
    const { lamps, trees } = data.furniture;
    const poleM: THREE.Matrix4[] = [];
    const armM: THREE.Matrix4[] = [];
    const headM: THREE.Matrix4[] = [];
    const poolM: THREE.Matrix4[] = [];
    const heads: number[] = [];
    for (const l of lamps) {
      poleM.push(m4().makeTranslation(l.x, 3.8, l.z));
      armM.push(m4().compose(new THREE.Vector3(l.x + l.dir * 0.95, 7.62, l.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, l.dir * -0.06)), new THREE.Vector3(1, 1, 1)));
      headM.push(m4().makeTranslation(l.x + l.dir * 1.9, 7.55, l.z));
      poolM.push(m4().makeRotationX(-Math.PI / 2).setPosition(l.x + l.dir * 2.6, 0.03, l.z));
      heads.push(l.x + l.dir * 1.9, 7.42, l.z);
    }

    const treeM: THREE.Matrix4[] = [];
    const grateM: THREE.Matrix4[] = [];
    const crownC: THREE.Color[] = [];
    const greens = ['#1f4f35', '#27593c', '#1c4431', '#2f6142', '#22523e'];
    for (const t of trees) {
      treeM.push(
        m4().compose(
          new THREE.Vector3(t.x, 0.14, t.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.r, 0)),
          new THREE.Vector3(t.s, t.s, t.s),
        ),
      );
      grateM.push(m4().makeTranslation(t.x, 0.15, t.z));
      crownC.push(new THREE.Color(greens[Math.floor((t.r * 7) % greens.length)]));
    }

    const zebraM: THREE.Matrix4[] = [];
    for (const z of [-46, 38]) for (let x = -8.4; x < 5.2; x += 1.0) zebraM.push(m4().makeTranslation(x, 0.022, z));

    const dashM: THREE.Matrix4[] = [];
    const studM: THREE.Matrix4[] = [];
    for (const x of [1.75, -5.4]) {
      for (let z = -280; z < 230; z += 6) {
        dashM.push(m4().makeTranslation(x, 0.022, z));
        studM.push(m4().makeTranslation(x, 0.026, z + 3));
      }
    }

    const signals: Array<[number, number, boolean]> = [
      [5.9, -49, true],
      [-9.5, -43, true],
      [5.9, 35, false],
      [-9.5, 41, false],
    ];
    return { poleM, armM, headM, poolM, heads: new Float32Array(heads), treeM, grateM, crownC, zebraM, dashM, studM, signals };
  }, [data]);

  const carData = useMemo(() => {
    const r = rng(303);
    const list: Array<{ x: number; z0: number; k: number; dir: 1 | -1; color: THREE.Color }> = [];
    const palette = ['#cfd6de', '#1b2633', '#8c2828', '#254a8a', '#c29927', '#383e47', '#e0e4e8', '#3c6b50'];
    const pick = () => new THREE.Color(palette[Math.floor(r() * palette.length)]);
    for (let i = 0; i < 6; i++) list.push({ x: -3.6, z0: -120 + i * 38 + r() * 12, k: 1.85, dir: 1, color: pick() });
    for (let i = 0; i < 4; i++) list.push({ x: -7.1, z0: -100 + i * 55 + r() * 14, k: 1.7, dir: 1, color: pick() });
    for (const z0 of [-80, 42, 100]) list.push({ x: 3.5, z0, k: 0.55, dir: -1, color: pick() });
    return list;
  }, []);

  useLayoutEffect(() => {
    const body = carsBody.current;
    if (!body) return;
    carData.forEach((c, i) => body.setColorAt(i, c.color));
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
  }, [carData]);

  useEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const placeCars = (travel: number): void => {
      carData.forEach((c, i) => {
        const z = CAR_WRAP.min + ((((c.z0 + c.k * travel - CAR_WRAP.min) % CAR_WRAP.span) + CAR_WRAP.span) % CAR_WRAP.span);
        pos.set(c.x, 0, z);
        q.setFromAxisAngle(up, c.dir === 1 ? Math.PI : 0);
        m.compose(pos, q, one);
        carsBody.current?.setMatrixAt(i, m);
        carsLights.current?.setMatrixAt(i, m);
      });
      if (carsBody.current) carsBody.current.instanceMatrix.needsUpdate = true;
      if (carsLights.current) carsLights.current.instanceMatrix.needsUpdate = true;
    };
    placeCars(0);
    apiRef.current = {
      update: (travel, darkness) => {
        if (group.current) group.current.position.z = travel;
        placeCars(travel);
        mats.facades.forEach((f) => (f.emissiveIntensity = 0.58 + 0.5 * darkness));
        mats.shop.color.setScalar(0.42 + 0.28 * darkness);
        mats.halo.opacity = 0.65 + 0.28 * darkness;
        mats.pool.opacity = 0.1 + 0.18 * darkness;
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, carData, mats]);

  useEffect(
    () => () => {
      data.geo.facades.forEach((g) => g.dispose());
      data.geo.details.dispose();
      data.geo.shopGlow.dispose();
      data.cars.body.dispose();
      data.cars.lights.dispose();
      data.tree.trunk.dispose();
      data.tree.crown.dispose();
      data.facadeTex.forEach((t) => {
        t.map.dispose();
        t.emissive.dispose();
      });
      [data.glow, data.asphalt.map, data.asphalt.roughness, data.walk, data.stopSign, data.totemTex].forEach((t) => t.dispose());
      Object.values(mats).forEach((m) => (Array.isArray(m) ? m.forEach((x) => x.dispose()) : m.dispose()));
    },
    [data, mats],
  );

  const g = useMemo(
    () => ({
      pole: new THREE.CylinderGeometry(0.055, 0.095, 7.6, 10),
      arm: new THREE.BoxGeometry(1.9, 0.065, 0.065),
      head: new RoundedBoxGeometry(0.86, 0.1, 0.32, 2, 0.03),
      pool: new THREE.PlaneGeometry(8.5, 8.5),
      grate: new THREE.BoxGeometry(1.2, 0.03, 1.2),
      zebra: new THREE.BoxGeometry(0.5, 0.02, 3.2),
      dash: new THREE.BoxGeometry(0.12, 0.02, 2.4),
      stud: new THREE.BoxGeometry(0.1, 0.018, 0.1),
      sigPole: new THREE.CylinderGeometry(0.055, 0.065, 4.4, 10),
      sigBox: new RoundedBoxGeometry(0.3, 0.95, 0.3, 2, 0.04),
      sigDot: new THREE.SphereGeometry(0.085, 10, 8),
      signPlate: new THREE.CircleGeometry(0.4, 24),
      signPole: new THREE.CylinderGeometry(0.04, 0.04, 2.4, 8),
      shelterRoof: new RoundedBoxGeometry(1.85, 0.08, 3.8, 2, 0.03),
      shelterPost: new THREE.CylinderGeometry(0.045, 0.045, 2.55, 10),
      shelterPane: new THREE.BoxGeometry(0.025, 1.95, 3.4),
      benchSeat: new RoundedBoxGeometry(0.46, 0.055, 2.1, 2, 0.02),
      benchBack: new RoundedBoxGeometry(0.045, 0.42, 2.1, 2, 0.015),
      shelterLamp: new THREE.BoxGeometry(0.18, 0.03, 2.2),
      totemBox: new RoundedBoxGeometry(0.16, 2.2, 0.65, 2, 0.03),
      totemFace: new THREE.PlaneGeometry(0.56, 1.15),
      stopPlate: new THREE.BoxGeometry(0.5, 0.75, 0.04),
    }),
    [],
  );
  useEffect(() => () => Object.values(g).forEach((x) => x.dispose()), [g]);

  const f = STREET;
  const haloGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(shared.heads, 3));
    return geo;
  }, [shared]);
  useEffect(() => () => haloGeo.dispose(), [haloGeo]);

  const cx = (f.roadLeft + f.roadRight) / 2;
  const cw = f.roadRight - f.roadLeft;

  return (
    <>
      <group ref={group}>
        {/* Chão, via asfáltica com rugosidade, calçadas, meios-fios e faixa tátil */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, MID_Z]} material={mats.ground}>
          <planeGeometry args={[500, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, MID_Z]} material={mats.road} receiveShadow>
          <planeGeometry args={[cw, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(f.roadRight + f.sidewalkRight) / 2, 0.14, MID_Z]} material={mats.walk} receiveShadow>
          <planeGeometry args={[f.sidewalkRight - f.roadRight, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(f.roadLeft + f.sidewalkLeft) / 2, 0.14, MID_Z]} material={mats.walk} receiveShadow>
          <planeGeometry args={[f.roadLeft - f.sidewalkLeft, LEN]} />
        </mesh>
        <mesh position={[f.roadRight + 0.1, 0.07, MID_Z]} material={mats.curb} receiveShadow>
          <boxGeometry args={[0.2, 0.14, LEN]} />
        </mesh>
        <mesh position={[f.roadLeft - 0.1, 0.07, MID_Z]} material={mats.curb} receiveShadow>
          <boxGeometry args={[0.2, 0.14, LEN]} />
        </mesh>
        {/* Faixa tátil discreta ao longo do embarque */}
        <mesh position={[f.roadRight + 0.48, 0.143, MID_Z]} material={mats.tactile}>
          <boxGeometry args={[0.22, 0.008, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(f.sidewalkRight + 17) / 2, 0.03, MID_Z]} material={mats.grass}>
          <planeGeometry args={[17 - f.sidewalkRight, LEN]} />
        </mesh>

        {/* Sinalização horizontal e tachões refletivos */}
        {[-2.0, -1.84].map((x) => (
          <mesh key={x} position={[x, 0.022, MID_Z]} material={mats.yellow}>
            <boxGeometry args={[0.09, 0.02, LEN]} />
          </mesh>
        ))}
        {[5.2, -8.7].map((x) => (
          <mesh key={x} position={[x, 0.022, MID_Z]} material={mats.white}>
            <boxGeometry args={[0.12, 0.02, LEN]} />
          </mesh>
        ))}
        <Inst geometry={g.dash} material={mats.white} matrices={shared.dashM} />
        <Inst geometry={g.stud} material={mats.stud} matrices={shared.studM} />
        <Inst geometry={g.zebra} material={mats.white} matrices={shared.zebraM} />

        {/* Edificações arquitetônicas */}
        {data.geo.facades.map((geo, i) => (
          <mesh key={i} geometry={geo} material={mats.facades[i]} />
        ))}
        <mesh geometry={data.geo.details} material={mats.details} />
        <mesh geometry={data.geo.shopGlow} material={mats.shop} />

        {/* Postes modernos de LED */}
        <Inst geometry={g.pole} material={mats.pole} matrices={shared.poleM} />
        <Inst geometry={g.arm} material={mats.pole} matrices={shared.armM} />
        <Inst geometry={g.head} material={mats.lampHead} matrices={shared.headM} />
        <Inst geometry={g.pool} material={mats.pool} matrices={shared.poolM} />
        <points geometry={haloGeo} material={mats.halo} frustumCulled={false} />

        {/* Árvores orgânicas ramificadas com grade de canteiro */}
        <Inst geometry={g.grate} material={mats.grate} matrices={shared.grateM} />
        <Inst geometry={data.tree.trunk} material={mats.trunk} matrices={shared.treeM} />
        <Inst geometry={data.tree.crown} material={mats.leaves} matrices={shared.treeM} colors={shared.crownC} castShadow />

        {/* Semáforos */}
        {shared.signals.map(([x, z, red], i) => (
          <group key={i} position={[x, 0, z]}>
            <mesh geometry={g.sigPole} material={mats.pole} position={[0, 2.2, 0]} />
            <mesh geometry={g.sigBox} material={mats.details} position={[0, 4.4, 0]} />
            <mesh geometry={g.sigDot} material={red ? mats.signal : mats.signalDim} position={[0, 4.7, x > 0 ? -0.16 : 0.16]} />
            <mesh geometry={g.sigDot} material={mats.signalDim} position={[0, 4.4, x > 0 ? -0.16 : 0.16]} />
            <mesh geometry={g.sigDot} material={red ? mats.signalDim : mats.signalGreen} position={[0, 4.1, x > 0 ? -0.16 : 0.16]} />
          </group>
        ))}

        {/* Placas viárias */}
        {([
          [6.1, -62],
          [6.1, 10],
        ] as const).map(([x, z]) => (
          <group key={z} position={[x, 0, z]}>
            <mesh geometry={g.signPole} material={mats.pole} position={[0, 1.2, 0]} />
            <mesh geometry={g.signPlate} material={mats.sign} position={[-0.05, 2.6, 0]} rotation={[0, -Math.PI / 2, 0]} />
          </group>
        ))}

        {/* Abrigo de ponto contemporâneo em aço escovado e vidro, com totem Rota Certa */}
        <group position={[8.35, 0.14, 4.2]}>
          <mesh geometry={g.shelterRoof} material={mats.shelter} position={[0, 2.58, 0]} rotation={[0, 0, 0.05]} />
          <mesh geometry={g.shelterRoof} material={mats.shelterGlass} position={[0, 2.52, 0]} rotation={[0, 0, 0.05]} scale={[0.92, 0.6, 0.94]} />
          {[-1.6, 1.6].map((z) => (
            <mesh key={z} geometry={g.shelterPost} material={mats.shelter} position={[0.68, 1.28, z]} />
          ))}
          <mesh geometry={g.shelterPane} material={mats.shelterGlass} position={[0.68, 1.2, 0]} renderOrder={1} />
          <mesh geometry={g.benchSeat} material={mats.wood} position={[0.38, 0.48, -0.25]} />
          <mesh geometry={g.benchBack} material={mats.wood} position={[0.58, 0.74, -0.25]} />
          <mesh geometry={g.shelterLamp} material={mats.lampHead} position={[-0.1, 2.48, 0]} />
          <mesh geometry={g.totemBox} material={mats.shelter} position={[0.15, 1.1, 1.88]} />
          <mesh geometry={g.totemFace} material={mats.totem} position={[0.068, 1.35, 1.88]} rotation={[0, -Math.PI / 2, 0]} />
          <mesh geometry={g.pool} material={mats.pool} position={[-0.3, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.55, 0.55, 1]} />
        </group>

        <group position={[6.7, 0.14, -3.6]}>
          <mesh geometry={g.signPole} material={mats.pole} position={[0, 1.2, 0]} />
          <mesh geometry={g.stopPlate} material={mats.stopSign} position={[-0.03, 2.3, 0]} rotation={[0, -Math.PI / 2, 0]} />
        </group>
      </group>

      {/* Veículos em movimento */}
      <instancedMesh ref={carsBody} args={[data.cars.body, mats.car, carData.length]} frustumCulled={false} castShadow />
      <instancedMesh ref={carsLights} args={[data.cars.lights, mats.carLights, carData.length]} frustumCulled={false} />
    </>
  );
}
