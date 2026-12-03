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

export function saveSearchHistory(searches: SavedSearch[], previous: SavedSearch[]): boolean {
  try {
    const stored = new Map(readSearchHistory().map((search) => [search.id, search]));
    const previousById = new Map(previous.map((search) => [search.id, search]));
    const saved: SavedSearch[] = [];
    for (const { id, status, criteria } of searches) {
      const current = stored.get(id);
      const prior = previousById.get(id);
      // Another browser tab may have removed a previously saved search.
      if (!current && prior) continue;
      saved.push(
        current && prior?.status === status && prior.criteria === criteria
          ? current
          : { id, status, criteria: criteria ?? current?.criteria },
      );
      stored.delete(id);
    }
    for (const { id } of previous) stored.delete(id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...saved, ...stored.values()]));
    return true;
  } catch {
    return false;
  }
}
