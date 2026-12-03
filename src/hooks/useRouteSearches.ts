import { useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { getApiErrorMessage } from '../api/errors';
import type { PlanResult, SubmitQueryResponse } from '../api/models';
import { waitForRouteResult } from '../api/route';
import { clearQueryCookie, readQueryCookie } from '../lib/query-cookie';
import { readQueryFromUrl, writeQueryToUrl } from '../lib/query-id';
import { readSearchHistory, saveSearchHistory } from '../lib/search-history';
import type { SavedSearch, SearchCriteria } from '../lib/search-history';
import { cityRepository } from '../services/city-repository';

export interface TrackedSearch extends SavedSearch {
  error?: string;
  result?: PlanResult;
  cityNames?: ReadonlyMap<string, string>;
  notify?: boolean;
}

function readInitialSearches() {
  const legacyId = readQueryCookie()?.toLowerCase();
  const queryId = readQueryFromUrl() ?? legacyId ?? null;
  const history = readSearchHistory();
  for (const id of [legacyId, queryId]) {
    if (id && !history.some((search) => search.id === id)) {
      history.unshift({ id, status: 'checking' });
    }
  }
  return { legacyId, queryId, history };
}

export function useRouteSearches() {
  const [initial] = useState(readInitialSearches);
  const [queryId, setQueryId] = useState(initial.queryId);
  const [searches, setSearches] = useState<TrackedSearch[]>(initial.history);
  const savedSearches = useRef<SavedSearch[]>([]);
  const requests = useRef(new Map<string, AbortController>());

  const selectSearch = useCallback((id: string | null, replace = false) => {
    writeQueryToUrl(id, replace);
    setQueryId(id);
    if (id) {
      setSearches((previous) =>
        previous.some((search) => search.id === id)
          ? previous
          : [{ id, status: 'checking' }, ...previous],
      );
    }
  }, []);

  useEffect(() => {
    if (initial.queryId) writeQueryToUrl(initial.queryId, true);
  }, [initial.queryId]);

  useEffect(() => {
    const restoreLocation = () => {
      const id = readQueryFromUrl();
      selectSearch(searches.some((search) => search.id === id) ? id : null, true);
    };
    window.addEventListener('popstate', restoreLocation);
    return () => window.removeEventListener('popstate', restoreLocation);
  }, [searches, selectSearch]);

  useEffect(() => {
    if (saveSearchHistory(searches, savedSearches.current)) {
      savedSearches.current = searches;
      if (initial.legacyId) clearQueryCookie();
    }
  }, [initial.legacyId, searches]);

  useEffect(() => {
    const active = requests.current;
    return () => {
      active.forEach((request) => request.abort());
      active.clear();
    };
  }, []);

  const updateSearch = useCallback(
    (id: string, update: (search: TrackedSearch) => TrackedSearch) => {
      setSearches((previous) => {
        const current = previous.find((search) => search.id === id);
        if (!current) return previous;
        const next = update(current);
        return next === current
          ? previous
          : previous.map((search) => (search === current ? next : search));
      });
    },
    [],
  );

  const loadSearch = useCallback(
    async (id: string) => {
      if (requests.current.has(id)) return;
      const controller = new AbortController();
      requests.current.set(id, controller);
      const { signal } = controller;

      try {
        const { result } = await waitForRouteResult(id, {
          signal,
          onStatus: ({ status }) => {
            if (signal.aborted) return;
            updateSearch(id, (search) => {
              const notify = search.notify || status === 'queued' || status === 'running';
              return search.status === status && Boolean(search.notify) === notify
                ? search
                : { ...search, status, notify };
            });
          },
        });
        if (signal.aborted) return;
        const cityCodes = result.routes.flatMap(({ route }) =>
          route.tickets.flatMap((ticket) =>
            ticket.segments.flatMap((segment) => [
              segment.origin.city_code,
              segment.destination.city_code,
            ]),
          ),
        );
        const cities = cityCodes.length
          ? await cityRepository.getByCodes([...new Set(cityCodes)], { signal }).catch(() => [])
          : [];
        if (!signal.aborted) {
          updateSearch(id, (search) => ({
            ...search,
            status: 'completed',
            result,
            cityNames: new Map(cities.map((city) => [city.cityCode, city.cityName])),
          }));
        }
      } catch (error: unknown) {
        if (!signal.aborted) {
          const unavailable =
            isAxiosError(error) && [404, 410].includes(error.response?.status ?? 0);
          updateSearch(id, (search) => ({
            ...search,
            status: unavailable ? 'unavailable' : search.status,
            error: unavailable
              ? 'Сохранённый запрос больше недоступен. Начните новый поиск.'
              : getApiErrorMessage(error),
          }));
        }
      }
    },
    [updateSearch],
  );

  useEffect(() => {
    for (const { id, status, error, result } of searches) {
      if (error || result) {
        // Keep the request reserved until React has committed its result or error.
        requests.current.delete(id);
        continue;
      }
      if (id === queryId || status === 'checking' || status === 'queued' || status === 'running') {
        void loadSearch(id);
      }
    }
  }, [loadSearch, queryId, searches]);

  const addSearch = (response: SubmitQueryResponse, criteria: SearchCriteria) => {
    const id = response.query_id.toLowerCase();
    savedSearches.current = savedSearches.current.filter((search) => search.id !== id);
    setSearches((previous) => {
      const existing = previous.find((search) => search.id === id);
      return [
        {
          ...existing,
          id,
          status: response.status,
          criteria,
          error: undefined,
          result: response.status === 'completed' ? existing?.result : undefined,
          notify: true,
        },
        ...previous.filter((search) => search.id !== id),
      ];
    });
    if (!readQueryFromUrl()) selectSearch(id);
  };

  const retrySearch = (id: string) =>
    updateSearch(id, (search) => ({ ...search, error: undefined }));

  const removeSearch = (id: string) => {
    const index = searches.findIndex((search) => search.id === id);
    if (index === -1) return null;

    const neighbor = searches[index + 1]?.id ?? searches[index - 1]?.id ?? null;
    requests.current.get(id)?.abort();
    requests.current.delete(id);
    setSearches((previous) => previous.filter((search) => search.id !== id));
    if (queryId === id) selectSearch(neighbor, true);
    return neighbor;
  };

  return { queryId, searches, selectSearch, addSearch, retrySearch, removeSearch };
}
