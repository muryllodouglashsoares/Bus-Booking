import * as THREE from 'three';

/**
 * Prepara a cena antes do primeiro frame, em fatias. Sem isso, o three compila todos os shaders e envia as texturas
 * dentro do primeiro `render`, travando a página por segundos. Entre as fatias o navegador pinta e responde.
 */

/** Tempo máximo de trabalho seguido antes de devolver o controle ao navegador (ms). */
const SLICE_MS = 12;
/** Se o driver nunca sinalizar que terminou, segue assim mesmo. */
const COMPILE_TIMEOUT_MS = 15_000;

/** Resolve depois que o navegador teve a chance de pintar um frame. */
export const nextPaint = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/** Métodos internos do `WebGLProgram`, ausentes nos tipos públicos. */
interface Program {
  isReady?: () => boolean;
  getUniforms: () => unknown;
  getAttributes: () => unknown;
}

/** Etapas que a preparação relata, com a contagem real de itens (programas ou texturas). */
export type PrepareStep = 'compile' | 'link' | 'finalize' | 'textures';
export type PrepareProgress = (step: PrepareStep, done: number, total: number) => void;

/**
 * Executa `work` em cada item, pausando quando a fatia estoura. Retorna `false` se foi cancelado.
 * `report` só é chamado nas pausas e no fim (no máximo uma vez por quadro), nunca a cada item.
 */
async function inSlices<T>(items: T[], work: (item: T) => void, cancelled: () => boolean, report?: (done: number) => void): Promise<boolean> {
  let start = performance.now();
  for (let i = 0; i < items.length; i++) {
    if (cancelled()) return false;
    work(items[i]);
    if (performance.now() - start > SLICE_MS) {
      report?.(i + 1);
      await nextPaint();
      start = performance.now();
    }
  }
  report?.(items.length);
  return !cancelled();
}

export async function prepareScene(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  cancelled: () => boolean,
  onProgress?: PrepareProgress,
): Promise<void> {
  // um objeto por combinação de material, tipo de malha e atributos já gera todos os programas necessários
  const objects = new Map<string, THREE.Object3D>();
  const textures = new Set<THREE.Texture>();
  scene.traverse((object) => {
    const { material, geometry } = object as THREE.Mesh;
    if (!material) return;
    // atributos e instâncias mudam o shader, mesmo com o material repetido
    const { isInstancedMesh, instanceColor } = object as THREE.InstancedMesh;
    const variant = `${object.type}:${Boolean(isInstancedMesh)}:${Boolean(instanceColor)}:${Object.keys(geometry.attributes).sort().join()}`;
    for (const m of Array.isArray(material) ? material : [material]) {
      objects.set(`${m.uuid}:${variant}`, object);
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });

  // 1. envia os shaders para compilar (não bloqueia onde há KHR_parallel_shader_compile)
  const toCompile = [...objects.values()];
  onProgress?.('compile', 0, toCompile.length);
  const compiled = await inSlices(toCompile, (object) => gl.compile(object, camera, scene), cancelled, (n) => onProgress?.('compile', n, toCompile.length));
  if (!compiled) return;

  // 2. espera o driver terminar sem prender a página
  const programs = [...((gl.info.programs ?? []) as unknown as Program[])];
  const deadline = performance.now() + COMPILE_TIMEOUT_MS;
  for (;;) {
    const ready = programs.filter((p) => p.isReady?.() ?? true).length;
    onProgress?.('link', ready, programs.length);
    if (ready === programs.length || performance.now() >= deadline) break;
    await nextPaint();
    if (cancelled()) return;
  }

  // 3. finaliza cada programa (onde não há compilação paralela, é aqui que o custo se divide)
  onProgress?.('finalize', 0, programs.length);
  const finished = await inSlices(
    programs,
    (p) => {
      p.getUniforms();
      p.getAttributes();
    },
    cancelled,
    (n) => onProgress?.('finalize', n, programs.length),
  );
  if (!finished) return;

  // 4. envia as texturas
  const toUpload = [...textures];
  onProgress?.('textures', 0, toUpload.length);
  await inSlices(toUpload, (t) => gl.initTexture(t), cancelled, (n) => onProgress?.('textures', n, toUpload.length));
}
