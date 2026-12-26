import path from 'node:path';
import { createApp } from '../server/app.ts';
import { config } from '../server/config.ts';
import { Database } from '../server/db/database.ts';
import type { Pass } from '../server/discovery/planner.ts';
import type { JobState, Scraper } from '../server/discovery/scraper-client.ts';

export class FakeScraper implements Scraper {
  online = true;
  jobs = new Map<string, { pass: Pass; state: JobState; csv: string }>();
  submitted: Pass[] = [];
  restarts = 0;
  respond: (pass: Pass, index: number) => { state: JobState; csv: string } = () => ({ state: 'ok', csv: '' });

  async health() {
    return { online: this.online, url: 'fake' };
  }
  async submit(_name: string, pass: Pass) {
    const id = `job-${this.submitted.length}`;
    this.jobs.set(id, { pass, ...this.respond(pass, this.submitted.length) });
    this.submitted.push(pass);
    return id;
  }
  async state(id: string): Promise<JobState> {
    return this.jobs.get(id)?.state ?? 'missing';
  }
  async download(id: string) {
    return this.jobs.get(id)?.csv ?? '';
  }
  async remove(id: string) {
    this.jobs.delete(id);
  }
  async restart() {
    this.restarts++;
    return true;
  }
}

export function setup() {
  const scraper = new FakeScraper();
  const context = createApp(
    { ...config, dataDir: path.join(import.meta.dirname, 'unused') },
    new Database(':memory:'),
    scraper,
  );
  const request = async (
    method: string,
    url: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await context.app.request(`http://localhost:4173${url}`, {
      method,
      headers: { host: 'localhost:4173', 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const isJson = response.headers.get('content-type')?.includes('json');
    return { status: response.status, data: isJson ? JSON.parse(text) : text, headers: response.headers };
  };
  return { ...context, scraper, request };
}

export const HEADERS =
  'cid,title,category,address,website,phone,review_count,review_rating,latitude,longitude,status,complete_address,open_hours';

export function csvRow(cid: string, values: Record<string, string> = {}): string {
  const row: Record<string, string> = {
    cid,
    title: `Business ${cid}`,
    category: 'Plumber',
    phone: `+39 333 000 ${cid.padStart(4, '0')}`,
    review_count: '12',
    review_rating: '4.6',
    latitude: '44.4',
    longitude: '8.9',
    ...values,
  };
  return HEADERS.split(',')
    .map((key) => `"${(row[key] ?? '').replaceAll('"', '""')}"`)
    .join(',');
}
export const csv = (...rows: string[]) => `${[HEADERS, ...rows].join('\n')}\n`;
