/**
 * Enquadramento do globo para cada tamanho de área. Em vez de reduzir proporcionalmente a cena do desktop,
 * o celular recebe outra composição: a Terra sobe como um horizonte e a rota fica no topo da calota visível.
 */
export interface StageLayout {
  /** Campo de visão vertical da câmera (graus). */
  fov: number;
  /** Deslocamento vertical do globo no mundo (unidades). */
  globeY: number;
  /** Para onde (em coordenadas da câmera) a rota deve apontar: o ponto médio da rota é girado até esta direção. */
  focus: readonly [number, number, number];
  /** Diâmetro do globo na tela, em px (informativo e testável). */
  diameterPx: number;
}

export const CAMERA_DISTANCE = 4.6;
const SILHOUETTE_TAN = Math.tan(Math.asin(1 / CAMERA_DISTANCE));

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function computeStageLayout(width: number, height: number, compact: boolean): StageLayout {
  const w = Math.max(1, width);
  const h = Math.max(1, height);

  let diameterPx: number;
  let centerY: number; // fração da altura, de cima para baixo
  let focus: readonly [number, number, number];

  if (compact) {
    diameterPx = clamp(w * 1.18, 300, 760);
    centerY = (0.1 * h + diameterPx / 2) / h;
    focus = [0.05, 0.4, 0.92];
  } else {
    diameterPx = clamp(Math.min(w * 0.8, h * 0.56), 280, 720);
    centerY = 0.47;
    focus = [0.1, 0.0, 0.995];
  }

  // a silhueta da esfera em perspectiva tem raio d·tan(asin(R/d))·… : resolve o fov para que ela meça `diameterPx`
  const tanHalf = (h * SILHOUETTE_TAN) / diameterPx;
  const fov = (2 * Math.atan(tanHalf) * 180) / Math.PI;
  const ndcY = (0.5 - centerY) * 2;
  return { fov, globeY: ndcY * CAMERA_DISTANCE * tanHalf, focus, diameterPx };
}
