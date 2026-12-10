import React, { useState, useEffect, useMemo, useRef } from 'react';
import { RouteNotifications } from '../../components/RouteNotifications/RouteNotifications';
import { TelegramNotifications } from '../../components/TelegramNotifications/TelegramNotifications';
import { CityAutocomplete } from '../../components/CityAutocomplete/CityAutocomplete';
import type { CityOption } from '../../types/city';
import { RouteCard } from '../../components/RouteCard/RouteCard';
import { WarningList } from '../../components/WarningList/WarningList';
import { createRoute } from '../../api/route';
import type { FlightRoute } from '../../types/route';
import { getApiErrorMessage } from '../../api/errors';
import { mapRankedRouteToFlightRoute } from '../../adapters/route';
import { useRouteSearches } from '../../hooks/useRouteSearches';
import { SearchTabs } from '../../components/SearchTabs/SearchTabs';
import {
  ArrowLeftRight,
  ChevronDown,
  LoaderCircle,
  PlaneTakeoff,
  Search,
  SearchX,
} from 'lucide-react';
import { format } from 'date-fns';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card, CardContent } from '../../components/ui/card';
import { WaitingGame } from '../../components/WaitingGame/WaitingGame';
import { DatePicker } from '../../components/DatePicker/DatePicker';
import { RouteDetails } from '../../components/RouteDetails/RouteDetails';

const statusText = {
  checking: 'Проверяем статус запроса...',
  queued: 'Запрос в очереди на обработку...',
  running: 'Запрос в обработке. Идёт поиск предложений...',
  completed: 'Загрузка результатов...',
  failed: 'Поиск завершился ошибкой.',
  unavailable: 'Проверяем статус запроса...',
};

export const SearchPage: React.FC = () => {
  const { queryId, searches, selectSearch, addSearch, retrySearch, removeSearch } =
    useRouteSearches();
  const [origin, setOrigin] = useState<CityOption | null>(null);
  const [destination, setDestination] = useState<CityOption | null>(null);
  const [dateFrom, setDateFrom] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [dateTo, setDateTo] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ queryId: string | null; route: FlightRoute } | null>(
    null,
  );
  const submissionRef = useRef<AbortController | null>(null);
  const newSearchButtonRef = useRef<HTMLButtonElement>(null);
  const submitButtonRef = useRef<HTMLButtonElement>(null);
  const selectionTriggerRef = useRef<HTMLElement | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const search = searches.find((entry) => entry.id === queryId);
  const { result, criteria } = search ?? {};
  const error = queryId ? search?.error : formError;
  const loading = queryId ? !result && !error : submitting;
  const routes =
    result?.routes.map((route) => mapRankedRouteToFlightRoute(route, search?.cityNames)) ?? [];
  const completedQueryIds = useMemo(
    () =>
      searches.filter((entry) => entry.notify && entry.result?.routes.length).map(({ id }) => id),
    [searches],
  );
  const hasPendingSearch =
    submitting ||
    searches.some(
      ({ error, result, status }) =>
        !error && !result && (status === 'queued' || status === 'running'),
    );

  useEffect(() => () => submissionRef.current?.abort(), []);
  useEffect(() => setSelection(null), [queryId]);

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const handleSelect = (id: string | null) => {
    setSelection(null);
    selectSearch(id);
  };

  const handleNewSearch = () => {
    submissionRef.current?.abort();
    submissionRef.current = null;
    setSubmitting(false);
    setFormError(null);
    handleSelect(null);
  };

  const handleRemove = (id: string) => {
    const neighbor = removeSearch(id);
    requestAnimationFrame(() => {
      const target = neighbor
        ? document.getElementById(`search-tab-${neighbor}`)
        : (newSearchButtonRef.current ?? submitButtonRef.current);
      target?.focus();
    });
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submissionRef.current || queryId) return;
    if (!origin || !destination) {
      setFormError('Пожалуйста, выберите город отправления и назначения из списка.');
      return;
    }
    if (!dateFrom || !dateTo || dateFrom > dateTo) {
      setFormError('Дата начала поиска должна быть не позже даты окончания.');
      return;
    }

    const controller = new AbortController();
    submissionRef.current = controller;
    const { signal } = controller;
    setSubmitting(true);
    setFormError(null);

    try {
      const response = await createRoute(
        {
          origin: origin.cityCode,
          destination: destination.cityCode,
          date_from: dateFrom,
          date_to: dateTo,
        },
        { signal },
      );
      if (!signal.aborted) addSearch(response, { origin, destination, dateFrom, dateTo });
    } catch (error: unknown) {
      if (!signal.aborted) setFormError(getApiErrorMessage(error));
    } finally {
      if (!signal.aborted) {
        submissionRef.current = null;
        setSubmitting(false);
      }
    }
  };

  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="space-y-5">
        <div className="flex items-center gap-2.5 text-sm font-semibold tracking-wide text-primary">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10">
            <PlaneTakeoff className="size-5" aria-hidden="true" />
          </span>
          UBAS
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Поиск авиабилетов</h1>
          <p className="text-muted-foreground">Подберите перелёт с удобной пересадкой.</p>
        </div>
      </header>

      {(searches.length > 0 || submitting) && (
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <Button
            ref={newSearchButtonRef}
            type="button"
            variant={queryId ? 'outline' : 'secondary'}
            onClick={handleNewSearch}
          >
            Новый поиск
          </Button>
          <div className="w-full min-w-0 sm:flex-1">
            <SearchTabs
              searches={searches}
              queryId={queryId}
              onSelect={handleSelect}
              onRemove={handleRemove}
            />
          </div>
        </div>
      )}

      {queryId && !error && (
        <div className="flex justify-end empty:hidden">
          <TelegramNotifications key={queryId} queryId={queryId} />
        </div>
      )}

      {(!queryId || criteria) && (
        <Card className="py-0">
          <CardContent className="p-5 sm:p-7">
            <form className="space-y-6" onSubmit={handleSearch}>
              <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                <CityAutocomplete
                  label="Откуда"
                  value={criteria?.origin ?? origin}
                  onChange={setOrigin}
                  placeholder="Город или код города (например, MOW)"
                  disabled={loading || !!queryId}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 justify-self-center md:mb-0"
                  onClick={handleSwap}
                  title="Поменять местами"
                  aria-label="Поменять местами"
                  disabled={loading || !!queryId}
                >
                  <ArrowLeftRight className="rotate-90 md:rotate-0" aria-hidden="true" />
                </Button>
                <CityAutocomplete
                  label="Куда"
                  value={criteria?.destination ?? destination}
                  onChange={setDestination}
                  placeholder="Город или код города (например, TYO)"
                  disabled={loading || !!queryId}
                />
              </div>

              <div className="space-y-2">
                <div className="grid gap-4 sm:grid-cols-2">
                  <DatePicker
                    label="Дата с"
                    value={criteria?.dateFrom ?? dateFrom}
                    onChange={(date) => {
                      setDateFrom(date);
                      if (date > dateTo) setDateTo(date);
                    }}
                    disabled={loading || !!queryId}
                  />
                  <DatePicker
                    label="Дата по"
                    value={criteria?.dateTo ?? dateTo}
                    onChange={setDateTo}
                    minDate={dateFrom}
                    disabled={loading || !!queryId}
                  />
                </div>
                <p className="text-xs text-muted-foreground">Диапазон дат вылета</p>
              </div>

              <Button
                ref={submitButtonRef}
                type="submit"
                size="lg"
                className="h-11 w-full"
                disabled={loading || !!queryId}
              >
                {loading ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <Search aria-hidden="true" />
                )}
                {loading ? 'Поиск...' : 'Найти билеты'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {loading && (
        <section className="space-y-4" aria-label="Поиск маршрутов" aria-busy="true">
          <Alert role="status">
            <LoaderCircle className="size-4 animate-spin" />
            <AlertTitle>Ищем подходящие маршруты</AlertTitle>
            <AlertDescription>
              {queryId ? statusText[search?.status ?? 'checking'] : 'Создание задачи поиска...'}
            </AlertDescription>
          </Alert>
        </section>
      )}

      <RouteNotifications searching={hasPendingSearch} completedQueryIds={completedQueryIds} />

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Не удалось выполнить поиск</AlertTitle>
          <AlertDescription>
            {error.split('\n').map((line, index) => (
              <p key={index}>{line}</p>
            ))}
            {queryId && (
              <Button type="button" variant="outline" onClick={() => retrySearch(queryId)}>
                Повторить загрузку
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <WaitingGame
        status={loading ? 'loading' : error ? 'error' : result ? 'ready' : 'idle'}
        onViewResults={() => {
          resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          resultsRef.current?.focus({ preventScroll: true });
        }}
      />

      <div
        ref={resultsRef}
        tabIndex={-1}
        className="space-y-4 outline-none"
        aria-label="Результаты поиска"
      >
        {!loading && result && !error && !result.complete && (
          <Alert role="status">
            <AlertDescription>Получены частичные результаты поиска.</AlertDescription>
          </Alert>
        )}

        {!loading && routes.length > 0 && (
          <section className="space-y-4" aria-labelledby="results-title">
            <h2 id="results-title" className="text-xl font-semibold tracking-tight">
              Найденные маршруты ({routes.length})
            </h2>
            <div className="space-y-4">
              {routes.map((route) => (
                <RouteCard
                  key={route.id}
                  route={route}
                  onSelect={() => {
                    selectionTriggerRef.current = document.activeElement as HTMLElement;
                    setSelection({ queryId, route });
                  }}
                />
              ))}
            </div>
          </section>
        )}

        {!loading && result && routes.length === 0 && !error && (
          <Card role="status" className="py-0">
            <CardContent className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <SearchX className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="font-medium">Маршруты по заданным параметрам не найдены.</p>
              <p className="max-w-md text-sm text-muted-foreground">
                Попробуйте изменить города или расширить период вылета.
              </p>
            </CardContent>
          </Card>
        )}

        {!loading && !error && result?.warnings.some((warning) => warning.trim()) && (
          <details key={queryId} className="group rounded-xl border bg-card text-card-foreground">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              Предупреждения о поиске
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </summary>
            <div className="px-4 pb-4">
              <WarningList warnings={result.warnings} />
            </div>
          </details>
        )}
      </div>

      <RouteDetails
        route={selection?.queryId === queryId ? selection.route : null}
        onClose={() => setSelection(null)}
        returnFocus={selectionTriggerRef.current}
      />
    </main>
  );
};
