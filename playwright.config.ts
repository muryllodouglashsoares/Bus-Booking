import { defineConfig, devices } from '@playwright/test';

/**
 * Testes E2E. Rodam contra o app local (Vite) conectado AOS EMULADORES do Firebase (projeto fictício `demo-bus-booking`).
 * Use `npm run test:e2e`: ele sobe os emuladores (auth + firestore) e define FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST.
 * As variáveis VITE_* abaixo sobrepõem qualquer .env/.env.local, então o app nunca usa a configuração de produção.
 */
const PORT = 5199;

export default defineConfig({
  testDir: './e2e',
  // Um único banco de emulador compartilhado: os testes rodam em série e cada um recria seus dados (e2e/support/test.ts).
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  globalSetup: './e2e/support/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Sem GPU, o Chromium só entrega WebGL pelo SwiftShader (necessário para a jornada 3D da landing).
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--enable-unsafe-swiftshader'] } } }],
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_USE_EMULATORS: 'true',
      VITE_FIREBASE_API_KEY: 'e2e-fake-api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-bus-booking.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-bus-booking',
      VITE_FIREBASE_APP_ID: '1:000000000000:web:e2e',
    },
  },
});
