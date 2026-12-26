import { LEAD_STATUSES, PRIORITIES, STATUS_LABELS } from '@shared/domain.ts';
import type { BulkInput, Selection } from '@shared/schemas.ts';
import CalendarPlus from 'lucide-react/icons/calendar-plus';
import Download from 'lucide-react/icons/download';
import Tag from 'lucide-react/icons/tag';
import Trash2 from 'lucide-react/icons/trash-2';
import X from 'lucide-react/icons/x';
import { motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import { downloadExport } from '../../lib/api.ts';
import { count as format, plural } from '../../lib/format.ts';
import { useBulk, useDeleteLeads, useFacets } from '../../lib/queries.ts';
import { Button } from '../../ui/button.tsx';
import { Input, Popover, Select } from '../../ui/controls.tsx';
import { FollowUpPicker } from '../../ui/follow-up-picker.tsx';

export function BulkBar({
  selection,
  count,
  onClear,
}: {
  selection: Selection;
  count: number;
  onClear: () => void;
}) {
  const bulk = useBulk();
  const remove = useDeleteLeads();
  const { data: facets } = useFacets();
  const [tag, setTag] = useState('');

  const apply = (action: BulkInput['action']) =>
    bulk.mutate(
      { selection, action },
      {
        onSuccess: ({ ids }) => {
          toast.success(`${plural(ids.length, 'lead')} updated`);
          onClear();
        },
      },
    );

  return (
    <motion.div
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      role="toolbar"
      aria-label="Actions for selected leads"
      className="fixed inset-x-3 bottom-20 z-30 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-2 rounded-xl border border-line-strong bg-raised p-2 pl-4 shadow-float lg:bottom-6"
    >
      <span className="mr-2 font-medium whitespace-nowrap">
        <span className="num text-ember">{format(count)}</span> selected
      </span>
      <Select
        label="Set status"
        empty="Status"
        value=""
        onChange={(status) => status && apply({ type: 'status', status })}
        options={LEAD_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }))}
        className="!w-auto"
      />
      <Select
        label="Set priority"
        empty="Priority"
        value=""
        onChange={(priority) => priority && apply({ type: 'priority', priority })}
        options={PRIORITIES.map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) }))}
        className="!w-auto"
      />
      <FollowUpPicker
        value={null}
        onChange={(follow_up_at) => apply({ type: 'follow_up', follow_up_at })}
        trigger={
          <Button>
            <CalendarPlus /> Follow-up
          </Button>
        }
      />
      <Popover
        trigger={
          <Button>
            <Tag /> Tag
          </Button>
        }
      >
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            apply({ type: 'add_tag', tag });
          }}
        >
          <Input
            aria-label="Tag name"
            placeholder="Tag name"
            list="bulk-tags"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
          />
          <datalist id="bulk-tags">
            {facets?.tags.map(({ value }) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          <Button type="submit" variant="primary" disabled={!tag.trim()}>
            Add
          </Button>
          <Button disabled={!tag.trim()} onClick={() => apply({ type: 'remove_tag', tag })}>
            Remove
          </Button>
        </form>
      </Popover>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Export selected"
        title="Export selected"
        onClick={() => downloadExport(selection).catch((error: Error) => toast.error(error.message))}
      >
        <Download />
      </Button>
      <Button
        variant="danger"
        size="icon"
        aria-label="Move selected to trash"
        title="Move to trash"
        onClick={() => remove(selection).then(onClear, () => {})}
      >
        <Trash2 />
      </Button>
      <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={onClear}>
        <X />
      </Button>
    </motion.div>
  );
}
