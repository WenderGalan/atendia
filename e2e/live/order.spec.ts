import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const account = JSON.parse(readFileSync('.tmp/e2e-account.json', 'utf8')) as {
  login: string;
  password: string;
};

async function login(page: Page) {
  await page.goto('/');
  await page.locator('#login').fill(account.login);
  await page.locator('#password').fill(account.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Conversas', exact: true })).toBeVisible();
}

async function openSimulation(page: Page) {
  await page.getByRole('button', { name: 'Conversas', exact: true }).click();
  await page.getByText('Simulação', { exact: true }).first().click();
  await expect(
    page.locator('textarea[placeholder="Digite uma mensagem como cliente"]'),
  ).toBeVisible();
}

async function sendCustomer(page: Page, text: string) {
  const incoming = page.locator('.message.in');
  const before = await incoming.count();
  await page.locator('textarea[placeholder="Digite uma mensagem como cliente"]').fill(text);
  await page.getByRole('button', { name: 'Enviar mensagem' }).click();
  await expect.poll(async () => incoming.count(), { timeout: 90_000 }).toBeGreaterThan(before);
  return (await incoming.last().innerText()).trim();
}

test('conversa de entrega não repete a modalidade e cria o pedido', async ({ page }) => {
  await login(page);
  await openSimulation(page);

  const first = await sendCustomer(page, 'Quero 10 quilos de carne moída.');
  expect(first).toMatch(/entrega|retirada/i);

  const second = await sendCustomer(page, 'Entrega.');
  expect(second).not.toMatch(/prefere.*entrega ou retirada|entrega ou retirada\?/i);
  expect(second).toMatch(/endereço|rua|número/i);

  await sendCustomer(page, 'Rua das Flores, 123, Centro, Campo Grande.');
  const summary = await sendCustomer(page, 'Pode ser o quanto antes.');
  expect(summary).toMatch(/Posso registrar este pedido/i);

  const done = await sendCustomer(page, 'Pode ser.');
  expect(done).toMatch(/registrei seu pedido/i);

  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  const card = page.locator('.order-card').first();
  await expect(card).toBeVisible();
  await expect(card.locator('.test-pill')).toHaveText('Teste');
  await expect(card.getByText(/carne moída/i).first()).toBeVisible();
});
