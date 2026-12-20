/**
 * Fixtures dos testes E2E: acesso ao emulador (semente, leitura do estado real do banco) e recriação dos dados ANTES DE CADA
 * teste, de modo que nenhum teste dependa de ordem ou de resíduos de execuções anteriores.
 */
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { test as base } from '@playwright/test';
import { PROJECT_ID, asFs, resetAndSeed, snapshotTrip, startEnv } from '../../tests/rules/helpers';

export interface TestUser { email: string; password: string; uid: string }
export interface Backend {
  env: RulesTestEnvironment;
  users: { admin: TestUser; common: TestUser; disabled: TestUser };
  /** Estado real do banco para uma viagem (regras desligadas). */
  trip: (tripId: string) => ReturnType<typeof snapshotTrip>;
  reset: () => Promise<void>;
}

const authBase = () => `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`;

async function clearAuth(): Promise<void> {
  const res = await fetch(`${authBase()}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Falha ao limpar o Auth Emulator (${res.status}).`);
}

async function createAuthUser(email: string, password: string): Promise<string> {
  const res = await fetch(`${authBase()}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=e2e-fake-api-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  if (!res.ok) throw new Error(`Falha ao criar usuário no Auth Emulator (${res.status}).`);
  return ((await res.json()) as { localId: string }).localId;
}

const PASSWORD = 'Senha-E2E-123';

export const test = base.extend<{ _fresh: void }, { backend: Backend }>({
  backend: [
    async ({}, use) => {
      const env = await startEnv().then((c) => c.env);
      const users = {
        admin: { email: 'admin@e2e.test', password: PASSWORD, uid: '' },
        common: { email: 'comum@e2e.test', password: PASSWORD, uid: '' },
        disabled: { email: 'desativado@e2e.test', password: PASSWORD, uid: '' },
      };
      const backend: Backend = {
        env,
        users,
        trip: (tripId) => snapshotTrip(env, tripId),
        reset: async () => {
          await clearAuth();
          await resetAndSeed(env); // limpa o Firestore e cria ônibus, motorista e viagens (trip-1 aberta, trip-closed, ...)
          for (const u of Object.values(users)) u.uid = await createAuthUser(u.email, u.password);
          await env.withSecurityRulesDisabled(async (ctx) => {
            const db = asFs(ctx);
            await setDoc(doc(db, 'adminUsers', users.admin.uid), { name: 'Admin E2E', active: true });
            await setDoc(doc(db, 'adminUsers', users.disabled.uid), { name: 'Admin desativado', active: false });
          }); // `common` NÃO tem documento em adminUsers
        },
      };
      await use(backend);
      await env.cleanup();
    },
    { scope: 'worker' },
  ],
  // Antes de cada teste: dados novos e previsíveis. Depois do último, o worker limpa o ambiente de teste.
  _fresh: [
    async ({ backend }, use) => {
      await backend.reset();
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
