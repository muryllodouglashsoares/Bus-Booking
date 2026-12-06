import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import type { BusLayout } from '../../domain/types';
import type { BusDims } from './busDims';
import type { CameraPose } from './cameraPath';
import { createPassengerRig } from './passengerRig';

interface Props {
  layout: BusLayout;
  dims: BusDims;
  poseRef: RefObject<CameraPose>;
  reducedMotion: boolean;
}

const nowSeconds = (): number => performance.now() / 1000;

/**
 * Os 15 personagens dentro do ônibus. O grafo é criado uma vez e animado direto nos objetos three (nada de estado do
 * React por frame). Como o canvas usa `frameloop="demand"`, o movimento só avança nos frames que a cena já pede:
 * o scroll e o "pulso" de ~30 fps que `BusScene` mantém enquanto a cabine está à vista.
 * Com `prefers-reduced-motion` os personagens ficam na pose-base, sem nenhum movimento.
 */
export function Passengers({ layout, dims, poseRef, reducedMotion }: Props) {
  const rig = useMemo(() => createPassengerRig(layout, dims), [layout, dims]);
  const applied = useRef(false);

  useEffect(() => () => rig.dispose(), [rig]);
  useEffect(() => {
    applied.current = false;
  }, [rig, reducedMotion]);

  useFrame(() => {
    const pose = poseRef.current;
    rig.setLight(pose.interiorLight);
    if (reducedMotion) {
      if (!applied.current) rig.update(0, 0);
      applied.current = true;
      return;
    }
    // Antes do embarque (cabine apagada, câmera fora) ninguém é visto de perto: congela depois da 1ª pose.
    if (pose.interiorLight < 0.02 && applied.current) return;
    rig.update(nowSeconds(), 1);
    applied.current = true;
  });

  return <primitive object={rig.root} />;
}
