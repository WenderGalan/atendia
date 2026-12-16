import { expect, test } from '@playwright/test';

async function signInDemo(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('#login').fill('teste.demo');
  await page.locator('#password').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Pedidos', exact: true })).toBeVisible();
}

test('horários do atendente cabem na tela no mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await signInDemo(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  await page.getByRole('button', { name: 'Automação', exact: true }).click();
  await expect(page.locator('.attendant-week')).toBeVisible();
  const layout = await page.evaluate(() => {
    const fields = Array.from(
      document.querySelectorAll<HTMLInputElement>('.attendant-time-slot .field'),
    );
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      minFieldWidth: Math.min(...fields.map((field) => field.getBoundingClientRect().width)),
      clippedFields: fields.filter((field) => field.scrollWidth > field.clientWidth + 1).length,
    };
  });
  expect(layout.overflow).toBeLessThanOrEqual(1);
  expect(layout.minFieldWidth).toBeGreaterThanOrEqual(90);
  expect(layout.clippedFields).toBe(0);
});

test('simula as variáveis da mensagem de confirmação e bloqueia a edição', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInDemo(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  await page.locator('#settings-subnav .side-sublink').filter({ hasText: 'Pedidos' }).click();
  await page
    .locator('#order-confirmed-message')
    .fill('Entrega: {{ entrega }}. Total: {{ total }}.');
  const editor = page.locator('#order-confirmed-message').locator('..');
  await editor.getByRole('button', { name: 'Simular' }).click();
  const preview = editor.locator('.message-editor-preview');
  await expect(preview).toContainText(/Entrega: R\$\s15,00/);
  await expect(preview).toContainText(/Total: R\$\s135,00/);
  await expect(page.locator('#order-confirmed-message')).toBeDisabled();
  await editor.getByRole('button', { name: 'Fechar simulação' }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.locator('#order-confirmed-message')).toBeEnabled();
});

test('simula entregador, veículo e placa nas notificações de entrega', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInDemo(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  await page.locator('#settings-subnav .side-sublink').filter({ hasText: 'Notificações' }).click();
  const editor = page.locator('#delivery-message-deliveryNotifyInTransit').locator('..');
  await editor.getByRole('button', { name: 'Simular' }).click();
  const preview = editor.locator('.message-editor-preview');
  await expect(preview).toContainText('Carlos Souza');
  await expect(preview).toContainText('Honda CG 160');
  await expect(preview).toContainText('ABC1D23');
});
