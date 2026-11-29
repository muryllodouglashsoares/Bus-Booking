import * as THREE from 'three';

/**
 * Ambiente de reflexos procedural (céu de fim de tarde, asfalto escuro e algumas "softboxes" que fazem o papel
 * de postes e janelas acesas). Gerado uma única vez com PMREM; dá brilho à pintura, ao cromado e aos vidros
 * sem baixar nenhum HDR.
 */
export function createCityEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene();
  const owned: Array<{ dispose: () => void }> = [];

  const dome = new THREE.SphereGeometry(50, 32, 16);
  const colors: number[] = [];
  const zenith = new THREE.Color('#141a46');
  const horizon = new THREE.Color('#c9785f');
  const ground = new THREE.Color('#120f1e');
  const c = new THREE.Color();
  const pos = dome.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    if (y >= 0) c.copy(horizon).lerp(zenith, Math.pow(Math.min(1, y * 1.6), 0.7));
    else c.copy(horizon).multiplyScalar(0.25).lerp(ground, Math.min(1, -y * 3));
    colors.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  scene.add(new THREE.Mesh(dome, domeMat));
  owned.push(dome, domeMat);

  const panel = (w: number, h: number, at: [number, number, number], color: string, power: number): void => {
    const geo = new THREE.PlaneGeometry(w, h);
    const col = new THREE.Color(color).multiplyScalar(power);
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, toneMapped: false });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    scene.add(m);
    owned.push(geo, mat);
  };
  panel(34, 12, [18, 30, -22], '#dfe6ff', 5); // luz principal, alta e à frente
  panel(4, 26, [-32, 12, 18], '#ffc27a', 3.2); // contraluz quente, de poste
  panel(4, 22, [30, 8, 24], '#a9b8ff', 2.4);
  panel(30, 30, [0, 46, 0], '#8f9ee0', 0.9); // céu
  for (const [x, z] of [[-34, -10], [34, -22], [-12, 40], [20, 38]] as const) panel(2.4, 1.6, [x, 5, z], '#ffd9a0', 4);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  owned.forEach((o) => o.dispose());
  return target;
}
