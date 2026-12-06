import { describe, expect, it } from 'vitest';
import { createBusDims } from '../../src/components/landing/busDims';
import { TIMELINE, getCameraPose, progressAtRow } from '../../src/components/landing/cameraPath';
import { NARRATIVE_TEXTS, buildNarrative, narrativeOpacity, openingOpacity } from '../../src/components/landing/journeyNarrative';
import { buildLayout } from '../../src/domain/layout';

const layout = buildLayout({ rows: 11, left: 2, right: 2 });
const dims = createBusDims(layout.rows);
const messages = buildNarrative(dims);
const samples = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let p = from; p <= to + 1e-9; p += step) out.push(p);
  return out;
};

describe('progressAtRow', () => {
  it('é monótona e cai dentro do trecho do corredor', () => {
    let prev = -1;
    for (let r = 0; r <= layout.rows; r += 0.5) {
      const p = progressAtRow(dims, r);
      expect(p).toBeGreaterThan(prev);
      expect(p).toBeGreaterThanOrEqual(TIMELINE.entryEnd);
      expect(p).toBeLessThanOrEqual(TIMELINE.aisleEnd);
      prev = p;
    }
  });

  it('é a inversa da câmera: no progresso devolvido, a câmera está na fileira pedida', () => {
    for (const r of [1.5, 4.5, 7.5, 10.5]) {
      expect(getCameraPose(progressAtRow(dims, r), dims).currentRow).toBe(Math.floor(r) + 1);
    }
  });
});

describe('narrativa da jornada', () => {
  it('alterna os lados da tela, começando pela direita e terminando na esquerda (onde fica a chamada final)', () => {
    expect(messages.map((m) => m.side)).toEqual(['right', 'left', 'right', 'left', 'right', 'left']);
  });

  it('usa as seis frases do briefing, na ordem', () => {
    expect(messages.map((m) => m.text)).toEqual(NARRATIVE_TEXTS.map((m) => m.text));
    expect(messages[0].text).toBe('Sua próxima viagem começa aqui.');
    expect(messages[5].text).toBe('Escolha seu assento e viaje tranquilo.');
  });

  it('nenhuma mensagem é visível no estado inicial (hero mostra só a abertura)', () => {
    for (const m of messages) expect(narrativeOpacity(0, m)).toBe(0);
    expect(openingOpacity(0)).toBe(1);
  });

  it('cada mensagem parte de 0, chega a 1, permanece e (exceto a última) volta a 0', () => {
    for (const [i, m] of messages.entries()) {
      expect(narrativeOpacity(m.fadeIn[0] - 1e-6, m)).toBe(0);
      expect(narrativeOpacity(m.fadeIn[1] + 1e-6, m)).toBeGreaterThan(0.999);
      if (m.fadeOut) {
        expect(narrativeOpacity(m.fadeOut[0] - 1e-6, m)).toBeGreaterThan(0.999);
        expect(narrativeOpacity(m.fadeOut[1] + 1e-6, m)).toBe(0);
      } else {
        expect(i).toBe(messages.length - 1);
        expect(narrativeOpacity(1, m)).toBe(1);
      }
    }
  });

  it('há sobreposição controlada: a próxima começa a entrar antes de a anterior terminar de sair', () => {
    for (let i = 0; i < messages.length - 1; i++) {
      const out = messages[i].fadeOut;
      const next = messages[i + 1].fadeIn;
      expect(out).toBeTruthy();
      if (!out) continue;
      expect(next[0]).toBeLessThan(out[1]); // começa a surgir antes de a anterior sumir
      expect(next[0]).toBeGreaterThan(out[0]); // mas só depois de a anterior já ter começado a sair
      expect(next[1]).toBeGreaterThan(out[1]); // a anterior termina transparente antes de a próxima ficar plena
    }
  });

  it('nunca deixa um vazio: do primeiro texto ao fim, a soma das opacidades fica acima de 0,5', () => {
    for (const p of samples(messages[0].fadeIn[1], 1, 0.001)) {
      const total = messages.reduce((s, m) => s + narrativeOpacity(p, m), 0);
      expect(total, `p=${p.toFixed(3)}`).toBeGreaterThan(0.5);
    }
  });

  it('a opacidade é contínua e sem saltos de velocidade (curva suave)', () => {
    const step = 0.0005;
    for (const m of messages) {
      let prev = narrativeOpacity(0, m);
      for (const p of samples(step, 1, step)) {
        const cur = narrativeOpacity(p, m);
        expect(Math.abs(cur - prev)).toBeLessThan(0.05);
        prev = cur;
      }
    }
  });

  it('é função pura do progresso (reversível): o mesmo p dá a mesma opacidade, indo ou voltando', () => {
    const forward = samples(0, 1, 0.01).map((p) => messages.map((m) => narrativeOpacity(p, m)));
    const backward = samples(0, 1, 0.01).reverse().map((p) => messages.map((m) => narrativeOpacity(p, m))).reverse();
    expect(backward).toEqual(forward);
  });

  it('abertura e primeira mensagem não se encavalam além do necessário', () => {
    expect(openingOpacity(messages[0].fadeIn[0])).toBeLessThan(0.05);
  });

  it('cada mensagem está legível (≥ 0,95) por um trecho mínimo do percurso', () => {
    for (const m of messages) {
      const readable = samples(0, 1, 0.001).filter((p) => narrativeOpacity(p, m) >= 0.95).length * 0.001;
      expect(readable).toBeGreaterThan(0.025);
    }
  });
});
