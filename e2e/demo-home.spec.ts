import { expect, test } from '@playwright/test';

async function loginDemo(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('#login').fill('teste.demo');
  await page.locator('#password').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Pedidos', exact: true })).toBeVisible();
}

test('início mostra as pendências e atalhos da operação', async ({ page }) => {
  await loginDemo(page);
  await expect(page.getByRole('heading', { name: 'Agora', exact: true })).toBeVisible();
  await expect(
    page.locator('.attention-card').filter({ hasText: 'Conversas aguardando' }),
  ).toContainText('3');
  await expect(
    page.locator('.attention-card').filter({ hasText: 'Pedidos para confirmar' }),
  ).toContainText('2');
  await expect(
    page.locator('.attention-card').filter({ hasText: 'Entregas em andamento' }),
  ).toContainText('1');
  await expect(page.getByRole('heading', { name: 'Pedidos para confirmar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Próximos pedidos' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Entregas pendentes' })).toBeVisible();
  await expect(page.locator('.queue-row').filter({ hasText: '#101' }).first()).toBeVisible();
  await expect(page.locator('.queue-row').filter({ hasText: '#102' }).first()).toBeVisible();
  await expect(page.locator('.queue-row').filter({ hasText: '#5001' }).first()).toBeVisible();
});

test('pedido pendente do início abre a fila já buscando pelo número', async ({ page }) => {
  await loginDemo(page);
  await page.locator('.queue-row').filter({ hasText: '#101' }).first().click();
  await expect(page.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Buscar pedidos' })).toHaveValue('101');
});

test('entrega pendente do início abre Entregas com a busca preenchida', async ({ page }) => {
  await loginDemo(page);
  await page.locator('.queue-row').filter({ hasText: '#5001' }).first().click();
  await expect(page.getByRole('heading', { name: 'Entregas', exact: true })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Buscar entregas' })).toHaveValue('5001');
});

test('no mobile o início cabe na tela e leva aos Resultados', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginDemo(page);
  await expect(page.getByRole('heading', { name: 'Início', exact: true })).toBeVisible();
  await expect(page.locator('.attention-card').first()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Resultados', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Resultados', exact: true })).toBeVisible();
  await expect(page.getByText('Base de conhecimento').first()).toBeVisible();
});
