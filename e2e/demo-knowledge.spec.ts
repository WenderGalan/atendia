import { expect, test } from '@playwright/test';

async function loginDemo(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('#login').fill('teste.demo');
  await page.locator('#password').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('analisa conversas em segundo plano e abre a revisão pela notificação', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Conhecimento', exact: true }).click();

  await page.getByRole('button', { name: 'Sugerir pelas conversas' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('Período das conversas')).toBeVisible();
  await page.getByRole('button', { name: 'Iniciar análise' }).click();
  await expect(page.getByText('Análise iniciada')).toBeVisible();
  await expect(page.locator('.knowledge-analysis-banner')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Acompanhar' })).toBeVisible();

  await expect(page.locator('.suggestion-card').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.suggestion-card')).toHaveCount(3);
  await expect(page.getByText('conversas analisadas')).toBeVisible();

  await page.locator('.suggestion-card').first().getByRole('button', { name: 'Remover' }).click();
  await expect(page.locator('.suggestion-card')).toHaveCount(2);

  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  await page.locator('.notification-bell').first().click();
  const notification = page
    .locator('.notification-item')
    .filter({ hasText: 'Sugestões de tópicos prontas' });
  await expect(notification).toBeVisible();
  await notification.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.suggestion-card')).toHaveCount(2);
});

test('modal de sugestões não estoura a largura no mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginDemo(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Conhecimento', exact: true }).click();
  await page.getByRole('button', { name: 'Sugerir pelas conversas' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('melhora as informações verificadas com IA no formulário do tópico', async ({ page }) => {
  await loginDemo(page);
  await page.getByRole('button', { name: 'Conhecimento', exact: true }).click();
  await page.getByRole('button', { name: 'Novo tópico' }).click();
  await page.locator('#topic-title').fill('Horário de atendimento');
  await page.locator('#topic-answer').fill('abrimos de segunda a sexta das 8 as 18');
  await page.getByRole('button', { name: 'Melhorar informações verificadas com IA' }).click();
  await expect(page.locator('#topic-answer')).toHaveValue('Abrimos de segunda a sexta das 8 as 18');
  await expect(page.getByText('Informações melhoradas')).toBeVisible();
});
