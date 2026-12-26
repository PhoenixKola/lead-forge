import { HEAT_LEVELS, LEAD_STATUSES, type LeadStatus } from '../../shared/domain.ts';
import type { Insights, Overview } from '../../shared/types.ts';
import type { Database } from '../db/database.ts';
import type { DuplicateQueue } from '../discovery/duplicates.ts';
import { DUE, UPCOMING } from '../leads/filters.ts';
import type { LeadRepository } from '../leads/repository.ts';

const LIVE = 'deleted_at IS NULL';
const ENGAGED = "status IN ('interested','won')";

function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function startOfDay(daysAgo = 0): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
}

export class Stats {
  readonly #db: Database;
  readonly #leads: LeadRepository;
  readonly #duplicates: DuplicateQueue;

  constructor(db: Database, leads: LeadRepository, duplicates: DuplicateQueue) {
    this.#db = db;
    this.#leads = leads;
    this.#duplicates = duplicates;
  }

  overview(): Overview {
    const now = new Date().toISOString();
    const statuses = Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])) as Record<
      LeadStatus,
      number
    >;
    for (const row of this.#db.all<{ status: LeadStatus; c: number }>(
      `SELECT status, COUNT(*) c FROM leads WHERE ${LIVE} GROUP BY status`,
    )) {
      statuses[row.status] = row.c;
    }
    const weekday = (new Date().getDay() + 6) % 7;
    return {
      total: Object.values(statuses).reduce((sum, count) => sum + count, 0),
      statuses,
      untouchedHeat: HEAT_LEVELS.map(({ from }, index) =>
        this.#db.count(
          `SELECT COUNT(*) c FROM leads WHERE ${LIVE} AND status='new' AND score>=? AND score<?`,
          from,
          HEAT_LEVELS[index - 1]?.from ?? 101,
        ),
      ),
      due: this.#db.count(`SELECT COUNT(*) c FROM leads WHERE ${LIVE} AND ${DUE}`, now),
      upcoming: this.#db.count(`SELECT COUNT(*) c FROM leads WHERE ${LIVE} AND ${UPCOMING}`, now),
      contactedToday: this.#db.count(
        `SELECT COUNT(*) c FROM leads WHERE ${LIVE} AND last_contacted_at >= ?`,
        startOfDay().toISOString(),
      ),
      newThisWeek: this.#db.count(
        `SELECT COUNT(*) c FROM leads WHERE ${LIVE} AND created_at >= ?`,
        startOfDay(weekday).toISOString(),
      ),
      duplicatesPending: this.#duplicates.count(),
      trashed: this.#leads.trashCount(),
    };
  }

  insights(days = 30): Insights {
    const since = startOfDay(days - 1);
    const daily = new Map(
      Array.from({ length: days }, (_, index) => {
        const day = localDay(startOfDay(days - 1 - index));
        return [day, { day, imported: 0, contacted: 0 }];
      }),
    );
    for (const { created_at } of this.#db.all<{ created_at: string }>(
      `SELECT created_at FROM leads WHERE ${LIVE} AND created_at >= ?`,
      since.toISOString(),
    )) {
      const entry = daily.get(localDay(new Date(created_at)));
      if (entry) entry.imported++;
    }
    for (const { created_at } of this.#db.all<{ created_at: string }>(
      "SELECT created_at FROM activities WHERE type='contact' AND created_at >= ?",
      since.toISOString(),
    )) {
      const entry = daily.get(localDay(new Date(created_at)));
      if (entry) entry.contacted++;
    }

    const breakdown = (column: 'category' | 'city') =>
      this.#db.all<Insights['categories'][number]>(
        `SELECT ${column} label, COUNT(*) total, SUM(${ENGAGED}) engaged, ROUND(AVG(score)) avgScore
         FROM leads WHERE ${LIVE} AND ${column}!='' GROUP BY ${column} ORDER BY total DESC, label LIMIT 8`,
      );
    const bands = new Map(
      this.#db
        .all<{ band: number; count: number }>(
          `SELECT MIN(score/10, 9) band, COUNT(*) count FROM leads WHERE ${LIVE} GROUP BY band`,
        )
        .map((row) => [row.band, row.count]),
    );
    const funnel = this.#db.get<Insights['funnel']>(
      `SELECT COUNT(*) total,
         COALESCE(SUM(last_contacted_at IS NOT NULL OR status!='new'),0) reached,
         COALESCE(SUM(${ENGAGED}),0) engaged, COALESCE(SUM(status='won'),0) won
       FROM leads WHERE ${LIVE}`,
    )!;

    return {
      funnel,
      daily: [...daily.values()],
      categories: breakdown('category'),
      cities: breakdown('city'),
      scoreBands: Array.from({ length: 10 }, (_, band) => ({
        from: band * 10,
        to: band === 9 ? 100 : band * 10 + 9,
        count: bands.get(band) ?? 0,
      })),
    };
  }
}
