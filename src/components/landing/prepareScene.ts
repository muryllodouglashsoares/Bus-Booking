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

/** Executa `work` em cada item, pausando quando a fatia estoura. Retorna `false` se foi cancelado. */
async function inSlices<T>(items: Iterable<T>, work: (item: T) => void, cancelled: () => boolean): Promise<boolean> {
  let start = performance.now();
  for (const item of items) {
    if (cancelled()) return false;
    work(item);
    if (performance.now() - start > SLICE_MS) {
      await nextPaint();
      start = performance.now();
    }
  }
  return !cancelled();
}

export async function prepareScene(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, cancelled: () => boolean): Promise<void> {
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
  if (!(await inSlices(objects.values(), (object) => gl.compile(object, camera, scene), cancelled))) return;

  // 2. espera o driver terminar sem prender a página
  const programs = (gl.info.programs ?? []) as unknown as Program[];
  const deadline = performance.now() + COMPILE_TIMEOUT_MS;
  while (performance.now() < deadline && !programs.every((p) => p.isReady?.() ?? true)) {
    await nextPaint();
    if (cancelled()) return;
  }

  // 3. finaliza cada programa (onde não há compilação paralela, é aqui que o custo se divide)
  const finished = await inSlices(
    [...programs],
    (p) => {
      p.getUniforms();
      p.getAttributes();
    },
    cancelled,
  );
  if (finished) await inSlices(textures, (t) => gl.initTexture(t), cancelled);
}
