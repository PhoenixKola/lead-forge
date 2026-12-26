import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lead } from '../shared/types.ts';
import { setup } from './helpers.ts';

const create = async (t: ReturnType<typeof setup>, name: string, extra = {}): Promise<Lead> =>
  (
    await t.request('POST', '/api/leads', {
      name,
      country: 'Italy',
      city: 'Genoa',
      phone: '+39 333 123 4567',
      ...extra,
    })
  ).data;

test('requests from other sites and rebinding hosts are refused', async () => {
  const t = setup();
  assert.equal((await t.request('GET', '/api/overview', undefined, { host: 'evil.com' })).status, 403);
  assert.equal(
    (await t.request('POST', '/api/leads', { name: 'x' }, { origin: 'https://evil.com' })).status,
    403,
  );
  assert.equal((await t.request('POST', '/api/leads', { name: 'x' }, { origin: 'null' })).status, 403);
  assert.equal(
    (await t.request('GET', '/api/overview', undefined, { 'sec-fetch-site': 'cross-site' })).status,
    403,
  );
  assert.equal(
    (await t.request('POST', '/api/leads', { name: 'x' }, { origin: 'http://localhost:5173' })).status,
    201,
  );
});

test('invalid input is a 4xx with a readable message, not a 500', async () => {
  const t = setup();
  const lead = await create(t, 'A');
  assert.equal((await t.request('POST', '/api/leads', { name: ' ' })).status, 422);
  assert.equal((await t.request('PATCH', `/api/leads/${lead.id}`, { status: 'nope' })).status, 422);
  assert.equal((await t.request('GET', '/api/leads?limit=9999')).status, 422);
  assert.equal((await t.request('GET', '/api/leads/missing')).status, 404);
  assert.equal((await t.request('GET', '/api/nothing')).status, 404);
  assert.equal(
    (await t.request('POST', '/api/discovery/batches', { city: '', country: 'Italy' })).status,
    422,
  );
});

test('search matches several words, phone digits and literal wildcards', async () => {
  const t = setup();
  await create(t, 'Bar Centrale 100%');
  await create(t, 'Bar Sport', { phone: '010 123 4567' });
  const total = async (q: string) =>
    (await t.request('GET', `/api/leads?q=${encodeURIComponent(q)}`)).data.total;
  assert.equal(await total('bar genoa'), 2);
  assert.equal(await total('centrale bar'), 1);
  assert.equal(await total('0101234567'), 1);
  assert.equal(await total('%'), 1);
});

test('patching one field leaves the others alone and rescoring follows', async () => {
  const t = setup();
  const lead = await create(t, 'A', { email: 'a@b.it' });
  const { data } = await t.request('PATCH', `/api/leads/${lead.id}`, {
    website: 'example.it',
    tags: ['Hot', 'Hot'],
  });
  assert.equal(data.email, 'a@b.it');
  assert.equal(data.website, 'https://example.it/');
  assert.deepEqual(data.tags, ['Hot']);
  assert.ok(data.score < lead.score);
});

test('outcomes set status, follow-up and note together without demoting warm leads', async () => {
  const t = setup();
  const lead = await create(t, 'A');
  const first = (
    await t.request('POST', `/api/leads/${lead.id}/contact`, {
      outcome: 'interested',
      channel: 'phone',
      note: 'Send demo',
    })
  ).data;
  assert.equal(first.status, 'interested');
  assert.ok(Date.parse(first.follow_up_at) > Date.now());
  const second = (await t.request('POST', `/api/leads/${lead.id}/contact`, { outcome: 'no_answer' })).data;
  assert.equal(second.status, 'interested');
  const detail = (await t.request('GET', `/api/leads/${lead.id}`)).data;
  assert.equal(detail.notes.length, 1);
  const won = (await t.request('POST', `/api/leads/${lead.id}/contact`, { outcome: 'won' })).data;
  assert.equal(won.follow_up_at, null);
});

test('undoing an outcome restores the lead and removes it from the history, but keeps the note', async () => {
  const t = setup();
  const lead = await create(t, 'A');
  const { status, follow_up_at, last_contacted_at } = lead;
  await t.request('POST', `/api/leads/${lead.id}/contact`, { outcome: 'interested', note: 'Send demo' });
  const contacted = async () =>
    (await t.request('GET', '/api/insights')).data.daily.at(-1).contacted as number;
  assert.equal(await contacted(), 1);
  const undone = await t.request('POST', `/api/leads/${lead.id}/contact/undo`, {
    status,
    follow_up_at,
    last_contacted_at,
  });
  assert.equal(undone.data.status, 'new');
  assert.equal(undone.data.follow_up_at, null);
  assert.equal(undone.data.last_contacted_at, null);
  assert.equal(await contacted(), 0);
  const detail = (await t.request('GET', `/api/leads/${lead.id}`)).data;
  assert.equal(detail.notes.length, 1);
  assert.ok(!detail.activities.some((item: { type: string }) => item.type === 'contact'));
});

test('the overview splits untouched leads by heat', async () => {
  const t = setup();
  await create(t, 'A');
  const contacted = await create(t, 'B');
  await t.request('PATCH', `/api/leads/${contacted.id}`, { status: 'contacted' });
  const { untouchedHeat } = (await t.request('GET', '/api/overview')).data;
  assert.equal(untouchedHeat.length, 4);
  assert.equal(
    untouchedHeat.reduce((sum: number, value: number) => sum + value, 0),
    1,
  );
});

test('deleted leads can be restored, and emptying the trash is final', async () => {
  const t = setup();
  const lead = await create(t, 'A');
  const bulk = (type: string) =>
    t.request('POST', '/api/leads/bulk', { selection: { ids: [lead.id] }, action: { type } });
  await bulk('delete');
  assert.equal((await t.request('GET', '/api/overview')).data.trashed, 1);
  assert.equal((await t.request('GET', `/api/leads/${lead.id}`)).status, 404);
  await bulk('restore');
  assert.equal((await t.request('GET', `/api/leads/${lead.id}`)).status, 200);
  await bulk('delete');
  assert.equal((await t.request('DELETE', '/api/trash')).data.count, 1);
});

test('bulk actions reach every lead matching a filter', async () => {
  const t = setup();
  for (const name of ['A', 'B', 'C']) await create(t, name, { city: name === 'C' ? 'Rome' : 'Genoa' });
  const result = await t.request('POST', '/api/leads/bulk', {
    selection: { filter: { city: 'Genoa' } },
    action: { type: 'add_tag', tag: 'Port' },
  });
  assert.equal(result.data.ids.length, 2);
  assert.equal((await t.request('GET', '/api/leads?tag=Port')).data.total, 2);
  const exported = await t.request('POST', '/api/leads/export', { selection: { filter: { tag: 'Port' } } });
  assert.equal(exported.data.trim().split('\r\n').length, 3);
});

test('views, templates, insights and board respond', async () => {
  const t = setup();
  await create(t, 'A');
  const view = (await t.request('POST', '/api/views', { name: 'V', filters: { status: 'new' } })).data;
  assert.equal((await t.request('GET', '/api/views')).data[0].filters.status, 'new');
  assert.equal((await t.request('DELETE', `/api/views/${view.id}`)).status, 204);
  assert.ok((await t.request('GET', '/api/templates')).data.length >= 3);
  const insights = (await t.request('GET', '/api/insights')).data;
  assert.equal(insights.daily.length, 30);
  assert.equal(insights.daily.at(-1).imported, 1);
  assert.equal((await t.request('GET', '/api/leads/board')).data.new.total, 1);
});
