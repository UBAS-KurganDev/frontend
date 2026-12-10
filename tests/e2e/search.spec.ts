import { expect, test } from '@playwright/test';
import { queryId, queryResult, queryStatus } from '../../src/api/__tests__/fixtures';

test('tracks multiple searches while switching tabs and reopens them by UUID', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['notifications']);
  const secondId = '516a021d-f8f2-4c33-9326-3f281665f680';
  let firstComplete = false;
  let submissions = 0;
  let firstResultRequests = 0;
  await page.route('**/api/v1/queries', (route) => {
    submissions += 1;
    return route.fulfill({
      status: 202,
      json: { query_id: submissions === 1 ? queryId : secondId, status: 'queued', reused: false },
    });
  });
  await page.route(`**/api/v1/queries/${queryId}`, (route) =>
    route.fulfill({
      json: {
        ...queryStatus,
        status: firstComplete ? 'completed' : 'running',
        result_available: firstComplete,
      },
    }),
  );
  await page.route(`**/api/v1/queries/${queryId}/result`, (route) => {
    firstResultRequests += 1;
    return route.fulfill({ json: queryResult });
  });
  await page.route(`**/api/v1/queries/${secondId}`, (route) =>
    route.fulfill({ json: { ...queryStatus, query_id: secondId } }),
  );

  await page.goto('/');
  const origin = page.getByRole('combobox', { name: 'Откуда', exact: true });
  const destination = page.getByRole('combobox', { name: 'Куда', exact: true });
  const submit = page.getByRole('button', { name: 'Найти билеты' });
  await origin.fill('Москва');
  await page.getByRole('option', { name: /Москва/ }).click();
  await destination.fill('Токио');
  await page.getByRole('option', { name: /Токио/ }).click();
  await submit.click();
  await expect(page).toHaveURL(`/${queryId}`);

  const tabs = page.getByRole('navigation', { name: 'Запросы поиска' });
  const first = tabs.getByRole('link', { name: /Москва → Токио/ });
  const second = tabs.getByRole('link', { name: /Москва → Лондон/ });
  await expect(first).toContainText('В работе');
  await page.getByRole('button', { name: 'Новый поиск' }).click();
  await expect(page).toHaveURL('/');
  await destination.fill('Лондон');
  await page.getByRole('option', { name: /Лондон/ }).click();
  await submit.click();
  await expect(page).toHaveURL(`/${secondId}`);
  await expect(second).toContainText('В очереди');

  firstComplete = true;
  await expect(first).toContainText('Готово');
  await expect(second).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const worker = await navigator.serviceWorker.getRegistration();
        return (await worker?.getNotifications())?.map(({ tag }) => tag) ?? [];
      }),
    )
    .toEqual([`ubas-route-${queryId}`]);

  await first.click();
  await expect(page).toHaveURL(`/${queryId}`);
  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`/${secondId}`);
  await expect(second).toHaveAttribute('aria-current', 'page');
  await page.goForward();
  await expect(page).toHaveURL(`/${queryId}`);
  expect(firstResultRequests).toBe(1);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeVisible();
  await expect(first).toHaveAttribute('aria-current', 'page');
  await expect(second).toContainText('В очереди');
  expect(submissions).toBe(2);
  expect(firstResultRequests).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('removes search tabs from history and stops polling a removed search', async ({ page }) => {
  const pendingId = '516a021d-f8f2-4c33-9326-3f281665f680';
  const lastId = '3b98d6a8-bad4-43dc-85fb-1d3d89285ff5';
  let pendingPolls = 0;
  await page.clock.install();
  await page.route(`**/api/v1/queries/${pendingId}`, (route) => {
    pendingPolls += 1;
    return route.fulfill({ json: { ...queryStatus, query_id: pendingId, status: 'running' } });
  });
  for (const id of [queryId, lastId]) {
    await page.route(`**/api/v1/queries/${id}`, (route) =>
      route.fulfill({
        json: { ...queryStatus, query_id: id, status: 'completed', result_available: true },
      }),
    );
    await page.route(`**/api/v1/queries/${id}/result`, (route) =>
      route.fulfill({ json: { ...queryResult, query_id: id } }),
    );
  }

  await page.goto('/');
  await page.evaluate(
    ({ pendingId, queryId, lastId }) => {
      localStorage.setItem(
        'ubas_search_history',
        JSON.stringify([
          { id: pendingId, status: 'queued' },
          { id: queryId, status: 'completed' },
          { id: lastId, status: 'completed' },
        ]),
      );
    },
    { pendingId, queryId, lastId },
  );
  await page.goto(`/${queryId}`);

  const tabs = page.getByRole('navigation', { name: 'Запросы поиска' });
  const pending = tabs.getByRole('link', { name: /516a021d/ });
  const active = tabs.getByRole('link', { name: /123e4567/ });
  const last = tabs.getByRole('link', { name: /3b98d6a8/ });
  const remove = (id: string) =>
    tabs.getByRole('button', { name: `Удалить вкладку «Запрос ${id.slice(0, 8)}»` });
  await expect(pending).toContainText('В работе');
  await remove(pendingId).click();
  await expect(pending).toHaveCount(0);
  await expect(page).toHaveURL(`/${queryId}`);
  const pollsAtRemoval = pendingPolls;
  await page.clock.fastForward(2500);
  expect(pendingPolls).toBe(pollsAtRemoval);

  await remove(queryId).press('Enter');
  await expect(active).toHaveCount(0);
  await expect(page).toHaveURL(`/${lastId}`);
  await expect(last).toBeFocused();
  await page.reload();
  await expect(tabs.getByRole('link')).toHaveCount(1);
  await expect(last).toHaveAttribute('aria-current', 'page');

  await remove(lastId).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('button', { name: 'Найти билеты' })).toBeFocused();
  await page.reload();
  await expect(tabs).toHaveCount(0);
  await page.goto(`/${queryId}`);
  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeVisible();
});

test('shows a system notification after the open tab loads routes', async ({ context, page }) => {
  await context.grantPermissions(['notifications']);
  await page.addInitScript(() => {
    let permission: NotificationPermission = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => permission });
    Object.defineProperty(Notification, 'requestPermission', {
      value: async () => {
        permission = 'granted';
        return permission;
      },
    });
  });

  let complete = false;
  const apiPaths = new Set<string>();
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    apiPaths.add(path);
    if (path === '/api/v1/queries') {
      await route.fulfill({ json: { query_id: queryId, status: 'queued', reused: false } });
    } else if (path === `/api/v1/queries/${queryId}`) {
      await route.fulfill({
        json: {
          ...queryStatus,
          status: complete ? 'completed' : 'running',
          result_available: complete,
        },
      });
    } else if (path === `/api/v1/queries/${queryId}/result`) {
      await route.fulfill({ json: queryResult });
    } else {
      await route.fulfill({ status: 404 });
    }
  });

  await page.goto('/');
  await page.getByRole('combobox', { name: 'Откуда', exact: true }).fill('Москва');
  await page.getByRole('option', { name: /Москва/ }).click();
  await page.getByRole('combobox', { name: 'Куда', exact: true }).fill('Токио');
  await page.getByRole('option', { name: /Токио/ }).click();
  await page.getByRole('button', { name: 'Найти билеты' }).click();

  const enable = page.getByRole('button', { name: 'Включить', exact: true });
  await expect(enable).toBeVisible();
  expect(await page.evaluate(() => Notification.permission)).toBe('default');
  await enable.click();
  await expect(enable).toBeHidden();
  complete = true;

  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        const notifications = (await registration?.getNotifications()) ?? [];
        return notifications.map(({ title, tag }) => ({ title, tag }));
      }),
    )
    .toEqual([{ title: 'Маршруты найдены', tag: `ubas-route-${queryId}` }]);
  expect([...apiPaths]).toEqual([
    '/api/v1/queries',
    `/api/v1/queries/${queryId}`,
    `/api/v1/queries/${queryId}/result`,
  ]);
});

test('finds new catalog cities by English aliases and submits their city codes', async ({
  page,
}) => {
  let submitted: Record<string, unknown> | undefined;
  await page.route('**/api/v1/queries', async (route) => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { query_id: queryId, status: 'queued', reused: false } });
  });
  await page.route(`**/api/v1/queries/${queryId}`, (route) =>
    route.fulfill({
      json: { ...queryStatus, status: 'completed', result_available: true },
    }),
  );
  await page.route(`**/api/v1/queries/${queryId}/result`, (route) =>
    route.fulfill({
      json: {
        ...queryResult,
        result: { ...queryResult.result, routes: [], warnings: [], complete: true },
      },
    }),
  );
  await page.goto('/');
  const origin = page.getByRole('combobox', { name: 'Откуда', exact: true });
  await origin.fill('Doha');
  await page.getByRole('option', { name: /Доха.*DOH/ }).click();
  const destination = page.getByRole('combobox', { name: 'Куда', exact: true });
  await destination.fill('London');
  await page.getByRole('option', { name: /Лондон.*LON/ }).click();
  await expect(origin).toHaveValue('Доха (DOH)');
  await expect(destination).toHaveValue('Лондон (LON)');
  await page.getByRole('button', { name: 'Найти билеты', exact: true }).click();
  await expect(page.getByText('Маршруты по заданным параметрам не найдены.')).toBeVisible();
  expect(submitted).toMatchObject({ origin: 'DOH', destination: 'LON' });
});

test('searches by cities, uses Russian calendars, and opens route details', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let submitted: Record<string, unknown> | undefined;
  const response = structuredClone(queryResult);
  response.result.complete = true;
  response.result.warnings = ['synthetic_demo_data'];
  response.result.routes[0].route.warnings = [
    'hotel_and_ground_transport_not_included',
    'unprotected_connection',
  ];

  await page.route('**/api/v1/queries', async (route) => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { query_id: queryId, status: 'queued', reused: false } });
  });
  await page.route(`**/api/v1/queries/${queryId}`, (route) =>
    route.fulfill({
      json: { ...queryStatus, status: 'completed', result_available: true },
    }),
  );
  await page.route(`**/api/v1/queries/${queryId}/result`, (route) =>
    route.fulfill({ json: response }),
  );

  await page.clock.setFixedTime(new Date('2026-11-01T21:30:00Z'));
  await page.goto('/');
  await expect(page).toHaveTitle('UBAS — поиск авиабилетов');
  await expect(page.getByRole('button', { name: /^Дата с:/ })).toHaveAccessibleName(
    'Дата с: 2 ноября 2026',
  );
  await page.getByRole('combobox', { name: 'Откуда', exact: true }).fill('Москва');
  await page.getByRole('option', { name: /Москва/ }).click();
  const destination = page.getByRole('combobox', { name: 'Куда', exact: true });
  await destination.fill('TYO');
  await destination.press('ArrowDown');
  await destination.press('Enter');
  await expect(destination).toHaveValue('Токио (TYO)');

  await page.getByRole('button', { name: /^Дата с:/ }).click();
  await page
    .locator('[data-slot="popover-content"][data-state="open"]')
    .getByRole('button', { name: /, 6 ноября/ })
    .click();
  await page.getByRole('button', { name: /^Дата по:/ }).click();
  await page
    .locator('[data-slot="popover-content"][data-state="open"]')
    .getByRole('button', { name: /, 9 ноября/ })
    .click();
  await page.getByRole('button', { name: 'Найти билеты', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Найденные маршруты (1)' })).toBeVisible();
  expect(submitted).toMatchObject({
    origin: 'MOW',
    destination: 'TYO',
    date_from: '2026-11-06',
    date_to: '2026-11-09',
  });
  await expect(page.getByText('Пересадка не защищена перевозчиком.')).toBeVisible();
  const searchWarnings = page.getByText('Предупреждения о поиске', { exact: true });
  const demoNotice = page.getByText(
    'Показаны демонстрационные данные, а не реальные предложения авиакомпаний.',
  );
  await expect(searchWarnings).toBeVisible();
  await expect(demoNotice).toBeHidden();
  const resultsBox = await page
    .getByRole('region', { name: 'Найденные маршруты (1)' })
    .boundingBox();
  expect((await searchWarnings.boundingBox())!.y).toBeGreaterThan(
    resultsBox!.y + resultsBox!.height,
  );
  await searchWarnings.press('Enter');
  await expect(demoNotice).toBeVisible();
  await expect(page.getByText('synthetic_demo_data')).toHaveCount(0);
  await searchWarnings.click();
  await expect(demoNotice).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  const itinerary = page.getByRole('region', { name: 'Перелёты и пересадки' });
  const flights = itinerary.getByRole('listitem', { name: /^Перелёт / });
  const transfers = itinerary.getByRole('listitem', { name: /^Пересадка / });
  const flightBoxes = await flights.evaluateAll((items) =>
    items.map((item) => {
      const { x, y, width, height } = item.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
  const transferWidths = await transfers.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().width),
  );
  expect(flightBoxes).toHaveLength(3);
  expect(flightBoxes[0].x).toBeLessThan(flightBoxes[1].x);
  expect(flightBoxes[1].x).toBeLessThan(flightBoxes[2].x);
  for (const box of flightBoxes) {
    expect(box.y).toBe(flightBoxes[0].y);
    expect(box.width).toBeCloseTo(flightBoxes[0].width, 1);
    expect(box.height).toBe(flightBoxes[0].height);
  }
  expect(transferWidths).toEqual([90, 90]);
  const scrollable = await itinerary.evaluate(
    (element) => element.scrollWidth > element.clientWidth,
  );
  expect(scrollable).toBe(info.project.name === 'mobile');

  await page.screenshot({ path: `/tmp/ubas-shadcn-${info.project.name}.png`, fullPage: true });
  if (scrollable) {
    await itinerary.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    const end = await flights.last().boundingBox();
    expect(end!.x + end!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  await page.getByRole('button', { name: 'Выбрать', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Детали маршрута' })).toBeVisible();
  await expect(page.getByText('Билет 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Билет 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Выбрать', exact: true })).toBeFocused();
  expect(errors).toEqual([]);
});

test('shows validation errors and an empty result', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-01T21:30:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Найти билеты' }).click();
  await expect(page.getByRole('alert')).toContainText('выберите город');
  await page.route('**/api/v1/queries', (route) =>
    route.fulfill({ json: { query_id: queryId, status: 'queued', reused: false } }),
  );
  await page.route(`**/api/v1/queries/${queryId}`, (route) =>
    route.fulfill({ json: { ...queryStatus, status: 'completed', result_available: true } }),
  );
  await page.route(`**/api/v1/queries/${queryId}/result`, (route) =>
    route.fulfill({
      json: {
        ...queryResult,
        result: { ...queryResult.result, routes: [], warnings: [], complete: true },
      },
    }),
  );
  await page.getByRole('combobox', { name: 'Откуда', exact: true }).fill('MOW');
  await page.getByRole('option', { name: /Москва/ }).click();
  await page.getByRole('combobox', { name: 'Куда', exact: true }).fill('TYO');
  await page.getByRole('option', { name: /Токио/ }).click();
  await page.getByRole('button', { name: 'Найти билеты' }).click();
  await expect(page.getByText('Маршруты по заданным параметрам не найдены.')).toBeVisible();
});
