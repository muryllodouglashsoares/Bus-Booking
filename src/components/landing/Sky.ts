import * as THREE from 'three';

// Entardecer da referência: horizonte alaranjado, faixa roxa e zênite índigo.
const C_DUSK = { horizon: new THREE.Color('#e0825a'), mid: new THREE.Color('#6a4a8c'), zenith: new THREE.Color('#141a46'), glow: new THREE.Color('#ffa863') };
const C_NIGHT = { horizon: new THREE.Color('#3a2c5c'), mid: new THREE.Color('#1a1f4a'), zenith: new THREE.Color('#070b24'), glow: new THREE.Color('#8a5a4a') };

/** Cúpula de céu com gradiente e brilho no horizonte. Acompanha a câmera, então nunca "chega" ao fim. */
export function createSky() {
  const uniforms = {
    uHorizon: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uGlowAmount: { value: 0.3 },
  };
  /** Cor da névoa: mais escura que o horizonte, para os prédios distantes virarem silhueta roxa e não pêssego. */
  const fog = new THREE.Color();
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
    fog,
    update(camera: THREE.Camera, darkness: number): void {
      mesh.position.copy(camera.position);
      uniforms.uHorizon.value.copy(C_DUSK.horizon).lerp(C_NIGHT.horizon, darkness);
      uniforms.uMid.value.copy(C_DUSK.mid).lerp(C_NIGHT.mid, darkness);
      uniforms.uZenith.value.copy(C_DUSK.zenith).lerp(C_NIGHT.zenith, darkness);
      uniforms.uGlow.value.copy(C_DUSK.glow).lerp(C_NIGHT.glow, darkness);
      uniforms.uGlowAmount.value = 0.3 * (1 - 0.7 * darkness);
      fog.copy(uniforms.uHorizon.value).lerp(uniforms.uMid.value, 0.62);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
