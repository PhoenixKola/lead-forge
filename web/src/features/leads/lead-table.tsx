import type { Lead } from '@shared/types.ts';
import { useVirtualizer } from '@tanstack/react-virtual';
import clsx from 'clsx';
import { useEffect, useRef } from 'react';
import { count, isDue, relativeDay } from '../../lib/format.ts';
import { useOpenLead } from '../../lib/hooks.ts';
import { Button } from '../../ui/button.tsx';
import { Checkbox } from '../../ui/controls.tsx';
import { Heat, LeadImage, Rating, Status } from '../../ui/lead-bits.tsx';
import type { Picked } from './leads-page.tsx';

const COLUMNS =
  'grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 md:gap-x-4 md:grid-cols-[2.25rem_5.5rem_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_7rem_8.5rem_7rem]';

interface Props {
  leads: Lead[];
  total: number;
  picked: Picked;
  onPick: (picked: Picked) => void;
  loadMore: () => void;
}

/** ARIA table roles on divs, because virtualised rows cannot be laid out by a native table. */
export function LeadTable({ leads, total, picked, onPick, loadMore }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [openId, open] = useOpenLead();
  const anchor = useRef<number | null>(null);
  const rows = useVirtualizer({
    count: leads.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 60,
    overscan: 12,
  });
  const visible = rows.getVirtualItems();
  const last = visible.at(-1)?.index ?? 0;
  useEffect(() => {
    if (last >= leads.length - 20) loadMore();
  }, [last, leads.length, loadMore]);

  const isPicked = (id: string) => picked.mode === 'all' || picked.ids.has(id);
  const allLoaded = picked.mode === 'all' || leads.every((lead) => picked.ids.has(lead.id));
  const some = picked.mode === 'some' && picked.ids.size > 0;

  const toggle = (index: number, range: boolean) => {
    const ids = new Set(picked.mode === 'all' ? leads.map((lead) => lead.id) : picked.ids);
    const turnOn = !ids.has(leads[index]!.id);
    const from = range && anchor.current !== null ? anchor.current : index;
    for (let i = Math.min(from, index); i <= Math.max(from, index); i++) {
      if (turnOn) ids.add(leads[i]!.id);
      else ids.delete(leads[i]!.id);
    }
    anchor.current = index;
    onPick({ mode: 'some', ids });
  };

  return (
    <div
      role="table"
      aria-rowcount={total}
      className="mx-4 mb-4 flex min-h-80 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel lg:mx-8 lg:mb-8"
    >
      <div role="row" className={clsx(COLUMNS, 'h-10 shrink-0 border-b border-line px-4 text-sm text-ink-2')}>
        <span role="columnheader">
          <Checkbox
            label="Select all loaded leads"
            checked={allLoaded ? true : some ? 'indeterminate' : false}
            onChange={() =>
              onPick({ mode: 'some', ids: allLoaded ? new Set() : new Set(leads.map((lead) => lead.id)) })
            }
          />
        </span>
        <span role="columnheader" className="max-md:hidden">
          Heat
        </span>
        <span role="columnheader">Company</span>
        <span role="columnheader" className="max-md:hidden">
          City
        </span>
        <span role="columnheader" className="max-md:hidden">
          Phone
        </span>
        <span role="columnheader" className="max-md:hidden">
          Reviews
        </span>
        <span role="columnheader">Status</span>
        <span role="columnheader" className="max-md:hidden">
          Next touch
        </span>
      </div>
      {picked.mode === 'some' && allLoaded && total > leads.length && (
        <div className="flex shrink-0 items-center justify-center gap-3 border-b border-line bg-raised py-1.5 text-sm">
          {count(leads.length)} loaded leads selected.
          <Button variant="ghost" size="sm" className="!text-ember" onClick={() => onPick({ mode: 'all' })}>
            Select all {count(total)}
          </Button>
        </div>
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative" style={{ height: rows.getTotalSize() }}>
          {visible.map((row) => {
            const lead = leads[row.index]!;
            return (
              <div
                key={lead.id}
                role="row"
                aria-rowindex={row.index + 1}
                tabIndex={0}
                onClick={() => open(lead.id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter') open(lead.id);
                  if (event.key === 'x') toggle(row.index, false);
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    const sibling =
                      event.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling';
                    (event.currentTarget[sibling] as HTMLElement | null)?.focus();
                  }
                }}
                className={clsx(
                  COLUMNS,
                  'absolute inset-x-0 top-0 h-15 cursor-pointer border-b border-line px-4 transition-colors hover:bg-raised focus-visible:-outline-offset-2',
                  (isPicked(lead.id) || openId === lead.id) && 'bg-raised',
                )}
                style={{ transform: `translateY(${row.start}px)` }}
              >
                <span
                  role="cell"
                  className="-m-3 p-3"
                  onClickCapture={(event) => {
                    event.stopPropagation();
                    toggle(row.index, event.shiftKey);
                  }}
                >
                  <Checkbox label={`Select ${lead.name}`} checked={isPicked(lead.id)} onChange={() => {}} />
                </span>
                <span role="cell" className="max-md:hidden">
                  <Heat score={lead.score} />
                </span>
                <span role="cell" className="flex min-w-0 items-center gap-3">
                  <LeadImage lead={lead} className="size-9" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{lead.name}</span>
                    <span className="block truncate text-sm text-ink-2">
                      {lead.category || 'No category'}
                      {lead.tags.length > 0 && <span className="text-ink-3">, {lead.tags.join(', ')}</span>}
                    </span>
                  </span>
                </span>
                <span role="cell" className="truncate text-ink-2 max-md:hidden">
                  {lead.city}
                </span>
                <span role="cell" className="num truncate text-sm max-md:hidden">
                  {lead.phone || <span className="font-sans text-ink-3">No phone</span>}
                </span>
                <span role="cell" className="text-sm max-md:hidden">
                  <Rating lead={lead} />
                </span>
                <span role="cell" className="max-md:text-right">
                  <Status status={lead.status} className="text-sm" />
                  <span className="mt-1 block text-sm md:hidden">
                    <Heat score={lead.score} />
                  </span>
                </span>
                <span
                  role="cell"
                  className={clsx(
                    'truncate text-sm max-md:hidden',
                    isDue(lead.follow_up_at) ? 'font-medium text-ember' : 'text-ink-2',
                  )}
                >
                  {lead.follow_up_at && relativeDay(lead.follow_up_at)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
