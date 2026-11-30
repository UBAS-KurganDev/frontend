const QUERY_PARAM = 'query_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isQueryId(value: string | null): value is string {
  return value !== null && UUID.test(value);
}

export function readQueryFromUrl(): string | null {
  const value = new URLSearchParams(window.location.search).get(QUERY_PARAM);
  return isQueryId(value) ? value : null;
}

export function clearQueryFromUrl(): void {
  const url = new URL(window.location.href);
  if (url.searchParams.has(QUERY_PARAM)) {
    url.searchParams.delete(QUERY_PARAM);
    window.history.replaceState(window.history.state, '', url);
  }
}
