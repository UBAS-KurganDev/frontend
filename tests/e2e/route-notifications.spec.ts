import { expect, test } from '@playwright/test';
import { queryId, queryResult, queryStatus } from '../../src/api/__tests__/fixtures';

test('keeps waiting for a search when browser notifications are blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { value: 'denied' });
  });
  let ready = false;
  await page.route('**/api/v1/queries', (route) =>
    route.fulfill({ json: { query_id: queryId, status: 'queued', reused: false } }),
  );
  await page.route(`**/api/v1/queries/${queryId}`, (route) =>
    route.fulfill({
      json: {
        ...queryStatus,
        status: ready ? 'completed' : 'running',
        result_available: ready,
      },
    }),
  );
  await page.route(`**/api/v1/queries/${queryId}/result`, (route) =>
    route.fulfill({ json: queryResult }),
  );

  await page.goto('/');
  for (const [label, city] of [
    ['Откуда', 'Москва'],
    ['Куда', 'Токио'],
  ]) {
    await page.getByRole('combobox', { name: label, exact: true }).fill(city);
    await page.getByRole('option', { name: new RegExp(city) }).click();
  }
  await page.getByRole('button', { name: 'Найти билеты' }).click();
  const panel = page.getByRole('region', { name: 'Уведомления о маршрутах' });
  await expect(panel).toContainText('в настройках сайта');
  ready = true;
  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeVisible();
  await expect(panel).toBeHidden();
  expect(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  ).toBe(0);
});
