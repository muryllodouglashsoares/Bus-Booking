import * as THREE from 'three';

/**
 * Ambiente de reflexos procedural em hora azul (PMREM):
 * domo azul-índigo equilibrado com faixa estreita quente no horizonte e painéis luminosos suaves que simulam
 * céu aberto, iluminação arquitetônica e postes urbanos sem gerar manchas marrons na pintura.
 */
export function createCityEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene();
  const owned: Array<{ dispose: () => void }> = [];

  const dome = new THREE.SphereGeometry(50, 32, 16);
  const colors: number[] = [];
  const zenith = new THREE.Color('#0c1738');
  const midSky = new THREE.Color('#2b3b6e');
  const horizon = new THREE.Color('#b66e56');
  const ground = new THREE.Color('#0b0e18');
  const c = new THREE.Color();
  const pos = dome.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    if (y >= 0) {
      c.copy(horizon).lerp(midSky, Math.min(1, y * 4.2));
      c.lerp(zenith, Math.pow(Math.min(1, y * 1.4), 0.75));
    } else {
      c.copy(horizon).multiplyScalar(0.18).lerp(ground, Math.min(1, -y * 4));
    }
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

  // Softboxes principais de estúdio urbano para reflexos limpos na carroceria e nos vidros
  panel(38, 10, [16, 32, -24], '#dce8ff', 4.2);
  panel(34, 8, [-18, 28, -16], '#b8d0ff', 2.2);
  panel(32, 32, [0, 46, 0], '#6f85c9', 1.1);
  panel(3, 24, [-32, 10, 14], '#ffd099', 2.6);
  panel(3, 20, [30, 9, 20], '#9db6ff', 2.1);
  for (const [x, z] of [
    [-34, -12],
    [34, -20],
    [-14, 38],
    [22, 36],
  ] as const) {
    panel(2.2, 1.4, [x, 5.5, z], '#ffe0b3', 3.4);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.032);
  pmrem.dispose();
  owned.forEach((o) => o.dispose());
  return target;
}
