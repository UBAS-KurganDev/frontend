import { expect, test } from '@playwright/test';
import { queryId, queryResult, queryStatus } from '../../src/api/__tests__/fixtures';

test('copies the UUID and provides a Telegram draft link', async ({ context, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/api/v1/queries', (route) =>
    route.fulfill({ status: 202, json: { query_id: queryId, status: 'queued', reused: false } }),
  );
  await page.route(`**/api/v1/queries/${queryId}`, (route) => route.fulfill({ json: queryStatus }));

  await page.goto('/');
  await page.getByRole('combobox', { name: 'Откуда', exact: true }).fill('Москва');
  await page.getByRole('option', { name: /Москва/ }).click();
  await page.getByRole('combobox', { name: 'Куда', exact: true }).fill('Токио');
  await page.getByRole('option', { name: /Токио/ }).click();
  await page.getByRole('button', { name: 'Найти билеты' }).click();
  await expect(page.getByText('Запрос в очереди на обработку...')).toBeVisible();

  await page.getByRole('button', { name: 'Получить уведомление в Telegram' }).click();
  const dialog = page.getByRole('dialog', { name: 'Уведомление в Telegram' });
  await expect(dialog.getByRole('textbox', { name: 'UUID поиска' })).toHaveValue(queryId);
  await dialog.getByRole('button', { name: 'Скопировать UUID' }).click();
  await expect(dialog.getByRole('status')).toHaveText('UUID скопирован.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(queryId);
  await expect(dialog.getByRole('link', { name: 'Открыть бота в Telegram' })).toHaveAttribute(
    'href',
    `https://t.me/ubas_test_bot?text=${queryId}`,
  );
});

test('opens the order from the Telegram link even with a different search cookie', async ({
  baseURL,
  context,
  page,
}) => {
  const oldId = '27aad1e5-5899-425d-b753-c486ad163e91';
  await context.addCookies([{ name: 'ubas_query_id', value: oldId, url: baseURL! }]);
  const paths = new Set<string>();
  await page.route('**/api/v1/queries/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    paths.add(path);
    if (path.endsWith(`/${queryId}/result`)) {
      await route.fulfill({ json: queryResult });
    } else if (path.endsWith(`/${queryId}`)) {
      await route.fulfill({
        json: { ...queryStatus, status: 'completed', result_available: true },
      });
    } else {
      await route.fulfill({ status: 404 });
    }
  });

  await page.goto(`/?ref=telegram&query_id=${queryId}`);
  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeVisible();
  await expect(page).toHaveURL(`/${queryId}?ref=telegram`);
  expect(paths).toEqual(
    new Set([
      `/api/v1/queries/${queryId}`,
      `/api/v1/queries/${queryId}/result`,
      `/api/v1/queries/${oldId}`,
    ]),
  );
  await page.getByRole('button', { name: 'Новый поиск' }).click();
  await expect(page).toHaveURL(/\/\?ref=telegram$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Найти билеты' })).toBeEnabled();
});
