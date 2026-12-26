import { isLiveBatch } from '../../shared/domain.ts';
import type { DiscoveryInput } from '../../shared/schemas.ts';
import type { Batch } from '../../shared/types.ts';
import { enrichLead } from '../leads/enrichment.ts';
import type { LeadRepository } from '../leads/repository.ts';
import { mapLimit } from '../lib/async.ts';
import { parseCsv } from '../lib/csv.ts';
import { HttpError, messageOf } from '../lib/errors.ts';
import type { EventBus } from '../lib/events.ts';
import type { BatchRecord, BatchRepository } from './batches.ts';
import type { Importer } from './importer.ts';
import { locate } from './places.ts';
import { buildPlan } from './planner.ts';
import type { Scraper } from './scraper-client.ts';

const TICK_ACTIVE_MS = 3000;
const TICK_IDLE_MS = 15_000;
/** No new rows for this long once a pass has produced results means the browser is stuck, not searching. */
const STALL_MS = 100_000;
const SILENT_MS = 6 * 60_000;
const PENDING_LIMIT_MS = 25 * 60_000;
const MAX_ATTEMPTS = 3;
/** Consecutive passes without a single unseen business before the area counts as searched out. */
const DRY_PASS_LIMIT = 8;

interface Dependencies {
  batches: BatchRepository;
  importer: Importer;
  leads: LeadRepository;
  scraper: Scraper;
  events: EventBus;
}

/**
 * Drives one batch at a time through its search plan. A single self-scheduling loop owns all progress, so API
 * calls only ever change a batch's status and wake the loop; it re-reads the batch after every await.
 */
export class DiscoveryEngine {
  readonly #deps: Dependencies;
  #timer: NodeJS.Timeout | null = null;
  #ticking: Promise<void> | null = null;
  #releasing: Promise<unknown> = Promise.resolve();
  #enriching: Promise<unknown> = Promise.resolve();
  #closed = false;

  constructor(deps: Dependencies) {
    this.#deps = deps;
  }

  start(): void {
    this.#schedule(500);
  }

  async close(): Promise<void> {
    this.#closed = true;
    if (this.#timer) clearTimeout(this.#timer);
    await this.#ticking;
  }

  async enqueue(input: DiscoveryInput): Promise<Batch> {
    const { batches, scraper } = this.#deps;
    if (!(await scraper.health()).online) {
      throw new HttpError(
        503,
        'The scraper is offline. Start Docker Desktop, then run "npm run scraper:start".',
      );
    }
    const place = input.place ?? (await locate(input.city, input.country));
    const located = { ...input, place };
    const id = batches.create(located, buildPlan(located));
    this.#announce(id);
    this.#schedule(0);
    return batches.view(id);
  }

  /** Continues a finished batch from the pass it stopped at. */
  resume(id: string): Batch {
    const { batches } = this.#deps;
    const batch = this.#require(id);
    if (isLiveBatch(batch.status)) return batches.view(id);
    if (
      !batch.plan.length ||
      batch.pass_index >= batch.plan.length ||
      batch.imported_count >= batch.target_count
    ) {
      throw new HttpError(409, 'There is nothing left to search in this batch. Start a new one instead.');
    }
    batches.update(id, { status: 'queued', error: '', completed_at: null, pass_attempt: 0, dry_passes: 0 });
    this.#announce(id);
    this.#schedule(0);
    return batches.view(id);
  }

  stop(id: string): Batch {
    const { batches } = this.#deps;
    const batch = this.#require(id);
    if (isLiveBatch(batch.status)) {
      batches.finish(id, 'stopped');
      this.#release(batch.scraper_job_id);
      this.#announce(id);
      this.#schedule(0);
    }
    return batches.view(id);
  }

  remove(id: string): void {
    const batch = this.#require(id);
    this.#deps.batches.remove(id);
    if (isLiveBatch(batch.status)) this.#release(batch.scraper_job_id);
    this.#deps.events.emit({ type: 'batch_removed', id });
    this.#schedule(0);
  }

  /** Advances the current batch by one step. Exposed so tests can drive the engine without timers. */
  async tick(): Promise<boolean> {
    const batch = this.#deps.batches.current();
    if (!batch) return false;
    await this.#releasing;
    try {
      if (batch.scraper_job_id) await this.#poll(batch, batch.scraper_job_id);
      else await this.#launch(batch);
    } catch (error) {
      if (this.#live(batch.id)) await this.#recover(batch.id, messageOf(error));
    }
    this.#announce(batch.id);
    return true;
  }

  async #launch(batch: BatchRecord): Promise<void> {
    const { batches, scraper } = this.#deps;
    const pass = batch.plan[batch.pass_index];
    if (!pass) return this.#exhaust(batch);
    if (batch.status === 'queued' && !(await scraper.health()).online) {
      batches.update(batch.id, { error: 'Waiting for the scraper to come online.' });
      return;
    }

    const name = `leadforge-${batch.id.slice(0, 8)}-${batch.pass_index + 1}`;
    const jobId = await scraper.submit(name, pass, { email: Boolean(batch.extract_email) });
    if (!this.#live(batch.id)) return this.#release(jobId);

    const now = new Date().toISOString();
    batches.update(batch.id, {
      scraper_job_id: jobId,
      status: 'working',
      error: '',
      current_query: pass.keywords.join(', '),
      current_language: pass.language,
      pass_label: pass.label,
      pass_found_start: batch.found_count,
      job_started_at: now,
      last_progress_at: null,
    });
  }

  async #poll(batch: BatchRecord, jobId: string): Promise<void> {
    const { scraper, importer, events } = this.#deps;
    const state = await scraper.state(jobId);
    if (state === 'missing') throw new Error('The scraper lost track of the search.');
    if (state === 'failed') throw new Error('The scraper reported a failed search.');

    const age = Date.now() - Date.parse(batch.job_started_at ?? batch.created_at);
    if (state === 'pending') {
      if (age > PENDING_LIMIT_MS) throw new Error('The scraper never started the search.');
      return;
    }

    const csv = await scraper.download(jobId);
    const current = this.#live(batch.id);
    if (!current) return;
    const result = importer.import(current, parseCsv(csv));

    if (result.imported.length) {
      events.emit({
        type: 'leads',
        reason: 'imported',
        count: result.imported.length,
        latest: result.imported.map(({ id, name, category, score }) => ({ id, name, category, score })),
      });
      if (batch.extract_email)
        this.#enrich(result.imported.filter((lead) => lead.website).map((lead) => lead.id));
    }

    const updated = this.#live(batch.id)!;
    if (updated.imported_count >= updated.target_count) {
      this.#deps.batches.finish(batch.id, 'complete');
      if (state === 'ok') await scraper.remove(jobId);
      else this.#release(jobId);
      return;
    }
    if (state === 'ok') return this.#advance(updated, jobId, false);

    const quiet = updated.last_progress_at ? Date.now() - Date.parse(updated.last_progress_at) : 0;
    if (quiet > STALL_MS) return this.#advance(updated, jobId, true);
    if (
      !updated.last_progress_at &&
      age > SILENT_MS + updated.plan[updated.pass_index]!.keywords.length * 30_000
    ) {
      throw new Error('The search ran without producing any results.');
    }
  }

  async #advance(batch: BatchRecord, jobId: string, interrupt: boolean): Promise<void> {
    const { batches, scraper } = this.#deps;
    if (interrupt) this.#release(jobId);
    else await scraper.remove(jobId);
    if (!this.#live(batch.id)) return;

    const dry = batch.found_count > batch.pass_found_start ? 0 : batch.dry_passes + 1;
    const next = { ...batch, pass_index: batch.pass_index + 1, dry_passes: dry };
    batches.update(batch.id, {
      pass_index: next.pass_index,
      dry_passes: dry,
      pass_attempt: 0,
      status: 'starting',
      scraper_job_id: null,
      job_started_at: null,
    });
    if (next.pass_index >= batch.plan.length || dry >= DRY_PASS_LIMIT) this.#exhaust(next);
    else this.#schedule(0);
  }

  async #recover(id: string, reason: string): Promise<void> {
    const { batches, scraper } = this.#deps;
    const batch = this.#live(id)!;
    const attempt = batch.pass_attempt + 1;
    if (batch.scraper_job_id) await scraper.remove(batch.scraper_job_id);
    if (attempt >= MAX_ATTEMPTS) {
      batches.finish(
        id,
        'error',
        `Search pass ${batch.pass_index + 1} failed ${MAX_ATTEMPTS} times. ${reason}`,
      );
      return;
    }
    batches.update(id, {
      status: 'retrying',
      pass_attempt: attempt,
      recovery_count: batch.recovery_count + 1,
      scraper_job_id: null,
      job_started_at: null,
      error: `Restarting the scraper: ${reason}`,
    });
    this.#announce(id);
    await scraper.restart();
  }

  #exhaust(batch: BatchRecord): void {
    this.#deps.batches.finish(
      batch.id,
      'exhausted',
      `Searched ${batch.found_count.toLocaleString('en')} businesses and found ${batch.imported_count.toLocaleString('en')} that match. This area has no more to give for these rules.`,
    );
  }

  #release(jobId: string | null): void {
    if (!jobId) return;
    const { scraper } = this.#deps;
    this.#releasing = this.#releasing.then(async () => {
      await scraper.remove(jobId);
      await scraper.restart();
    });
  }

  #enrich(ids: string[]): void {
    const { leads, events } = this.#deps;
    this.#enriching = this.#enriching
      .then(() => mapLimit(ids, 4, (id) => enrichLead(leads, id).catch(() => null)))
      .then(() => events.emit({ type: 'leads', reason: 'changed', count: ids.length }));
  }

  #live(id: string): BatchRecord | undefined {
    const batch = this.#deps.batches.find(id);
    return batch && isLiveBatch(batch.status) ? batch : undefined;
  }

  #require(id: string): BatchRecord {
    const batch = this.#deps.batches.find(id);
    if (!batch) throw new HttpError(404, 'Batch not found');
    return batch;
  }

  #announce(id: string): void {
    if (this.#deps.batches.find(id))
      this.#deps.events.emit({ type: 'batch', batch: this.#deps.batches.view(id) });
  }

  #schedule(delay: number): void {
    if (this.#closed) return;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      if (this.#ticking) return this.#schedule(200);
      this.#ticking = this.tick()
        .catch((error) => {
          console.error('Discovery loop error:', error);
          return true;
        })
        .then((busy) => {
          this.#ticking = null;
          this.#schedule(busy ? TICK_ACTIVE_MS : TICK_IDLE_MS);
        });
    }, delay);
  }
}
