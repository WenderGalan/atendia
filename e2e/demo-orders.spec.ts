import { expect, test } from '@playwright/test';

async function loginDemo(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('#login').fill('teste.demo');
  await page.locator('#password').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Pedidos', exact: true })).toBeVisible();
}

test('abre a fila de pedidos e mostra os detalhes', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await expect(page.locator('.order-card').first()).toBeVisible();
  const firstCard = page.locator('.order-card').first();
  await expect(firstCard).toBeVisible();
  await expect(firstCard.getByText('Aguardando revisão')).toBeVisible();
  await firstCard.getByText('Ver detalhes').click();
  await expect(page.locator('#order-detail-demo-order-1')).toBeVisible();
  await expect(
    page.locator('#order-detail-demo-order-1').getByText('Rua das Acácias').first(),
  ).toBeVisible();
});

test('valida UF e CEP na nova entrega avulsa', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Entregas', exact: true }).click();
  await page.getByRole('button', { name: 'Nova entrega' }).first().click();
  await page.locator('#new-delivery-street').fill('Rua das Acácias');
  await page.locator('#new-delivery-number').fill('120');
  await page.locator('#new-delivery-city').fill('Campo Grande');
  await expect(page.locator('#new-delivery-state')).toHaveValue('MS');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Informe o CEP.')).toBeVisible();
  await expect(page.getByText('Informe a UF.')).toHaveCount(0);
  await page.locator('#new-delivery-postal').fill('79000-000');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('#new-delivery-recipient')).toBeVisible();
});

test('pedido finalizado mostra Entregue no topo e só acompanha nos detalhes', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await page.getByRole('button', { name: 'Finalizados', exact: true }).click();
  const card = page.locator('.order-card').filter({ hasText: '#104' }).first();
  await expect(card).toBeVisible();
  await expect(card.getByText('Finalizado', { exact: true })).toBeVisible();
  await expect(
    card.locator('.order-head-row').getByText('Entregue', { exact: true }),
  ).toBeVisible();
  await expect(card.getByText('Acompanhar', { exact: true })).toHaveCount(0);
  await expect(card.getByText('Carlos Souza')).toBeHidden();
  await card.getByText('Ver detalhes').click();
  await expect(card.getByText('Acompanhar entrega', { exact: true })).toBeVisible();
  await expect(card.getByText('Carlos Souza')).toBeVisible();
});

test('ícone de copiar o endereço fica depois do texto', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  const line = page.locator('.order-card').first().locator('.order-preview .order-address-line');
  await expect(line.locator('span + button.copy-button')).toHaveCount(1);
});

test('pedido finalizado no mobile mantém o card compacto', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#login').fill('teste.demo');
  await page.locator('#password').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await page.getByRole('button', { name: 'Finalizados', exact: true }).click();
  const card = page.locator('.order-card').filter({ hasText: '#104' }).first();
  await expect(
    card.locator('.order-head-row').getByText('Entregue', { exact: true }),
  ).toBeVisible();
  await expect(card.getByText('Acompanhar', { exact: true })).toHaveCount(0);
  await card.getByText('Ver detalhes').click();
  await expect(card.getByText('Acompanhar entrega', { exact: true })).toBeVisible();
});

test('pedido sem valor total bloqueia o pagamento no diálogo', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  const card = page.locator('.order-card').filter({ hasText: '#105' }).first();
  await card.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await page.locator('#order-value').fill('0');
  await page.locator('.order-payment-check input').check();
  await expect(
    page.getByText('Informe o valor do pedido antes de marcar o pagamento.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar pedido' })).toBeDisabled();
});

test('pedido zerado com entrega permite confirmar só o pagamento da entrega', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  const card = page.locator('.order-card').filter({ hasText: '#101' }).first();
  await card.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await page.locator('#order-value').fill('0');
  await page.locator('.order-payment-check input').check();
  await expect(
    page.getByText('Informe o valor do pedido antes de marcar o pagamento.'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar pedido' }).click();
  await expect(card.getByText('Confirmado', { exact: true })).toBeVisible();
  await expect(card.getByText('Pagamento confirmado')).toBeVisible();
});

test('isentar entrega no confirmar tira o frete do total', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  const card = page.locator('.order-card').filter({ hasText: '#101' }).first();
  await card.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await page.locator('#order-value').fill('100');
  await expect(page.locator('.order-payment-total')).toContainText('112,50');
  await page.getByRole('checkbox', { name: /Isentar entrega/ }).check();
  await expect(page.locator('.order-payment-total')).toContainText('100,00');
  await page.getByRole('button', { name: 'Confirmar pedido' }).click();
  await expect(card).toContainText('Entrega isenta');
  await expect(card).toContainText('100,00');
});
