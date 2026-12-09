import { describe, expect, it } from 'vitest';
import { CYCLE_MS, LoopClock, MAX_STEP_MS, STILL_MS, TIMING, cruise, getJourneyState } from '../../src/components/login/journeyLoop';

describe('ciclo da viagem (laço infinito)', () => {
  it('termina exatamente onde começa: sem salto de posição nem de giro entre ciclos', () => {
    const start = getJourneyState(0);
    const justBefore = getJourneyState(CYCLE_MS - 1e-6);
    const next = getJourneyState(CYCLE_MS);
    expect(next).toEqual(start);
    expect(justBefore.progress).toBeCloseTo(start.progress, 5);
    expect(justBefore.heading).toBeCloseTo(start.heading, 5);
  });

  it('é periódico: todo ciclo é idêntico ao primeiro, mesmo depois de muitas horas', () => {
    for (const t of [0, 1000, 5000, 15500, 19000, 21000]) {
      const first = getJourneyState(t);
      for (const n of [1, 7, 1000, 100_000]) expect(getJourneyState(t + n * CYCLE_MS).progress).toBeCloseTo(first.progress, 6);
    }
  });

  it('percorre origem → destino → pausa → volta, sem nunca sair de [0, 1]', () => {
    const order: string[] = [];
    let prev = -1;
    for (let t = 0; t < CYCLE_MS; t += 25) {
      const s = getJourneyState(t);
      expect(s.progress).toBeGreaterThanOrEqual(0);
      expect(s.progress).toBeLessThanOrEqual(1);
      if (s.phase !== order[order.length - 1]) order.push(s.phase);
      if (s.phase === 'travel') {
        expect(s.progress).toBeGreaterThanOrEqual(prev - 1e-9); // nunca recua na ida
        prev = s.progress;
      }
    }
    expect(order).toEqual(['hold', 'travel', 'dwell', 'turn-away', 'return', 'turn-back']);
  });

  it('chega ao destino e fica parado por um instante', () => {
    const arrive = TIMING.hold + TIMING.travel;
    expect(getJourneyState(arrive - 1).progress).toBeGreaterThan(0.999);
    expect(getJourneyState(arrive + TIMING.dwell / 2)).toMatchObject({ phase: 'dwell', progress: 1, heading: 0 });
    expect(getJourneyState(arrive + 500).sinceArrival).toBe(500);
  });

  it('não tem descontinuidade em nenhuma fronteira de fase (posição e giro variam suavemente)', () => {
    let t: number = TIMING.hold;
    const bounds = [t];
    for (const d of [TIMING.travel, TIMING.dwell, TIMING.turnAway, TIMING.back, TIMING.turnBack]) bounds.push((t += d));
    for (const b of bounds) {
      const a = getJourneyState(b - 0.01);
      const c = getJourneyState(b + 0.01);
      expect(Math.abs(a.progress - c.progress)).toBeLessThan(1e-3);
      expect(Math.abs(a.heading - c.heading)).toBeLessThan(1e-3);
    }
  });

  it('o perfil de velocidade (cruise) vai de 0 a 1 de forma contínua e monótona', () => {
    let prev = 0;
    for (let x = 0; x <= 1.0001; x += 0.005) {
      const v = cruise(x, 0.16);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = v;
    }
    expect(cruise(0, 0.16)).toBe(0);
    expect(cruise(1, 0.16)).toBeCloseTo(1, 10);
    expect(cruise(0.16, 0.16)).toBeCloseTo(cruise(0.16 + 1e-9, 0.16), 6);
  });

  it('STILL_MS (movimento reduzido) cai no meio da ida', () => {
    const s = getJourneyState(STILL_MS);
    expect(s.phase).toBe('travel');
    expect(s.progress).toBeGreaterThan(0.3);
    expect(s.progress).toBeLessThan(0.9);
  });
});

describe('LoopClock', () => {
  it('dá a volta a cada ciclo sem acumular erro e conta os ciclos', () => {
    const clock = new LoopClock();
    for (let i = 0; i < 50 * 60 * 3; i++) clock.advance(1000 / 60 + 0); // ~3 min a 60 fps
    expect(clock.elapsed).toBeGreaterThanOrEqual(0);
    expect(clock.elapsed).toBeLessThan(CYCLE_MS);
    expect(clock.cycles * CYCLE_MS + clock.elapsed).toBeCloseTo(50 * 60 * 3 * (1000 / 60), 3);
  });

  it('o resultado depende do tempo, não do número de quadros', () => {
    const fast = new LoopClock();
    const slow = new LoopClock();
    for (let i = 0; i < 1200; i++) fast.advance(10);
    for (let i = 0; i < 200; i++) slow.advance(60);
    expect(fast.cycles * CYCLE_MS + fast.elapsed).toBeCloseTo(slow.cycles * CYCLE_MS + slow.elapsed, 6);
  });

  it('retoma de onde parou depois de uma pausa longa (aba em segundo plano): o avanço é limitado', () => {
    const clock = new LoopClock();
    clock.advance(1000);
    const before = clock.elapsed;
    clock.advance(10 * 60 * 1000); // aba voltou depois de 10 minutos
    expect(clock.elapsed - before).toBeCloseTo(MAX_STEP_MS, 6);
    clock.advance(-50);
    expect(clock.elapsed - before).toBeCloseTo(MAX_STEP_MS, 6); // tempo negativo é ignorado
  });
});
