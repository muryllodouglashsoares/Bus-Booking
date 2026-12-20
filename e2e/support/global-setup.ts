/** Trava de segurança: o E2E só roda com os emuladores locais (projeto fictício `demo-*`). */
const local = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/;

export default function globalSetup(): void {
  for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'] as const) {
    const value = process.env[name];
    if (!value) throw new Error(`${name} não definido. Rode os testes com \`npm run test:e2e\` (ele inicia os emuladores).`);
    if (!local.test(value)) throw new Error(`${name}=${value} não é local. Os testes E2E nunca devem sair da máquina.`);
  }
}
