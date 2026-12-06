/**
 * Quem está dentro do ônibus da jornada: 14 passageiros + o motorista = 15 personagens.
 *
 * É só dado (nada de three aqui): onde cada um senta, a aparência e como se comporta. Os assentos são escolhidos
 * à mão, e não sorteados, para a distribuição ser sempre a mesma, bonita e verificável por teste: contagem por
 * fileira irregular (0 a 2), os dois lados do corredor equilibrados, fileiras vazias entre os grupos e nenhum
 * passageiro de janela sobre as caixas de roda (fileiras 1, 10 e 11).
 */

export type HairStyle = 'short' | 'buzz' | 'long' | 'bun' | 'curly' | 'cap' | 'bald';

/** Onde cada mão fica. Os alvos em metros estão em `characterModel.ts`. */
export type ArmPose = 'armrest' | 'lap' | 'phone' | 'cross' | 'bag' | 'wheel';

/** Comportamento da cabeça: define a postura-base e a faixa de movimento (ver `passengerMotion.ts`). */
export type HeadMood = 'look' | 'window' | 'aisle' | 'phone' | 'sleep' | 'road';

export interface CharacterSpec {
  id: string;
  /** Fileira (1…rows) e coluna (1…columns) do `BusLayout`, ou o posto de condução. */
  seat: { row: number; col: number } | 'driver';
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  shirt: string;
  /** Mangas compridas (antebraço coberto) ou curtas (antebraço à mostra). */
  sleeves: 'long' | 'short';
  pants: string;
  shoes: string;
  /** Proporções: altura e largura de ombros/tronco (1 = adulto médio). */
  build: { h: number; w: number };
  arms: { left: ArmPose; right: ArmPose };
  head: HeadMood;
  glasses?: boolean;
  beard?: boolean;
  headphones?: string;
  /** Mochila ou bolsa no colo (cor). Só faz sentido com `bag` em alguma das mãos. */
  bag?: string;
  /** Alimenta todas as variações individuais de movimento (fase, frequência, amplitude). */
  seed: number;
}

const SKIN = { fair: '#f1c9a5', light: '#e5b48c', tan: '#c68e63', brown: '#a06a45', deep: '#7a4b31', dark: '#5a3624' } as const;
const HAIR = { black: '#1a1411', darkBrown: '#3b2a20', brown: '#6b4a2f', blond: '#c19a55', gray: '#9a9ca0', auburn: '#7d3c24' } as const;

export const PASSENGER_PLAN: readonly CharacterSpec[] = [
  { id: 'motorista', seat: 'driver', skin: SKIN.tan, hair: HAIR.darkBrown, hairStyle: 'short', shirt: '#1a3a73', sleeves: 'short', pants: '#1f2430', shoes: '#1b1d21', build: { h: 1.02, w: 1.06 }, arms: { left: 'wheel', right: 'wheel' }, head: 'road', beard: true, seed: 101 },

  { id: 'p01', seat: { row: 1, col: 3 }, skin: SKIN.fair, hair: HAIR.blond, hairStyle: 'long', shirt: '#2e86ab', sleeves: 'long', pants: '#2c3e5c', shoes: '#f2f2f2', build: { h: 0.96, w: 0.94 }, arms: { left: 'lap', right: 'phone' }, head: 'phone', seed: 211 },
  { id: 'p02', seat: { row: 2, col: 1 }, skin: SKIN.deep, hair: HAIR.black, hairStyle: 'curly', shirt: '#d9a21f', sleeves: 'short', pants: '#3a3f47', shoes: '#f2f2f2', build: { h: 1.0, w: 1.0 }, arms: { left: 'armrest', right: 'lap' }, head: 'window', headphones: '#e8564a', seed: 322 },
  { id: 'p03', seat: { row: 2, col: 4 }, skin: SKIN.light, hair: HAIR.gray, hairStyle: 'short', shirt: '#4b8f5a', sleeves: 'long', pants: '#6b6254', shoes: '#8a5a3b', build: { h: 1.01, w: 1.08 }, arms: { left: 'armrest', right: 'armrest' }, head: 'look', glasses: true, seed: 433 },
  { id: 'p04', seat: { row: 4, col: 2 }, skin: SKIN.brown, hair: HAIR.black, hairStyle: 'bun', shirt: '#c2455d', sleeves: 'short', pants: '#1f2430', shoes: '#1b1d21', build: { h: 0.95, w: 0.92 }, arms: { left: 'bag', right: 'bag' }, head: 'aisle', bag: '#35495e', seed: 544 },
  { id: 'p05', seat: { row: 5, col: 1 }, skin: SKIN.tan, hair: HAIR.darkBrown, hairStyle: 'cap', shirt: '#f6f1e7', sleeves: 'short', pants: '#4a5f8a', shoes: '#f2f2f2', build: { h: 1.04, w: 1.02 }, arms: { left: 'cross', right: 'cross' }, head: 'sleep', seed: 655 },
  { id: 'p06', seat: { row: 5, col: 3 }, skin: SKIN.fair, hair: HAIR.auburn, hairStyle: 'long', shirt: '#8e5ba0', sleeves: 'long', pants: '#3a3f47', shoes: '#1b1d21', build: { h: 0.97, w: 0.95 }, arms: { left: 'armrest', right: 'phone' }, head: 'phone', glasses: true, seed: 766 },
  { id: 'p07', seat: { row: 6, col: 4 }, skin: SKIN.dark, hair: HAIR.black, hairStyle: 'buzz', shirt: '#e4572e', sleeves: 'short', pants: '#2c3e5c', shoes: '#f2f2f2', build: { h: 1.05, w: 1.06 }, arms: { left: 'lap', right: 'armrest' }, head: 'window', beard: true, seed: 877 },
  { id: 'p08', seat: { row: 7, col: 2 }, skin: SKIN.light, hair: HAIR.brown, hairStyle: 'short', shirt: '#5aa7c9', sleeves: 'long', pants: '#6b6254', shoes: '#8a5a3b', build: { h: 1.0, w: 1.0 }, arms: { left: 'lap', right: 'lap' }, head: 'look', seed: 988 },
  { id: 'p09', seat: { row: 8, col: 1 }, skin: SKIN.brown, hair: HAIR.black, hairStyle: 'curly', shirt: '#35495e', sleeves: 'long', pants: '#1f2430', shoes: '#f2f2f2', build: { h: 0.98, w: 0.97 }, arms: { left: 'armrest', right: 'lap' }, head: 'window', headphones: '#2e86ab', seed: 1099 },
  { id: 'p10', seat: { row: 8, col: 3 }, skin: SKIN.fair, hair: HAIR.gray, hairStyle: 'bald', shirt: '#b9c25d', sleeves: 'short', pants: '#7a5c3e', shoes: '#1b1d21', build: { h: 1.0, w: 1.12 }, arms: { left: 'armrest', right: 'armrest' }, head: 'look', glasses: true, beard: true, seed: 1210 },
  { id: 'p11', seat: { row: 9, col: 2 }, skin: SKIN.tan, hair: HAIR.darkBrown, hairStyle: 'long', shirt: '#e9b8a6', sleeves: 'short', pants: '#4a5f8a', shoes: '#f2f2f2', build: { h: 0.94, w: 0.92 }, arms: { left: 'phone', right: 'lap' }, head: 'phone', seed: 1321 },
  { id: 'p12', seat: { row: 9, col: 4 }, skin: SKIN.deep, hair: HAIR.black, hairStyle: 'short', shirt: '#d94f4f', sleeves: 'long', pants: '#3a3f47', shoes: '#1b1d21', build: { h: 1.03, w: 1.03 }, arms: { left: 'bag', right: 'bag' }, head: 'window', bag: '#d9a21f', seed: 1432 },
  { id: 'p13', seat: { row: 10, col: 3 }, skin: SKIN.light, hair: HAIR.blond, hairStyle: 'cap', shirt: '#2f3a4a', sleeves: 'short', pants: '#2c3e5c', shoes: '#f2f2f2', build: { h: 1.02, w: 1.0 }, arms: { left: 'cross', right: 'cross' }, head: 'sleep', seed: 1543 },
  { id: 'p14', seat: { row: 11, col: 2 }, skin: SKIN.brown, hair: HAIR.auburn, hairStyle: 'bun', shirt: '#4b8f5a', sleeves: 'short', pants: '#6b6254', shoes: '#8a5a3b', build: { h: 0.96, w: 0.94 }, arms: { left: 'lap', right: 'armrest' }, head: 'aisle', glasses: true, seed: 1654 },
];

export const PASSENGER_COUNT = 14;
export const CHARACTER_COUNT = PASSENGER_COUNT + 1;
