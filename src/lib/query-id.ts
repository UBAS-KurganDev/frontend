const QUERY_PARAM = 'query_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isQueryId(value: string | null): value is string {
  return value !== null && UUID.test(value);
}

export function readQueryFromUrl(): string | null {
  const { pathname, search } = window.location;
  const pathId = pathname.slice(1).replace(/\/$/, '');
  if (isQueryId(pathId)) return pathId.toLowerCase();
  const legacyId = new URLSearchParams(search).get(QUERY_PARAM);
  return isQueryId(legacyId) ? legacyId.toLowerCase() : null;
}

export function writeQueryToUrl(queryId: string | null, replace = false): void {
  const url = new URL(window.location.href);
  url.pathname = queryId ? `/${queryId}` : '/';
  url.searchParams.delete(QUERY_PARAM);
  if (url.href === window.location.href) return;
  if (replace) window.history.replaceState(window.history.state, '', url);
  else window.history.pushState(null, '', url);
}
