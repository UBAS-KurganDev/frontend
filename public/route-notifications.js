/* eslint-env serviceworker */
const queryPath = /^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = `/${event.notification.data?.queryId}`;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const match = windows.find((client) => new URL(client.url).pathname === target);
      if (match) return match.focus();

      const searchPage = windows.find((client) => {
        const path = new URL(client.url).pathname;
        return path === '/' || queryPath.test(path);
      });
      const page =
        searchPage && queryPath.test(target) ? await searchPage.navigate(target) : searchPage;
      return page?.focus();
    }),
  );
});
