import * as THREE from 'three';

// Hora azul cinematográfica: horizonte âmbar-pêssego suave, faixa violeta-ardósia e zênite índigo profundo.
const C_DUSK = {
  horizon: new THREE.Color('#de8256'),
  mid: new THREE.Color('#2f3c6b'),
  zenith: new THREE.Color('#08132e'),
  glow: new THREE.Color('#ffae6b'),
};
const C_NIGHT = {
  horizon: new THREE.Color('#242b4d'),
  mid: new THREE.Color('#111838'),
  zenith: new THREE.Color('#04081a'),
  glow: new THREE.Color('#7a5348'),
};

/**
 * Cúpula de céu atmosférica com gradiente crepuscular, espalhamento no horizonte, nuvens sutis,
 * estrelas e um perfil de cidade distante (tudo no próprio shader, sem geometria extra).
 */
export function createSky() {
  const uniforms = {
    uHorizon: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uGlowAmount: { value: 0.34 },
    uNight: { value: 0 },
  };
  const fog = new THREE.Color();
  const geometry = new THREE.SphereGeometry(180, 32, 20);
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uHorizon; uniform vec3 uMid; uniform vec3 uZenith; uniform vec3 uGlow; uniform float uGlowAmount; uniform float uNight;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.2, h));
        c = mix(c, uZenith, smoothstep(0.12, 0.72, h));

        // Brilho solar residual concentrado ao longo do eixo da avenida (-Z)
        float sunAzimuth = pow(max(0.0, -vDir.z), 3.0);
        float g = exp(-pow(max(vDir.y, 0.0) * 6.5, 2.0)) * uGlowAmount * (0.55 + 0.65 * sunAzimuth);
        c += uGlow * g;

        // Nuvens altas e sutis acima do horizonte
        if (vDir.y > 0.02) {
          vec2 uv = vDir.xz / (vDir.y + 0.18) * 1.4;
          float n = noise(uv * 2.2) * 0.6 + noise(uv * 4.7) * 0.4;
          float cloudBand = smoothstep(0.02, 0.12, vDir.y) * (1.0 - smoothstep(0.22, 0.65, vDir.y));
          float cloud = smoothstep(0.52, 0.82, n) * cloudBand * 0.16;
          c = mix(c, mix(uMid, uGlow, 0.45), cloud);
        }

        float az = atan(vDir.x, -vDir.z);

        // Estrelas no alto do céu, mais visíveis conforme escurece
        if (vDir.y > 0.2) {
          vec2 sv = vec2(az * 80.0, vDir.y * 120.0);
          vec2 cell = floor(sv);
          float star = step(0.982, hash(cell)) * (1.0 - smoothstep(0.1, 0.34, length(fract(sv) - 0.5)));
          c += vec3(0.7, 0.8, 1.0) * star * (0.25 + 0.75 * uNight) * smoothstep(0.2, 0.45, vDir.y);
        }

        // Cidade distante: perfil de prédios em duas alturas, com poucas janelas acesas
        float block = floor(az * 34.0);
        float roof = 0.018 + 0.05 * hash(vec2(block, 3.0)) * (0.45 + hash(vec2(floor(az * 9.0), 5.0)));
        float aa = max(fwidth(vDir.y), 0.0008);
        float city = 1.0 - smoothstep(roof - aa, roof + aa, vDir.y);
        if (city > 0.0) {
          vec3 haze = mix(mix(uMid, uZenith, 0.45), uHorizon, 0.16 + 0.3 * (1.0 - smoothstep(0.0, 0.05, vDir.y)));
          vec2 wv = vec2(az * 520.0, vDir.y * 330.0);
          float lit = step(0.9, hash(floor(wv))) * step(0.25, fract(wv.x)) * step(0.3, fract(wv.y));
          haze += vec3(0.55, 0.36, 0.16) * lit * (0.25 + 0.55 * uNight) * step(vDir.y, roof - 0.006);
          c = mix(c, haze, city);
        }

        if (vDir.y < 0.0) c = uHorizon * 0.45;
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
      uniforms.uGlowAmount.value = 0.34 * (1 - 0.72 * darkness);
      uniforms.uNight.value = darkness;
      fog.copy(uniforms.uHorizon.value).lerp(uniforms.uMid.value, 0.72);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
