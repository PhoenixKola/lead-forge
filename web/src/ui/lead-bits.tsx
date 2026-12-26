import { HEAT_LEVELS, type LeadStatus, STATUS_LABELS } from '@shared/domain.ts';
import type { Lead } from '@shared/types.ts';
import clsx from 'clsx';
import { useState } from 'react';

const heatLevel = (score: number) => HEAT_LEVELS.findIndex(({ from }) => score >= from);
export const levelColor = (level: number) => `var(--heat-${HEAT_LEVELS.length - 1 - level})`;
export const heatColor = (score: number) => levelColor(heatLevel(score));
export const heatLabel = (score: number) => HEAT_LEVELS[heatLevel(score)]!.label;

/** The score drawn as a bar of metal heating up: length and colour carry the same value. */
export function Heat({ score, className }: { score: number; className?: string }) {
  return (
    <span
      className={clsx('inline-flex items-center gap-2', className)}
      title={`${heatLabel(score)}: ${score} of 100`}
    >
      <span className="num w-6 text-right font-medium">{score}</span>
      <span className="h-1.5 w-10 overflow-hidden rounded-full bg-line" aria-hidden>
        <span
          className="block h-full rounded-full"
          style={{ width: `${score}%`, background: heatColor(score) }}
        />
      </span>
    </span>
  );
}

const STATUS_COLORS: Record<LeadStatus, string> = {
  new: 'var(--ink-3)',
  contacted: 'var(--blue)',
  follow_up: 'var(--amber)',
  interested: 'var(--violet)',
  won: 'var(--green)',
  lost: 'var(--red)',
  not_interested: 'var(--ink-3)',
};

export function StatusDot({ status }: { status: LeadStatus }) {
  const hollow = status === 'new' || status === 'not_interested';
  const color = STATUS_COLORS[status];
  return (
    <span
      aria-hidden
      className="inline-block size-2.5 shrink-0 rounded-full border-2"
      style={{ borderColor: color, background: hollow ? 'transparent' : color }}
    />
  );
}

export const Status = ({ status, className }: { status: LeadStatus; className?: string }) => (
  <span className={clsx('inline-flex items-center gap-2 whitespace-nowrap', className)}>
    <StatusDot status={status} />
    {STATUS_LABELS[status]}
  </span>
);

const initials = (name: string) =>
  (name.match(/[\p{L}\p{N}]+/gu) ?? ['?'])
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');

export function LeadImage({
  lead,
  className,
}: {
  lead: Pick<Lead, 'name' | 'thumbnail'>;
  className?: string;
}) {
  const [failed, setFailed] = useState('');
  const box = clsx('shrink-0 rounded-md border border-line bg-hover', className);
  if (lead.thumbnail && failed !== lead.thumbnail) {
    return (
      <img
        src={lead.thumbnail}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(lead.thumbnail)}
        className={clsx(box, 'object-cover')}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={clsx(box, 'grid place-items-center font-display text-sm font-semibold text-ink-2')}
    >
      {initials(lead.name)}
    </span>
  );
}

export const Rating = ({ lead }: { lead: Pick<Lead, 'rating' | 'review_count'> }) =>
  lead.rating ? (
    <span className="num whitespace-nowrap">
      {lead.rating.toFixed(1)}
      <span className="text-ink-3"> / {lead.review_count.toLocaleString('en')}</span>
    </span>
  ) : (
    <span className="text-ink-3">No reviews</span>
  );
