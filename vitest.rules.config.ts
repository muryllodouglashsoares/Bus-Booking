import { defineConfig } from 'vitest/config';

// Testes que exigem o emulador do Firestore (rodar com `npm run test:rules`).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    setupFiles: ['tests/rules/guard.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
