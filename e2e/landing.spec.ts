import { expect, test, type Page } from '@playwright/test';

/**
 * Fumaça da jornada 3D. Não lê nem grava no Firebase, então também roda sem emuladores:
 * `npm run test:landing`. O navegador sem GPU usa SwiftShader, por isso os tempos são folgados.
 */
test.describe.configure({ timeout: 240_000 });

/** A cena só fica opaca depois de compilar materiais e desenhar o primeiro quadro. */
const sceneReady = (page: Page) =>
  expect(page.locator('#jornada canvas')).toBeVisible({ timeout: 180_000 }).then(() =>
    expect(page.getByText(/Preparando o embarque|Tudo pronto/)).toHaveCount(0, { timeout: 180_000 }),
  );

const journeyHeight = (page: Page) => page.locator('#jornada').evaluate((el) => (el as HTMLElement).offsetHeight / innerHeight);

test('a cena 3D carrega sem erros de página', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await sceneReady(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Escolha seu assento');
  expect(errors).toEqual([]);
});

test('rolar para longe e voltar mantém a jornada 3D', async ({ page }) => {
  await page.goto('/');
  await sceneReady(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator('#jornada canvas')).toHaveCount(0); // descartada longe da tela
  await page.waitForTimeout(1500); // o R3F força a perda do contexto ~500 ms depois de desmontar
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('#jornada canvas')).toHaveCount(1, { timeout: 30_000 });
  expect(await journeyHeight(page)).toBeGreaterThan(4);
});

test('com movimento reduzido não há travessia e as frases ficam em texto', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await sceneReady(page);
  expect(await journeyHeight(page)).toBeLessThanOrEqual(1.5);
  await expect(page.getByText('Sua viagem, no seu ritmo.')).toBeVisible();
});

test('sem WebGL a página continua utilizável', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : original.apply(this, [type, ...rest] as never);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.locator('#jornada canvas')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('form', { name: 'Buscar viagens' })).toBeVisible();
});

test('no celular não há rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await sceneReady(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
