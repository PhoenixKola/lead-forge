import type { Insights } from '@shared/types.ts';
import clsx from 'clsx';
import { useState } from 'react';
import { Link } from 'react-router';
import { toQuery } from '../../lib/api.ts';
import { count, plural } from '../../lib/format.ts';
import { useInsights } from '../../lib/queries.ts';
import { LoadError, PageHeader, Panel, Skeleton } from '../../ui/layout.tsx';
import { heatColor } from '../../ui/lead-bits.tsx';

interface Bar {
  key: string;
  label: string;
  value: number;
  color?: string;
}

/** Column chart with a readout line instead of a floating tooltip; the same data is available as a table. */
function Columns({
  title,
  unit,
  bars,
  axis,
  empty,
}: {
  title: string;
  unit: [one: string, many: string];
  bars: Bar[];
  axis: [string, string];
  empty: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const total = bars.reduce((sum, bar) => sum + bar.value, 0);
  const shown = active === null ? null : bars[active]!;
  return (
    <Panel className="p-5">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <p className="text-sm text-ink-2" aria-live="polite">
        {shown && `${shown.label}: `}
        {plural(shown?.value ?? total, ...unit)}
      </p>
      {total === 0 ? (
        <p className="mt-4 grid h-42 place-items-center rounded-lg border border-dashed border-line px-6 text-center text-ink-2">
          {empty}
        </p>
      ) : (
        <>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: hover readout only, values are in the table below */}
          <div
            className="mt-4 flex h-36 items-end gap-0.5 border-b border-line-strong"
            onMouseLeave={() => setActive(null)}
          >
            {bars.map((bar, index) => (
              // biome-ignore lint/a11y/noStaticElementInteractions: see above
              <div
                key={bar.key}
                className="flex h-full flex-1 items-end"
                onMouseEnter={() => setActive(index)}
              >
                <div
                  className={clsx(
                    'mx-auto w-full max-w-10 rounded-t-sm transition-opacity',
                    active !== null && active !== index && 'opacity-45',
                  )}
                  style={{
                    height: bar.value ? `max(3px, ${(bar.value / max) * 100}%)` : 0,
                    background: bar.color ?? 'var(--ember)',
                  }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-sm text-ink-3">
            <span>{axis[0]}</span>
            <span>{axis[1]}</span>
          </div>
          <table className="sr-only">
            <caption>{title}</caption>
            <tbody>
              {bars.map((bar) => (
                <tr key={bar.key}>
                  <th>{bar.label}</th>
                  <td>{bar.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Panel>
  );
}

function Funnel({ funnel }: { funnel: Insights['funnel'] }) {
  const steps = [
    { label: 'In your list', value: funnel.total },
    { label: 'Contacted', value: funnel.reached },
    { label: 'Interested or won', value: funnel.engaged },
    { label: 'Won', value: funnel.won },
  ];
  return (
    <Panel className="p-5 lg:col-span-2">
      <h2 className="mb-4 font-display text-lg font-semibold">From lead to client</h2>
      <div className="space-y-2.5">
        {steps.map(({ label, value }, index) => {
          const previous = steps[index - 1]?.value;
          return (
            <div
              key={label}
              className="grid grid-cols-[7.5rem_minmax(0,1fr)_5rem] items-center gap-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_7rem]"
            >
              <span className="text-ink-2">{label}</span>
              <div className="h-6">
                {value > 0 && (
                  <div
                    className="h-full min-w-0.5 rounded-r-sm bg-ember"
                    style={{ width: `${(value / funnel.total) * 100}%` }}
                  />
                )}
              </div>
              <span className="num text-right">
                {count(value)}
                {previous ? (
                  <span className="text-ink-3"> {Math.round((value / previous) * 100)}%</span>
                ) : null}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function Breakdown({
  title,
  rows,
  field,
}: {
  title: string;
  rows: Insights['categories'];
  field: 'category' | 'city';
}) {
  const max = Math.max(1, ...rows.map((row) => row.total));
  return (
    <Panel className="p-5">
      <table className="w-full">
        <thead className="text-left text-sm text-ink-2">
          <tr>
            <th className="pb-2 font-display text-lg font-semibold text-ink">{title}</th>
            <th className="pb-2 text-right font-normal">Leads</th>
            <th className="pb-2 text-right font-normal">Interested</th>
            <th className="pb-2 text-right font-normal">Avg heat</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-line">
              <td className="w-1/2 py-2 pr-4">
                <Link to={`/${toQuery({ [field]: row.label })}`} className="hover:underline">
                  {row.label}
                </Link>
                <div
                  className="mt-1 h-1 rounded-r-full bg-ember"
                  style={{ width: `${(row.total / max) * 100}%` }}
                />
              </td>
              <td className="num text-right">{count(row.total)}</td>
              <td className="num text-right">{count(row.engaged)}</td>
              <td className="num text-right">{row.avgScore}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

const day = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(`${iso}T12:00`));

export default function InsightsPage() {
  const { data, error, refetch } = useInsights();
  if (error) return <LoadError error={error} retry={refetch} />;
  if (!data)
    return (
      <div className="p-8">
        <Skeleton rows={3} className="h-48" />
      </div>
    );
  const range: [string, string] = [day(data.daily[0]!.day), 'Today'];
  const daily = (key: 'imported' | 'contacted') =>
    data.daily.map((entry) => ({ key: entry.day, label: day(entry.day), value: entry[key] }));

  return (
    <>
      <PageHeader title="Insights" meta="Last 30 days" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-8 lg:grid-cols-2 lg:px-8">
        <Funnel funnel={data.funnel} />
        <Columns
          title="Outreach"
          unit={['contact logged', 'contacts logged']}
          bars={daily('contacted')}
          axis={range}
          empty="No outreach in the last 30 days. Log an outcome in a session and it shows up here."
        />
        <Columns
          title="New leads"
          unit={['lead added', 'leads added']}
          bars={daily('imported')}
          axis={range}
          empty="No new leads in the last 30 days. Discover searches a city for more."
        />
        <Breakdown title="Categories" rows={data.categories} field="category" />
        <div className="space-y-4">
          <Columns
            title="Heat across your list"
            unit={['lead', 'leads']}
            bars={data.scoreBands.map((band) => ({
              key: String(band.from),
              label: `Heat ${band.from} to ${band.to}`,
              value: band.count,
              color: heatColor(band.from + 5),
            }))}
            axis={['Cold', 'White hot']}
            empty="Leads get a heat score as soon as you add them."
          />
          <Breakdown title="Cities" rows={data.cities} field="city" />
        </div>
      </div>
    </>
  );
}
