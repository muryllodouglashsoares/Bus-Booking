/**
 * Avisa quando o navegador perde o contexto WebGL de um canvas em uso. Devolve o desligamento, que precisa rodar
 * antes da desmontagem: o R3F força a perda do contexto para liberar a GPU, e isso não é uma falha.
 */
export function watchContextLoss(canvas: HTMLCanvasElement, onLost: () => void): () => void {
  const handle = (event: Event): void => {
    event.preventDefault();
    onLost();
  };
  canvas.addEventListener('webglcontextlost', handle);
  return () => canvas.removeEventListener('webglcontextlost', handle);
}

/** Verifica se o navegador consegue criar um contexto WebGL (sem manter o contexto aberto). */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
