import {
  CHANNEL_LABELS,
  CHANNELS,
  type Channel,
  COMPANY_SIZES,
  LEAD_STATUSES,
  OUTCOME_KEYS,
  OUTCOMES,
  PRIORITIES,
  STATUS_LABELS,
} from '@shared/domain.ts';
import { openState } from '@shared/hours.ts';
import type { LeadPatch } from '@shared/schemas.ts';
import type { Activity, Lead, LeadDetail } from '@shared/types.ts';
import clsx from 'clsx';
import CalendarPlus from 'lucide-react/icons/calendar-plus';
import Clock from 'lucide-react/icons/clock';
import ScanSearch from 'lucide-react/icons/scan-search';
import Trash2 from 'lucide-react/icons/trash-2';
import X from 'lucide-react/icons/x';
import { Dialog as RDialog } from 'radix-ui';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { api } from '../../lib/api.ts';
import { ago, dateTime, isDue, relativeDay } from '../../lib/format.ts';
import { useOpenLead } from '../../lib/hooks.ts';
import { refreshLeads, useDeleteLeads, useLead, usePatchLead } from '../../lib/queries.ts';
import { Button } from '../../ui/button.tsx';
import { Field, Input, Select, Textarea } from '../../ui/controls.tsx';
import { FollowUpPicker } from '../../ui/follow-up-picker.tsx';
import { LoadError, Skeleton } from '../../ui/layout.tsx';
import { Heat, LeadImage, Rating } from '../../ui/lead-bits.tsx';
import { ContactActions } from './contact-actions.tsx';
import { useOutcome } from './use-outcome.ts';

const SIZE_LABELS = { solo: 'Just one', small: '2–10', medium: '11–50', large: '50+' };
const capital = (value: string) => value[0]!.toUpperCase() + value.slice(1);

type TextField = {
  [K in keyof LeadPatch]-?: null extends LeadPatch[K] ? never : string extends LeadPatch[K] ? K : never;
}[keyof LeadPatch];

/** A text input that saves itself when you leave it, and only if something changed. */
function AutoField({
  lead,
  name,
  label,
  className,
  ...rest
}: {
  lead: Lead;
  name: TextField;
  label: string;
  className?: string;
  placeholder?: string;
  type?: string;
}) {
  const patch = usePatchLead();
  const saved = lead[name];
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== saved) {
      patch.mutate({ id: lead.id, patch: { [name]: draft.trim() } }, { onSettled: () => setDraft(null) });
    } else setDraft(null);
  };
  return (
    <Field label={label} className={className}>
      <Input
        {...rest}
        value={draft ?? saved}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </Field>
  );
}

function Tags({ lead }: { lead: Lead }) {
  const patch = usePatchLead();
  const [draft, setDraft] = useState('');
  const save = (tags: string[]) => patch.mutate({ id: lead.id, patch: { tags } });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {lead.tags.map((tag) => (
        <span key={tag} className="flex h-7 items-center gap-1 rounded-md bg-hover pr-1 pl-2.5 text-sm">
          {tag}
          <button
            type="button"
            aria-label={`Remove tag ${tag}`}
            onClick={() => save(lead.tags.filter((item) => item !== tag))}
            className="grid size-5 place-items-center text-ink-3 hover:text-red"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) save([...lead.tags, draft.trim()]);
          setDraft('');
        }}
      >
        <input
          aria-label="Add a tag"
          placeholder="Add tag"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="h-7 w-24 rounded-md bg-transparent px-2 text-sm outline-none focus:bg-hover"
        />
      </form>
    </div>
  );
}

function describeActivity({ type, detail }: Activity): string {
  switch (type) {
    case 'imported':
      return `Found in ${detail.replace(/^Imported from /, '')}`;
    case 'follow_up':
      return Number.isNaN(Date.parse(detail))
        ? detail || 'Follow-up cleared'
        : `Follow-up set for ${dateTime(detail)}`;
    case 'priority':
      return `Priority ${detail}`;
    case 'merged':
      return `Merged with ${detail}`;
    default:
      return detail || capital(type);
  }
}

function Timeline({ detail }: { detail: LeadDetail }) {
  const [draft, setDraft] = useState('');
  const id = detail.lead.id;
  const addNote = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await api.post(`/leads/${id}/notes`, { body: draft });
      setDraft('');
      refreshLeads();
    } catch (error) {
      toast.error((error as Error).message);
    }
  };
  const removeNote = async (noteId: string) => {
    await api.delete(`/leads/${id}/notes/${noteId}`).catch((error: Error) => toast.error(error.message));
    refreshLeads();
  };
  const entries = [
    ...detail.notes.map((note) => ({ id: note.id, at: note.created_at, note: note.body, text: '' })),
    ...detail.activities.map((item) => ({
      id: item.id,
      at: item.created_at,
      note: '',
      text: describeActivity(item),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section>
      <h3 className="mb-3 font-display text-lg font-semibold">Notes and history</h3>
      <form onSubmit={addNote} className="mb-4">
        <Textarea
          aria-label="New note"
          placeholder="What did you learn?"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="!min-h-18"
        />
        {draft.trim() && (
          <Button type="submit" variant="primary" size="sm" className="mt-2">
            Save note
          </Button>
        )}
      </form>
      <ol className="space-y-3">
        {entries.map((entry) => (
          <li key={entry.id} className={clsx('group', entry.note && 'rounded-lg bg-raised p-3')}>
            <div className="flex items-baseline justify-between gap-4">
              <p className={clsx('min-w-0 break-words whitespace-pre-wrap', !entry.note && 'text-ink-2')}>
                {entry.note || entry.text}
              </p>
              <time dateTime={entry.at} title={dateTime(entry.at)} className="shrink-0 text-sm text-ink-3">
                {ago(entry.at)}
              </time>
            </div>
            {entry.note && (
              <button
                type="button"
                onClick={() => removeNote(entry.id)}
                className="mt-1 text-sm text-ink-3 opacity-0 group-hover:opacity-100 hover:text-red focus-visible:opacity-100"
              >
                Delete note
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function PanelBody({ detail, close }: { detail: LeadDetail; close: () => void }) {
  const { lead, reasons, batch } = detail;
  const patch = usePatchLead();
  const remove = useDeleteLeads();
  const outcome = useOutcome();
  const [channel, setChannel] = useState<Channel | undefined>(lead.preferred_contact || undefined);
  const [composing, setComposing] = useState<'whatsapp' | 'email' | null>(null);
  const [scanning, setScanning] = useState(false);
  const hours = openState(lead.open_hours, lead.timezone);
  const save = (values: LeadPatch) => patch.mutate({ id: lead.id, patch: values });

  const scan = async () => {
    setScanning(true);
    try {
      const { found } = await api.post<{ found: string[] }>(`/leads/${lead.id}/enrich`);
      toast(found.length ? `Found ${found.join(' and ')}` : 'No email or Instagram on the website');
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <div className="flex items-start gap-4">
        <LeadImage lead={lead} className="size-18" />
        <div className="min-w-0 flex-1">
          <RDialog.Title className="font-display text-xl leading-tight font-semibold">
            {lead.name}
          </RDialog.Title>
          <p className="mt-1 text-ink-2">{[lead.category, lead.city].filter(Boolean).join(' in ')}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <Rating lead={lead} />
            {hours && (
              <span className={clsx('flex items-center gap-1.5', hours.open ? 'text-green' : 'text-ink-2')}>
                <Clock className="size-3.5" /> {hours.label}, now {hours.localTime} there
              </span>
            )}
          </p>
        </div>
      </div>

      <ContactActions lead={lead} onReach={setChannel} composing={composing} setComposing={setComposing} />

      <section className="rounded-xl border border-line bg-raised p-4">
        <h3 className="mb-3 font-medium">How did it go?</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {OUTCOME_KEYS.map((key) => (
            <Button
              key={key}
              size="sm"
              title={OUTCOMES[key].hint}
              disabled={outcome.pending}
              onClick={() => outcome.record(lead, key, channel).catch(() => {})}
            >
              {OUTCOMES[key].label}
            </Button>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="Status">
            <Select
              label="Status"
              value={lead.status}
              onChange={(status) => status && save({ status })}
              options={LEAD_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }))}
            />
          </Field>
          <Field label="Priority">
            <Select
              label="Priority"
              value={lead.priority}
              onChange={(priority) => priority && save({ priority })}
              options={PRIORITIES.map((value) => ({ value, label: capital(value) }))}
            />
          </Field>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink-2">Next touch</span>
            <FollowUpPicker
              value={lead.follow_up_at}
              onChange={(follow_up_at) => save({ follow_up_at })}
              trigger={
                <button
                  type="button"
                  className={clsx(
                    'field flex items-center justify-between',
                    isDue(lead.follow_up_at) ? 'text-ember' : !lead.follow_up_at && 'text-ink-2',
                  )}
                >
                  {lead.follow_up_at ? relativeDay(lead.follow_up_at) : 'Not planned'}
                  <CalendarPlus className="size-4 text-ink-3" />
                </button>
              }
            />
          </div>
          <AutoField
            lead={lead}
            name="next_action"
            label="Next step"
            placeholder="Send the demo, ask for the owner…"
            className="sm:col-span-3"
          />
        </div>
      </section>

      <section>
        <h3 className="mb-3 flex items-center justify-between font-display text-lg font-semibold">
          Heat <Heat score={lead.score} className="font-sans text-base" />
        </h3>
        <ul className="space-y-1.5">
          {reasons.map(({ label, points }) => (
            <li key={label} className="flex justify-between text-ink-2">
              {label}
              <span className="num text-ink">{points > 0 ? `+${points}` : points}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold">Details</h3>
          {lead.website && (
            <Button size="sm" variant="ghost" onClick={scan} disabled={scanning}>
              <ScanSearch /> {scanning ? 'Reading website…' : 'Find email and Instagram'}
            </Button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <AutoField lead={lead} name="contact_person" label="Contact person" placeholder={lead.owner_name} />
          <AutoField lead={lead} name="contact_role" label="Role" />
          <AutoField
            lead={lead}
            name="phone"
            label={lead.phone_type === 'unknown' ? 'Phone' : `Phone (${lead.phone_type})`}
            type="tel"
          />
          <AutoField lead={lead} name="whatsapp" label="WhatsApp, if different" type="tel" />
          <AutoField lead={lead} name="email" label="Email" type="email" />
          <AutoField lead={lead} name="instagram" label="Instagram" />
          <AutoField lead={lead} name="website" label="Website" />
          <Field label="Preferred channel">
            <Select
              label="Preferred channel"
              empty="No preference"
              value={lead.preferred_contact}
              onChange={(preferred_contact) => save({ preferred_contact })}
              options={CHANNELS.map((value) => ({ value, label: CHANNEL_LABELS[value] }))}
            />
          </Field>
          <Field label="Team size">
            <Select
              label="Team size"
              empty="Unknown"
              value={lead.company_size}
              onChange={(company_size) => save({ company_size })}
              options={COMPANY_SIZES.map((value) => ({ value, label: SIZE_LABELS[value] }))}
            />
          </Field>
          <AutoField lead={lead} name="category" label="Category" />
          <AutoField lead={lead} name="address" label="Address" className="sm:col-span-2" />
        </div>
        <div className="mt-4">
          <Tags lead={lead} />
        </div>
      </section>

      <Timeline key={lead.id} detail={detail} />

      <footer className="flex items-center justify-between border-t border-line pt-4 text-sm text-ink-2">
        {batch ? (
          <Link to={`/?batch=${batch.id}`} className="hover:text-ink hover:underline">
            See all leads from {batch.name}
          </Link>
        ) : (
          <span />
        )}
        <Button variant="danger" size="sm" onClick={() => remove({ ids: [lead.id] }).then(close, () => {})}>
          <Trash2 /> Move to trash
        </Button>
      </footer>
    </>
  );
}

export function LeadPanel() {
  const [id, setOpen] = useOpenLead();
  const query = useLead(id);
  const close = () => setOpen(null);
  return (
    <RDialog.Root open={Boolean(id)} onOpenChange={(open) => !open && close()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fade fixed inset-0 z-40 bg-[rgb(6_8_10/0.45)]" />
        <RDialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="sheet fixed inset-y-0 right-0 z-40 w-full max-w-xl overflow-y-auto border-l border-line bg-panel shadow-float outline-none"
        >
          <RDialog.Close asChild>
            <Button variant="ghost" size="icon" aria-label="Close" className="!absolute top-4 right-4 z-10">
              <X />
            </Button>
          </RDialog.Close>
          <div className="space-y-7 p-5 pr-5 sm:p-7 [&>div:first-child]:pr-10">
            {query.isError ? (
              <>
                <RDialog.Title className="sr-only">Lead</RDialog.Title>
                <LoadError error={query.error} retry={() => query.refetch()} />
              </>
            ) : query.data ? (
              <PanelBody key={query.data.lead.id} detail={query.data} close={close} />
            ) : (
              <>
                <RDialog.Title className="sr-only">Loading lead</RDialog.Title>
                <Skeleton rows={6} className="h-20" />
              </>
            )}
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
