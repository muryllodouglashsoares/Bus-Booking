import type { Page } from '@playwright/test';
import { invariantViolations, seedReservation } from '../tests/rules/helpers';
import { expect, test, type TestUser } from './support/test';

async function login(page: Page, user: TestUser) {
  await page.goto('/admin/login');
  await expect(page.getByRole('heading', { name: 'Acesso administrativo' })).toBeVisible();
  await page.locator('input[type="email"]').fill(user.email);
  await page.locator('input[type="password"]').fill(user.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test.describe('administrador', () => {
  test('login, painel, viagens, reserva localizada e cancelada: status, assentos liberados e auditoria', async ({ page, backend }) => {
    await seedReservation(backend.env, 'res-e2e', [3, 4], 'trip-1');
    await seedReservation(backend.env, 'res-outra', [6], 'trip-1', { passengerName: 'Joana Pereira' });

    await login(page, backend.users.admin);
    await expect(page).toHaveURL(/\/admin\/?$/);

    await page.getByRole('link', { name: 'Viagens' }).first().click();
    await expect(page).toHaveURL(/\/admin\/viagens$/);
    await expect(page.getByRole('heading', { name: 'Viagens', level: 1 })).toBeVisible();
    await page.locator('a[href="/admin/viagens/trip-1/reservas"]').click();

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Itaporanga');
    await expect(page.getByText('Reservas (2 ativas)')).toBeVisible();

    // Localiza a reserva pelo nome.
    await page.getByLabel('Buscar reserva por nome, telefone ou código').fill('Maria');
    await expect(page.getByText('Joana Pereira')).toHaveCount(0);
    const row = page.getByRole('row').filter({ hasText: 'Maria Silva' });
    await expect(row).toContainText('3, 4');
    await row.getByRole('button', { name: 'Cancelar', exact: true }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Cancelar reserva?' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar reserva' }).click();

    // Interface: status atualizado, assentos liberados.
    await expect(page.getByText(/cancelada\. Os assentos foram liberados\./)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Histórico de cancelamentos' })).toBeVisible();
    await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Assento 3, vago/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Assento 4, vago/ })).toBeVisible();

    // Banco: reserva preservada como cancelada, assentos liberados, outra reserva intacta e auditoria registrada.
    const snap = await backend.trip('trip-1');
    expect(invariantViolations(snap)).toEqual([]);
    expect(snap.reservations.find((r) => r.id === 'res-e2e')).toMatchObject({ status: 'cancelled', cancelledBy: backend.users.admin.uid, seats: [3, 4] });
    expect(snap.reservations.find((r) => r.id === 'res-outra')).toMatchObject({ status: 'confirmed' });
    expect(snap.seats).toEqual([{ seat: 6, reservationId: 'res-outra' }]);
    expect(snap.audits).toEqual(['cancel_res-e2e']);
  });

  test('sem autenticação, o painel redireciona para o login', async ({ page }) => {
    await page.goto('/admin/viagens/trip-1/reservas');
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByRole('heading', { name: 'Acesso administrativo' })).toBeVisible();
  });

  test('usuário autenticado sem permissão de administrador não acessa o painel', async ({ page, backend }) => {
    await seedReservation(backend.env, 'res-e2e', [3], 'trip-1');
    await login(page, backend.users.common);
    await expect(page.getByText(/não está autorizado/i)).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login/);

    await page.goto('/admin/viagens/trip-1/reservas');
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByText('Maria Silva')).toHaveCount(0);
    expect((await backend.trip('trip-1')).reservations[0]).toMatchObject({ status: 'confirmed' });
  });

  test('administrador desativado perde o acesso', async ({ page, backend }) => {
    await login(page, backend.users.disabled);
    await expect(page.getByText(/não está autorizado/i)).toBeVisible();
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login/);
  });
});
