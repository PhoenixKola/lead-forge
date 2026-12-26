import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Health } from '../../shared/types.ts';
import { sleep } from '../lib/async.ts';
import { messageOf } from '../lib/errors.ts';
import type { Pass } from './planner.ts';

const run = promisify(execFile);

export type JobState = 'pending' | 'working' | 'ok' | 'failed' | 'missing';

export interface Scraper {
  health(): Promise<Health['scraper']>;
  submit(name: string, pass: Pass, options: { email: boolean }): Promise<string>;
  state(jobId: string): Promise<JobState>;
  download(jobId: string): Promise<string>;
  remove(jobId: string): Promise<void>;
  restart(): Promise<boolean>;
}

/** Client for the REST API of gosom/google-maps-scraper running in web mode. */
export class GosomScraper implements Scraper {
  readonly #url: string;
  readonly #container: string;

  constructor(url: string, container: string) {
    this.#url = url;
    this.#container = container;
  }

  #request(path: string, init: RequestInit = {}, timeout = 10_000) {
    return fetch(`${this.#url}/api/v1/jobs${path}`, { ...init, signal: AbortSignal.timeout(timeout) });
  }

  async health() {
    try {
      const response = await this.#request('', {}, 2500);
      await response.body?.cancel();
      return { online: response.ok, url: this.#url };
    } catch (error) {
      return { online: false, url: this.#url, error: messageOf(error) };
    }
  }

  async submit(name: string, pass: Pass, { email }: { email: boolean }) {
    const located = pass.latitude !== null && pass.longitude !== null;
    const response = await this.#request('', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        keywords: pass.keywords,
        lang: pass.language,
        depth: pass.depth,
        zoom: pass.zoom,
        // Blank, never "0": any non-empty pair recentres the map, and 0,0 is the Gulf of Guinea.
        lat: located ? pass.latitude!.toFixed(6) : '',
        lon: located ? pass.longitude!.toFixed(6) : '',
        fast_mode: false,
        radius: 10_000,
        email,
        extra_reviews: false,
        max_time: Math.min(1200, 180 + pass.keywords.length * pass.depth * 12),
        proxies: [],
      }),
    });
    if (!response.ok)
      throw new Error(
        `Scraper rejected the search (${response.status}): ${(await response.text()).slice(0, 300)}`,
      );
    const { id } = (await response.json()) as { id?: string };
    if (!id) throw new Error('Scraper did not return a job id');
    return id;
  }

  async state(jobId: string): Promise<JobState> {
    const response = await this.#request(`/${encodeURIComponent(jobId)}`);
    if (response.status === 404) return 'missing';
    if (!response.ok) throw new Error(`Scraper status check failed (${response.status})`);
    const job = (await response.json()) as { Status?: string; status?: string };
    const status = job.Status ?? job.status;
    if (status === 'pending' || status === 'ok' || status === 'failed') return status;
    return 'working';
  }

  async download(jobId: string) {
    const response = await this.#request(`/${encodeURIComponent(jobId)}/download`, {}, 30_000);
    if (response.ok) return response.text();
    await response.body?.cancel();
    return '';
  }

  async remove(jobId: string) {
    const response = await this.#request(`/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(
      () => null,
    );
    await response?.body?.cancel();
  }

  /** Deleting a job does not stop its browser; restarting the container is the only way to interrupt one. */
  async restart() {
    try {
      await run('docker', ['restart', '-t', '2', this.#container], { timeout: 45_000, windowsHide: true });
    } catch (error) {
      console.warn(`Could not restart ${this.#container}: ${messageOf(error)}`);
      return false;
    }
    for (let attempt = 0; attempt < 20; attempt++) {
      if ((await this.health()).online) return true;
      await sleep(500);
    }
    return false;
  }
}
