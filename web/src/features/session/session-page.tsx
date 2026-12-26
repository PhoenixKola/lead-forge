import { type Channel, OUTCOME_KEYS, OUTCOMES, type Outcome } from '@shared/domain.ts';
import { openState } from '@shared/hours.ts';
import type { Lead } from '@shared/types.ts';
import clsx from 'clsx';
import ArrowLeft from 'lucide-react/icons/arrow-left';
import ArrowRight from 'lucide-react/icons/arrow-right';
import Clock from 'lucide-react/icons/clock';
import PanelRight from 'lucide-react/icons/panel-right';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, toQuery } from '../../lib/api.ts';
import { describeFilter, type FilterKey, readFilter } from '../../lib/filters.ts';
import { count, phoneLink, plural, whatsappLink } from '../../lib/format.ts';
import { useHotkeys, useOpenLead } from '../../lib/hooks.ts';
import { useLead } from '../../lib/queries.ts';
import { Button, buttonClass } from '../../ui/button.tsx';
import { Kbd, Textarea } from '../../ui/controls.tsx';
import { Empty, LoadError, PageHeader, Skeleton } from '../../ui/layout.tsx';
import { Heat, heatColor, heatLabel, LeadImage, Rating, Status } from '../../ui/lead-bits.tsx';
import { ContactActions } from '../leads/contact-actions.tsx';
import { useOutcome } from '../leads/use-outcome.ts';

const QUEUE_SIZE = 200;

/** The queue is frozen when the session starts, so logging outcomes never reshuffles what comes next. */
function useQueue(key: string, path: string) {
  const [queue, setQueue] = useState<Lead[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: key identifies the session, attempt retries it
  useEffect(() => {
    let current = true;
    setQueue(null);
    setError(null);
    api
      .get<{ items: Lead[] }>(path)
      .then(({ items }) => current && setQueue(items))
      .catch((reason: Error) => current && setError(reason));
    return () => {
      current = false;
    };
  }, [key, attempt]);
  return { queue, error, retry: () => setAttempt((value) => value + 1) };
}

export default function SessionPage() {
  const [params] = useSearchParams();
  const filter = useMemo(() => {
    const chosen = readFilter(params);
    return Object.keys(chosen).length ? chosen : { status: 'new' as const };
  }, [params]);
  const sort = filter.follow === 'due' ? 'follow_asc' : 'score_desc';
  const path = `/leads${toQuery({ ...filter, sort, limit: QUEUE_SIZE })}`;
  const { queue, error, retry } = useQueue(path, path);

  const [index, setIndex] = useState(0);
  const [done, setDone] = useState<Record<string, Outcome>>({});
  const [note, setNote] = useState('');
  const [channel, setChannel] = useState<Channel | undefined>();
  const [composing, setComposing] = useState<'whatsapp' | 'email' | null>(null);
  const [, openLead] = useOpenLead();
  const outcome = useOutcome();

  // biome-ignore lint/correctness/useExhaustiveDependencies: a different filter is a different session
  useEffect(() => {
    setIndex(0);
    setDone({});
  }, [path]);

  const listed = queue?.[index];
  const live = useLead(listed?.id ?? null);
  const lead = live.data?.lead.id === listed?.id ? live.data?.lead : listed;
  const logged = Object.keys(done).length;

  const go = (to: number) => {
    setIndex(Math.max(0, Math.min(queue?.length ?? 0, to)));
    setNote('');
    setChannel(undefined);
    setComposing(null);
  };
  const record = async (key: Outcome) => {
    if (!lead || outcome.pending) return;
    const at = index;
    try {
      await outcome.record(lead, key, channel, note.trim(), () => {
        setDone(({ [lead.id]: _undone, ...rest }) => rest);
        go(at);
      });
      setDone((previous) => ({ ...previous, [lead.id]: key }));
      go(at + 1);
    } catch {}
  };

  useHotkeys(
    {
      ...Object.fromEntries(OUTCOME_KEYS.map((key, position) => [String(position + 1), () => record(key)])),
      ArrowRight: () => go(index + 1),
      ArrowLeft: () => go(index - 1),
      w: () => lead && whatsappLink(lead) && setComposing('whatsapp'),
      c: () => {
        if (!lead || !phoneLink(lead)) return;
        setChannel('phone');
        window.location.href = phoneLink(lead);
      },
    },
    Boolean(lead),
  );

  const scope = (Object.entries(filter) as [FilterKey, string][])
    .map(([key, value]) => describeFilter(key, value))
    .join(', ');
  if (error) return <LoadError error={error} retry={retry} />;
  if (!queue)
    return (
      <div className="p-8">
        <Skeleton rows={3} className="h-40" />
      </div>
    );
  if (!queue.length) {
    return (
      <Empty
        title="No leads to work through"
        action={
          <Link to="/" className={buttonClass()}>
            Back to leads
          </Link>
        }
      >
        Nothing matches: {scope}.
      </Empty>
    );
  }

  const hours = lead && openState(lead.open_hours, lead.timezone);
  const lastNote = live.data?.lead.id === lead?.id ? live.data?.notes[0] : undefined;

  return (
    <>
      <PageHeader
        title="Session"
        meta={scope}
        actions={
          <span className="num text-ink-2">
            {Math.min(index + 1, queue.length)} of {count(queue.length)}, {logged} logged
          </span>
        }
      />
      <div className="mx-4 h-1 shrink-0 overflow-hidden rounded-full bg-line lg:mx-8">
        <div
          className="h-full rounded-full bg-ember transition-[width] duration-300"
          style={{ width: `${(index / queue.length) * 100}%` }}
        />
      </div>

      {!lead ? (
        <Empty
          title={logged ? `${plural(logged, 'lead')} done` : 'End of the queue'}
          action={
            <div className="flex gap-2">
              <Button onClick={() => go(0)}>Go through again</Button>
              <Link to="/today" className={buttonClass({ variant: 'primary' })}>
                See what is next
              </Link>
            </div>
          }
        >
          {logged > 0 &&
            OUTCOME_KEYS.map((key) => ({
              key,
              total: Object.values(done).filter((value) => value === key).length,
            }))
              .filter(({ total }) => total)
              .map(({ key, total }) => `${total} ${OUTCOMES[key].label.toLowerCase()}`)
              .join(', ')}
        </Empty>
      ) : (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-6">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.article
              key={lead.id}
              initial={{ opacity: 0, x: 32 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -32 }}
              transition={{ duration: 0.2, ease: [0.2, 0.9, 0.3, 1] }}
              className="overflow-hidden rounded-xl border border-line bg-panel"
            >
              <div
                className="h-1"
                style={{ background: heatColor(lead.score), width: `${lead.score}%` }}
                title={heatLabel(lead.score)}
              />
              <div className="p-6 sm:p-8">
                <div className="flex items-start gap-5">
                  <LeadImage lead={lead} className="size-20 text-xl max-sm:size-14" />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-3xl leading-tight font-semibold tracking-tight text-balance max-sm:text-2xl">
                      {lead.name}
                    </h2>
                    <p className="mt-1.5 text-lg text-ink-2">
                      {[lead.category, lead.city].filter(Boolean).join(' in ')}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Open full details"
                    title="Open full details"
                    onClick={() => openLead(lead.id)}
                  >
                    <PanelRight />
                  </Button>
                </div>

                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-y sm:flex sm:flex-wrap sm:gap-x-10 border-line py-4 [&_dt]:text-sm [&_dt]:text-ink-2">
                  <div>
                    <dt>Phone</dt>
                    <dd className="num text-lg whitespace-nowrap select-all max-sm:text-base">
                      {lead.phone || 'None'}
                    </dd>
                  </div>
                  <div>
                    <dt>Reviews</dt>
                    <dd className="text-lg">
                      <Rating lead={lead} />
                    </dd>
                  </div>
                  <div>
                    <dt>Heat</dt>
                    <dd className="text-lg">
                      <Heat score={lead.score} />
                    </dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd className="text-lg">
                      <Status status={lead.status} />
                    </dd>
                  </div>
                  {hours && (
                    <div>
                      <dt>Now {hours.localTime} there</dt>
                      <dd
                        className={clsx(
                          'flex items-center gap-1.5 text-lg',
                          hours.open ? 'text-green' : 'text-ink-2',
                        )}
                      >
                        <Clock className="size-4" /> {hours.label}
                      </dd>
                    </div>
                  )}
                </dl>

                {(lead.next_action || lastNote) && (
                  <div className="mt-4 space-y-1">
                    {lead.next_action && (
                      <p>
                        <span className="text-ink-2">Next step:</span> {lead.next_action}
                      </p>
                    )}
                    {lastNote && (
                      <p>
                        <span className="text-ink-2">Last note:</span> {lastNote.body}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-6">
                  <ContactActions
                    lead={lead}
                    onReach={setChannel}
                    composing={composing}
                    setComposing={setComposing}
                    large
                  />
                </div>
                <Textarea
                  aria-label="Note"
                  placeholder="Note, saved with the outcome"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className="mt-6 !min-h-16"
                />

                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {OUTCOME_KEYS.map((key, position) => (
                    <button
                      key={key}
                      type="button"
                      disabled={outcome.pending}
                      onClick={() => record(key)}
                      className={clsx(
                        'flex items-center gap-3 rounded-lg border bg-raised px-3 py-2.5 text-left transition-colors hover:border-ember disabled:opacity-50',
                        done[lead.id] === key ? 'border-ember' : 'border-line',
                      )}
                    >
                      <span className="max-sm:hidden">
                        <Kbd>{position + 1}</Kbd>
                      </span>
                      <span>
                        <span className="block font-medium">{OUTCOMES[key].label}</span>
                        <span className="block text-sm text-ink-2">{OUTCOMES[key].hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.article>
          </AnimatePresence>
          <div className="mt-4 flex items-center justify-between">
            <Button variant="ghost" disabled={index === 0} onClick={() => go(index - 1)}>
              <ArrowLeft /> Back
            </Button>
            <span className="flex items-center gap-2 text-sm text-ink-2 max-sm:hidden">
              <Kbd>W</Kbd> WhatsApp <Kbd>C</Kbd> Call <Kbd>1</Kbd> to <Kbd>6</Kbd> outcome
            </span>
            <Button variant="ghost" onClick={() => go(index + 1)}>
              Skip <ArrowRight />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
