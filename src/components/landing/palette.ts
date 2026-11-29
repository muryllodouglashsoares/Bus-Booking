/**
 * Espelho dos tokens de `@theme` em `src/index.css` (que por sua vez espelham as variáveis do Figma).
 * O Tailwind 4 só emite no CSS as variáveis usadas em classes, então a cena 3D não pode lê-las em
 * runtime com segurança; se um token mudar em `index.css`, atualize aqui.
 */
export const PALETTE = {
  brand50: '#eef2fa',
  brand100: '#d9e2f3',
  brand300: '#93a9d6',
  brand500: '#2c55a0',
  brand700: '#1a3a73',
  brand800: '#11264d',
  brand900: '#0a1630',
  accent400: '#f7be3a',
  accent500: '#f2a900',
  line: '#d9dde1',
} as const;
