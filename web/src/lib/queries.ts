import type { LeadSort } from '@shared/domain.ts';
import type {
  BulkInput,
  ContactInput,
  ContactUndo,
  LeadCreate,
  LeadFilter,
  LeadPatch,
} from '@shared/schemas.ts';
import type {
  Backup,
  BatchPage,
  BoardData,
  DuplicateCandidate,
  Facets,
  Health,
  Insights,
  Lead,
  LeadDetail,
  LeadPage,
  LeadPoint,
  Overview,
  SavedView,
  Template,
} from '@shared/types.ts';
import {
  keepPreviousData,
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, api, toQuery } from './api.ts';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
    mutations: { onError: (error) => toast.error(error.message) },
  },
});

/** Everything derived from lead rows sits under one key, so a single invalidation refreshes every view. */
const LEADS = 'leads';
export const refreshLeads = () => queryClient.invalidateQueries({ queryKey: [LEADS] });
export const refreshBatches = () => queryClient.invalidateQueries({ queryKey: ['batches'] });

const PAGE = 80;

export const useOverview = () =>
  useQuery({ queryKey: [LEADS, 'overview'], queryFn: () => api.get<Overview>('/overview') });

export const useInsights = () =>
  useQuery({ queryKey: [LEADS, 'insights'], queryFn: () => api.get<Insights>('/insights') });

export const useFacets = () =>
  useQuery({ queryKey: [LEADS, 'facets'], queryFn: () => api.get<Facets>('/leads/facets') });

export const useLeadPages = (filter: LeadFilter, sort: LeadSort, enabled = true) =>
  useInfiniteQuery({
    queryKey: [LEADS, 'list', filter, sort],
    queryFn: ({ pageParam }) =>
      api.get<LeadPage>(`/leads${toQuery({ ...filter, sort, limit: PAGE, offset: pageParam })}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length && loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
    enabled,
  });

export const useLeads = (filter: LeadFilter, sort: LeadSort, limit: number) =>
  useQuery({
    queryKey: [LEADS, 'short', filter, sort, limit],
    queryFn: () => api.get<LeadPage>(`/leads${toQuery({ ...filter, sort, limit })}`),
    placeholderData: keepPreviousData,
  });

export const useBoard = (filter: LeadFilter, sort: LeadSort) =>
  useQuery({
    queryKey: [LEADS, 'board', filter, sort],
    queryFn: () => api.get<BoardData>(`/leads/board${toQuery({ ...filter, sort })}`),
    placeholderData: keepPreviousData,
  });

export const usePoints = (filter: LeadFilter) =>
  useQuery({
    queryKey: [LEADS, 'points', filter],
    queryFn: () => api.get<LeadPoint[]>(`/leads/points${toQuery(filter)}`),
    placeholderData: keepPreviousData,
  });

export const useLead = (id: string | null) =>
  useQuery({
    queryKey: [LEADS, 'detail', id],
    queryFn: () => api.get<LeadDetail>(`/leads/${id}`),
    enabled: Boolean(id),
  });

export const usePatchLead = () =>
  useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: LeadPatch }) => api.patch<Lead>(`/leads/${id}`, patch),
    onSuccess: (lead) => {
      queryClient.setQueryData<LeadDetail>([LEADS, 'detail', lead.id], (old) => old && { ...old, lead });
    },
    onSettled: refreshLeads,
  });

export const useCreateLead = () =>
  useMutation({
    mutationFn: (input: LeadCreate) => api.post<Lead>('/leads', input),
    onSuccess: refreshLeads,
  });

export const useLogContact = () =>
  useMutation({
    mutationFn: ({ id, input }: { id: string; input: ContactInput }) =>
      api.post<Lead>(`/leads/${id}/contact`, input),
    onSuccess: refreshLeads,
  });

export const useUndoContact = () =>
  useMutation({
    mutationFn: ({ id, previous }: { id: string; previous: ContactUndo }) =>
      api.post<Lead>(`/leads/${id}/contact/undo`, previous),
    onSuccess: refreshLeads,
  });

export const useBulk = () =>
  useMutation({
    mutationFn: (input: BulkInput) => api.post<{ ids: string[] }>('/leads/bulk', input),
    onSuccess: refreshLeads,
  });

/** Moves leads to the trash and offers a one-click way back. */
export function useDeleteLeads() {
  const bulk = useBulk();
  return async (selection: BulkInput['selection']) => {
    const { ids } = await bulk.mutateAsync({ selection, action: { type: 'delete' } });
    toast(ids.length === 1 ? 'Lead moved to trash' : `${ids.length} leads moved to trash`, {
      action: {
        label: 'Undo',
        onClick: () => bulk.mutate({ selection: { ids }, action: { type: 'restore' } }),
      },
    });
  };
}

export const useBatches = (limit = 12) =>
  useQuery({
    queryKey: ['batches', limit],
    queryFn: () => api.get<BatchPage>(`/discovery/batches?limit=${limit}`),
    placeholderData: keepPreviousData,
  });

export const useDuplicates = () =>
  useQuery({
    queryKey: [LEADS, 'duplicates'],
    queryFn: () => api.get<DuplicateCandidate[]>('/discovery/duplicates'),
  });

export const useHealth = () =>
  useQuery({
    queryKey: ['health'],
    queryFn: () => api.get<Health>('/health'),
    refetchInterval: 20_000,
    staleTime: 5000,
  });

export const useViews = () =>
  useQuery({ queryKey: ['views'], queryFn: () => api.get<SavedView[]>('/views') });
export const useTemplates = () =>
  useQuery({ queryKey: ['templates'], queryFn: () => api.get<Template[]>('/templates') });
export const useBackups = () =>
  useQuery({ queryKey: ['backups'], queryFn: () => api.get<Backup[]>('/backups') });
