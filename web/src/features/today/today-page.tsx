import { HEAT_LEVELS } from '@shared/domain.ts';
import type { Lead } from '@shared/types.ts';
import clsx from 'clsx';
import ArrowRight from 'lucide-react/icons/arrow-right';
import { Link } from 'react-router';
import { count, isDue, plural, relativeDay } from '../../lib/format.ts';
import { useOpenLead } from '../../lib/hooks.ts';
import { useLeads, useOverview } from '../../lib/queries.ts';
import { buttonClass } from '../../ui/button.tsx';
import { LoadError, PageHeader, Panel, Skeleton } from '../../ui/layout.tsx';
import { Heat, LeadImage, levelColor } from '../../ui/lead-bits.tsx';

function Row({ lead }: { lead: Lead }) {
  const [, open] = useOpenLead();
  return (
    <button
      type="button"
      onClick={() => open(lead.id)}
      className="flex w-full items-center gap-3 border-t border-line px-4 py-3 text-left transition-colors hover:bg-raised"
    >
      <LeadImage lead={lead} className="size-9" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{lead.name}</span>
        <span className="block truncate text-sm text-ink-2">
          {lead.next_action || [lead.category, lead.city].filter(Boolean).join(' in ')}
        </span>
      </span>
      {lead.follow_up_at ? (
        <span
          className={clsx(
            'text-sm whitespace-nowrap',
            isDue(lead.follow_up_at) ? 'font-medium text-ember' : 'text-ink-2',
          )}
        >
          {relativeDay(lead.follow_up_at)}
        </span>
      ) : (
        <Heat score={lead.score} />
      )}
    </button>
  );
}

function Queue({
  title,
  query,
  empty,
  more,
}: {
  title: string;
  query: ReturnType<typeof useLeads>;
  empty: string;
  more: string;
}) {
  const { data } = query;
  return (
    <Panel className="overflow-hidden">
      <h2 className="flex items-baseline justify-between px-4 py-3.5 font-display text-lg font-semibold">
        {title}
        {data && <span className="num text-base font-normal text-ink-2">{count(data.total)}</span>}
      </h2>
      {query.isError ? (
        <LoadError error={query.error} retry={() => query.refetch()} />
      ) : !data ? (
        <Skeleton rows={4} />
      ) : data.items.length ? (
        <>
          {data.items.map((lead) => (
            <Row key={lead.id} lead={lead} />
          ))}
          {data.total > data.items.length && (
            <Link
              to={more}
              className="flex items-center gap-1.5 border-t border-line px-4 py-3 text-sm text-ink-2 hover:text-ink"
            >
              See all {count(data.total)} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </>
      ) : (
        <p className="border-t border-line px-4 py-8 text-center text-ink-2">{empty}</p>
      )}
    </Panel>
  );
}

/** Untouched leads split by temperature. Each segment starts a session at that heat and up. */
function HeatBed({ counts }: { counts: number[] }) {
  return (
    <ul className="flex w-full gap-1">
      {HEAT_LEVELS.map(({ from, label }, level) => {
        const total = counts[level] ?? 0;
        if (!total) return null;
        return (
          <li key={label} className="min-w-14 sm:min-w-20" style={{ flex: `${total} 1 0` }}>
            <Link
              to={`/session?status=new${from ? `&minScore=${from}` : ''}`}
              title={
                from ? `Start a session with heat ${from} and up` : 'Start a session with every new lead'
              }
              className="group block rounded-md"
            >
              <span
                className="heat-bar block h-4 rounded-sm transition-[filter] group-hover:brightness-115"
                style={{ background: levelColor(level), color: levelColor(level) }}
              />
              <span className="mt-2.5 block font-display text-xl leading-none font-semibold">
                {count(total)}
              </span>
              <span className="mt-1 block text-sm text-ink-2 group-hover:text-ink">{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function TodayPage() {
  const { data: overview } = useOverview();
  const due = useLeads({ follow: 'due' }, 'follow_asc', 8);
  const upcoming = useLeads({ follow: 'upcoming' }, 'follow_asc', 6);
  const fresh = useLeads({ status: 'new', follow: 'none' }, 'score_desc', 8);
  const today = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(),
  );
  const waiting = overview?.due ?? 0;

  return (
    <>
      <PageHeader title="Today" meta={today} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-8 lg:px-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Panel className="flex flex-wrap items-center justify-between gap-x-6 gap-y-7 p-6 xl:col-span-2">
          <div>
            <p className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              {!overview
                ? 'Counting…'
                : waiting
                  ? `${plural(waiting, 'follow-up')} waiting`
                  : 'No follow-ups waiting'}
            </p>
            <p className="mt-1.5 text-ink-2">
              {overview &&
                `${plural(overview.contactedToday, 'lead')} contacted today, ${count(overview.statuses.new)} not contacted yet.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {waiting > 0 && (
              <Link to="/session?follow=due" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                Work through follow-ups
              </Link>
            )}
            <Link
              to="/session?status=new"
              className={buttonClass({ variant: waiting ? 'secondary' : 'primary', size: 'lg' })}
            >
              Contact new leads
            </Link>
          </div>
          {overview && overview.statuses.new > 0 && <HeatBed counts={overview.untouchedHeat} />}
        </Panel>
        <div className="space-y-4">
          <Queue
            title="Due now"
            query={due}
            more="/?follow=due&sort=follow_asc"
            empty="Nothing is due. Log an outcome on a lead and its next touch appears here."
          />
          <Queue
            title="Coming up"
            query={upcoming}
            more="/?follow=upcoming&sort=follow_asc"
            empty="No follow-ups planned."
          />
        </div>
        <Queue
          title="Hottest untouched leads"
          query={fresh}
          more="/?status=new"
          empty="Every lead has been contacted. Search another city in Discover."
        />
      </div>
    </>
  );
}
