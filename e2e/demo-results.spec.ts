import { expect, test } from '@playwright/test';

async function openResults(page: import('@playwright/test').Page, mobile = false) {
  await page.goto('/');
  await page.locator('#login').fill('teste.demo');
  await page.locator('#password').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Pedidos', exact: true })).toBeVisible();
  if (mobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Resultados', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Resultados', exact: true })).toBeVisible();
}

test('resultados reúne atendimento, pedidos, entregas e conhecimento', async ({ page }) => {
  await openResults(page);
  await expect(page.getByRole('button', { name: '7 dias', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Atendimento', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Entregas', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Base de conhecimento' })).toBeVisible();
  await expect(page.getByText('Atendimentos com atividade')).toBeVisible();
  await expect(page.getByText('Recebidos no período')).toBeVisible();
  await expect(page.getByText('Concluídas no período')).toBeVisible();
  await expect(page.getByText('Tópicos ativos')).toBeVisible();
  await expect(page.getByRole('img', { name: /Atividade da IA/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Pedidos recebidos/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Entregas concluídas/ })).toBeVisible();
});

test('resultados troca o período e mantém os indicadores', async ({ page }) => {
  await openResults(page);
  await expect(page.getByRole('button', { name: '7 dias', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: '30 dias', exact: true }).click();
  await expect(page.getByRole('button', { name: '30 dias', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Atendimento', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tudo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tudo', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('Atividade por mês')).toBeVisible();
});

test('no mobile os resultados cabem na tela', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openResults(page, true);
  await expect(page.getByRole('heading', { name: 'Atendimento', exact: true })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
