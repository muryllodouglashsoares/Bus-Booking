import { describe, expect, it, vi } from 'vitest';
import { watchContextLoss } from '../../src/components/landing/webgl';

const lose = (canvas: HTMLCanvasElement): Event => {
  const event = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(event);
  return event;
};

describe('watchContextLoss', () => {
  it('avisa a perda de contexto de um canvas em uso e pede restauração', () => {
    const canvas = document.createElement('canvas');
    const onLost = vi.fn();
    watchContextLoss(canvas, onLost);
    expect(lose(canvas).defaultPrevented).toBe(true);
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it('depois de desligado, a perda forçada pela desmontagem é ignorada', () => {
    const canvas = document.createElement('canvas');
    const onLost = vi.fn();
    watchContextLoss(canvas, onLost)();
    lose(canvas);
    expect(onLost).not.toHaveBeenCalled();
  });
});
