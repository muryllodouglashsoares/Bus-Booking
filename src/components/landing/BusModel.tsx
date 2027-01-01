import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BusLayout } from '../../domain/types';
import { BUS, type BusDims } from './busDims';
import {
  DOOR_LEAF,
  RoundedBoxGeometry,
  createCurtainGeometry,
  createDoorLeafGeometry,
  createFenderLinerGeometry,
  createHvacGeometry,
  createLouvreGeometry,
  createMirrorArmGeometry,
  createMirrorHousingGeometry,
  createMudFlapGeometry,
  createRackProfileGeometry,
  createSeatGeometry,
  createWheelGeometries,
  createWiperGeometry,
  mirrorPosition,
} from './busGeometry';
import { createBusMaterials } from './busMaterials';
import { SHELL, axleZs, buildBodyParts, type PartName } from './busSurface';
import type { CameraPose } from './cameraPath';
import { PALETTE } from './palette';
import { AISLE_W, DRIVER, seatX } from './seatPlacement';
import { Passengers } from './Passengers';

/**
 * Ônibus rodoviário executivo 3D (1 unidade = 1 m; frente em -Z, traseira em +Z, porta dianteira em +X).
 * Combina a carroceria escultural de `busSurface.ts` com rodas forjadas perfuradas (rodagem dupla traseira),
 * carenagem de teto aerodinâmica, retrovisores externos duplos, porta pantográfica aberta e cabine executiva
 * completa gerada a partir de `BusLayout`.
 */

const PART_ORDER: PartName[] = ['skin', 'liner', 'reveal', 'rubber', 'black', 'white', 'fabric', 'trim', 'chrome', 'drl', 'amber', 'tail', 'sign', 'plate', 'lens', 'glass'];
const SHADOW_CASTERS = new Set<PartName>(['skin', 'black', 'chrome', 'white', 'rubber']);

function Instances({
  geometry,
  material,
  matrices,
  castShadow = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
  castShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
  }, [matrices]);
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} frustumCulled={false} castShadow={castShadow} />;
}

interface BusModelProps {
  layout: BusLayout;
  dims: BusDims;
  poseRef: RefObject<CameraPose>;
  reducedMotion: boolean;
}

export function BusModel({ layout, dims, poseRef, reducedMotion }: BusModelProps) {
  const { width: W, height: H, length: L, floorY: FY, frontZ, rearZ } = dims;
  const hw = W / 2;
  const axles = useMemo(() => axleZs(dims), [dims]);

  const parts = useMemo(() => buildBodyParts(dims), [dims]);
  const mats = useMemo(() => createBusMaterials(dims), [dims]);
  const seatGeo = useMemo(createSeatGeometry, []);
  const wheel = useMemo(createWheelGeometries, []);
  const hvacGeo = useMemo(createHvacGeometry, []);
  const mirrorGeo = useMemo(createMirrorHousingGeometry, []);
  // Peças geradas que dependem das dimensões e da forma da carroceria
  const paintZ = frontZ + 0.8;
  const exterior = useMemo(() => {
    const door = createDoorLeafGeometry(hw, paintZ);
    return {
      mirrorArms: createMirrorArmGeometry(parts.surface, dims),
      wipers: createWiperGeometry(parts.surface),
      mudFlaps: createMudFlapGeometry(dims, axles),
      louvres: createLouvreGeometry(),
      curtain: createCurtainGeometry(),
      fenderLiners: createFenderLinerGeometry(hw, SHELL.wheelY, axles),
      doorFrame: door.frame,
      doorGlass: door.glass,
      doorPanel: door.panel,
      doorHardware: door.hardware,
    };
  }, [parts, dims, axles, hw, paintZ]);

  const racksZ0 = dims.rowZs[0] - 0.48;
  const racksZ1 = dims.rowZs[dims.rows - 1] + 0.56;
  const rackLen = racksZ1 - racksZ0;
  const rackGeo = useMemo(() => createRackProfileGeometry(rackLen), [rackLen]);

  const roundedBox = useMemo(
    () => ({
      vent: new RoundedBoxGeometry(0.68, 0.12, 0.62, 2, 0.05),
      fin: new RoundedBoxGeometry(0.06, 0.14, 0.36, 2, 0.025),
      dash: new RoundedBoxGeometry(2.04, 0.36, 0.54, 3, 0.11),
      step: new RoundedBoxGeometry(0.42, 0.05, 0.92, 1, 0.015),
      skirtPod: new RoundedBoxGeometry(0.18, 0.16, 0.44, 2, 0.02),
    }),
    [],
  );

  const misc = useMemo(
    () => ({
      mirrorMain: new THREE.PlaneGeometry(0.17, 0.25),
      mirrorSpot: new THREE.PlaneGeometry(0.16, 0.085),
      wheelSteer: new THREE.TorusGeometry(0.19, 0.021, 10, 28),
      wheelHub: new THREE.CylinderGeometry(0.045, 0.055, 0.04, 12),
      wheelSpoke: new THREE.BoxGeometry(0.36, 0.022, 0.025),
      rail: new THREE.CapsuleGeometry(0.018, 1.35, 4, 10),
      stanchion: new THREE.CylinderGeometry(0.018, 0.018, 1.4, 10),
      fanWell: new THREE.CylinderGeometry(0.24, 0.24, 0.025, 24),
      fanBlade: new THREE.BoxGeometry(0.4, 0.012, 0.045),
      wheelWell: new THREE.CylinderGeometry(SHELL.archRadius + 0.03, SHELL.archRadius + 0.03, 0.58, 20, 1, true, 0, Math.PI),
      psuPod: new RoundedBoxGeometry(0.18, 0.024, 0.1, 1, 0.01),
      readingLight: new THREE.CircleGeometry(0.018, 10),
      parcelShelf: new THREE.BoxGeometry(1.8, 0.03, 0.22),
      wordmark: new THREE.PlaneGeometry(1.12, 0.21),
      dashScreen: new THREE.PlaneGeometry(0.46, 0.16),
      exhaust: new THREE.CylinderGeometry(0.042, 0.045, 0.24, 12),
    }),
    [],
  );

  useEffect(
    () => () => {
      Object.values(parts.geometries).forEach((g) => g.dispose());
      mats.dispose();
      seatGeo.dispose();
      hvacGeo.dispose();
      mirrorGeo.dispose();
      rackGeo.dispose();
      Object.values(wheel).forEach((g) => g.dispose());
      Object.values(roundedBox).forEach((g) => g.dispose());
      Object.values(misc).forEach((g) => g.dispose());
      Object.values(exterior).forEach((g) => g.dispose());
    },
    [parts, mats, seatGeo, hvacGeo, mirrorGeo, rackGeo, wheel, roundedBox, misc, exterior],
  );

  useFrame(() => {
    const pose = poseRef.current;
    mats.update(pose.rearGlow, pose.interiorLight, pose.darkness);
  });

  const seatMatrices = useMemo(
    () => layout.seats.map((seat) => new THREE.Matrix4().makeTranslation(seatX(layout, seat.col), FY + 0.025, dims.rowZs[seat.row - 1])),
    [layout, dims, FY],
  );

  const psuMatrices = useMemo(() => {
    const m: THREE.Matrix4[] = [];
    for (const z of dims.rowZs) {
      for (const s of [-1, 1]) m.push(new THREE.Matrix4().makeTranslation(s * 0.94, 2.755, z));
    }
    return m;
  }, [dims]);

  // Luzes de leitura sob cada unidade de serviço (discos voltados para baixo)
  const readingMatrices = useMemo(() => {
    const down = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    return psuMatrices.flatMap((pod) =>
      [-0.045, 0.045].map((dx) => pod.clone().multiply(new THREE.Matrix4().makeTranslation(dx, -0.0135, 0)).multiply(down)),
    );
  }, [psuMatrices]);

  // Cortinas recolhidas sobre as colunas entre as janelas
  const curtainMatrices = useMemo(() => {
    const zs = [dims.rowZs[0] - dims.rowPitch / 2, ...dims.rowZs.map((z) => z + dims.rowPitch / 2)];
    return zs.flatMap((z) => [-1, 1].map((s) => new THREE.Matrix4().makeTranslation(s * (hw - SHELL.wall - 0.03), 2.15, z)));
  }, [dims, hw]);

  const wheelData = useMemo(() => {
    const base: THREE.Matrix4[] = [];
    const innerDual: THREE.Matrix4[] = [];
    for (const [axleIdx, z] of axles.entries()) {
      for (const side of [1, -1]) {
        base.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(side * (hw - 0.06 - 0.155), SHELL.wheelY, z),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-side * Math.PI) / 2),
            new THREE.Vector3(1, 1, 1),
          ),
        );
        // Rodagem dupla no eixo traseiro de tração
        if (axleIdx === 1) {
          innerDual.push(
            new THREE.Matrix4().compose(
              new THREE.Vector3(side * (hw - 0.54), SHELL.wheelY, z),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-side * Math.PI) / 2),
              new THREE.Vector3(1, 1, 1),
            ),
          );
        }
      }
    }
    const local = (r: number, y: number, a: number): THREE.Matrix4 =>
      new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(r, y, 0));
    const bolts: THREE.Matrix4[] = [];
    for (const w of base) {
      for (let i = 0; i < 10; i++) bolts.push(w.clone().multiply(local(0.145, 0.118, (i / 10) * Math.PI * 2)));
    }
    return { base, innerDual, bolts };
  }, [axles, hw]);

  const lampPoints = useMemo(() => {
    const out = (x: number, y: number, z: number, d: number): [number, number, number] => {
      const s = parts.surface.at(x, y, z);
      return [s.p[0] + s.n[0] * d, s.p[1] + s.n[1] * d, s.p[2] + s.n[2] * d];
    };
    return {
      head: [-0.82, 0.82].map((x) => out(x, 0.99, frontZ, 0.12)),
      tail: [-0.9, 0.9].map((x) => out(x, 1.06, rearZ, 0.12)),
    };
  }, [parts, frontZ, rearZ]);

  // Posição dos logotipos discretos Rota Certa nas duas laterais e na traseira
  const sideBranding = useMemo(() => {
    const zMark = axles[0] + 1.55;
    return [1, -1].map((s) => {
      const samp = parts.surface.at(s * hw, 1.24, zMark);
      return {
        pos: [samp.p[0] + samp.n[0] * 0.008, samp.p[1], samp.p[2]] as [number, number, number],
        rotY: s > 0 ? Math.PI / 2 : -Math.PI / 2,
      };
    });
  }, [parts, axles, hw]);

  const rearBranding = useMemo(() => {
    const samp = parts.surface.at(0, 1.32, rearZ);
    return [samp.p[0], samp.p[1], samp.p[2] + samp.n[2] * 0.01] as [number, number, number];
  }, [parts, rearZ]);

  const frontBranding = useMemo(() => {
    const samp = parts.surface.at(0, 1.36, frontZ);
    return [0, samp.p[1], samp.p[2] - 0.012] as [number, number, number];
  }, [parts, frontZ]);
  const floorZ0 = frontZ + 0.52;
  const floorZ1 = rearZ - 0.36;
  const floorLen = floorZ1 - floorZ0;
  const floorMid = (floorZ0 + floorZ1) / 2;
  const doorZ = dims.doorZ;
  const aisleLen = L - 3.1;
  const aisleMid = (frontZ + 1.55 + rearZ - 0.4) / 2;
  const rackMidZ = (racksZ0 + racksZ1) / 2;

  return (
    <group>
      {/* ── Carroceria escultural ──────────────────────────────────────────────── */}
      {PART_ORDER.map((k) => (
        <mesh
          key={k}
          geometry={parts.geometries[k]}
          material={mats.parts[k]}
          renderOrder={k === 'glass' || k === 'lens' ? 2 : 0}
          castShadow={SHADOW_CASTERS.has(k)}
          receiveShadow={k === 'skin' || k === 'black'}
        />
      ))}

      {/* Identificação institucional discreta Rota Certa nas laterais e na traseira */}
      {sideBranding.map((b, i) => (
        <mesh key={`wm${i}`} geometry={misc.wordmark} material={mats.wordmark} position={b.pos} rotation={[0, b.rotY, 0]} />
      ))}
      <mesh geometry={misc.wordmark} material={mats.wordmark} position={[rearBranding[0], rearBranding[1] - 0.14, rearBranding[2]]} scale={[0.72, 0.72, 1]} />
      <mesh geometry={misc.wordmark} material={mats.wordmark} position={frontBranding} rotation={[0, Math.PI, 0]} scale={[0.66, 0.66, 1]} />

      {/* Subchassi, sombra de contato no asfalto, caixas de roda internas e ponteiras de escapamento */}
      <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.contactShadow}>
        <planeGeometry args={[W + 0.85, L + 1.1]} />
      </mesh>
      <mesh position={[0, 0.28, floorMid]} material={mats.dark}>
        <boxGeometry args={[2.22, 0.3, floorLen]} />
      </mesh>
      <mesh position={[0, (0.44 + FY) / 2, floorMid]} material={mats.dark}>
        <boxGeometry args={[1.45, FY - 0.44, floorLen]} />
      </mesh>
      {axles.flatMap((z) =>
        [-1, 1].map((s) => (
          <mesh key={`ww:${z}:${s}`} position={[s * 0.96, SHELL.wheelY, z]} rotation={[0, 0, Math.PI / 2]} geometry={misc.wheelWell} material={mats.wheelWell} />
        )),
      )}
      {[-0.68, -0.56].map((x) => (
        <mesh key={x} position={[x, 0.34, rearZ - 0.12]} rotation={[Math.PI / 2, 0, 0]} geometry={misc.exhaust} material={mats.metal} />
      ))}

      {/* Escada de embarque iluminada (3 degraus com friso de alumínio e fita âmbar) */}
      {[
        { x: 0.98, y: 0.62 },
        { x: 0.78, y: 0.75 },
        { x: 0.58, y: 0.87 },
      ].map((st, idx) => (
        <group key={idx} position={[st.x, st.y, doorZ]}>
          <mesh geometry={roundedBox.step} material={mats.plastic} scale={[0.45, 1, 1]} />
          <mesh position={[0.09, 0.026, 0]} material={mats.metal}>
            <boxGeometry args={[0.025, 0.01, 0.88]} />
          </mesh>
          <mesh position={[0.09, 0.016, 0]} material={mats.parts.amber}>
            <boxGeometry args={[0.012, 0.008, 0.84]} />
          </mesh>
        </group>
      ))}
      <mesh position={[1.02, FY + 0.66, doorZ - 0.45]} geometry={misc.rail} material={mats.metal} />

      {/* Folha da porta pantográfica aberta para fora e para a frente (vão livre para a câmera) */}
      <group position={[hw + DOOR_LEAF.offsetX, 0, doorZ - BUS.doorWidth / 2 - 0.02]} rotation={[0, DOOR_LEAF.swing, 0]}>
        <mesh geometry={exterior.doorFrame} material={mats.parts.black} castShadow />
        <mesh geometry={exterior.doorPanel} material={mats.paint} position={[-hw + 0.022, 0, -paintZ]} />
        <mesh geometry={exterior.doorHardware} material={mats.parts.chrome} />
        <mesh geometry={exterior.doorGlass} material={mats.parts.glass} renderOrder={2} />
      </group>
      <mesh geometry={exterior.mudFlaps} material={mats.parts.rubber} />
      <mesh geometry={exterior.fenderLiners} material={mats.dark} />
      <mesh geometry={exterior.wipers} material={mats.parts.rubber} />

      {/* Rodas forjadas perfuradas: pneu dianteiro/traseiro, rodagem dupla, aro, cubo e porcas */}
      <Instances geometry={wheel.tire} material={mats.tire} matrices={wheelData.base} castShadow />
      <Instances geometry={wheel.tire} material={mats.tire} matrices={wheelData.innerDual} />
      <Instances geometry={wheel.rim} material={mats.metal} matrices={wheelData.base} />
      <Instances geometry={wheel.disc} material={mats.dark} matrices={wheelData.base} />
      <Instances geometry={wheel.hub} material={mats.metal} matrices={wheelData.base} />
      <Instances geometry={wheel.bolt} material={mats.parts.chrome} matrices={wheelData.bolts} />

      {/* Retrovisores externos rodoviários ("orelhões") */}
      <mesh geometry={exterior.mirrorArms} material={mats.plastic} />
      {([-1, 1] as const).map((s) => (
        <group key={s} position={mirrorPosition(dims, s)} rotation={[0, s * 0.14, 0]}>
          <mesh geometry={mirrorGeo} material={mats.plastic} castShadow />
          <mesh geometry={misc.mirrorMain} material={mats.metal} position={[0, 0.055, 0.057]} />
          <mesh geometry={misc.mirrorSpot} material={mats.metal} position={[0, -0.125, 0.057]} />
          <mesh position={[s * 0.08, 0.06, -0.056]} material={mats.parts.amber}>
            <boxGeometry args={[0.025, 0.11, 0.01]} />
          </mesh>
        </group>
      ))}

      {/* Teto: carenagem aerodinâmica de ar-condicionado com ventiladores, escotilha e antena */}
      <group position={[0, H, 0.85]}>
        <mesh geometry={hvacGeo} material={mats.parts.white} castShadow />
        <mesh geometry={exterior.louvres} material={mats.dark} />
        {[-0.28, 0.28].map((x) => (
          <group key={x} position={[x, 0.325, -0.25]}>
            <mesh geometry={misc.fanWell} material={mats.dark} />
            <mesh geometry={misc.fanBlade} material={mats.plastic} position={[0, 0.008, 0]} rotation={[0, 0.4, 0]} />
            <mesh geometry={misc.fanBlade} material={mats.plastic} position={[0, 0.008, 0]} rotation={[0, 1.45, 0]} />
            <mesh geometry={misc.fanBlade} material={mats.plastic} position={[0, 0.008, 0]} rotation={[0, 2.5, 0]} />
          </group>
        ))}
      </group>
      <mesh geometry={roundedBox.vent} material={mats.parts.white} position={[0, H + 0.04, -2.55]} />
      <mesh geometry={roundedBox.fin} material={mats.dark} position={[0, H + 0.04, 4.1]} />

      {/* Halos sutis de faróis e lanternas */}
      {lampPoints.tail.map((p, i) => (
        <sprite key={`t${i}`} material={mats.tailHalo} position={p} scale={[1.4, 1.4, 1]} />
      ))}
      {lampPoints.head.map((p, i) => (
        <sprite key={`h${i}`} material={mats.headHalo} position={p} scale={[1.15, 1.15, 1]} />
      ))}
      <mesh position={[0, 0.028, rearZ + 3.6]} rotation={[-Math.PI / 2, 0, 0]} material={mats.groundGlow}>
        <planeGeometry args={[4.4, 6.8]} />
      </mesh>

      {/* ── Cabine executiva interna ──────────────────────────────────────────── */}
      {/* Base do piso, plataformas laterais e corredor amadeirado com guias em LED */}
      <mesh position={[0, FY - 0.05, floorMid]} material={mats.dark} receiveShadow>
        <boxGeometry args={[2.24, 0.1, floorLen]} />
      </mesh>
      {[-0.84, 0.84].map((x) => (
        <mesh key={`plat:${x}`} position={[x, FY + 0.012, aisleMid]} material={mats.plastic} receiveShadow>
          <boxGeometry args={[0.92, 0.025, aisleLen]} />
        </mesh>
      ))}
      <mesh position={[0, FY + 0.004, aisleMid]} rotation={[-Math.PI / 2, 0, 0]} material={mats.aisleFloor} receiveShadow>
        <planeGeometry args={[AISLE_W - 0.04, aisleLen]} />
      </mesh>
      {[-AISLE_W / 2, AISLE_W / 2].map((x) => (
        <group key={`trim:${x}`} position={[x, FY + 0.014, aisleMid]}>
          <mesh material={mats.metal}>
            <boxGeometry args={[0.028, 0.012, aisleLen]} />
          </mesh>
          <mesh position={[x > 0 ? -0.014 : 0.014, 0.005, 0]}>
            <boxGeometry args={[0.008, 0.006, aisleLen]} />
            <meshBasicMaterial color={PALETTE.accent500} />
          </mesh>
        </group>
      ))}

      {/* Poltronas executivas ergonômicas */}
      <Instances geometry={seatGeo} material={mats.seat} matrices={seatMatrices} />

      {/* Bagageiros suspensos curvos, iluminação indireta em sanca e unidades de serviço (PSU) */}
      {[-1.13, 1.13].map((x) => (
        <group key={`rack:${x}`} position={[x, 2.75, rackMidZ]} scale={[x > 0 ? 1 : -1, 1, 1]}>
          <mesh geometry={rackGeo} material={mats.parts.white} />
          {/* Corrimão frontal metálico do bagageiro */}
          <mesh position={[-0.36, 0.1, 0]} material={mats.metal}>
            <boxGeometry args={[0.02, 0.018, rackLen]} />
          </mesh>
          {/* Fita LED indireta na sanca */}
          <mesh position={[-0.32, 0.005, 0]} material={mats.rackLed}>
            <boxGeometry args={[0.014, 0.012, rackLen - 0.08]} />
          </mesh>
        </group>
      ))}
      <Instances geometry={misc.psuPod} material={mats.parts.white} matrices={psuMatrices} />
      <Instances geometry={misc.readingLight} material={mats.ceiling} matrices={readingMatrices} />

      {/* Cortinas e prateleira traseira (abaixo do vidro, sem cruzar o caminho da câmera) */}
      <Instances geometry={exterior.curtain} material={mats.curtain} matrices={curtainMatrices} />
      <mesh geometry={misc.parcelShelf} material={mats.plastic} position={[0, SHELL.rearGlass.y0 - 0.075, rearZ - SHELL.wall - 0.14]} />

      {/* Luminárias lineares embutidas no teto */}
      {[-0.52, 0.52].map((x) => (
        <mesh key={`ceil:${x}`} position={[x, H - BUS.roof, rackMidZ]} material={mats.ceiling}>
          <boxGeometry args={[0.085, 0.018, rackLen]} />
        </mesh>
      ))}

      {/* Divisórias em vidro temperado atrás do motorista e da escada */}
      <group position={[-0.68, FY + 0.68, frontZ + 2.02]}>
        <mesh material={mats.plastic}>
          <boxGeometry args={[0.88, 0.58, 0.035]} />
        </mesh>
        <mesh position={[0, 0.52, 0]} material={mats.partitionGlass}>
          <boxGeometry args={[0.84, 0.44, 0.015]} />
        </mesh>
        <mesh position={[0.42, 0.25, 0]} geometry={misc.stanchion} material={mats.metal} />
      </group>
      <group position={[0.76, FY + 0.68, doorZ + 0.68]}>
        <mesh material={mats.plastic}>
          <boxGeometry args={[0.76, 0.58, 0.035]} />
        </mesh>
        <mesh position={[0, 0.52, 0]} material={mats.partitionGlass}>
          <boxGeometry args={[0.72, 0.44, 0.015]} />
        </mesh>
        <mesh position={[-0.36, 0.25, 0]} geometry={misc.stanchion} material={mats.metal} />
      </group>

      {/* Posto ergonômico do motorista: painel envolvente, cluster digital e volante multifuncional */}
      <mesh geometry={roundedBox.dash} material={mats.plastic} position={[-0.08, FY + 0.64, frontZ + 0.36]} />
      <mesh geometry={misc.dashScreen} material={mats.dashCluster} position={[DRIVER.x, FY + 0.8, frontZ + 0.58]} rotation={[-0.55, 0, 0]} />
      <group position={[DRIVER.x, FY + DRIVER.wheelY, frontZ + DRIVER.wheelFromFront]} rotation={[DRIVER.wheelTilt, 0, 0]}>
        <mesh geometry={misc.wheelSteer} material={mats.dark} />
        <mesh geometry={misc.wheelHub} material={mats.plastic} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={misc.wheelSpoke} material={mats.metal} />
      </group>
      <mesh geometry={seatGeo} material={mats.seat} position={[DRIVER.x, FY, frontZ + DRIVER.seatFromFront]} />

      {/* 14 passageiros + motorista */}
      <Passengers layout={layout} dims={dims} poseRef={poseRef} reducedMotion={reducedMotion} />
    </group>
  );
}
