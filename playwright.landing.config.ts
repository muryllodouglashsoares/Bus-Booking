import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** Só a fumaça da jornada 3D: não precisa dos emuladores do Firebase. */
export default defineConfig({
  ...base,
  testMatch: 'landing.spec.ts',
  globalSetup: undefined,
  reporter: [['list']],
});
