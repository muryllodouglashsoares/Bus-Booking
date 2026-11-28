import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { hasAisle } from '../../domain/layout';
import type { BusLayout } from '../../domain/types';
import { BUS, type BusDims } from './busDims';
import type { CameraPose } from './cameraPath';
import { PALETTE } from './palette';

/**
 * Ônibus procedural (oco), 1 unidade = 1 m. Frente em -Z, traseira em +Z, porta dianteira no lado +X.
 * O interior é gerado de `BusLayout`, então a quantidade e a disposição dos bancos batem com o produto.
 *
 * Para usar um modelo real, defina `VITE_BUS_GLB_URL` (ver `BusScene.tsx` e `GlbBus.tsx`).
 */

const SEAT_W = 0.45;
const AISLE_W = 0.5;
const SEAT_DEPTH = 0.46;

const C_TAIL_OFF = new THREE.Color('#4a0d10');
const C_TAIL_ON = new THREE.Color('#ff2b24');
const C_LAMP_OFF = new THREE.Color('#3b3326');
const C_LAMP_ON = new THREE.Color('#ffe7b8');

function rect(x0: number, x1: number, y0: number, y1: number): THREE.Path {
  const path = new THREE.Path();
  path.moveTo(x0, y0);
  path.lineTo(x1, y0);
  path.lineTo(x1, y1);
  path.lineTo(x0, y1);
  path.closePath();
  return path;
}

/** Lateral no plano (s, y), com s = -z. Janelas alinhadas às fileiras; a lateral +X tem o vão da porta dianteira. */
function sideShape(d: BusDims, door: boolean): THREE.Shape {
  const half = d.length / 2;
  const top = d.height - BUS.roof;
  const shape = new THREE.Shape();
  shape.moveTo(-half, BUS.baseY);
  shape.lineTo(half, BUS.baseY);
  shape.lineTo(half, top);
  shape.lineTo(-half, top);
  shape.closePath();
  for (const z of d.rowZs) shape.holes.push(rect(-z - BUS.windowWidth / 2, -z + BUS.windowWidth / 2, BUS.windowY0, BUS.windowY1));
  if (door) shape.holes.push(rect(-d.doorZ - BUS.doorWidth / 2, -d.doorZ + BUS.doorWidth / 2, 0.6, 2.95));
  return shape;
}

/** Frente ou traseira, com uma abertura para o vidro. */
function panelShape(d: BusDims, halfW: number, y0: number, y1: number): THREE.Shape {
  const hw = d.width / 2 - BUS.wall;
  const top = d.height - BUS.roof;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, BUS.baseY);
  shape.lineTo(hw, BUS.baseY);
  shape.lineTo(hw, top);
  shape.lineTo(-hw, top);
  shape.closePath();
  shape.holes.push(rect(-halfW, halfW, y0, y1));
  return shape;
}

function seatX(layout: BusLayout, col: number): number {
  const left = layout.aisleAfterColumn;
  const half = hasAisle(layout) ? AISLE_W / 2 : 0;
  return col <= left ? -(half + (left - col) * SEAT_W + SEAT_W / 2) : half + (col - left - 1) * SEAT_W + SEAT_W / 2;
}

function createGlowTexture(): THREE.CanvasTexture {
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

function Seats({ layout, dims }: { layout: BusLayout; dims: BusDims }) {
  const cushions = useRef<THREE.InstancedMesh>(null);
  const backs = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const c = cushions.current;
    const b = backs.current;
    const h = heads.current;
    if (!c || !b || !h) return;
    const m = new THREE.Matrix4();
    layout.seats.forEach((seat, i) => {
      const x = seatX(layout, seat.col);
      const z = dims.rowZs[seat.row - 1];
      c.setMatrixAt(i, m.makeTranslation(x, dims.floorY + 0.34, z));
      b.setMatrixAt(i, m.makeTranslation(x, dims.floorY + 0.79, z + 0.2));
      h.setMatrixAt(i, m.makeTranslation(x, dims.floorY + 1.18, z + 0.2));
    });
    c.instanceMatrix.needsUpdate = true;
    b.instanceMatrix.needsUpdate = true;
    h.instanceMatrix.needsUpdate = true;
  }, [layout, dims]);

  const count = layout.seats.length;
  return (
    <>
      <instancedMesh ref={cushions} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[SEAT_W - 0.03, 0.22, SEAT_DEPTH]} />
        <meshLambertMaterial color={PALETTE.brand500} />
      </instancedMesh>
      <instancedMesh ref={backs} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[SEAT_W - 0.03, 0.66, 0.12]} />
        <meshLambertMaterial color={PALETTE.brand700} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[SEAT_W - 0.14, 0.12, 0.14]} />
        <meshLambertMaterial color={PALETTE.accent500} />
      </instancedMesh>
    </>
  );
}

/** Vidros das janelas laterais (um plano instanciado por janela, voltado para ±X). */
function WindowGlass({ dims }: { dims: BusDims }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    const s = new THREE.Vector3(1, 1, 1);
    const y = (BUS.windowY0 + BUS.windowY1) / 2;
    const x = dims.width / 2 - BUS.wall / 2;
    dims.rowZs.forEach((z, i) => {
      mesh.setMatrixAt(i * 2, m.compose(new THREE.Vector3(-x, y, z), q, s));
      mesh.setMatrixAt(i * 2 + 1, m.compose(new THREE.Vector3(x, y, z), q, s));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [dims]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, dims.rows * 2]} frustumCulled={false}>
      <planeGeometry args={[BUS.windowWidth, BUS.windowY1 - BUS.windowY0]} />
      <meshBasicMaterial color={PALETTE.brand300} transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
    </instancedMesh>
  );
}

interface BusModelProps {
  layout: BusLayout;
  dims: BusDims;
  poseRef: RefObject<CameraPose>;
}

export function BusModel({ layout, dims, poseRef }: BusModelProps) {
  const { width: W, height: H, length: L, floorY: FY, frontZ, rearZ } = dims;
  const top = H - BUS.roof;
  const innerW = W - 2 * (BUS.wall + BUS.liner);

  const shapes = useMemo(
    () => ({
      side: sideShape(dims, false),
      sideDoor: sideShape(dims, true),
      front: panelShape(dims, 1.0, 1.55, 2.85),
      rear: panelShape(dims, 0.95, 1.5, 2.9),
    }),
    [dims],
  );

  const glow = useMemo(createGlowTexture, []);
  const mats = useMemo(
    () => ({
      tail: new THREE.MeshBasicMaterial({ color: C_TAIL_OFF, toneMapped: false }),
      ceiling: new THREE.MeshBasicMaterial({ color: C_LAMP_OFF }),
      tailHalo: new THREE.SpriteMaterial({ map: glow, color: '#ff2a1f', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }),
      headHalo: new THREE.SpriteMaterial({ map: glow, color: '#fff1c9', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false }),
      groundGlow: new THREE.MeshBasicMaterial({ map: glow, color: '#ff2a1f', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }),
    }),
    [glow],
  );
  useEffect(
    () => () => {
      glow.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [glow, mats],
  );

  // Lanternas, lâmpadas do teto e brilho traseiro seguem o progresso. Só materiais, sem re-render.
  useFrame(() => {
    const pose = poseRef.current;
    mats.tail.color.copy(C_TAIL_OFF).lerp(C_TAIL_ON, pose.rearGlow);
    mats.ceiling.color.copy(C_LAMP_OFF).lerp(C_LAMP_ON, pose.interiorLight);
    mats.tailHalo.opacity = pose.rearGlow * 0.9;
    mats.groundGlow.opacity = pose.rearGlow * 0.5;
  });

  const axleZ = [frontZ + 2.2, rearZ - 2.6];
  const sideX = W / 2;
  const stripeRear = rearZ - 0.1;
  const stripeDoorEnd = dims.doorZ + BUS.doorWidth / 2 + 0.08;

  return (
    <group>
      {/* ── Carroceria ───────────────────────────────────────────── */}
      <mesh rotation={[0, Math.PI / 2, 0]} position={[-sideX, 0, 0]}>
        <extrudeGeometry args={[shapes.side, { depth: BUS.wall, bevelEnabled: false }]} />
        <meshStandardMaterial color={PALETTE.brand500} roughness={0.5} metalness={0.15} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]} position={[sideX - BUS.wall, 0, 0]}>
        <extrudeGeometry args={[shapes.sideDoor, { depth: BUS.wall, bevelEnabled: false }]} />
        <meshStandardMaterial color={PALETTE.brand500} roughness={0.5} metalness={0.15} />
      </mesh>
      {/* revestimento interno claro (mesmos recortes) */}
      <mesh rotation={[0, Math.PI / 2, 0]} position={[-sideX + BUS.wall, 0, 0]}>
        <extrudeGeometry args={[shapes.side, { depth: BUS.liner, bevelEnabled: false }]} />
        <meshLambertMaterial color="#e6ebee" />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]} position={[sideX - BUS.wall - BUS.liner, 0, 0]}>
        <extrudeGeometry args={[shapes.sideDoor, { depth: BUS.liner, bevelEnabled: false }]} />
        <meshLambertMaterial color="#e6ebee" />
      </mesh>

      <mesh position={[0, 0, frontZ]}>
        <extrudeGeometry args={[shapes.front, { depth: 0.1, bevelEnabled: false }]} />
        <meshStandardMaterial color={PALETTE.brand500} roughness={0.5} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0, rearZ - 0.1]}>
        <extrudeGeometry args={[shapes.rear, { depth: 0.1, bevelEnabled: false }]} />
        <meshStandardMaterial color={PALETTE.brand500} roughness={0.5} metalness={0.15} />
      </mesh>

      {/* teto (claro) + forro interno + ar-condicionado */}
      <mesh position={[0, H - BUS.roof / 2, 0]}>
        <boxGeometry args={[W, BUS.roof, L]} />
        <meshStandardMaterial color="#e9edf0" roughness={0.6} />
      </mesh>
      <mesh position={[0, H + 0.11, 1]}>
        <boxGeometry args={[1.2, 0.22, 2.4]} />
        <meshStandardMaterial color="#d2d9de" roughness={0.6} />
      </mesh>
      <mesh position={[0, top - 0.002, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[innerW, L - 0.2]} />
        <meshLambertMaterial color="#e6ebee" />
      </mesh>

      {/* piso, bloco sob o piso (degrau da porta) e faixas luminosas do corredor */}
      <mesh position={[0, FY - 0.05, 0]}>
        <boxGeometry args={[innerW, 0.1, L - 0.2]} />
        <meshLambertMaterial color="#2b3640" />
      </mesh>
      <mesh position={[0, (BUS.baseY + FY - 0.1) / 2, 0]}>
        <boxGeometry args={[W - 0.16, FY - 0.1 - BUS.baseY, L - 0.2]} />
        <meshStandardMaterial color={PALETTE.brand900} roughness={0.8} />
      </mesh>
      <mesh position={[0, FY + 0.002, (frontZ + 1.4 + rearZ - 0.3) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[AISLE_W - 0.04, L - 1.7]} />
        <meshLambertMaterial color="#3a4651" />
      </mesh>
      {[-AISLE_W / 2, AISLE_W / 2].map((x) => (
        <mesh key={x} position={[x, FY + 0.005, (frontZ + 1.4 + rearZ - 0.3) / 2]}>
          <boxGeometry args={[0.025, 0.008, L - 1.7]} />
          <meshBasicMaterial color={PALETTE.accent500} />
        </mesh>
      ))}

      {/* lâmpadas do teto e bagageiros */}
      {[-0.55, 0.55].map((x) => (
        <mesh key={x} position={[x, top - 0.015, 0.4]}>
          <boxGeometry args={[0.12, 0.02, L - 3.4]} />
          <primitive object={mats.ceiling} attach="material" />
        </mesh>
      ))}
      {[-0.95, 0.95].map((x) => (
        <mesh key={x} position={[x, 2.88, 0.9]}>
          <boxGeometry args={[0.34, 0.05, L - 4]} />
          <meshLambertMaterial color={PALETTE.brand100} />
        </mesh>
      ))}

      {/* faixa âmbar lateral (a do lado da porta é interrompida no vão) */}
      <mesh position={[-sideX - 0.006, 1.2, 0]}>
        <boxGeometry args={[0.012, 0.18, L - 0.3]} />
        <meshBasicMaterial color={PALETTE.accent500} />
      </mesh>
      <mesh position={[sideX + 0.006, 1.2, (stripeDoorEnd + stripeRear) / 2]}>
        <boxGeometry args={[0.012, 0.18, stripeRear - stripeDoorEnd]} />
        <meshBasicMaterial color={PALETTE.accent500} />
      </mesh>

      {/* vidros */}
      <mesh position={[0, 2.2, frontZ + 0.05]}>
        <planeGeometry args={[2.0, 1.3]} />
        <meshBasicMaterial color={PALETTE.brand300} transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[0, 2.2, rearZ - 0.05]}>
        <planeGeometry args={[1.9, 1.4]} />
        <meshBasicMaterial color={PALETTE.brand300} transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <WindowGlass dims={dims} />

      {/* rodas, para-choques e faróis */}
      {axleZ.flatMap((z) =>
        [-1, 1].map((side) => (
          <group key={`${z}:${side}`} position={[side * (sideX - 0.02), 0.5, z]} rotation={[0, 0, Math.PI / 2]}>
            <mesh>
              <cylinderGeometry args={[0.5, 0.5, 0.28, 20]} />
              <meshStandardMaterial color="#10161b" roughness={0.9} />
            </mesh>
            <mesh>
              <cylinderGeometry args={[0.22, 0.22, 0.3, 12]} />
              <meshStandardMaterial color="#9aa8b2" roughness={0.4} metalness={0.5} />
            </mesh>
          </group>
        )),
      )}
      <mesh position={[0, 0.56, frontZ - 0.06]}>
        <boxGeometry args={[W + 0.04, 0.18, 0.16]} />
        <meshStandardMaterial color="#1a2832" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.56, rearZ + 0.06]}>
        <boxGeometry args={[W + 0.04, 0.18, 0.16]} />
        <meshStandardMaterial color="#1a2832" roughness={0.7} />
      </mesh>
      {[-0.85, 0.85].map((x) => (
        <mesh key={x} position={[x, 0.95, frontZ - 0.005]}>
          <boxGeometry args={[0.36, 0.16, 0.04]} />
          <meshBasicMaterial color="#e8eef2" />
        </mesh>
      ))}
      <mesh position={[0, 2.97, frontZ - 0.005]}>
        <boxGeometry args={[1.2, 0.18, 0.03]} />
        <meshBasicMaterial color={PALETTE.accent500} />
      </mesh>
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 1.05, rearZ + 0.02]}>
          <boxGeometry args={[0.38, 0.2, 0.05]} />
          <primitive object={mats.tail} attach="material" />
        </mesh>
      ))}
      {/* halo barato (sprite aditivo) no lugar de pós-processamento */}
      {[-0.9, 0.9].map((x) => (
        <sprite key={x} material={mats.tailHalo} position={[x, 1.05, rearZ + 0.15]} scale={[1.7, 1.7, 1]} />
      ))}
      {[-0.85, 0.85].map((x) => (
        <sprite key={x} material={mats.headHalo} position={[x, 0.95, frontZ - 0.12]} scale={[1.2, 1.2, 1]} />
      ))}
      <mesh position={[0, 0.03, rearZ + 3.8]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4.8, 7.5]} />
        <primitive object={mats.groundGlow} attach="material" />
      </mesh>

      {/* ── Interior ─────────────────────────────────────────────── */}
      <Seats layout={layout} dims={dims} />

      {/* cabine do motorista */}
      <mesh position={[0, FY + 0.275, frontZ + 0.35]}>
        <boxGeometry args={[innerW, 0.55, 0.5]} />
        <meshLambertMaterial color="#1c2a34" />
      </mesh>
      <mesh position={[-0.7, FY + 0.34, frontZ + 1.4]}>
        <boxGeometry args={[0.5, 0.22, 0.5]} />
        <meshLambertMaterial color={PALETTE.brand700} />
      </mesh>
      <mesh position={[-0.7, FY + 0.8, frontZ + 1.62]}>
        <boxGeometry args={[0.5, 0.7, 0.12]} />
        <meshLambertMaterial color={PALETTE.brand700} />
      </mesh>
      <mesh position={[-0.7, FY + 0.92, frontZ + 0.72]} rotation={[-0.5, 0, 0]}>
        <torusGeometry args={[0.17, 0.02, 8, 20]} />
        <meshLambertMaterial color="#10161b" />
      </mesh>
    </group>
  );
}
