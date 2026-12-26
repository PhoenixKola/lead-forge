import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toListing } from '../server/discovery/listing.ts';
import { buildPlan } from '../server/discovery/planner.ts';
import { extractSignals } from '../server/leads/enrichment.ts';
import { similarNames } from '../server/leads/identity.ts';
import { scoreLead } from '../server/leads/scoring.ts';
import { parseCsv, toCsv } from '../server/lib/csv.ts';
import { classifyPhone } from '../server/lib/phone.ts';
import { classifyWebsite, fetchPublicHtml, isPrivateAddress } from '../server/lib/url.ts';

test('parseCsv handles quotes, newlines and escaped quotes', () => {
  assert.deepEqual(parseCsv('A,b\r\n"x, ""y""\nz",2\r\n'), [{ a: 'x, "y"\nz', b: '2' }]);
});

test('parseCsv ignores a record that is still being written', () => {
  assert.equal(parseCsv('a,b\n1,2\n3,').length, 1);
  assert.equal(parseCsv('a,b\n1,2\n3,"unfinished').length, 1);
  assert.equal(parseCsv('a,b\n1,2\n3,4').length, 1);
  assert.deepEqual(parseCsv(''), []);
});

test('toCsv neutralises formulas but keeps phone numbers intact', () => {
  const out = toCsv([{ a: '=HYPERLINK("x")', b: '+39 010 123 4567' }], ['a', 'b']);
  assert.match(out, /"'=HYPERLINK\(""x""\)",\+39 010 123 4567/);
});

test('classifyPhone distinguishes mobiles from landlines', () => {
  assert.deepEqual(classifyPhone('+355 67 212 3456', 'Albania'), { e164: '+355672123456', type: 'mobile' });
  assert.equal(classifyPhone('010 123 4567', 'Italy').type, 'landline');
  assert.equal(classifyPhone('010 123 4567', 'Italy').e164, '+390101234567');
  assert.deepEqual(classifyPhone('call us', 'Italy'), { e164: '', type: 'unknown' });
});

test('social pages are not websites', () => {
  assert.equal(classifyWebsite('https://www.facebook.com/shop').website, '');
  assert.equal(classifyWebsite('https://instagram.com/shop').instagram, 'https://instagram.com/shop');
  assert.equal(classifyWebsite('shop.it').website, 'https://shop.it/');
  assert.equal(classifyWebsite('https://notfacebook.com').social, '');
  assert.equal(classifyWebsite('javascript:alert(1)').website, '');
});

test('private addresses are refused, including mapped IPv6', async () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.1.1',
    '169.254.169.254',
    '::1',
    'fd00::1',
    '::ffff:127.0.0.1',
    'nonsense',
  ]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  assert.equal(isPrivateAddress('8.8.8.8'), false);
  await assert.rejects(fetchPublicHtml(new URL('http://127.0.0.1:1/')), /private/);
  await assert.rejects(fetchPublicHtml(new URL('http://2130706433/')), /private/);
});

test('extractSignals skips junk emails and Instagram post links', () => {
  const html = `<img src="logo@2x.png"><a href="https://instagram.com/p/abc">post</a>
    <a href="https://www.instagram.com/my.shop/">us</a> you@example.com <a href="mailto:Info%40shop.it">mail</a>`;
  assert.deepEqual(extractSignals(html), {
    email: 'info@shop.it',
    instagram: 'https://www.instagram.com/my.shop',
  });
});

test('similarNames ignores accents and order but keeps different businesses apart', () => {
  assert.ok(similarNames('Studio Dentare Tiranë', 'Tirane Studio Dentare'));
  assert.ok(!similarNames('Pizzeria Roma', 'Bar Centrale'));
});

test('score separates proven, reachable businesses from thin listings', () => {
  const base = {
    website: '',
    social_url: '',
    phone: '+39',
    whatsapp: '',
    email: '',
    instagram: '',
    priority: 'normal' as const,
  };
  const strong = scoreLead({ ...base, phone_type: 'mobile', rating: 4.9, review_count: 446 }).score;
  const weak = scoreLead({ ...base, phone_type: 'landline', rating: null, review_count: 0 }).score;
  assert.ok(strong >= 80, String(strong));
  assert.ok(weak <= 35, String(weak));
});

const place = {
  name: 'Genoa',
  region: 'Liguria',
  country: 'Italy',
  latitude: 44.4,
  longitude: 8.94,
  population: 580_000,
};

test('plan starts at the city centre, never at 0,0, and fans outwards', () => {
  const plan = buildPlan({
    category: 'dentist',
    city: 'Genoa',
    country: 'Italy',
    place,
    target: 50,
    languages: ['en'],
  });
  assert.deepEqual(plan[0]!.keywords, ['dentist in Genoa, Italy']);
  assert.equal(plan[0]!.latitude, 44.4);
  assert.ok(plan.length > 10);
  for (const pass of plan) {
    assert.ok(Math.abs(pass.latitude! - 44.4) < 0.2 && Math.abs(pass.longitude! - 8.94) < 0.25);
  }
});

test('plan without coordinates leaves them blank and varies wording', () => {
  const plan = buildPlan({
    category: '',
    city: 'Nowhere',
    country: 'X',
    place: null,
    target: 50,
    languages: ['en', 'it'],
  });
  assert.ok(plan.every((pass) => pass.latitude === null));
  assert.ok(plan[0]!.keywords.length > 1);
  assert.ok(plan.some((pass) => pass.language === 'it'));
});

test('toListing keeps the searched city spelling and spots closed businesses', () => {
  const batch = { id: 'b', city: 'Tirana', country: 'Albania' };
  const listing = toListing(
    {
      title: 'X',
      cid: '1',
      complete_address: '{"city":"Tiranë","country":"AL"}',
      owner: '{"name":"X (Owner)"}',
      status: 'Permanently closed',
      open_hours: '{}',
      review_count: '0',
      review_rating: '0.0',
      link: 'javascript:1',
    },
    batch,
  );
  assert.equal(listing.city, 'Tirana');
  assert.equal(listing.closed, true);
  assert.equal(listing.rating, null);
  assert.equal(listing.owner_name, '');
  assert.equal(listing.open_hours, null);
  assert.equal(listing.maps_url, '');
  assert.equal(
    toListing({ title: 'Y', complete_address: '{"city":"Durrës","country":"AL"}' }, batch).city,
    'Durrës',
  );
});
