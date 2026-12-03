import { isQueryId } from './query-id';

const COOKIE_NAME = 'ubas_query_id';

export function readQueryCookie(): string | null {
  const entry = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  if (!entry) return null;
  try {
    const value = decodeURIComponent(entry.slice(COOKIE_NAME.length + 1));
    return isQueryId(value) ? value : null;
  } catch {
    return null;
  }
}

export function clearQueryCookie(): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}
