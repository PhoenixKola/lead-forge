import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { LEAD_STATUSES, type LeadStatus, STATUS_LABELS } from '@shared/domain.ts';
import type { BoardData, Lead, LeadPage } from '@shared/types.ts';
import clsx from 'clsx';
import { useState } from 'react';
import { toast } from 'sonner';
import { useLeadFilter } from '../../lib/filters.ts';
import { count, isDue, relativeDay } from '../../lib/format.ts';
import { useOpenLead } from '../../lib/hooks.ts';
import { queryClient, useBoard, usePatchLead } from '../../lib/queries.ts';
import { Button } from '../../ui/button.tsx';
import { LoadError, Skeleton } from '../../ui/layout.tsx';
import { Heat, LeadImage, Status } from '../../ui/lead-bits.tsx';

function Card({ lead, lifted = false }: { lead: Lead; lifted?: boolean }) {
  return (
    <div
      className={clsx(
        'rounded-lg border bg-raised p-3 text-left',
        lifted ? 'border-ember shadow-float' : 'border-line hover:border-line-strong',
      )}
    >
      <div className="flex items-start gap-2.5">
        <LeadImage lead={lead} className="size-8" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{lead.name}</div>
          <div className="truncate text-sm text-ink-2">{lead.category}</div>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between text-sm">
        <Heat score={lead.score} />
        {lead.follow_up_at && (
          <span className={isDue(lead.follow_up_at) ? 'font-medium text-ember' : 'text-ink-2'}>
            {relativeDay(lead.follow_up_at)}
          </span>
        )}
      </div>
    </div>
  );
}

function DraggableCard({ lead }: { lead: Lead }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: lead.id, data: { lead } });
  const [, open] = useOpenLead();
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: dnd-kit owns Enter and Space here to lift the card
    // biome-ignore lint/a11y/noStaticElementInteractions: dnd-kit's attributes add the button role
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => open(lead.id)}
      className={clsx('touch-manipulation rounded-lg', isDragging && 'opacity-30')}
    >
      <Card lead={lead} />
    </div>
  );
}

function Column({ status, page }: { status: LeadStatus; page: LeadPage }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const { setFilter } = useLeadFilter();
  const more = page.total - page.items.length;
  return (
    <section
      ref={setNodeRef}
      className={clsx(
        'flex w-68 shrink-0 flex-col rounded-xl border bg-panel transition-colors',
        isOver ? 'border-ember' : 'border-line',
      )}
    >
      <h2 className="flex items-center justify-between px-3.5 py-3 font-medium">
        <Status status={status} />
        <span className="num text-sm text-ink-2">{count(page.total)}</span>
      </h2>
      <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {page.items.map((lead) => (
          <DraggableCard key={lead.id} lead={lead} />
        ))}
        {more > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setFilter({ status, view: undefined })}>
            Show {count(more)} more in the table
          </Button>
        )}
      </div>
    </section>
  );
}

export function LeadBoard() {
  const { filter, sort } = useLeadFilter();
  const board = useBoard(filter, sort);
  const patch = usePatchLead();
  const [dragged, setDragged] = useState<Lead | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const move = (lead: Lead, to: LeadStatus) => {
    if (lead.status === to) return;
    queryClient.setQueryData<BoardData>(['leads', 'board', filter, sort], (old) => {
      if (!old) return old;
      const from = old[lead.status];
      return {
        ...old,
        [lead.status]: { total: from.total - 1, items: from.items.filter((item) => item.id !== lead.id) },
        [to]: { total: old[to].total + 1, items: [{ ...lead, status: to }, ...old[to].items] },
      };
    });
    patch.mutate(
      { id: lead.id, patch: { status: to } },
      {
        onSuccess: () =>
          toast(`${lead.name}: ${STATUS_LABELS[to].toLowerCase()}`, {
            action: {
              label: 'Undo',
              onClick: () =>
                patch.mutate({
                  id: lead.id,
                  patch: { status: lead.status, last_contacted_at: lead.last_contacted_at },
                }),
            },
          }),
      },
    );
  };

  if (board.isError) return <LoadError error={board.error} retry={() => board.refetch()} />;
  if (!board.data)
    return (
      <div className="px-8">
        <Skeleton rows={4} className="h-28" />
      </div>
    );

  return (
    <DndContext
      sensors={sensors}
      onDragStart={({ active }) => setDragged(active.data.current?.lead ?? null)}
      onDragCancel={() => setDragged(null)}
      onDragEnd={({ active, over }) => {
        setDragged(null);
        if (over) move(active.data.current?.lead as Lead, over.id as LeadStatus);
      }}
    >
      <div className="flex min-h-96 flex-1 gap-3 overflow-x-auto px-4 pb-4 lg:px-8 lg:pb-8">
        {LEAD_STATUSES.map((status) => (
          <Column key={status} status={status} page={board.data[status]} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>{dragged && <Card lead={dragged} lifted />}</DragOverlay>
    </DndContext>
  );
}
