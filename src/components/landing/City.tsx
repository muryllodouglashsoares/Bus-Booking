import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGlowTexture } from './busMaterials';
import { STREET, buildCityGeometry, buildStreetFurniture, rng } from './cityGen';
import { createAsphaltTexture, createFacadeTextures, createSidewalkTexture, createStopSignTexture } from './cityTextures';

/**
 * Cidade ao redor da rua: via com faixas, calçadas e meios-fios, prédios em quatro fileiras (as duas de trás são
 * silhuetas altas na névoa), postes com halo e poça de luz, árvores, faixa de pedestres, semáforos, placas e
 * carros. Tudo que se repete é instanciado; os prédios são malhas mescladas.
 *
 * O ônibus fica parado na origem; a cena "viaja" movendo o grupo da cidade em +Z conforme o scroll (`travel`), e
 * os carros andam em velocidades relativas diferentes.
 */

export interface CityApi {
  /** `travel` em metros (deslocamento relativo da rua), `darkness` 0…1. */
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

function Inst({ geometry, material, matrices, colors }: { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[]; colors?: THREE.Color[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    setMatrices(ref.current, matrices);
    if (colors && ref.current) {
      colors.forEach((c, i) => ref.current?.setColorAt(i, c));
      if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    }
  }, [matrices, colors]);
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} frustumCulled={false} />;
}

function createCarGeometries(): { body: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const paint = (g: THREE.BufferGeometry, hex: string, at: [number, number, number]): THREE.BufferGeometry => {
    const n = g.index ? g.toNonIndexed() : g;
    n.translate(...at);
    const c = new THREE.Color(hex);
    const arr = new Float32Array(n.getAttribute('position').count * 3);
    for (let i = 0; i < arr.length; i += 3) [arr[i], arr[i + 1], arr[i + 2]] = [c.r, c.g, c.b];
    n.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    n.deleteAttribute('uv');
    return n;
  };
  const wheel = (x: number, z: number) => paint(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12).rotateZ(Math.PI / 2), '#06080a', [x, 0.34, z]);
  const body = mergeGeometries([
    paint(new RoundedBoxGeometry(1.8, 0.56, 4.3, 3, 0.22), '#ffffff', [0, 0.62, 0]),
    paint(new RoundedBoxGeometry(1.48, 0.46, 2.15, 3, 0.2), '#1a2833', [0, 1.08, 0.2]),
    paint(new RoundedBoxGeometry(1.36, 0.07, 1.6, 2, 0.03), '#ffffff', [0, 1.33, 0.2]),
    wheel(-0.88, -1.35), wheel(0.88, -1.35), wheel(-0.88, 1.35), wheel(0.88, 1.35),
  ]);
  const light = (x: number, z: number, hex: string) => paint(new THREE.BoxGeometry(0.34, 0.12, 0.05), hex, [x, 0.72, z]);
  const lights = mergeGeometries([light(-0.6, -2.16, '#fff3d0'), light(0.6, -2.16, '#fff3d0'), light(-0.6, 2.16, '#ff2a20'), light(0.6, 2.16, '#ff2a20')]);
  return { body, lights };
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
    const asphalt = createAsphaltTexture();
    asphalt.repeat.set(14.5 / 8, LEN / 8);
    const walk = createSidewalkTexture();
    walk.repeat.set(4 / 2, LEN / 2);
    const cars = createCarGeometries();
    const stopSign = createStopSignTexture();
    return { geo, furniture, facadeTex, glow, asphalt, walk, cars, stopSign };
  }, [compact]);

  const mats = useMemo(() => {
    const facades = data.facadeTex.map((t) => new THREE.MeshLambertMaterial({ map: t.map, emissiveMap: t.emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.7, vertexColors: true }));
    return {
      facades,
      details: new THREE.MeshLambertMaterial({ vertexColors: true }),
      shop: new THREE.MeshBasicMaterial({ vertexColors: true, color: '#cfcfcf' }),
      road: new THREE.MeshStandardMaterial({ map: data.asphalt, roughness: 0.92, metalness: 0, color: '#b8c2c8', envMapIntensity: 0.2 }),
      walk: new THREE.MeshLambertMaterial({ map: data.walk, color: '#cdd6dc' }),
      curb: new THREE.MeshLambertMaterial({ color: '#8d99a1' }),
      ground: new THREE.MeshLambertMaterial({ color: '#0d1c26' }),
      grass: new THREE.MeshLambertMaterial({ color: '#12301f' }),
      white: new THREE.MeshBasicMaterial({ color: '#c9d2d8' }),
      yellow: new THREE.MeshBasicMaterial({ color: '#d9a92e' }),
      pole: new THREE.MeshStandardMaterial({ color: '#2a343c', roughness: 0.6, metalness: 0.5 }),
      lampHead: new THREE.MeshBasicMaterial({ color: '#ffe2a8', toneMapped: false }),
      halo: new THREE.PointsMaterial({ map: data.glow, color: '#ffc880', size: 3.4, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, toneMapped: false }),
      pool: new THREE.MeshBasicMaterial({ map: data.glow, color: '#ffbf75', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      trunk: new THREE.MeshLambertMaterial({ color: '#3a2c22' }),
      leaves: new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }),
      car: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.35, envMapIntensity: 0.9 }),
      carLights: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      signal: new THREE.MeshBasicMaterial({ color: '#ff3b2f', toneMapped: false }),
      signalDim: new THREE.MeshBasicMaterial({ color: '#16241a' }),
      signalGreen: new THREE.MeshBasicMaterial({ color: '#35e07a', toneMapped: false }),
      sign: new THREE.MeshLambertMaterial({ color: '#2c55a0' }),
      shelter: new THREE.MeshStandardMaterial({ color: '#1b2433', roughness: 0.55, metalness: 0.6 }),
      shelterGlass: new THREE.MeshLambertMaterial({ color: '#9fb4d8', transparent: true, opacity: 0.22, depthWrite: false }),
      wood: new THREE.MeshLambertMaterial({ color: '#6a4a30' }),
      stopSign: new THREE.MeshBasicMaterial({ map: data.stopSign, color: '#c3cde6' }),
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
      armM.push(m4().makeTranslation(l.x + l.dir * 0.95, 7.55, l.z));
      headM.push(m4().makeTranslation(l.x + l.dir * 1.9, 7.48, l.z));
      poolM.push(m4().makeRotationX(-Math.PI / 2).setPosition(l.x + l.dir * 2.6, 0.03, l.z));
      heads.push(l.x + l.dir * 1.9, 7.35, l.z);
    }
    const trunkM: THREE.Matrix4[] = [];
    const crownM: THREE.Matrix4[] = [];
    const crownC: THREE.Color[] = [];
    const greens = ['#1f4d33', '#285a3a', '#1b4430', '#336643', '#1f5240'];
    for (const t of trees) {
      trunkM.push(m4().makeTranslation(t.x, 1.2, t.z));
      crownM.push(m4().compose(new THREE.Vector3(t.x, 4.1 * t.s + 0.2, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.r, 0)), new THREE.Vector3(1.6 * t.s, 1.5 * t.s, 1.6 * t.s)));
      crownC.push(new THREE.Color(greens[Math.floor((t.r * 7) % greens.length)]));
    }
    // listras da faixa de pedestres
    const zebraM: THREE.Matrix4[] = [];
    for (const z of [-46, 38]) for (let x = -8.4; x < 5.2; x += 1.0) zebraM.push(m4().makeTranslation(x, 0.022, z));
    // tracejados das faixas
    const dashM: THREE.Matrix4[] = [];
    for (const x of [1.75, -5.4]) for (let z = -280; z < 230; z += 6) dashM.push(m4().makeTranslation(x, 0.022, z));
    // postes de semáforo nos dois cruzamentos
    const signals: Array<[number, number, boolean]> = [[5.9, -49, true], [-9.5, -43, true], [5.9, 35, false], [-9.5, 41, false]];
    return { poleM, armM, headM, poolM, heads: new Float32Array(heads), trunkM, crownM, crownC, zebraM, dashM, signals };
  }, [data]);

  const carData = useMemo(() => {
    const r = rng(303);
    const list: Array<{ x: number; z0: number; k: number; dir: 1 | -1; color: THREE.Color }> = [];
    const palette = ['#d9dde0', '#1d2a34', '#9a2b2b', '#2c55a0', '#c9a227', '#3a3f44', '#e8e8e8', '#4b7f5c'];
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
        mats.facades.forEach((f) => (f.emissiveIntensity = 0.6 + 0.5 * darkness));
        mats.shop.color.setScalar(0.42 + 0.3 * darkness);
        mats.halo.opacity = 0.7 + 0.3 * darkness;
        mats.pool.opacity = 0.12 + 0.2 * darkness;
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
      data.facadeTex.forEach((t) => {
        t.map.dispose();
        t.emissive.dispose();
      });
      [data.glow, data.asphalt, data.walk, data.stopSign].forEach((t) => t.dispose());
      Object.values(mats).forEach((m) => (Array.isArray(m) ? m.forEach((x) => x.dispose()) : m.dispose()));
    },
    [data, mats],
  );

  const g = useMemo(
    () => ({
      pole: new THREE.CylinderGeometry(0.07, 0.1, 7.6, 8),
      arm: new THREE.BoxGeometry(1.9, 0.08, 0.08),
      head: new THREE.BoxGeometry(0.9, 0.14, 0.34),
      pool: new THREE.PlaneGeometry(8, 8),
      trunk: new THREE.CylinderGeometry(0.14, 0.2, 2.4, 6),
      crown: new THREE.IcosahedronGeometry(1, 1),
      zebra: new THREE.BoxGeometry(0.5, 0.02, 3.2),
      dash: new THREE.BoxGeometry(0.12, 0.02, 2.4),
      sigPole: new THREE.CylinderGeometry(0.06, 0.06, 4.4, 8),
      sigBox: new THREE.BoxGeometry(0.3, 0.95, 0.3),
      sigDot: new THREE.SphereGeometry(0.09, 8, 6),
      signPlate: new THREE.CircleGeometry(0.4, 20),
      signPole: new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6),
      shelterRoof: new THREE.BoxGeometry(1.9, 0.12, 3.9),
      shelterPost: new THREE.BoxGeometry(0.08, 2.5, 0.08),
      shelterPane: new THREE.BoxGeometry(0.03, 1.9, 3.6),
      benchSeat: new THREE.BoxGeometry(0.5, 0.06, 2.4),
      benchBack: new THREE.BoxGeometry(0.05, 0.45, 2.4),
      shelterLamp: new THREE.BoxGeometry(0.3, 0.04, 1.6),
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
        {/* chão, pista, calçadas e meios-fios */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, MID_Z]} material={mats.ground}>
          <planeGeometry args={[500, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, MID_Z]} material={mats.road}>
          <planeGeometry args={[cw, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(f.roadRight + f.sidewalkRight) / 2, 0.14, MID_Z]} material={mats.walk}>
          <planeGeometry args={[f.sidewalkRight - f.roadRight, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(f.roadLeft + f.sidewalkLeft) / 2, 0.14, MID_Z]} material={mats.walk}>
          <planeGeometry args={[f.roadLeft - f.sidewalkLeft, LEN]} />
        </mesh>
        <mesh position={[f.roadRight + 0.1, 0.07, MID_Z]} material={mats.curb}>
          <boxGeometry args={[0.2, 0.14, LEN]} />
        </mesh>
        <mesh position={[f.roadLeft - 0.1, 0.07, MID_Z]} material={mats.curb}>
          <boxGeometry args={[0.2, 0.14, LEN]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(f.sidewalkRight + 17) / 2, 0.03, MID_Z]} material={mats.grass}>
          <planeGeometry args={[17 - f.sidewalkRight, LEN]} />
        </mesh>

        {/* sinalização horizontal */}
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
        <Inst geometry={g.zebra} material={mats.white} matrices={shared.zebraM} />

        {/* prédios */}
        {data.geo.facades.map((geo, i) => (
          <mesh key={i} geometry={geo} material={mats.facades[i]} />
        ))}
        <mesh geometry={data.geo.details} material={mats.details} />
        <mesh geometry={data.geo.shopGlow} material={mats.shop} />

        {/* postes: haste, braço, luminária, halo e poça de luz */}
        <Inst geometry={g.pole} material={mats.pole} matrices={shared.poleM} />
        <Inst geometry={g.arm} material={mats.pole} matrices={shared.armM} />
        <Inst geometry={g.head} material={mats.lampHead} matrices={shared.headM} />
        <Inst geometry={g.pool} material={mats.pool} matrices={shared.poolM} />
        <points geometry={haloGeo} material={mats.halo} frustumCulled={false} />

        {/* árvores */}
        <Inst geometry={g.trunk} material={mats.trunk} matrices={shared.trunkM} />
        <Inst geometry={g.crown} material={mats.leaves} matrices={shared.crownM} colors={shared.crownC} />

        {/* semáforos */}
        {shared.signals.map(([x, z, red], i) => (
          <group key={i} position={[x, 0, z]}>
            <mesh geometry={g.sigPole} material={mats.pole} position={[0, 2.2, 0]} />
            <mesh geometry={g.sigBox} material={mats.details} position={[0, 4.4, 0]} />
            <mesh geometry={g.sigDot} material={red ? mats.signal : mats.signalDim} position={[0, 4.7, x > 0 ? -0.16 : 0.16]} />
            <mesh geometry={g.sigDot} material={mats.signalDim} position={[0, 4.4, x > 0 ? -0.16 : 0.16]} />
            <mesh geometry={g.sigDot} material={red ? mats.signalDim : mats.signalGreen} position={[0, 4.1, x > 0 ? -0.16 : 0.16]} />
          </group>
        ))}

        {/* placas */}
        {([[6.1, -62], [6.1, 10]] as const).map(([x, z]) => (
          <group key={z} position={[x, 0, z]}>
            <mesh geometry={g.signPole} material={mats.pole} position={[0, 1.2, 0]} />
            <mesh geometry={g.signPlate} material={mats.sign} position={[-0.05, 2.6, 0]} rotation={[0, -Math.PI / 2, 0]} />
          </group>
        ))}

        {/* abrigo de ponto (aberto para a rua), com banco, luminária acesa e poça de luz, como na referência */}
        <group position={[8.2, 0.14, -9.6]}>
          <mesh geometry={g.shelterRoof} material={mats.shelter} position={[0, 2.55, 0]} />
          {[-1.8, 1.8].flatMap((z) => [-0.8, 0.8].map((x) => <mesh key={`${x}:${z}`} geometry={g.shelterPost} material={mats.shelter} position={[x, 1.25, z]} />))}
          <mesh geometry={g.shelterPane} material={mats.shelterGlass} position={[0.8, 1.15, 0]} renderOrder={1} />
          <mesh geometry={g.benchSeat} material={mats.wood} position={[0.45, 0.5, 0]} />
          <mesh geometry={g.benchBack} material={mats.wood} position={[0.68, 0.78, 0]} />
          <mesh geometry={g.shelterLamp} material={mats.lampHead} position={[0, 2.47, 0]} />
          <mesh geometry={g.pool} material={mats.pool} position={[-0.3, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.6, 0.6, 1]} />
        </group>
        <group position={[6.7, 0.14, -3.6]}>
          <mesh geometry={g.signPole} material={mats.pole} position={[0, 1.2, 0]} />
          <mesh geometry={g.stopPlate} material={mats.stopSign} position={[-0.03, 2.3, 0]} rotation={[0, -Math.PI / 2, 0]} />
        </group>
      </group>

      {/* carros (coordenadas do mundo; a posição vem do deslocamento) */}
      <instancedMesh ref={carsBody} args={[data.cars.body, mats.car, carData.length]} frustumCulled={false} />
      <instancedMesh ref={carsLights} args={[data.cars.lights, mats.carLights, carData.length]} frustumCulled={false} />
    </>
  );
}

