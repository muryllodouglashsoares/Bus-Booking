/**
 * Estado real da preparação da jornada 3D, compartilhado entre o hero de espera (fallback do Suspense), a jornada
 * e a cena. Não importa three: fica no chunk principal para a tela de espera existir antes do WebGL.
 *
 * Cada etapa só é marcada quando o código que a executa chega lá; não há porcentagem, porque nenhuma etapa tem peso
 * conhecido em relação às outras. `done`/`total` aparecem só onde a contagem existe de verdade (programas e texturas).
 */
export type LoadStep =
  | 'chunk' // baixando o pacote da jornada (three, R3F)
  | 'build' // contexto WebGL + montagem de ônibus, passageiros e rua
  | 'compile' // enviando os shaders para compilar
  | 'link' // esperando o driver terminar a compilação
  | 'finalize' // finalizando cada programa
  | 'textures' // enviando texturas para a placa de vídeo
  | 'frame' // desenhando o primeiro quadro
  | 'ready'; // primeiro quadro na tela

export interface LoadState {
  step: LoadStep;
  done?: number;
  total?: number;
  /** Muda a cada nova preparação (o canvas é descartado longe da jornada e recriado na volta). */
  run: number;
}

export interface LoadTracker {
  get(): LoadState;
  set(step: LoadStep, done?: number, total?: number): void;
  subscribe(listener: () => void): () => void;
}

/** Paradas da linha de embarque, na ordem em que acontecem. */
export const STOPS = ['Cena', 'Ônibus', 'Materiais', 'Texturas', 'Partida'] as const;

const STOP_OF: Record<LoadStep, number> = { chunk: 0, build: 1, compile: 2, link: 2, finalize: 2, textures: 3, frame: 4, ready: 5 };

/** Quantas paradas já foram concluídas (0…5). A parada atual é a de índice igual a esse número. */
export function stopsDone(step: LoadStep): number {
  return STOP_OF[step];
}

const count = (s: LoadState, suffix = ''): string => (s.total ? ` (${s.done ?? 0} de ${s.total}${suffix})` : '');

/** Texto de estado, sempre descrevendo o que está acontecendo agora. */
export function statusText(s: LoadState): string {
  switch (s.step) {
    case 'chunk':
      return 'Baixando a cena 3D';
    case 'build':
      return 'Montando o ônibus, os passageiros e a rua';
    case 'compile':
      return `Compilando materiais${count(s)}`;
    case 'link':
      return `Aguardando a placa de vídeo${count(s, ' prontos')}`;
    case 'finalize':
      return `Finalizando materiais${count(s)}`;
    case 'textures':
      return `Enviando texturas${count(s)}`;
    case 'frame':
      return 'Desenhando o primeiro quadro';
    case 'ready':
      return 'Pronto para embarcar';
  }
}

export function createLoadTracker(): LoadTracker {
  let state: LoadState = { step: 'chunk', run: 0 };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(step, done, total) {
      if (state.step === step && state.done === done && state.total === total) return;
      // voltar à montagem significa um novo canvas: nova rodada
      const run = step === 'build' && state.step !== 'chunk' && state.step !== 'build' ? state.run + 1 : state.run;
      state = { step, done, total, run };
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
