import { describe, expect, it } from 'vitest';
import { resolveQualityProfile } from '../../src/components/landing/hardwareTier';

describe('hardwareTier', () => {
  it('seleciona perfil alto apenas para desktop capaz sem software renderer', () => {
    const p = resolveQualityProfile({
      compact: false,
      reducedMotion: false,
      cores: 8,
      memoryGb: 16,
      renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)',
    });
    expect(p).toMatchObject({ tier: 'high', antialias: true, shadows: true, dpr: [1, 2] });
  });

  it('rebaixa para low em software renderer, baixa memória ou movimento reduzido', () => {
    expect(
      resolveQualityProfile({ compact: false, reducedMotion: false, cores: 12, memoryGb: 16, renderer: 'Google SwiftShader' }).tier,
    ).toBe('low');
    expect(resolveQualityProfile({ compact: false, reducedMotion: true, cores: 8, memoryGb: 16 }).tier).toBe('low');
    expect(resolveQualityProfile({ compact: false, reducedMotion: false, cores: 2, memoryGb: 8 }).tier).toBe('low');
  });

  it('seleciona perfil intermediário em dispositivos compactos ou intermediários', () => {
    const p = resolveQualityProfile({ compact: true, reducedMotion: false, cores: 8, memoryGb: 8 });
    expect(p).toMatchObject({ tier: 'medium', antialias: false, shadows: false, dpr: [1, 1.5] });
  });
});
