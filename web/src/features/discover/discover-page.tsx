import { type BatchStatus, isLiveBatch, SEARCH_LANGUAGES, type SearchLanguage } from '@shared/domain.ts';
import type { Batch, PlanTile } from '@shared/types.ts';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Play from 'lucide-react/icons/play';
import Square from 'lucide-react/icons/square';
import Trash2 from 'lucide-react/icons/trash-2';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { api } from '../../lib/api.ts';
import { ago, count, plural } from '../../lib/format.ts';
import { useOpenLead } from '../../lib/hooks.ts';
import { refreshBatches, useBatches, useHealth, useLeads, usePoints } from '../../lib/queries.ts';
import { Button, buttonClass } from '../../ui/button.tsx';
import { Dialog } from '../../ui/controls.tsx';
import { LoadError, PageHeader, Panel, Skeleton } from '../../ui/layout.tsx';
import { Heat, LeadImage } from '../../ui/lead-bits.tsx';
import type { Tile } from '../../ui/lead-map.tsx';
import { SearchForm } from './search-form.tsx';

const LeadMap = lazy(() => import('../../ui/lead-map.tsx'));

const LABELS: Record<BatchStatus, string> = {
  queued: 'Waiting its turn',
  starting: 'Moving to the next area',
  working: 'Searching',
  retrying: 'Restarting the scraper',
  complete: 'Complete',
  exhausted: 'Area searched out',
  stopped: 'Stopped',
  error: 'Failed',
};

function useBatchActions() {
  const run = (work: (id: string) => Promise<unknown>) => ({
    mutationFn: work,
    onSuccess: refreshBatches,
    onError: (error: Error) => toast.error(error.message),
  });
  return {
    stop: useMutation(run((id) => api.post(`/discovery/batches/${id}/stop`))),
    resume: useMutation(run((id) => api.post(`/discovery/batches/${id}/resume`))),
    remove: useMutation(run((id) => api.delete(`/discovery/batches/${id}`))),
  };
}

const rejections = (batch: Batch) =>
  [
    [batch.rejected_website_count, 'have a website'],
    [batch.rejected_phone_count, 'have no phone'],
    [batch.rejected_closed_count, 'closed for good'],
    [batch.duplicate_count, 'already known'],
  ]
    .filter(([total]) => total)
    .map(([total, reason]) => `${count(Number(total))} ${reason}`)
    .join(', ');

function LiveSearch({ batch }: { batch: Batch }) {
  const { stop } = useBatchActions();
  const [, openLead] = useOpenLead();
  const filter = useMemo(() => ({ batch: batch.id }), [batch.id]);
  const { data: points = [] } = usePoints(filter);
  const { data: latest } = useLeads(filter, 'created_desc', 5);
  const { data: plan = [] } = useQuery({
    queryKey: ['search-tiles', batch.id],
    queryFn: () => api.get<PlanTile[]>(`/discovery/batches/${batch.id}/tiles`),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const tiles = useMemo(
    () =>
      plan.map(
        ({ latitude, longitude, first, last }): Tile => ({
          latitude,
          longitude,
          state: batch.pass_index > last ? 'done' : batch.pass_index >= first ? 'active' : 'planned',
        }),
      ),
    [plan, batch.pass_index],
  );
  const progress = Math.min(100, (batch.imported_count / batch.target_count) * 100);

  return (
    <Panel className="overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-80 border-b border-line lg:h-108 lg:border-r lg:border-b-0">
          <Suspense fallback={<Skeleton rows={1} className="h-full" />}>
            <LeadMap points={points} tiles={tiles} onSelect={openLead} />
          </Suspense>
        </div>
        <div className="flex flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-semibold">{batch.name}</h2>
              <p className="flex items-center gap-2 text-sm text-ink-2">
                <span className="glow size-2 shrink-0 rounded-full bg-ember" />
                {LABELS[batch.status]}
                {batch.status === 'working' && batch.pass_label && `, ${batch.pass_label.toLowerCase()}`}
              </p>
            </div>
            <Button size="sm" onClick={() => stop.mutate(batch.id)} disabled={stop.isPending}>
              <Square /> Stop
            </Button>
          </div>
          <p className="mt-5 font-display text-4xl leading-none font-semibold tracking-tight tabular-nums">
            {count(batch.imported_count)}
            <span className="text-xl font-normal text-ink-2"> of {count(batch.target_count)} leads</span>
          </p>
          <div
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuenow={batch.imported_count}
            aria-valuemax={batch.target_count}
            aria-label="Leads found"
          >
            <div
              className="h-full rounded-full bg-ember transition-[width] duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-ink-2">
            {plural(batch.found_count, 'business', 'businesses')} checked. {rejections(batch)}
          </p>
          <p className="mt-1 text-sm text-ink-3">
            Pass {batch.pass_index + 1} of up to {batch.plan_total}
            {batch.current_language &&
              ` in ${SEARCH_LANGUAGES[batch.current_language as SearchLanguage] ?? batch.current_language}`}
          </p>
          {batch.error && <p className="mt-2 text-sm text-amber">{batch.error}</p>}
          <ul className="mt-4 -mx-2 flex-1">
            {latest?.items.map((lead) => (
              <li key={lead.id} className="rise">
                <button
                  type="button"
                  onClick={() => openLead(lead.id)}
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-raised"
                >
                  <LeadImage lead={lead} className="size-7 !text-xs" />
                  <span className="min-w-0 flex-1 truncate">{lead.name}</span>
                  <Heat score={lead.score} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}

function PastSearch({ batch, onDelete }: { batch: Batch; onDelete: () => void }) {
  const { resume } = useBatchActions();
  const canResume =
    ['stopped', 'error'].includes(batch.status) &&
    batch.pass_index < batch.plan_total &&
    batch.imported_count < batch.target_count;
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line px-5 py-3.5 first:border-t-0">
      <div className="min-w-48 flex-1">
        <p className="font-medium">{batch.name}</p>
        <p className={clsx('text-sm', batch.status === 'error' ? 'text-red' : 'text-ink-2')}>
          {LABELS[batch.status]} {ago(batch.completed_at ?? batch.created_at)}
          {batch.status === 'error' && `. ${batch.error}`}
        </p>
      </div>
      <p className="text-sm text-ink-2" title={rejections(batch)}>
        <span className="num text-base text-ink">{count(batch.imported_count)}</span> of{' '}
        {count(batch.target_count)} wanted, {count(batch.found_count)} checked
      </p>
      <div className="flex items-center gap-1">
        {batch.imported_count > 0 && (
          <Link to={`/?batch=${batch.id}`} className={buttonClass({ size: 'sm' })}>
            View leads
          </Link>
        )}
        {canResume && (
          <Button size="sm" onClick={() => resume.mutate(batch.id)}>
            <Play /> Resume
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="hover:text-red"
          aria-label={`Delete search ${batch.name}`}
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

export default function DiscoverPage() {
  const { data: health } = useHealth();
  const [limit, setLimit] = useState(12);
  const batches = useBatches(limit);
  const { remove } = useBatchActions();
  const [deleting, setDeleting] = useState<Batch | null>(null);
  const items = batches.data?.items ?? [];
  const running = items.find((batch) => isLiveBatch(batch.status) && batch.status !== 'queued');
  const queued = items.filter((batch) => batch.status === 'queued').reverse();
  const past = items.filter((batch) => !isLiveBatch(batch.status));

  return (
    <>
      <PageHeader
        title="Discover"
        meta={
          batches.data &&
          batches.data.importedTotal > 0 &&
          `${count(batches.data.importedTotal)} leads found so far`
        }
      />
      <div className="space-y-5 px-4 pb-8 lg:px-8">
        {running && <LiveSearch key={running.id} batch={running} />}
        <SearchForm health={health} />
        {batches.isError && <LoadError error={batches.error} retry={() => batches.refetch()} />}
        {[
          { title: 'Up next', list: queued },
          { title: 'Past searches', list: past },
        ].map(
          ({ title, list }) =>
            list.length > 0 && (
              <section key={title}>
                <h2 className="mb-2.5 font-display text-lg font-semibold">{title}</h2>
                <Panel>
                  <ul>
                    {list.map((batch) => (
                      <PastSearch key={batch.id} batch={batch} onDelete={() => setDeleting(batch)} />
                    ))}
                  </ul>
                </Panel>
              </section>
            ),
        )}
        {batches.data && batches.data.total > items.length && (
          <Button variant="ghost" onClick={() => setLimit((value) => Math.min(100, value + 24))}>
            Show older searches
          </Button>
        )}
      </div>
      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this search?"
        description="Its leads stay in your list. Only the record of the search is removed."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              if (deleting) remove.mutate(deleting.id);
              setDeleting(null);
            }}
          >
            Delete search
          </Button>
        </div>
      </Dialog>
    </>
  );
}
