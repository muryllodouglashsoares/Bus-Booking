/**
 * Linha do tempo do ciclo da viagem, como função pura do tempo.
 *
 *  espera na origem → ida → pausa no destino → meia-volta → retorno pelo mesmo trajeto → meia-volta → (repete)
 *
 * O ciclo termina exatamente no estado em que começa (progresso 0, de frente para o destino), então o laço não
 * tem salto: não há teletransporte nem desaparecimento. Como o estado depende só do tempo decorrido (e não de
 * quantos frames foram desenhados), todo ciclo é idêntico ao anterior e nada acumula erro.
 */
export const TIMING = {
  hold: 900,
  travel: 14000,
  dwell: 3000,
  turnAway: 800,
  back: 3000,
  turnBack: 800,
} as const;

export const CYCLE_MS = Object.values(TIMING).reduce((a, b) => a + b, 0);

/** Maior avanço aceito por atualização: uma aba que volta do segundo plano retoma de onde parou, sem saltar. */
export const MAX_STEP_MS = 100;

export type JourneyPhase = 'hold' | 'travel' | 'dwell' | 'turn-away' | 'return' | 'turn-back';

export interface JourneyState {
  phase: JourneyPhase;
  /** Posição ao longo da rota, 0 (origem) … 1 (destino), em comprimento de arco. */
  progress: number;
  /** Giro do ônibus sobre a normal da superfície: 0 = de frente para o destino, π = de costas. */
  heading: number;
  /** Tempo, em ms, desde a chegada ao destino (0 fora da pausa); usado na entrada do marcador. */
  sinceArrival: number;
}

const smootherstep = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/**
 * Perfil de velocidade trapezoidal (acelera, cruza, freia): devolve o espaço percorrido (0…1) no instante x (0…1).
 * `edge` é a fração do tempo gasta em cada rampa. A derivada é contínua nas junções.
 */
export function cruise(x: number, edge: number): number {
  const t = Math.min(1, Math.max(0, x));
  const v = 1 / (1 - edge);
  if (t < edge) return (v * t * t) / (2 * edge);
  if (t <= 1 - edge) return v * (t - edge / 2);
  const r = 1 - t;
  return 1 - (v * r * r) / (2 * edge);
}

export function getJourneyState(elapsedMs: number): JourneyState {
  let t = ((elapsedMs % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;

  if (t < TIMING.hold) return { phase: 'hold', progress: 0, heading: 0, sinceArrival: 0 };
  t -= TIMING.hold;

  if (t < TIMING.travel) return { phase: 'travel', progress: cruise(t / TIMING.travel, 0.16), heading: 0, sinceArrival: 0 };
  t -= TIMING.travel;

  if (t < TIMING.dwell) return { phase: 'dwell', progress: 1, heading: 0, sinceArrival: t };
  t -= TIMING.dwell;

  if (t < TIMING.turnAway) return { phase: 'turn-away', progress: 1, heading: Math.PI * smootherstep(t / TIMING.turnAway), sinceArrival: 0 };
  t -= TIMING.turnAway;

  if (t < TIMING.back) return { phase: 'return', progress: 1 - cruise(t / TIMING.back, 0.3), heading: Math.PI, sinceArrival: 0 };
  t -= TIMING.back;

  return { phase: 'turn-back', progress: 0, heading: Math.PI * (1 - smootherstep(t / TIMING.turnBack)), sinceArrival: 0 };
}

/** Instante usado quando o movimento é reduzido: o ônibus parado a meio caminho, com a rota já traçada até ele. */
export const STILL_MS = TIMING.hold + TIMING.travel * 0.62;

/**
 * Relógio do laço: acumula tempo ativo (nunca o tempo de parede) e dá a volta a cada ciclo, então o valor fica
 * pequeno e preciso mesmo depois de horas. Quando a cena pausa (aba oculta, fora da tela) basta parar de chamar `advance`.
 */
export class LoopClock {
  elapsed = 0;
  cycles = 0;
  /** Tempo ativo desde a montagem, para a entrada inicial da cena (não faz parte do ciclo). */
  activeMs = 0;

  advance(deltaMs: number): number {
    const dt = Math.min(Math.max(deltaMs, 0), MAX_STEP_MS);
    this.activeMs += dt;
    this.elapsed += dt;
    while (this.elapsed >= CYCLE_MS) {
      this.elapsed -= CYCLE_MS;
      this.cycles++;
    }
    return this.elapsed;
  }
}
