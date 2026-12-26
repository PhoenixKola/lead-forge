import type { Batch, BatchPage, ServerEvent } from '@shared/types.ts';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { queryClient, refreshBatches, refreshLeads } from './queries.ts';

const FINISHED: Partial<Record<Batch['status'], (batch: Batch) => void>> = {
  complete: (batch) => toast.success(`${batch.name}: all ${batch.imported_count} leads found`),
  exhausted: (batch) => toast(`${batch.name}: search finished with ${batch.imported_count} leads`),
  error: (batch) => toast.error(`${batch.name}: ${batch.error}`),
};

/** Keeps every open view in step with the server through a single event stream. */
export function useLiveUpdates(): void {
  useEffect(() => {
    let source: EventSource | undefined;
    const statuses = new Map<string, Batch['status']>();
    let connectedBefore = false;
    let refresh: number | undefined;

    // A bulk import can fire many events a second; one trailing refresh covers them all.
    const refreshSoon = () => {
      refresh ??= window.setTimeout(() => {
        refresh = undefined;
        refreshLeads();
      }, 600);
    };

    const onOpen = () => {
      if (connectedBefore) {
        refreshLeads();
        refreshBatches();
      }
      connectedBefore = true;
    };
    const onMessage = (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as ServerEvent;
      if (event.type === 'leads') refreshSoon();
      if (event.type === 'batch_removed') refreshBatches();
      if (event.type === 'batch') {
        const { batch } = event;
        const previous = statuses.get(batch.id);
        statuses.set(batch.id, batch.status);
        if (previous && previous !== batch.status) FINISHED[batch.status]?.(batch);
        let known = false;
        queryClient.setQueriesData<BatchPage>({ queryKey: ['batches'] }, (page) => {
          if (!page) return page;
          const items = page.items.map((item) => {
            if (item.id !== batch.id) return item;
            known = true;
            return batch;
          });
          return { ...page, items };
        });
        if (!known) refreshBatches();
      }
    };
    // Browsers allow six connections per site, so background tabs must not each hold one open.
    const connect = () => {
      source?.close();
      source = undefined;
      if (document.hidden) return;
      source = new EventSource('/api/events');
      source.onopen = onOpen;
      source.onmessage = onMessage;
    };
    connect();
    document.addEventListener('visibilitychange', connect);
    return () => {
      document.removeEventListener('visibilitychange', connect);
      window.clearTimeout(refresh);
      source?.close();
    };
  }, []);
}
