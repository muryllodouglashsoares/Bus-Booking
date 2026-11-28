/**
 * Espelho dos tokens de `@theme` em `src/index.css` (que por sua vez espelham as variáveis do Figma).
 * O Tailwind 4 só emite no CSS as variáveis usadas em classes, então a cena 3D não pode lê-las em
 * runtime com segurança; se um token mudar em `index.css`, atualize aqui.
 */
export const PALETTE = {
  brand50: '#eaf1f5',
  brand100: '#d2e1ea',
  brand300: '#8fb2c6',
  brand500: '#2f6b8c',
  brand700: '#14465f',
  brand800: '#0e2f44',
  brand900: '#0a2233',
  accent400: '#f7be3a',
  accent500: '#f2a900',
  line: '#d9dde1',
} as const;
