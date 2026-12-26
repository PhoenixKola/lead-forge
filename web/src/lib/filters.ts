import { type LeadSort, SORTS, STATUS_LABELS } from '@shared/domain.ts';
import { type LeadFilter, leadFilterSchema } from '@shared/schemas.ts';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

export type FilterKey = keyof LeadFilter;
const KEYS = Object.keys(leadFilterSchema.shape) as FilterKey[];
export const DEFAULT_SORT: LeadSort = 'score_desc';

export const SORT_LABELS: Record<LeadSort, string> = {
  score_desc: 'Hottest first',
  created_desc: 'Newest first',
  updated_desc: 'Recently updated',
  reviews_desc: 'Most reviews',
  rating_desc: 'Highest rated',
  follow_asc: 'Next touch',
  name_asc: 'Name A–Z',
};

export function readFilter(params: URLSearchParams): LeadFilter {
  const filter: Record<string, unknown> = {};
  for (const key of KEYS) {
    const parsed = leadFilterSchema.shape[key].safeParse(params.get(key) || undefined);
    if (parsed.success && parsed.data !== undefined) filter[key] = parsed.data;
  }
  return filter as LeadFilter;
}

/** Filters, sorting and layout live in the URL, so views can be bookmarked and the back button works. */
export function useLeadFilter() {
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => readFilter(params), [params]);
  const rawSort = params.get('sort') as LeadSort;
  const sort = SORTS.includes(rawSort) ? rawSort : DEFAULT_SORT;

  const setFilter = useCallback(
    (changes: Partial<Record<FilterKey | 'sort' | 'view', string | number | undefined>>) =>
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(changes)) {
            if (value === undefined || value === '') next.delete(key);
            else next.set(key, String(value));
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const replaceFilter = useCallback(
    (next: LeadFilter & { sort?: string }) =>
      setParams((previous) => {
        const layout = previous.get('view');
        const entries = Object.entries(next).filter(([, value]) => value !== undefined && value !== '');
        return new URLSearchParams([
          ...entries.map(([k, v]) => [k, String(v)]),
          ...(layout ? [['view', layout]] : []),
        ]);
      }),
    [setParams],
  );

  return { filter, sort, setFilter, replaceFilter };
}

export function describeFilter(key: FilterKey, value: string | number): string {
  switch (key) {
    case 'q':
      return `“${value}”`;
    case 'status':
      return STATUS_LABELS[value as keyof typeof STATUS_LABELS];
    case 'priority':
      return `${String(value)[0]!.toUpperCase()}${String(value).slice(1)} priority`;
    case 'website':
      return value === 'none' ? 'No website' : 'Has website';
    case 'email':
      return value === 'none' ? 'No email' : 'Has email';
    case 'instagram':
      return value === 'none' ? 'No Instagram' : 'Has Instagram';
    case 'phone':
      return value === 'none' ? 'No phone' : value === 'mobile' ? 'Mobile number' : 'Landline';
    case 'follow':
      return value === 'due' ? 'Follow-up due' : value === 'upcoming' ? 'Follow-up planned' : 'No follow-up';
    case 'minScore':
      return `Heat ${value}+`;
    case 'batch':
      return 'From one search';
    default:
      return String(value);
  }
}
