import { useGLTF } from '@react-three/drei';

/**
 * Modelo real opcional (`VITE_BUS_GLB_URL`). O arquivo deve estar em metros, com a frente voltada para -Z,
 * a origem no centro do comprimento e o piso a 0,9 m (mesmas medidas de `busDims.ts`), caso contrário a
 * trajetória da câmera precisa ser ajustada. Carregado sob demanda para o drei/loaders não entrarem no chunk padrão.
 */
export default function GlbBus({ url }: { url: string }) {
  const { scene } = useGLTF(url, true);
  return <primitive object={scene} />;
}
