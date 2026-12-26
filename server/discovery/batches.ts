import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { ACTIVE_BATCH_STATUSES, type BatchStatus } from '../../shared/domain.ts';
import type { DiscoveryInput } from '../../shared/schemas.ts';
import type { Batch, BatchPage, PlanTile } from '../../shared/types.ts';
import type { Database } from '../db/database.ts';
import { notFound } from '../lib/errors.ts';
import type { Pass } from './planner.ts';

export interface BatchRecord extends Batch {
  scraper_job_id: string | null;
  pass_attempt: number;
  pass_found_start: number;
  dry_passes: number;
  last_progress_at: string | null;
  plan: Pass[];
}

type BatchRow = Omit<BatchRecord, 'languages' | 'plan'> & {
  languages: string | null;
  plan_json: string | null;
};

const ACTIVE = ACTIVE_BATCH_STATUSES.map((status) => `'${status}'`).join(',');
const PUBLIC_COLUMNS = `id,name,query,city,country,category,target_count,no_website,must_have_phone,extract_email,
  languages,latitude,longitude,status,found_count,imported_count,duplicate_count,filtered_count,
  rejected_website_count,rejected_phone_count,rejected_name_count,rejected_closed_count,pass_index,plan_total,
  current_query,current_language,pass_label,recovery_count,error,created_at,job_started_at,completed_at`;

export class BatchRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  create(input: DiscoveryInput, plan: Pass[]): string {
    const id = randomUUID();
    const subject = input.category || 'All businesses';
    this.#db.insert('batches', {
      id,
      name: `${subject} · ${input.city}`,
      query: `${subject} in ${input.city}, ${input.country}`,
      city: input.city,
      country: input.country,
      category: input.category,
      target_count: input.target,
      no_website: Number(input.noWebsite),
      must_have_phone: Number(input.mustHavePhone),
      extract_email: Number(input.enrich),
      language: input.languages[0]!,
      languages: JSON.stringify(input.languages),
      latitude: input.place?.latitude ?? null,
      longitude: input.place?.longitude ?? null,
      status: 'queued',
      plan_total: plan.length,
      plan_json: JSON.stringify(plan),
      created_at: new Date().toISOString(),
    });
    return id;
  }

  page(limit: number, offset: number): BatchPage {
    return {
      items: this.#db
        .all<BatchRow>(
          `SELECT ${PUBLIC_COLUMNS} FROM batches ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          limit,
          offset,
        )
        .map(present),
      total: this.#db.count('SELECT COUNT(*) c FROM batches'),
      importedTotal: this.#db.count('SELECT COALESCE(SUM(imported_count),0) c FROM batches'),
    };
  }

  view(id: string): Batch {
    const row = this.#db.get<BatchRow>(`SELECT ${PUBLIC_COLUMNS} FROM batches WHERE id=?`, id);
    if (!row) throw notFound('Batch');
    return present(row);
  }

  /** Distinct map centres in search order, each with the last pass that visits it. */
  tiles(id: string): PlanTile[] {
    const batch = this.find(id);
    if (!batch) throw notFound('Batch');
    const tiles = new Map<string, PlanTile>();
    batch.plan.forEach(({ latitude, longitude }, pass) => {
      if (latitude === null || longitude === null) return;
      const key = `${latitude},${longitude}`;
      const tile = tiles.get(key) ?? { latitude, longitude, first: pass, last: pass };
      tile.last = pass;
      tiles.set(key, tile);
    });
    return [...tiles.values()];
  }

  find(id: string): BatchRecord | undefined {
    const row = this.#db.get<BatchRow>('SELECT * FROM batches WHERE id=?', id);
    return row && { ...present(row), plan: JSON.parse(row.plan_json ?? '[]') as Pass[] };
  }

  /** The batch the engine should be working on: the running one, otherwise the oldest in the queue. */
  current(): BatchRecord | undefined {
    const row =
      this.#db.get<{ id: string }>(
        `SELECT id FROM batches WHERE status IN (${ACTIVE}) ORDER BY created_at LIMIT 1`,
      ) ??
      this.#db.get<{ id: string }>(
        "SELECT id FROM batches WHERE status='queued' ORDER BY created_at LIMIT 1",
      );
    return row && this.find(row.id);
  }

  update(id: string, values: Record<string, SQLInputValue>): void {
    this.#db.update('batches', id, values);
  }

  finish(id: string, status: BatchStatus, error = ''): void {
    this.update(id, {
      status,
      error,
      completed_at: new Date().toISOString(),
      scraper_job_id: null,
      job_started_at: null,
    });
  }

  remove(id: string): void {
    this.#db.run('DELETE FROM batches WHERE id=?', id);
  }
}

function present<T extends { languages: string | null }>(
  row: T,
): Omit<T, 'languages'> & { languages: string[] } {
  let languages: string[] = ['en'];
  try {
    languages = JSON.parse(row.languages ?? '["en"]');
  } catch {}
  return { ...row, languages };
}
