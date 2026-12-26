import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Batch } from '../shared/types.ts';
import { csv, csvRow, setup } from './helpers.ts';

const place = {
  name: 'Genoa',
  region: '',
  country: 'Italy',
  latitude: 44.4,
  longitude: 8.94,
  population: 580_000,
};

async function begin(t: ReturnType<typeof setup>, overrides = {}): Promise<Batch> {
  const { status, data } = await t.request('POST', '/api/discovery/batches', {
    city: 'Genoa',
    country: 'Italy',
    place,
    category: 'plumber',
    target: 3,
    ...overrides,
  });
  assert.equal(status, 201, JSON.stringify(data));
  await t.engine.close();
  return data;
}
const batchOf = async (t: ReturnType<typeof setup>): Promise<Batch> =>
  (await t.request('GET', '/api/discovery/batches')).data.items[0];

test('imports while the job is still running and completes at the target', async () => {
  const t = setup();
  t.scraper.respond = () => ({
    state: 'working',
    csv: `${csv(csvRow('1'), csvRow('2', { website: 'https://site.it' }))}"3","Half`,
  });
  await begin(t, { target: 2 });
  await t.engine.tick();
  await t.engine.tick();
  let batch = await batchOf(t);
  assert.equal(batch.status, 'working');
  assert.deepEqual([batch.found_count, batch.imported_count, batch.rejected_website_count], [2, 1, 1]);

  await t.engine.tick();
  assert.equal((await batchOf(t)).found_count, 2, 'polling the same rows again must not recount them');

  t.scraper.jobs.get('job-0')!.csv = csv(
    csvRow('1'),
    csvRow('2', { website: 'https://site.it' }),
    csvRow('3'),
    csvRow('4'),
  );
  await t.engine.tick();
  batch = await batchOf(t);
  assert.equal(batch.status, 'complete');
  assert.equal(batch.imported_count, 2);
  await t.engine.tick();
  assert.equal(t.scraper.restarts <= 1, true);
});

test('Facebook-only and closed businesses are handled correctly', async () => {
  const t = setup();
  t.scraper.respond = () => ({
    state: 'ok',
    csv: csv(
      csvRow('1', { website: 'https://facebook.com/x' }),
      csvRow('2', { status: 'Permanently closed' }),
      csvRow('3', { phone: '' }),
    ),
  });
  await begin(t);
  await t.engine.tick();
  await t.engine.tick();
  const batch = await batchOf(t);
  assert.deepEqual(
    [batch.imported_count, batch.rejected_closed_count, batch.rejected_phone_count],
    [1, 1, 1],
  );
  const lead = (await t.request('GET', '/api/leads')).data.items[0];
  assert.equal(lead.website, '');
  assert.equal(lead.social_url, 'https://facebook.com/x');
});

test('moves on when a pass finishes and stops early once the area runs dry', async () => {
  const t = setup();
  t.scraper.respond = (_pass, index) => ({ state: 'ok', csv: index === 0 ? csv(csvRow('1')) : '' });
  await begin(t);
  for (let i = 0; i < 40 && (await batchOf(t)).status !== 'exhausted'; i++) await t.engine.tick();
  const batch = await batchOf(t);
  assert.equal(batch.status, 'exhausted');
  assert.equal(t.scraper.submitted.length, 9);
  assert.equal(batch.imported_count, 1);
});

test('retries a failing pass, then reports an error and can be resumed', async () => {
  const t = setup();
  t.scraper.respond = () => ({ state: 'failed', csv: '' });
  const { id } = await begin(t);
  for (let i = 0; i < 8; i++) await t.engine.tick();
  const failed = await batchOf(t);
  assert.equal(failed.status, 'error');
  assert.equal(t.scraper.submitted.length, 3);

  t.scraper.respond = () => ({ state: 'ok', csv: csv(csvRow('1'), csvRow('2'), csvRow('3')) });
  assert.equal((await t.request('POST', `/api/discovery/batches/${id}/resume`)).data.status, 'queued');
  await t.engine.tick();
  await t.engine.tick();
  assert.equal((await batchOf(t)).status, 'complete');
});

test('stopping interrupts the scraper and keeps imported leads', async () => {
  const t = setup();
  t.scraper.respond = () => ({ state: 'working', csv: csv(csvRow('1')) });
  const { id } = await begin(t);
  await t.engine.tick();
  await t.engine.tick();
  assert.equal((await t.request('POST', `/api/discovery/batches/${id}/stop`)).data.status, 'stopped');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(t.scraper.restarts, 1);
  assert.equal((await t.request('GET', '/api/leads')).data.total, 1);
  assert.equal(await t.engine.tick(), false);
});

test('known businesses refresh silently; lookalikes go to review', async () => {
  const t = setup();
  t.scraper.respond = () => ({ state: 'ok', csv: csv(csvRow('1', { title: 'Idraulica Rossi' })) });
  await begin(t, { target: 1 });
  await t.engine.tick();
  await t.engine.tick();
  const lead = (await t.request('GET', '/api/leads')).data.items[0];

  const phone = lead.phone;
  t.scraper.respond = () => ({
    state: 'ok',
    csv: csv(
      csvRow('1', { title: 'Idraulica Rossi', review_count: '99' }),
      csvRow('2', { title: 'Rossi Idraulica Genova', phone }),
      csvRow('3', { title: 'Bar Sport', phone }),
    ),
  });
  await begin(t, { target: 5 });
  await t.engine.tick();
  await t.engine.tick();

  assert.equal((await t.request('GET', `/api/leads/${lead.id}`)).data.lead.review_count, 99);
  assert.equal(
    (await t.request('GET', '/api/leads')).data.total,
    2,
    'a different business sharing a phone is imported',
  );
  const [candidate, ...rest] = (await t.request('GET', '/api/discovery/duplicates')).data;
  assert.equal(rest.length, 0);
  assert.equal(candidate.existing.id, lead.id);
  await t.request('POST', `/api/discovery/duplicates/${candidate.id}/resolve`, { action: 'keep_both' });
  assert.equal((await t.request('GET', '/api/leads')).data.total, 3);
});

test('discovery refuses to queue while the scraper is offline', async () => {
  const t = setup();
  t.scraper.online = false;
  const response = await t.request('POST', '/api/discovery/batches', {
    city: 'Genoa',
    country: 'Italy',
    place,
  });
  assert.equal(response.status, 503);
});

test('the search map gets each area once, centred on the city', async () => {
  const t = setup();
  const batch = await begin(t, { languages: ['en', 'it'] });
  const { data } = await t.request('GET', `/api/discovery/batches/${batch.id}/tiles`);
  assert.equal(data[0].latitude, place.latitude);
  assert.equal(data[0].longitude, place.longitude);
  assert.equal(new Set(data.map((tile: object) => JSON.stringify(tile))).size, data.length);
  assert.ok(data.every((tile: { first: number; last: number }) => tile.first <= tile.last));
  assert.equal((await t.request('GET', '/api/discovery/batches/nope/tiles')).status, 404);
});
