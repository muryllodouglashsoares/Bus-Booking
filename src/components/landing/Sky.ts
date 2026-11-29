import * as THREE from 'three';

const C_DUSK = { horizon: new THREE.Color('#3b7ea3'), mid: new THREE.Color('#164563'), zenith: new THREE.Color('#071b2e'), glow: new THREE.Color('#e9a766') };
const C_NIGHT = { horizon: new THREE.Color('#10364f'), mid: new THREE.Color('#0a2538'), zenith: new THREE.Color('#030c16'), glow: new THREE.Color('#7a5a3a') };

/** Cúpula de céu com gradiente e brilho no horizonte. Acompanha a câmera, então nunca "chega" ao fim. */
export function createSky() {
  const uniforms = {
    uHorizon: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uGlowAmount: { value: 0.3 },
  };
  const geometry = new THREE.SphereGeometry(180, 24, 16);
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uHorizon; uniform vec3 uMid; uniform vec3 uZenith; uniform vec3 uGlow; uniform float uGlowAmount;
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.18, h));
        c = mix(c, uZenith, smoothstep(0.1, 0.75, h));
        float g = exp(-pow(max(vDir.y, 0.0) * 7.0, 2.0)) * uGlowAmount;
        c += uGlow * g;
        if (vDir.y < 0.0) c = uHorizon * 0.6;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    mesh,
    horizon: uniforms.uHorizon.value as THREE.Color,
    update(camera: THREE.Camera, darkness: number): void {
      mesh.position.copy(camera.position);
      uniforms.uHorizon.value.copy(C_DUSK.horizon).lerp(C_NIGHT.horizon, darkness);
      uniforms.uMid.value.copy(C_DUSK.mid).lerp(C_NIGHT.mid, darkness);
      uniforms.uZenith.value.copy(C_DUSK.zenith).lerp(C_NIGHT.zenith, darkness);
      uniforms.uGlow.value.copy(C_DUSK.glow).lerp(C_NIGHT.glow, darkness);
      uniforms.uGlowAmount.value = 0.3 * (1 - 0.7 * darkness);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
