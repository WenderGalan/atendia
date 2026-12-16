import { expect, test } from '@playwright/test';

async function signInDemo(page: import('@playwright/test').Page) {
  await page.locator('#login').fill('teste.demo');
  await page.locator('#password').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Pedidos', exact: true })).toBeVisible();
}

test('link de notificação com conversa abre a conversa após o login', async ({ page }) => {
  await page.goto('/?chat=5567982223333%40c.us#inbox');
  await signInDemo(page);
  await expect(page.locator('.chat-row.active')).toContainText('Rafael Souza');
});

test('mensagem do service worker abre a tela indicada pela URL', async ({ page }) => {
  await page.goto('/');
  await signInDemo(page);
  await page.evaluate(() => {
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'open-notification',
          chatId: '__simulation__',
          url: `${location.origin}/#orders`,
        },
      }),
    );
  });
  await expect(page.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
  await page.evaluate(() => {
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'open-notification',
          chatId: '',
          url: `${location.origin}/#deliveries`,
        },
      }),
    );
  });
  await expect(page.getByRole('heading', { name: 'Entregas', exact: true })).toBeVisible();
});

test('notificação da central abre a conversa do cliente', async ({ page }) => {
  await page.goto('/');
  await signInDemo(page);
  await page.locator('.notification-bell').first().click();
  const notification = page
    .locator('.notification-item')
    .filter({ hasText: 'Novo pedido para confirmar' })
    .first();
  await expect(notification).toBeVisible();
  await notification.click();
  await expect(page.locator('.chat-row.active')).toContainText('Rafael Souza');
});
