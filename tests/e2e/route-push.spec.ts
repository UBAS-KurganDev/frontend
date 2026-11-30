import { expect, test, type Page } from '@playwright/test';
import { createECDH } from 'node:crypto';
import { queryId, queryResult, queryStatus } from '@/api/__tests__/fixtures.ts';

const vapid = createECDH('prime256v1').generateKeys().toString('base64url');

async function start(
  page: Page,
  permission: NotificationPermission,
  subscribed = false,
  submission?: Promise<void>,
) {
  await page.addInitScript(
    ({ permission, subscribed, vapid }) => {
      const key = Uint8Array.from(atob(vapid.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
        c.charCodeAt(0),
      );
      let current = permission;
      let existing = subscribed;
      const mockSubscription = {
        options: { applicationServerKey: key.buffer },
        toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test' }),
      };
      Object.defineProperty(Notification, 'permission', { get: () => current });
      Object.defineProperty(Notification, 'requestPermission', {
        value: async () => {
          current = 'granted';
          document.body.dataset.prompt = 'requested';
          return current;
        },
      });
      PushManager.prototype.getSubscription = async () =>
        existing ? (mockSubscription as PushSubscription) : null;
      PushManager.prototype.subscribe = async () => {
        existing = true;
        return mockSubscription as PushSubscription;
      };
    },
    { permission, subscribed, vapid },
  );
  await page.route('**/push/public-key', (r) => r.fulfill({ json: { public_key: vapid } }));
  await page.route('**/api/v1/queries', async (r) => {
    await submission;
    await r.fulfill({ json: { query_id: queryId, status: 'queued', reused: false } });
  });
  await page.route(`**/api/v1/queries/${queryId}`, (r) =>
    r.fulfill({ json: { ...queryStatus, status: 'running', result_available: false } }),
  );
  const subscriptions: unknown[] = [];
  await page.route('**/push-subscription', (r) => {
    subscriptions.push(r.request().postDataJSON());
    return r.fulfill({ status: 204 });
  });
  await page.goto('/');
  const panel = page.getByRole('region', { name: 'Уведомления о маршрутах' });
  await expect(panel).toHaveCount(0);
  for (const [label, code, city] of [
    ['Откуда', 'MOW', 'Москва'],
    ['Куда', 'TYO', 'Токио'],
  ]) {
    await page.getByRole('combobox', { name: label, exact: true }).fill(code);
    await page.getByRole('option', { name: new RegExp(city) }).click();
  }
  await page.getByRole('button', { name: 'Найти билеты', exact: true }).click();
  return { panel, subscriptions };
}

test('asks for permission only on click and subscribes the running search', async ({ page }) => {
  let accept!: () => void;
  const submission = new Promise<void>((resolve) => {
    accept = resolve;
  });
  const { panel, subscriptions } = await start(page, 'default', false, submission);
  await expect(panel).toBeVisible();
  await expect(page.locator('body')).not.toHaveAttribute('data-prompt', 'requested');
  await panel.getByRole('button', { name: 'Включить', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-prompt', 'requested');
  expect(subscriptions).toHaveLength(0);
  accept();
  await expect.poll(() => subscriptions.length).toBe(1);
  await expect(panel).toHaveCount(0);
});

test('uses the existing subscription without prompting', async ({ page }) => {
  const { panel, subscriptions } = await start(page, 'granted', true);
  await expect.poll(() => subscriptions.length).toBe(1);
  await expect(panel).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveAttribute('data-prompt', 'requested');
});

test('explains a blocked permission and lets the search finish', async ({ page }) => {
  const { panel, subscriptions } = await start(page, 'denied');
  await panel.getByRole('button', { name: 'Включить', exact: true }).click();
  await expect(panel).toContainText('в настройках сайта');
  await page.route(`**/api/v1/queries/${queryId}`, (r) =>
    r.fulfill({ json: { ...queryStatus, status: 'completed', result_available: true } }),
  );
  await page.route('**/result', (r) =>
    r.fulfill({ json: { ...queryResult, result: { ...queryResult.result, routes: [] } } }),
  );
  await expect(page.getByText('Маршруты по заданным параметрам не найдены.')).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(subscriptions).toEqual([]);
});
