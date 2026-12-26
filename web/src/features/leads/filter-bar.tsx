import { LEAD_STATUSES, type LeadSort, PRIORITIES, SORTS, STATUS_LABELS } from '@shared/domain.ts';
import type { LeadFilter } from '@shared/schemas.ts';
import type { Facet } from '@shared/types.ts';
import clsx from 'clsx';
import BookmarkPlus from 'lucide-react/icons/bookmark-plus';
import Search from 'lucide-react/icons/search';
import SlidersHorizontal from 'lucide-react/icons/sliders-horizontal';
import X from 'lucide-react/icons/x';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../lib/api.ts';
import {
  DEFAULT_SORT,
  describeFilter,
  type FilterKey,
  SORT_LABELS,
  useLeadFilter,
} from '../../lib/filters.ts';
import { useDebounced, useHotkeys } from '../../lib/hooks.ts';
import { queryClient, useFacets, useViews } from '../../lib/queries.ts';
import { Button } from '../../ui/button.tsx';
import { Field, Input, Popover, Select } from '../../ui/controls.tsx';

const PRESETS: { name: string; filters: LeadFilter & { sort?: LeadSort } }[] = [
  { name: 'All', filters: {} },
  { name: 'Untouched and hot', filters: { status: 'new', minScore: 65 } },
  { name: 'WhatsApp-ready', filters: { status: 'new', phone: 'mobile' } },
  { name: 'Due now', filters: { follow: 'due', sort: 'follow_asc' } },
  { name: 'Interested', filters: { status: 'interested' } },
];

const same = (a: object, b: object) => {
  const clean = (value: object) =>
    JSON.stringify(
      Object.entries(value)
        .filter(([key, v]) => v !== undefined && !(key === 'sort' && v === DEFAULT_SORT))
        .sort(),
    );
  return clean(a) === clean(b);
};

const options = (facets: Facet[] = []) =>
  facets.map(({ value, count }) => ({ value, label: `${value} (${count})` }));

function SearchBox() {
  const { filter, setFilter } = useLeadFilter();
  const [text, setText] = useState(filter.q ?? '');
  const debounced = useDebounced(text, 220);
  const input = useRef<HTMLInputElement>(null);
  const applied = useRef(filter.q ?? '');
  useHotkeys({ '/': () => input.current?.focus() });

  useEffect(() => {
    if (debounced.trim() === applied.current) return;
    applied.current = debounced.trim();
    setFilter({ q: debounced.trim() });
  }, [debounced, setFilter]);

  useEffect(() => {
    const external = filter.q ?? '';
    if (external === applied.current) return;
    applied.current = external;
    setText(external);
  }, [filter.q]);

  return (
    <div className="relative min-w-48 flex-1 lg:max-w-xs">
      <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-3" />
      <Input
        ref={input}
        type="search"
        aria-label="Search leads"
        placeholder="Name, phone, street…"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="pl-9"
      />
    </div>
  );
}

function SaveView() {
  const { filter, sort } = useLeadFilter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await api.post('/views', { name, filters: { ...filter, sort } });
      await queryClient.invalidateQueries({ queryKey: ['views'] });
      setOpen(false);
      setName('');
    } catch (error) {
      toast.error((error as Error).message);
    }
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="ghost" size="sm">
          <BookmarkPlus /> Save view
        </Button>
      }
    >
      <form onSubmit={save} className="flex gap-2">
        <Input
          aria-label="View name"
          placeholder="Name this view"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={!name.trim()}>
          Save
        </Button>
      </form>
    </Popover>
  );
}

export function FilterBar({ trailing }: { trailing: ReactNode }) {
  const { filter, sort, setFilter, replaceFilter } = useLeadFilter();
  const { data: facets } = useFacets();
  const { data: views = [] } = useViews();
  const active = (Object.entries(filter) as [FilterKey, string | number][]).filter(([key]) => key !== 'q');
  const isPreset = [...PRESETS, ...views].some((view) => same({ ...filter, sort }, view.filters));

  const removeView = async (id: string) => {
    await api.delete(`/views/${id}`).catch((error: Error) => toast.error(error.message));
    queryClient.invalidateQueries({ queryKey: ['views'] });
  };
  const chip = (selected: boolean) =>
    clsx(
      'flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium transition-colors',
      selected ? 'bg-raised text-ink' : 'text-ink-2 hover:bg-raised hover:text-ink',
    );

  return (
    <div className="px-4 pb-3 lg:px-8">
      <div className="mb-3 -ml-1 flex items-center gap-1 overflow-x-auto">
        {PRESETS.map((view) => (
          <button
            key={view.name}
            type="button"
            className={chip(same({ ...filter, sort }, view.filters))}
            onClick={() => replaceFilter(view.filters)}
          >
            {view.name}
          </button>
        ))}
        {views.map((view) => (
          <span key={view.id} className={clsx(chip(same({ ...filter, sort }, view.filters)), 'gap-1 pr-1')}>
            <button type="button" onClick={() => replaceFilter(view.filters)}>
              {view.name}
            </button>
            <button
              type="button"
              aria-label={`Delete view ${view.name}`}
              onClick={() => removeView(view.id)}
              className="grid size-6 place-items-center rounded-sm text-ink-3 hover:text-red"
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        {!isPreset && <SaveView />}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchBox />
        <Popover
          className="w-[min(34rem,calc(100vw-2rem))]"
          trigger={
            <Button>
              <SlidersHorizontal /> Filters
              {active.length > 0 && <span className="num text-ember">{active.length}</span>}
            </Button>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status">
              <Select
                label="Status"
                empty="Any"
                value={filter.status ?? ''}
                onChange={(status) => setFilter({ status })}
                options={LEAD_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }))}
              />
            </Field>
            <Field label="Category">
              <Select
                label="Category"
                empty="Any"
                value={filter.category ?? ''}
                onChange={(category) => setFilter({ category })}
                options={options(facets?.categories)}
              />
            </Field>
            <Field label="City">
              <Select
                label="City"
                empty="Any"
                value={filter.city ?? ''}
                onChange={(city) => setFilter({ city })}
                options={options(facets?.cities)}
              />
            </Field>
            <Field label="Country">
              <Select
                label="Country"
                empty="Any"
                value={filter.country ?? ''}
                onChange={(country) => setFilter({ country })}
                options={options(facets?.countries)}
              />
            </Field>
            <Field label="Phone">
              <Select
                label="Phone"
                empty="Any"
                value={filter.phone ?? ''}
                onChange={(phone) => setFilter({ phone })}
                options={[
                  { value: 'mobile', label: 'Mobile' },
                  { value: 'landline', label: 'Landline' },
                  { value: 'none', label: 'None' },
                ]}
              />
            </Field>
            <Field label="Website">
              <Select
                label="Website"
                empty="Any"
                value={filter.website ?? ''}
                onChange={(website) => setFilter({ website })}
                options={[
                  { value: 'none', label: 'No website' },
                  { value: 'yes', label: 'Has website' },
                ]}
              />
            </Field>
            <Field label="Follow-up">
              <Select
                label="Follow-up"
                empty="Any"
                value={filter.follow ?? ''}
                onChange={(follow) => setFilter({ follow })}
                options={[
                  { value: 'due', label: 'Due now' },
                  { value: 'upcoming', label: 'Planned' },
                  { value: 'none', label: 'Not planned' },
                ]}
              />
            </Field>
            <Field label="Priority">
              <Select
                label="Priority"
                empty="Any"
                value={filter.priority ?? ''}
                onChange={(priority) => setFilter({ priority })}
                options={PRIORITIES.map((value) => ({
                  value,
                  label: value[0]!.toUpperCase() + value.slice(1),
                }))}
              />
            </Field>
            <Field label="Tag">
              <Select
                label="Tag"
                empty="Any"
                value={filter.tag ?? ''}
                onChange={(tag) => setFilter({ tag })}
                options={options(facets?.tags)}
              />
            </Field>
            <Field label="Minimum heat">
              <Select
                label="Minimum heat"
                empty="Any"
                value={String(filter.minScore ?? '')}
                onChange={(minScore) => setFilter({ minScore })}
                options={[
                  { value: '45', label: 'Warm, 45+' },
                  { value: '65', label: 'Hot, 65+' },
                  { value: '80', label: 'White hot, 80+' },
                ]}
              />
            </Field>
          </div>
        </Popover>
        <Select
          label="Sort"
          value={sort}
          onChange={(next) => setFilter({ sort: next === DEFAULT_SORT ? undefined : next })}
          options={SORTS.map((value) => ({ value, label: SORT_LABELS[value] }))}
          className="!w-auto"
        />
        {active.map(([key, value]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter({ [key]: undefined })}
            aria-label={`Remove filter ${describeFilter(key, value)}`}
            className="flex h-8 items-center gap-1.5 rounded-md bg-raised pr-2 pl-3 text-sm hover:bg-hover"
          >
            {describeFilter(key, value)} <X className="size-3.5 text-ink-3" />
          </button>
        ))}
        <div className="ml-auto">{trailing}</div>
      </div>
    </div>
  );
}
