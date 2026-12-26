import type { OpenHours } from './types.ts';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MINUTES = 24 * 60;

type Range = [start: number, end: number];

function toMinutes(text: string, inheritedMeridiem?: string): { minutes: number; meridiem?: string } | null {
  const match = text.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([AP]M)?$/i);
  if (!match) return null;
  const meridiem = (match[3] ?? inheritedMeridiem)?.toUpperCase();
  let hour = Number(match[1]);
  if (meridiem) hour = (hour % 12) + (meridiem === 'PM' ? 12 : 0);
  return { minutes: hour * 60 + Number(match[2] ?? 0), meridiem };
}

/** Parses Google's "9:30 AM–1 PM" / "2–6:30 PM" / "Open 24 hours" strings. */
export function parseRange(raw: string): Range | null {
  const text = raw.replace(/[\u202f\u00a0\u2009]/g, ' ').trim();
  if (/24 hours/i.test(text)) return [0, DAY_MINUTES];
  const [from, to] = text.split(/\s*[–—-]\s*/);
  if (!from || !to) return null;
  const end = toMinutes(to);
  const start = end && toMinutes(from, end.meridiem);
  if (!start || !end) return null;
  return [start.minutes, end.minutes <= start.minutes ? end.minutes + DAY_MINUTES : end.minutes];
}

const clock = (minutes: number) => {
  const wrapped = minutes % DAY_MINUTES;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
};

export interface OpenState {
  open: boolean;
  label: string;
  localTime: string;
}

export function openState(hours: OpenHours | null, timezone: string, now = new Date()): OpenState | null {
  if (!hours || !timezone) return null;
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(now)
        .map(({ type, value }) => [type, value]),
    );
  } catch {
    return null;
  }
  const today = DAYS.indexOf(parts.weekday ?? '');
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  const localTime = clock(minute);
  const rangesOn = (offset: number) =>
    (hours[DAYS[(today + offset + 7) % 7]!] ?? []).map(parseRange).filter((range) => range !== null);
  if (!DAYS.some((day) => hours[day]?.length)) return null;

  const current = [
    ...rangesOn(0),
    ...rangesOn(-1).map(([start, end]): Range => [start - DAY_MINUTES, end - DAY_MINUTES]),
  ].find(([start, end]) => minute >= start && minute < end);
  if (current) {
    const allDay = current[1] - current[0] >= DAY_MINUTES;
    return { open: true, label: allDay ? 'Open 24 hours' : `Open until ${clock(current[1])}`, localTime };
  }

  for (let offset = 0; offset < 7; offset++) {
    const next = rangesOn(offset).find(([start]) => offset > 0 || start > minute);
    if (next) {
      const day = offset === 0 ? '' : offset === 1 ? 'tomorrow ' : `${DAYS[(today + offset) % 7]} `;
      return { open: false, label: `Opens ${day}${clock(next[0])}`, localTime };
    }
  }
  return { open: false, label: 'Closed', localTime };
}
