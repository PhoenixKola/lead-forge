import type { Lead } from '../../shared/types.ts';
import { HttpError, messageOf } from '../lib/errors.ts';
import { fetchPublicHtml, parseHttpUrl } from '../lib/url.ts';
import type { LeadRepository } from './repository.ts';

export interface ContactSignals {
  email: string;
  instagram: string;
}

const JUNK_EMAIL =
  /\.(png|jpe?g|gif|webp|svg|css|js)$|@(example|domain|email|sentry|wixpress|sentry-next|yourdomain)\.|^(user|name|you|email)@/i;
const INSTAGRAM_PAGES = new Set([
  'p',
  'reel',
  'reels',
  'explore',
  'accounts',
  'stories',
  'tv',
  'about',
  'developer',
]);

export function extractSignals(html: string): ContactSignals {
  const text = html.replaceAll('&#64;', '@').replaceAll('&#x40;', '@');
  const candidates = [
    ...[...text.matchAll(/mailto:([^"'?#<>\s]+)/gi)].map((match) => safeDecode(match[1]!)),
    ...(text.match(/[A-Z0-9][A-Z0-9._%+-]{0,63}@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi) ?? []),
  ];
  const email =
    candidates.find((value) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(value) && !JUNK_EMAIL.test(value)) ?? '';

  let instagram = '';
  for (const [, handle] of text.matchAll(/instagram\.com\/([A-Za-z0-9._]+)/gi)) {
    if (handle && !INSTAGRAM_PAGES.has(handle.toLowerCase())) {
      instagram = `https://www.instagram.com/${handle}`;
      break;
    }
  }
  return { email: email.toLowerCase().slice(0, 200), instagram };
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Reads the homepage, then a contact page if the homepage did not reveal an email. */
export async function scanWebsite(website: string): Promise<ContactSignals> {
  const url = parseHttpUrl(website);
  if (!url) return { email: '', instagram: '' };
  const html = await fetchPublicHtml(url);
  const signals = extractSignals(html);
  if (signals.email) return signals;

  const link = html.match(/href=["']([^"']*(?:contact|contatt|kontakt|contacto)[^"']*)["']/i)?.[1];
  const contactUrl = link && URL.canParse(link, url) ? new URL(link, url) : null;
  if (contactUrl?.hostname !== url.hostname) return signals;
  const more = extractSignals(await fetchPublicHtml(contactUrl).catch(() => ''));
  return { email: more.email, instagram: signals.instagram || more.instagram };
}

export async function enrichLead(
  leads: LeadRepository,
  id: string,
): Promise<{ lead: Lead; found: string[] }> {
  const lead = leads.require(id);
  if (!lead.website) throw new HttpError(400, 'This lead has no website to scan.');
  let signals: ContactSignals;
  try {
    signals = await scanWebsite(lead.website);
  } catch (error) {
    throw new HttpError(502, `The website could not be read (${messageOf(error)}).`);
  }

  const current = leads.require(id);
  const patch = {
    ...(signals.email && !current.email ? { email: signals.email } : {}),
    ...(signals.instagram && !current.instagram ? { instagram: signals.instagram } : {}),
  };
  const found = Object.keys(patch);
  if (found.length) leads.log(id, 'enriched', `Found ${found.join(' and ')} on the website`);
  return { lead: found.length ? leads.update(id, patch) : current, found };
}
