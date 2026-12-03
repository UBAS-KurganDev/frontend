import type { TrackedSearch } from '../../hooks/useRouteSearches';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

const statusLabels = {
  checking: 'Проверяем',
  queued: 'В очереди',
  running: 'В работе',
  completed: 'Готово',
  failed: 'Ошибка',
  unavailable: 'Недоступен',
};

export function SearchTabs({
  searches,
  queryId,
  onSelect,
}: {
  searches: TrackedSearch[];
  queryId: string | null;
  onSelect: (id: string) => void;
}) {
  if (!searches.length) return null;

  return (
    <nav aria-label="Запросы поиска" className="min-w-0 flex-1 overflow-x-auto p-1">
      <ul className="flex w-max gap-2">
        {searches.map(({ id, criteria, status, error }) => (
          <li key={id}>
            <Button asChild variant={queryId === id ? 'secondary' : 'outline'}>
              <a
                href={`/${id}`}
                aria-current={queryId === id ? 'page' : undefined}
                className="h-12 max-w-[min(18rem,75vw)] aria-[current=page]:border-2 aria-[current=page]:border-foreground"
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  onSelect(id);
                }}
              >
                <span className="min-w-0 text-left">
                  <span className="block truncate">
                    {criteria
                      ? `${criteria.origin.cityName} → ${criteria.destination.cityName}`
                      : `Запрос ${id.slice(0, 8)}`}
                  </span>
                  {criteria && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {criteria.dateFrom === criteria.dateTo
                        ? criteria.dateFrom
                        : `${criteria.dateFrom} — ${criteria.dateTo}`}
                    </span>
                  )}
                </span>
                <Badge variant={status === 'failed' ? 'destructive' : 'outline'}>
                  {error && status !== 'failed' && status !== 'unavailable'
                    ? 'Сбой загрузки'
                    : statusLabels[status]}
                </Badge>
              </a>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
