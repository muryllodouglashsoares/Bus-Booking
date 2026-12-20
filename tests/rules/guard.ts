/**
 * Trava de segurança dos testes de integração: só rodam contra o emulador local e o projeto fictício `demo-*`.
 * Carregado por `setupFiles` em vitest.rules.config.ts, antes de qualquer teste.
 */
const host = process.env.FIRESTORE_EMULATOR_HOST;

if (!host) {
  throw new Error(
    'FIRESTORE_EMULATOR_HOST não definido: estes testes só rodam no emulador. Use `npm run test:rules` (ele inicia o emulador).',
  );
}
if (!/^(127\.0\.0\.1|localhost|\[::1\]|::1):\d+$/.test(host)) {
  throw new Error(`FIRESTORE_EMULATOR_HOST aponta para um host não local (${host}). Testes destrutivos e de concorrência nunca devem sair da máquina.`);
}
