import { describe, expect, it, vi } from 'vitest';
import { createLoadTracker, statusText, stopsDone, STOPS } from '../../src/components/landing/loadProgress';

describe('loadProgress', () => {
  it('cada etapa acende só as paradas que já terminaram', () => {
    expect(stopsDone('chunk')).toBe(0);
    expect(stopsDone('build')).toBe(1);
    expect(stopsDone('compile')).toBe(2);
    expect(stopsDone('link')).toBe(2);
    expect(stopsDone('finalize')).toBe(2);
    expect(stopsDone('textures')).toBe(3);
    expect(stopsDone('frame')).toBe(4);
    expect(stopsDone('ready')).toBe(STOPS.length);
  });

  it('o texto só mostra contagem quando ela existe de verdade, e nunca porcentagem', () => {
    expect(statusText({ step: 'compile', done: 12, total: 41, run: 0 })).toBe('Compilando materiais (12 de 41)');
    expect(statusText({ step: 'link', done: 30, total: 41, run: 0 })).toBe('Aguardando a placa de vídeo (30 de 41 prontos)');
    expect(statusText({ step: 'textures', done: 0, total: 0, run: 0 })).toBe('Enviando texturas');
    expect(statusText({ step: 'chunk', run: 0 })).toBe('Baixando a cena 3D');
    for (const step of ['chunk', 'build', 'compile', 'link', 'finalize', 'textures', 'frame', 'ready'] as const) {
      expect(statusText({ step, done: 5, total: 10, run: 0 })).not.toMatch(/%/);
    }
  });

  it('avisa os inscritos só quando o estado muda', () => {
    const tracker = createLoadTracker();
    const listener = vi.fn();
    const stop = tracker.subscribe(listener);
    tracker.set('build');
    tracker.set('build');
    tracker.set('compile', 1, 4);
    tracker.set('compile', 1, 4);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    tracker.set('ready');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('um canvas recriado começa uma nova rodada; a primeira montagem não', () => {
    const tracker = createLoadTracker();
    tracker.set('build');
    expect(tracker.get().run).toBe(0);
    tracker.set('ready');
    tracker.set('build');
    expect(tracker.get()).toMatchObject({ step: 'build', run: 1 });
  });
});
