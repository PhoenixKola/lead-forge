import type { Selection } from '@shared/schemas.ts';
import clsx from 'clsx';
import Columns3 from 'lucide-react/icons/columns-3';
import Copy from 'lucide-react/icons/copy';
import Download from 'lucide-react/icons/download';
import Flame from 'lucide-react/icons/flame';
import List from 'lucide-react/icons/list';
import MapIcon from 'lucide-react/icons/map';
import Plus from 'lucide-react/icons/plus';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { downloadExport, toQuery } from '../../lib/api.ts';
import { useLeadFilter } from '../../lib/filters.ts';
import { count } from '../../lib/format.ts';
import { useOpenLead } from '../../lib/hooks.ts';
import { useLeadPages, useOverview, usePoints } from '../../lib/queries.ts';
import { Button, buttonClass } from '../../ui/button.tsx';
import { Empty, LoadError, PageHeader, Skeleton } from '../../ui/layout.tsx';
import { DuplicatesDialog } from '../discover/duplicates-dialog.tsx';
import { BulkBar } from './bulk-bar.tsx';
import { FilterBar } from './filter-bar.tsx';
import { LeadBoard } from './lead-board.tsx';
import { LeadTable } from './lead-table.tsx';
import { NewLeadDialog } from './new-lead-dialog.tsx';

const LeadMap = lazy(() => import('../../ui/lead-map.tsx'));

const LAYOUTS = [
  { id: 'table', label: 'Table', icon: List },
  { id: 'board', label: 'Board', icon: Columns3 },
  { id: 'map', label: 'Map', icon: MapIcon },
] as const;
type Layout = (typeof LAYOUTS)[number]['id'];

export type Picked = { mode: 'some'; ids: Set<string> } | { mode: 'all' };
const NONE: Picked = { mode: 'some', ids: new Set() };

function MapLayout() {
  const { filter } = useLeadFilter();
  const { data: points = [] } = usePoints(filter);
  const [open, setOpen] = useOpenLead();
  return (
    <div className="mx-4 mb-4 min-h-96 flex-1 overflow-hidden rounded-xl border border-line lg:mx-8 lg:mb-8">
      <Suspense fallback={<Skeleton rows={1} className="h-full" />}>
        <LeadMap points={points} selected={open} onSelect={setOpen} />
      </Suspense>
    </div>
  );
}

export function LeadsPage() {
  const [params, setParams] = useSearchParams();
  const layout = (LAYOUTS.find((item) => item.id === params.get('view'))?.id ?? 'table') as Layout;
  const { filter, sort, replaceFilter } = useLeadFilter();
  const pages = useLeadPages(filter, sort, layout === 'table');
  const { data: overview } = useOverview();
  const [picked, setPicked] = useState<Picked>(NONE);
  const [creating, setCreating] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const leads = pages.data?.pages.flatMap((page) => page.items) ?? [];
  const total = pages.data?.pages[0]?.total ?? 0;
  const filterKey = JSON.stringify(filter);
  const filtered = filterKey !== '{}';

  // biome-ignore lint/correctness/useExhaustiveDependencies: a selection must not outlive the filter it was made in
  useEffect(() => setPicked(NONE), [filterKey, layout]);

  const setLayout = (next: Layout) =>
    setParams((previous) => {
      const copy = new URLSearchParams(previous);
      if (next === 'table') copy.delete('view');
      else copy.set('view', next);
      return copy;
    });

  const exportAll = () =>
    toast.promise(downloadExport({ filter }), {
      loading: 'Preparing export',
      success: 'Export downloaded',
      error: (error: Error) => error.message,
    });

  const selection: Selection = picked.mode === 'all' ? { filter } : { ids: [...picked.ids] };
  const pickedCount = picked.mode === 'all' ? total : picked.ids.size;

  return (
    <>
      <PageHeader
        title="Leads"
        meta={
          overview && (
            <span className="num">
              {layout === 'table' && filtered && pages.data
                ? `${count(total)} of ${count(overview.total)}`
                : count(overview.total)}
            </span>
          )
        }
        actions={
          <>
            {overview && overview.duplicatesPending > 0 && (
              <Button variant="ghost" onClick={() => setReviewing(true)}>
                <Copy /> Review {overview.duplicatesPending} possible duplicates
              </Button>
            )}
            <Button variant="ghost" onClick={exportAll} className="max-sm:px-2">
              <Download /> <span className="max-sm:sr-only">Export</span>
            </Button>
            <Button onClick={() => setCreating(true)} className="max-sm:px-2.5">
              <Plus /> <span className="max-sm:sr-only">Add lead</span>
            </Button>
            <Link to={`/session${toQuery(filter)}`} className={buttonClass({ variant: 'primary' })}>
              <Flame /> Start session
            </Link>
          </>
        }
      />
      <FilterBar
        trailing={
          <div
            className="flex rounded-md border border-line bg-panel p-0.5"
            role="radiogroup"
            aria-label="Layout"
          >
            {LAYOUTS.map(({ id, label, icon: Icon }) => (
              // biome-ignore lint/a11y/useSemanticElements: styled segmented control
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={layout === id}
                onClick={() => setLayout(id)}
                className={clsx(
                  'flex h-7.5 items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium transition-colors',
                  layout === id ? 'bg-hover text-ink' : 'text-ink-2 hover:text-ink',
                )}
              >
                <Icon className="size-4" /> <span className="max-sm:sr-only">{label}</span>
              </button>
            ))}
          </div>
        }
      />

      {layout === 'board' && <LeadBoard />}
      {layout === 'map' && <MapLayout />}
      {layout === 'table' &&
        (pages.isPending ? (
          <div className="px-4 lg:px-8">
            <Skeleton rows={10} />
          </div>
        ) : pages.isError ? (
          <LoadError error={pages.error} retry={() => pages.refetch()} />
        ) : leads.length ? (
          <LeadTable
            leads={leads}
            total={total}
            picked={picked}
            onPick={setPicked}
            loadMore={() => pages.hasNextPage && !pages.isFetchingNextPage && pages.fetchNextPage()}
          />
        ) : filtered ? (
          <Empty
            title="Nothing matches these filters"
            action={<Button onClick={() => replaceFilter({})}>Clear filters</Button>}
          >
            Remove a filter to see more of your leads.
          </Empty>
        ) : (
          <Empty
            title="Find your first leads"
            action={
              <Link to="/discover" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                Search a city
              </Link>
            }
          >
            Pick a city and a type of business. LeadForge collects the ones worth contacting.
          </Empty>
        ))}

      {pickedCount > 0 && (
        <BulkBar selection={selection} count={pickedCount} onClear={() => setPicked(NONE)} />
      )}
      <NewLeadDialog open={creating} onClose={() => setCreating(false)} />
      <DuplicatesDialog open={reviewing} onClose={() => setReviewing(false)} />
    </>
  );
}
