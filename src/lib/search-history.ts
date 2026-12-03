import type { QueryStatus } from '../api/models';
import type { CityOption } from '../types/city';
import { isQueryId } from './query-id';

const STORAGE_KEY = 'ubas_search_history';

export interface SearchCriteria {
  origin: CityOption;
  destination: CityOption;
  dateFrom: string;
  dateTo: string;
}

export type SavedSearchStatus = QueryStatus | 'checking' | 'unavailable';

export interface SavedSearch {
  id: string;
  status: SavedSearchStatus;
  criteria?: SearchCriteria;
}

function isCity(city: unknown): city is CityOption {
  return (
    !!city &&
    typeof city === 'object' &&
    'cityCode' in city &&
    typeof city.cityCode === 'string' &&
    'cityName' in city &&
    typeof city.cityName === 'string' &&
    'countryName' in city &&
    typeof city.countryName === 'string'
  );
}

function isCriteria(value: unknown): value is SearchCriteria {
  return (
    !!value &&
    typeof value === 'object' &&
    'origin' in value &&
    isCity(value.origin) &&
    'destination' in value &&
    isCity(value.destination) &&
    'dateFrom' in value &&
    typeof value.dateFrom === 'string' &&
    'dateTo' in value &&
    typeof value.dateTo === 'string'
  );
}

export function readSearchHistory(): SavedSearch[] {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(records)) return [];
    const searches = new Map<string, SavedSearch>();
    for (const record of records) {
      if (typeof record?.id !== 'string' || !isQueryId(record.id)) continue;
      const id = record.id.toLowerCase();
      const status = record.status;
      searches.set(id, {
        id,
        status: ['queued', 'running', 'completed', 'failed', 'unavailable'].includes(status)
          ? status
          : 'checking',
        criteria: isCriteria(record.criteria) ? record.criteria : undefined,
      });
    }
    return [...searches.values()];
  } catch {
    return [];
  }
}

export function saveSearchHistory(searches: SavedSearch[]): boolean {
  try {
    const previous = readSearchHistory();
    const previousById = new Map(previous.map((search) => [search.id, search]));
    const saved = new Map<string, SavedSearch>();
    for (const { id, status, criteria } of searches) {
      saved.set(id, { id, status, criteria: criteria ?? previousById.get(id)?.criteria });
    }
    for (const search of previous) {
      if (!saved.has(search.id)) saved.set(search.id, search);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...saved.values()]));
    return true;
  } catch {
    return false;
  }
}
