import type { Page } from '@playwright/test';
import { reservationCode } from '../src/domain/format';
import { seedReservation, expectConsistent } from '../tests/rules/helpers';
import { expect, test } from './support/test';

const seat = (page: Page, n: number) => page.getByRole('button', { name: new RegExp(`^Assento ${n}, (vago|ocupado)`) });
const NAME = 'Maria Souza Lima';
const PHONE = '(83) 99999-8888';

async function openTrip(page: Page, tripId = 'trip-1') {
  await page.goto(`/viagens/${tripId}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Itaporanga');
  await expect(seat(page, 1)).toBeVisible();
}
async function fillPassenger(page: Page, name = NAME, phone = PHONE) {
  await page.getByLabel(/nome completo/i).fill(name);
  await page.getByLabel(/telefone/i).fill(phone);
}
async function reachDetails(page: Page, seats: number[]) {
  await openTrip(page);
  for (const s of seats) await seat(page, s).click();
  await page.getByRole('button', { name: /continuar com/i }).click();
  await fillPassenger(page);
}

test.describe('passageiro', () => {
  test('fluxo completo: consulta viagens, escolhe assentos, reserva e vê o código; o banco reflete a ocupação', async ({ page, backend }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Viagens' }).click();
    await expect(page.getByRole('heading', { name: 'Viagens programadas' })).toBeVisible();

    // Só aparecem viagens abertas; a fechada, a cancelada e a já iniciada ficam de fora.
    await expect(page.locator('a[href="/viagens/trip-1"]')).toBeVisible();
    await expect(page.locator('a[href="/viagens/trip-closed"]')).toHaveCount(0);
    await expect(page.locator('a[href="/viagens/trip-cancelled"]')).toHaveCount(0);
    await expect(page.locator('a[href="/viagens/trip-past"]')).toHaveCount(0);

    await page.locator('a[href="/viagens/trip-1"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Itaporanga → João Pessoa');

    await seat(page, 3).click();
    await seat(page, 4).click();
    await expect(page.getByText('2 assentos selecionados.')).toBeVisible();
    await page.getByRole('button', { name: 'Continuar com 2 assentos' }).click();
    await fillPassenger(page);
    await page.getByRole('button', { name: 'Confirmar reserva' }).click();

    await expect(page).toHaveURL(/\/reserva\/confirmada/);
    await expect(page.getByRole('heading', { name: 'Reserva confirmada' })).toBeVisible();
    const code = (await page.getByLabel(/^Código da reserva/).textContent())?.trim() ?? '';
    expect(code).toMatch(/^[A-Z0-9-]{6,}$/);

    // Estado real do banco, não só a interface.
    const snap = await expectConsistent(backend.env, 'trip-1');
    expect(snap.reservations).toHaveLength(1);
    expect(snap.reservations[0]).toMatchObject({ status: 'confirmed', seats: [3, 4], passengerName: NAME, phone: '+5583999998888' });
    expect(reservationCode(snap.reservations[0].id)).toBe(code);
    expect(snap.seats).toEqual([
      { seat: 3, reservationId: snap.reservations[0].id },
      { seat: 4, reservationId: snap.reservations[0].id },
    ]);
  });

  test('assento já ocupado aparece bloqueado e não pode ser selecionado', async ({ page, backend }) => {
    await seedReservation(backend.env, 'ocupada', [2]);
    await openTrip(page);
    await expect(seat(page, 2)).toBeDisabled();
    await expect(seat(page, 2)).toHaveAccessibleName(/ocupado/);
    await expect(page.getByText('Nenhum assento selecionado.')).toBeVisible();
  });

  test('assento ocupado por outra pessoa DURANTE a seleção sai da seleção, com aviso, e nada é reservado', async ({ page, backend }) => {
    await openTrip(page);
    await seat(page, 5).click();
    await expect(page.getByText('1 assento selecionado.')).toBeVisible();

    await seedReservation(backend.env, 'outra-pessoa', [5]); // outra pessoa confirma o assento 5

    await expect(page.getByText(/assento 5 acabou de ser reservado por outra pessoa/i)).toBeVisible();
    await expect(page.getByText('Nenhum assento selecionado.')).toBeVisible();
    await expect(seat(page, 5)).toBeDisabled();
    expect((await backend.trip('trip-1')).reservations).toHaveLength(1); // só a da outra pessoa
  });

  test('não permite selecionar mais assentos do que o limite', async ({ page }) => {
    await openTrip(page);
    for (const s of [1, 2, 3, 4, 5, 6]) await seat(page, s).click();
    await expect(page.getByText('6 assentos selecionados.')).toBeVisible();

    await seat(page, 7).click();
    await expect(page.getByText('Você pode reservar até 6 assentos por vez.')).toBeVisible();
    await expect(page.getByText('6 assentos selecionados.')).toBeVisible();
    await expect(seat(page, 7)).toHaveAttribute('aria-pressed', 'false');
  });

  test('dados inválidos mostram erros e não gravam nada', async ({ page, backend }) => {
    await openTrip(page);
    await seat(page, 1).click();
    await page.getByRole('button', { name: /continuar com/i }).click();

    await page.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(page.getByText('Informe o nome completo.')).toBeVisible();
    await expect(page.getByText('Informe um telefone válido com DDD.')).toBeVisible();

    await fillPassenger(page, 'Maria', '123');
    await page.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(page.getByText('Informe nome e sobrenome.')).toBeVisible();
    await expect(page.getByText('Informe um telefone válido com DDD.')).toBeVisible();

    await expect(page).not.toHaveURL(/confirmada/);
    const snap = await backend.trip('trip-1');
    expect(snap.reservations).toHaveLength(0);
    expect(snap.seats).toHaveLength(0);
  });

  for (const [descricao, tripId] of [['encerrada para reservas', 'trip-closed'], ['cancelada', 'trip-cancelled'], ['inexistente', 'trip-nao-existe']] as const) {
    test(`viagem ${descricao}: informa indisponibilidade`, async ({ page }) => {
      await page.goto(`/viagens/${tripId}`);
      await expect(page.getByRole('heading', { name: 'Viagem indisponível' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Ver outras viagens' })).toBeVisible();
    });
  }

  test('falha de conexão na confirmação: mensagem clara, sem confirmação falsa; ao reconectar, uma única reserva é criada', async ({ page, context, backend }) => {
    test.setTimeout(150_000);
    await reachDetails(page, [3, 4]);

    await context.setOffline(true);
    await page.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /sem conexão|não conseguimos confirmar/i })).toBeVisible({ timeout: 90_000 });
    await expect(page).not.toHaveURL(/confirmada/);
    await expect(page.getByText('2 assentos selecionados.')).toBeVisible(); // seleção preservada
    expect((await backend.trip('trip-1')).reservations).toHaveLength(0);

    await context.setOffline(false);
    // Repetir é seguro (mesma chave de idempotência); a reconexão do SDK pode levar alguns segundos.
    await expect(async () => {
      await page.getByRole('button', { name: 'Confirmar reserva' }).click();
      await expect(page.getByRole('heading', { name: 'Reserva confirmada' })).toBeVisible({ timeout: 15_000 });
    }).toPass({ timeout: 90_000 });

    const snap = await expectConsistent(backend.env, 'trip-1');
    expect(snap.reservations).toHaveLength(1);
    expect(snap.seats.map((s) => s.seat)).toEqual([3, 4]);
  });

  test('duas pessoas confirmam o mesmo assento ao mesmo tempo: só uma reserva existe e a outra é avisada', async ({ page, browser, backend }) => {
    const other = await browser.newContext({ locale: 'pt-BR' });
    const pageB = await other.newPage();
    try {
      await reachDetails(page, [6]);
      await reachDetails(pageB, [6]);

      await Promise.all([
        page.getByRole('button', { name: 'Confirmar reserva' }).click(),
        pageB.getByRole('button', { name: 'Confirmar reserva' }).click(),
      ]);

      const confirmed = [page, pageB].map((p) => p.getByRole('heading', { name: 'Reserva confirmada' }));
      const lost = [page, pageB].map((p) => p.getByText(/assento 6 acabou de ser reservado por outra pessoa/i));
      await expect.poll(async () => (await Promise.all(confirmed.map((l) => l.isVisible()))).filter(Boolean).length, { timeout: 30_000 }).toBe(1);
      await expect.poll(async () => (await Promise.all(lost.map((l) => l.isVisible()))).filter(Boolean).length, { timeout: 30_000 }).toBe(1);

      const snap = await expectConsistent(backend.env, 'trip-1');
      expect(snap.reservations).toHaveLength(1);
      expect(snap.seats).toEqual([{ seat: 6, reservationId: snap.reservations[0].id }]);
    } finally {
      await other.close();
    }
  });
});
