import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLOBE_RADIUS, GlobeRoute, ROUTE_LIFT, ROUTE_WAYPOINTS, buildRibbon, latLonToVector } from '../../src/components/login/globeGeo';
import { CAMERA_DISTANCE, computeStageLayout } from '../../src/components/login/stageLayout';

describe('geometria da rota sobre o globo', () => {
  it('latLonToVector segue a convenção do SphereGeometry (lon 0 em +X, polo norte em +Y)', () => {
    expect(latLonToVector({ lat: 0, lon: 0 }).distanceTo(new THREE.Vector3(1, 0, 0))).toBeLessThan(1e-9);
    expect(latLonToVector({ lat: 90, lon: 0 }).distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-9);
    expect(latLonToVector({ lat: 0, lon: 90 }).distanceTo(new THREE.Vector3(0, 0, -1))).toBeLessThan(1e-9);
  });

  it('todos os pontos da rota ficam sobre a superfície (raio constante), do início ao fim', () => {
    const route = new GlobeRoute();
    for (let i = 0; i <= 200; i++) expect(route.sample(i / 200).position.length()).toBeCloseTo(GLOBE_RADIUS + ROUTE_LIFT, 3);
  });

  it('começa e termina nos pontos de passagem, e a tangente é unitária e paralela à superfície', () => {
    const route = new GlobeRoute();
    const first = ROUTE_WAYPOINTS[0];
    const last = ROUTE_WAYPOINTS[ROUTE_WAYPOINTS.length - 1];
    expect(route.sample(0).position.clone().normalize().distanceTo(latLonToVector(first, 1))).toBeLessThan(1e-3);
    expect(route.sample(1).position.clone().normalize().distanceTo(latLonToVector(last, 1))).toBeLessThan(1e-3);
    for (let i = 0; i <= 50; i++) {
      const s = route.sample(i / 50);
      expect(s.tangent.length()).toBeCloseTo(1, 6);
      expect(Math.abs(s.tangent.dot(s.normal))).toBeLessThan(1e-6);
    }
  });

  it('o parâmetro é comprimento de arco: passos iguais em u dão distâncias quase iguais', () => {
    const route = new GlobeRoute();
    const steps: number[] = [];
    let prev = route.sample(0).position.clone();
    for (let i = 1; i <= 40; i++) {
      const p = route.sample(i / 40).position;
      steps.push(p.distanceTo(prev));
      prev = p.clone();
    }
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    for (const s of steps) expect(Math.abs(s - mean) / mean).toBeLessThan(0.05);
  });

  it('o ônibus muda de direção sem saltos: a tangente varia pouco entre amostras vizinhas', () => {
    const route = new GlobeRoute();
    let prev = route.sample(0).tangent.clone();
    for (let i = 1; i <= 500; i++) {
      const t = route.sample(i / 500).tangent;
      expect(prev.angleTo(t)).toBeLessThan(0.08);
      prev = t.clone();
    }
  });

  it('a faixa visível tem índices válidos e vértices rente à superfície', () => {
    const route = new GlobeRoute();
    const rb = buildRibbon(route, 0.01, 120);
    expect(rb.positions.length).toBe((120 + 1) * 2 * 3);
    expect(rb.indices.length).toBe(120 * 6);
    expect(Math.max(...rb.indices)).toBe((120 + 1) * 2 - 1);
    for (let i = 0; i < rb.positions.length; i += 3) {
      const r = Math.hypot(rb.positions[i], rb.positions[i + 1], rb.positions[i + 2]);
      expect(r).toBeGreaterThan(GLOBE_RADIUS);
      expect(r).toBeLessThan(GLOBE_RADIUS + ROUTE_LIFT + 0.002);
    }
  });
});

describe('enquadramento do globo', () => {
  /** Projeta a silhueta de volta em pixels: o diâmetro na tela precisa bater com o pedido. */
  const silhouettePx = (fovDeg: number, height: number) => {
    const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
    const tanAlpha = Math.tan(Math.asin(1 / CAMERA_DISTANCE));
    return (2 * (height / 2) * tanAlpha) / tanHalf;
  };

  it.each([
    [654, 900, false],
    [1100, 1000, false],
    [390, 252, true],
    [768, 330, true],
  ])('%ix%i (compacto=%s): diâmetro na tela = o calculado e sobra espaço negativo', (w, h, compact) => {
    const l = computeStageLayout(w, h, compact);
    expect(silhouettePx(l.fov, h)).toBeCloseTo(l.diameterPx, 3);
    if (!compact) {
      expect(l.diameterPx).toBeLessThanOrEqual(w * 0.8 + 1e-6);
      expect(l.diameterPx).toBeLessThanOrEqual(h * 0.56 + 1e-6);
    }
  });

  it('no celular o globo sobe como horizonte e a rota aponta para o alto da calota', () => {
    const phone = computeStageLayout(390, 252, true);
    const desk = computeStageLayout(654, 900, false);
    expect(phone.focus[1]).toBeGreaterThan(desk.focus[1]);
    expect(phone.diameterPx).toBeGreaterThan(390);
  });
});
