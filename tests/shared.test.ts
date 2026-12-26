import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openState, parseRange } from '../shared/hours.ts';
import { fillMessage } from '../shared/messages.ts';

const lead = {
  name: 'Bar Uno',
  contact_person: 'Anna Rossi',
  category: 'Bar',
  city: 'Genoa',
  rating: 4.75,
  review_count: 120,
};

test('opening ranges parse in the formats Google uses', () => {
  assert.deepEqual(parseRange('9:30\u202fAM–1\u202fPM'), [570, 780]);
  assert.deepEqual(parseRange('2–6:30 PM'), [840, 1110]);
  assert.deepEqual(parseRange('09:00-18:00'), [540, 1080]);
  assert.deepEqual(parseRange('6 PM–2 AM'), [1080, 1560], 'past midnight runs into the next day');
  assert.deepEqual(parseRange('Open 24 hours'), [0, 1440]);
  assert.equal(parseRange('Closed'), null);
});

test('open state uses the local time of the business', () => {
  const hours = { Monday: ['9 AM–1 PM', '3–7 PM'], Tuesday: ['Closed'], Friday: ['8 PM–2 AM'] };
  const at = (iso: string) => openState(hours, 'Europe/Rome', new Date(iso));
  assert.deepEqual(at('2026-01-05T09:00:00Z'), { open: true, label: 'Open until 13:00', localTime: '10:00' });
  assert.equal(at('2026-01-05T13:00:00Z')?.label, 'Opens 15:00');
  assert.equal(at('2026-01-05T19:00:00Z')?.label, 'Opens Friday 20:00');
  assert.equal(
    at('2026-01-10T00:30:00Z')?.label,
    'Open until 02:00',
    'Friday night is still open on Saturday',
  );
  assert.equal(openState(hours, 'Not/AZone'), null);
  assert.equal(openState({}, 'Europe/Rome'), null);
});

test('messages fill placeholders and report what the lead is missing', () => {
  assert.deepEqual(fillMessage('Hi {contact}, {name} in {city} has {rating} from {reviews}.', lead), {
    text: 'Hi Anna, Bar Uno in Genoa has 4.8 from 120.',
    missing: [],
  });
  assert.deepEqual(
    fillMessage('Hi {contact}, a {category} in {city}?', { ...lead, contact_person: '', city: '' }),
    {
      text: 'Hi, a bar in?',
      missing: ['city'],
    },
  );
  assert.equal(fillMessage('{unknown} {toString}', lead).text, '{unknown} {toString}');
});
