import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BusLayout } from '../../domain/types';
import { BUS, type BusDims } from './busDims';
import { RoundedBoxGeometry, createSeatGeometry, createWheelGeometries } from './busGeometry';
import { createBusMaterials } from './busMaterials';
import { SHELL, axleZs, buildBodyParts, type PartName } from './busSurface';
import type { CameraPose } from './cameraPath';
import { PALETTE } from './palette';
import { AISLE_W, DRIVER, seatX } from './seatPlacement';
import { Passengers } from './Passengers';

/**
 * Ônibus rodoviário procedural, 1 unidade = 1 m. Frente em -Z, traseira em +Z, porta dianteira no lado +X.
 * A carroceria (casca arredondada, janelas, vidros, faróis...) vem de `busSurface.ts`; aqui ficam materiais,
 * rodas, retrovisores, teto e o interior gerado de `BusLayout` (a quantidade de bancos bate com o produto).
 *
 * Para usar um modelo real, defina `VITE_BUS_GLB_URL` (ver `BusScene.tsx` e `GlbBus.tsx`).
 */

const PART_ORDER: PartName[] = ['skin', 'liner', 'reveal', 'rubber', 'black', 'white', 'chrome', 'drl', 'amber', 'tail', 'sign', 'lens', 'glass'];

function Instances({ geometry, material, matrices }: { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
  }, [matrices]);
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} frustumCulled={false} />;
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
  const roundedBox = useMemo(
    () => ({
      ac: new RoundedBoxGeometry(1.15, 0.26, 2.5, 3, 0.12),
      vent: new RoundedBoxGeometry(0.62, 0.14, 0.55, 2, 0.06),
      fin: new RoundedBoxGeometry(0.07, 0.13, 0.42, 2, 0.03),
      rack: new RoundedBoxGeometry(0.3, 0.1, 1, 2, 0.035),
      dash: new RoundedBoxGeometry(2, 0.34, 0.5, 3, 0.1),
      mirror: new RoundedBoxGeometry(0.2, 0.34, 0.1, 3, 0.045),
      step: new RoundedBoxGeometry(0.4, 0.1, 0.9, 1, 0.02),
    }),
    [],
  );
  const misc = useMemo(
    () => ({
      arm: new THREE.CylinderGeometry(0.014, 0.014, 0.3, 8),
      mirrorGlass: new THREE.PlaneGeometry(0.17, 0.3),
      wheelSteer: new THREE.TorusGeometry(0.19, 0.022, 8, 24),
      rail: new THREE.CapsuleGeometry(0.02, 1.2, 4, 8),
      fan: new THREE.CylinderGeometry(0.2, 0.2, 0.02, 20),
    }),
    [],
  );

  useEffect(
    () => () => {
      Object.values(parts.geometries).forEach((g) => g.dispose());
      mats.dispose();
      seatGeo.dispose();
      Object.values(wheel).forEach((g) => g.dispose());
      Object.values(roundedBox).forEach((g) => g.dispose());
      Object.values(misc).forEach((g) => g.dispose());
    },
    [parts, mats, seatGeo, wheel, roundedBox, misc],
  );

  useFrame(() => {
    const pose = poseRef.current;
    mats.update(pose.rearGlow, pose.interiorLight, pose.darkness);
  });

  const seatMatrices = useMemo(
    () => layout.seats.map((seat) => new THREE.Matrix4().makeTranslation(seatX(layout, seat.col), FY, dims.rowZs[seat.row - 1])),
    [layout, dims, FY],
  );

  const wheelData = useMemo(() => {
    const base: THREE.Matrix4[] = [];
    for (const z of axles) {
      for (const side of [1, -1]) {
        base.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(side * (hw - 0.07 - 0.155), SHELL.wheelY, z),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-side * Math.PI) / 2),
            new THREE.Vector3(1, 1, 1),
          ),
        );
      }
    }
    const local = (r: number, y: number, a: number): THREE.Matrix4 =>
      new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(r, y, 0));
    const bolts: THREE.Matrix4[] = [];
    const vents: THREE.Matrix4[] = [];
    for (const w of base) {
      for (let i = 0; i < 10; i++) bolts.push(w.clone().multiply(local(0.2, 0.134, (i / 10) * Math.PI * 2)));
      for (let i = 0; i < 5; i++) vents.push(w.clone().multiply(local(0.2, 0.119, ((i + 0.5) / 5) * Math.PI * 2)));
    }
    return { base, bolts, vents };
  }, [axles, hw]);

  const lampPoints = useMemo(() => {
    const out = (x: number, y: number, z: number, d: number): [number, number, number] => {
      const s = parts.surface.at(x, y, z);
      return [s.p[0] + s.n[0] * d, s.p[1] + s.n[1] * d, s.p[2] + s.n[2] * d];
    };
    return {
      head: [-0.8, 0.8].map((x) => out(x, 0.98, frontZ, 0.12)),
      tail: [-0.88, 0.88].map((x) => out(x, 1.04, rearZ, 0.12)),
    };
  }, [parts, frontZ, rearZ]);

  const mirror = parts.mirrorAnchor.p;
  const racksZ0 = dims.rowZs[0] - 0.45;
  const racksZ1 = dims.rowZs[dims.rows - 1] + 0.55;
  const floorZ0 = frontZ + 0.5;
  const floorZ1 = rearZ - 0.35;
  const floorLen = floorZ1 - floorZ0;
  const floorMid = (floorZ0 + floorZ1) / 2;
  const doorZ = dims.doorZ;
  const aisleLen = L - 3.2;
  const aisleMid = (frontZ + 1.6 + rearZ - 0.4) / 2;

  return (
    <group>
      {/* ── Carroceria ───────────────────────────────────────────── */}
      {PART_ORDER.map((k) => (
        <mesh key={k} geometry={parts.geometries[k]} material={mats.parts[k]} renderOrder={k === 'glass' || k === 'lens' ? 2 : 0} />
      ))}

      {/* subchassi, caixas de roda e degraus de embarque */}
      <mesh position={[0, 0.28, floorMid]} material={mats.dark}>
        <boxGeometry args={[2.2, 0.32, floorLen]} />
      </mesh>
      <mesh position={[0, (0.44 + FY) / 2, floorMid]} material={mats.dark}>
        <boxGeometry args={[1.4, FY - 0.44, floorLen]} />
      </mesh>
      {axles.flatMap((z) =>
        [-1, 1].map((s) => (
          <mesh key={`${z}:${s}`} position={[s * 0.93, 1.1, z]} material={mats.dark}>
            <boxGeometry args={[0.5, 0.06, SHELL.archHalf * 2 + 0.05]} />
          </mesh>
        )),
      )}
      <mesh position={[0.99, 0.69, doorZ]} geometry={roundedBox.step} material={mats.plastic} scale={[0.5, 1, 1]} />
      <mesh position={[0.75, 0.79, doorZ]} geometry={roundedBox.step} material={mats.plastic} scale={[0.4, 1, 1]} />
      <mesh position={[1.0, FY + 0.65, doorZ - 0.42]} geometry={misc.rail} material={mats.metal} />

      {/* rodas: pneu, aro, disco de freio, parafusos e aberturas de ventilação */}
      <Instances geometry={wheel.tire} material={mats.tire} matrices={wheelData.base} />
      <Instances geometry={wheel.rim} material={mats.metal} matrices={wheelData.base} />
      <Instances geometry={wheel.disc} material={mats.dark} matrices={wheelData.base} />
      <Instances geometry={wheel.bolt} material={mats.parts.chrome} matrices={wheelData.bolts} />
      <Instances geometry={wheel.vent} material={mats.dark} matrices={wheelData.vents} />

      {/* retrovisores com haste dupla */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh geometry={misc.arm} material={mats.plastic} position={[s * (mirror[0] + 0.15), mirror[1] + 0.02, mirror[2] + 0.02]} rotation={[0, 0, Math.PI / 2]} />
          <mesh geometry={misc.arm} material={mats.plastic} position={[s * (mirror[0] + 0.15), mirror[1] - 0.2, mirror[2] + 0.02]} rotation={[0, 0, Math.PI / 2]} />
          <mesh geometry={roundedBox.mirror} material={mats.plastic} position={[s * (mirror[0] + 0.36), mirror[1] - 0.09, mirror[2] + 0.06]} rotation={[0, s * 0.18, 0]} />
          <mesh geometry={misc.mirrorGlass} material={mats.metal} position={[s * (mirror[0] + 0.36), mirror[1] - 0.09, mirror[2] + 0.113]} rotation={[0, s * 0.18, 0]} />
        </group>
      ))}

      {/* teto: unidades de ar-condicionado, ventilação e antena */}
      <mesh geometry={roundedBox.ac} material={mats.parts.white} position={[0, H + 0.09, 1]} />
      {[-0.3, 0.3].map((x) => (
        <mesh key={x} geometry={misc.fan} material={mats.dark} position={[x, H + 0.225, 0.4]} />
      ))}
      <mesh geometry={roundedBox.vent} material={mats.parts.white} position={[0, H + 0.05, -2.3]} />
      <mesh geometry={roundedBox.fin} material={mats.dark} position={[0, H + 0.03, 4.1]} />

      {/* luzes e brilhos (halo barato com sprite aditivo, em vez de pós-processamento) */}
      {lampPoints.tail.map((p, i) => (
        <sprite key={`t${i}`} material={mats.tailHalo} position={p} scale={[1.7, 1.7, 1]} />
      ))}
      {lampPoints.head.map((p, i) => (
        <sprite key={`h${i}`} material={mats.headHalo} position={p} scale={[1.3, 1.3, 1]} />
      ))}
      <mesh position={[0, 0.03, rearZ + 3.8]} rotation={[-Math.PI / 2, 0, 0]} material={mats.groundGlow}>
        <planeGeometry args={[4.8, 7.5]} />
      </mesh>

      {/* ── Interior ─────────────────────────────────────────────── */}
      <mesh position={[0, FY - 0.05, floorMid]} material={mats.dark}>
        <boxGeometry args={[2.2, 0.1, floorLen]} />
      </mesh>
      <mesh position={[0, FY + 0.002, aisleMid]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[AISLE_W - 0.04, aisleLen]} />
        <meshLambertMaterial color="#3a4651" />
      </mesh>
      {[-AISLE_W / 2, AISLE_W / 2].map((x) => (
        <mesh key={x} position={[x, FY + 0.005, aisleMid]}>
          <boxGeometry args={[0.025, 0.008, aisleLen]} />
          <meshBasicMaterial color={PALETTE.accent500} />
        </mesh>
      ))}

      <Instances geometry={seatGeo} material={mats.seat} matrices={seatMatrices} />

      {/* bagageiros com fita de LED, e lâmpadas do teto */}
      {[-0.93, 0.93].map((x) => (
        <group key={x} position={[x, 2.8, (racksZ0 + racksZ1) / 2]}>
          <mesh geometry={roundedBox.rack} material={mats.parts.white} scale={[1, 1, racksZ1 - racksZ0]} />
          <mesh position={[x > 0 ? -0.14 : 0.14, -0.052, 0]} material={mats.rackLed}>
            <boxGeometry args={[0.014, 0.012, racksZ1 - racksZ0 - 0.1]} />
          </mesh>
        </group>
      ))}
      {[-0.55, 0.55].map((x) => (
        <mesh key={x} position={[x, H - BUS.roof, (racksZ0 + racksZ1) / 2]} material={mats.ceiling}>
          <boxGeometry args={[0.1, 0.02, racksZ1 - racksZ0]} />
        </mesh>
      ))}

      {/* posto do motorista */}
      <mesh geometry={roundedBox.dash} material={mats.plastic} position={[0, FY + 0.64, frontZ + 0.34]} />
      <mesh geometry={misc.wheelSteer} material={mats.dark} position={[DRIVER.x, FY + DRIVER.wheelY, frontZ + DRIVER.wheelFromFront]} rotation={[DRIVER.wheelTilt, 0, 0]} />
      <mesh geometry={seatGeo} material={mats.seat} position={[DRIVER.x, FY, frontZ + DRIVER.seatFromFront]} />

      {/* 14 passageiros + motorista, sentados nos bancos acima */}
      <Passengers layout={layout} dims={dims} poseRef={poseRef} reducedMotion={reducedMotion} />
    </group>
  );
}
