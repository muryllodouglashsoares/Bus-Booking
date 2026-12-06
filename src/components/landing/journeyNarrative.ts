import type { BusDims } from './busDims';
import { progressAtRow, smootherstep } from './cameraPath';

/**
 * Narrativa da jornada: cada mensagem tem uma janela de entrada (opacidade 0 → 1) e, exceto a última, uma de saída
 * (1 → 0), medidas no progresso do scroll (0…1). A opacidade é função pura do progresso: nada de timers, então
 * parar, acelerar, voltar ou recarregar no meio do percurso sempre cai no estado certo.
 *
 * As fronteiras entre mensagens são ancoradas em fileiras reais do ônibus (`progressAtRow`), e as janelas de
 * duas mensagens vizinhas se sobrepõem de propósito: a anterior começa a sair antes de a próxima terminar de entrar.
 */

export type NarrativeSide = 'left' | 'right';

export interface NarrativeMessage {
  id: string;
  text: string;
  /** Lado da tela em que a mensagem aparece. Alterna a cada frase, começando pela direita (o hero ocupa a esquerda). */
  side: NarrativeSide;
  /** [início, fim] do aumento de opacidade. */
  fadeIn: readonly [number, number];
  /** [início, fim] da redução de opacidade; `null` na última mensagem (fica até o fim do percurso). */
  fadeOut: readonly [number, number] | null;
}

/** Abertura (hero): some enquanto a câmera se aproxima da porta, pouco antes de a primeira mensagem surgir. */
export const OPENING_FADE = [0.1, 0.26] as const;

/** Entrada da primeira mensagem: a câmera já está diante da porta quando ela fica totalmente legível. */
const FIRST_IN = [0.24, 0.31] as const;

/**
 * Textos de referência do briefing. Ficam fora de `buildNarrative` para a versão estática (reduced motion / sem
 * WebGL) usar exatamente as mesmas frases.
 */
export const NARRATIVE_TEXTS = [
  { id: 'embarque', text: 'Sua próxima viagem começa aqui.' },
  { id: 'conforto', text: 'Segurança e conforto em um só lugar.' },
  { id: 'escolha', text: 'Escolha o seu lugar, do seu jeito.' },
  { id: 'praticidade', text: 'Mais praticidade para viajar com quem importa.' },
  { id: 'ritmo', text: 'Sua viagem, no seu ritmo.' },
  { id: 'encerramento', text: 'Escolha seu assento e viaje tranquilo.' },
] as const;

/**
 * Fronteiras entre mensagens, em fileiras (0 = borda dianteira da fileira 1; `rows` = borda traseira da última),
 * como fração do total. Para 11 fileiras: ~0,6 · 3,2 · 5,6 · 8 · saída.
 */
const BOUNDARY_ROWS = [0.055, 0.29, 0.51, 0.73, 1] as const;

export interface NarrativeOptions {
  /** Largura (em progresso) da zona em que uma mensagem sai e a seguinte entra. Maior no mobile, onde o scroll é mais curto. */
  overlap?: number;
}

export function buildNarrative(dims: BusDims, { overlap = 0.032 }: NarrativeOptions = {}): NarrativeMessage[] {
  const bounds = BOUNDARY_ROWS.map((f) => progressAtRow(dims, f * dims.rows));
  return NARRATIVE_TEXTS.map((m, i): NarrativeMessage => {
    const fadeIn: readonly [number, number] = i === 0 ? FIRST_IN : [bounds[i - 1] - 0.3 * overlap, bounds[i - 1] + 0.7 * overlap];
    const fadeOut: readonly [number, number] | null = i < bounds.length ? [bounds[i] - 0.5 * overlap, bounds[i] + 0.5 * overlap] : null;
    return { ...m, side: i % 2 === 0 ? 'right' : 'left', fadeIn, fadeOut };
  });
}

/** Opacidade 0…1 de uma mensagem no progresso `p`. Curva suave (derivadas nulas nas pontas), previsível e reversível. */
export function narrativeOpacity(p: number, m: Pick<NarrativeMessage, 'fadeIn' | 'fadeOut'>): number {
  const up = smootherstep((p - m.fadeIn[0]) / (m.fadeIn[1] - m.fadeIn[0]));
  const down = m.fadeOut ? 1 - smootherstep((p - m.fadeOut[0]) / (m.fadeOut[1] - m.fadeOut[0])) : 1;
  return up * down;
}

/** Opacidade do bloco de abertura (hero). */
export function openingOpacity(p: number): number {
  return 1 - smootherstep((p - OPENING_FADE[0]) / (OPENING_FADE[1] - OPENING_FADE[0]));
}
