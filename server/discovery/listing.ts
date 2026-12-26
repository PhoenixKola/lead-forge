import type { OpenHours } from '../../shared/types.ts';
import type { NewLead } from '../leads/repository.ts';
import type { CsvRow } from '../lib/csv.ts';
import { countryName } from '../lib/phone.ts';
import { classifyWebsite, parseHttpUrl } from '../lib/url.ts';

function json<T>(value: string | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

const numeric = (value: string | undefined) => {
  const parsed = Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) ? parsed : null;
};

const stem = (value: string) => value.normalize('NFKD').replace(/\P{L}/gu, '').toLowerCase().slice(0, 4);

export interface Listing extends NewLead {
  hasWebsite: boolean;
  closed: boolean;
}

export function toListing(row: CsvRow, batch: { id: string; city: string; country: string }): Listing {
  const address = json<{ city?: string; country?: string }>(row.complete_address);
  const listedCity = address?.city?.trim() ?? '';
  const site = classifyWebsite(row.website ?? '');
  const name = (row.title ?? '').trim();
  const owner = (json<{ name?: string }>(row.owner)?.name ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const hours = json<OpenHours>(row.open_hours);
  const reviews = Math.trunc(numeric(row.review_count) ?? 0);
  const latitude = numeric(row.latitude);
  const longitude = numeric(row.longitude);
  const located = Boolean(latitude || longitude);

  return {
    source_id: row.cid || row.place_id || row.data_id || null,
    name,
    category: (row.category ?? '').trim(),
    address: (row.address ?? '').trim(),
    // Keep the searched spelling ("Tirana") when the listing only differs by language ("Tiranë").
    city: !listedCity || stem(listedCity) === stem(batch.city) ? batch.city : listedCity,
    country: address?.country ? countryName(address.country) : batch.country,
    phone: (row.phone ?? '').trim(),
    website: site.website,
    social_url: site.social,
    instagram: site.instagram,
    email: (row.emails ?? '').split(',')[0]?.trim() ?? '',
    maps_url: parseHttpUrl(row.link ?? '')?.href ?? '',
    thumbnail: parseHttpUrl(row.thumbnail ?? '')?.href ?? '',
    latitude: located ? latitude : null,
    longitude: located ? longitude : null,
    rating: reviews ? numeric(row.review_rating) : null,
    review_count: reviews,
    open_hours: hours && Object.keys(hours).length ? hours : null,
    timezone: row.timezone ?? '',
    owner_name: owner.toLowerCase() === name.toLowerCase() ? '' : owner,
    description: (row.descriptions ?? '').trim(),
    batch_id: batch.id,
    hasWebsite: Boolean(site.website),
    closed: /permanent/i.test(row.status ?? ''),
  };
}
