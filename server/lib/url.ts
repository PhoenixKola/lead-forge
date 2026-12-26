import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const SOCIAL_HOSTS =
  /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|tiktok\.com|linktr\.ee|wa\.me|whatsapp\.com|twitter\.com|x\.com|linkedin\.com|youtube\.com|t\.me)$/;

export function parseHttpUrl(value: string): URL | null {
  const text = value.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Splits a listing's "website" into a real site or a social profile; a Facebook page is not a website. */
export function classifyWebsite(value: string): { website: string; social: string; instagram: string } {
  const url = parseHttpUrl(value);
  if (!url) return { website: '', social: '', instagram: '' };
  const host = url.hostname.toLowerCase();
  if (!SOCIAL_HOSTS.test(host)) return { website: url.href, social: '', instagram: '' };
  return { website: '', social: url.href, instagram: /(^|\.)instagram\.com$/.test(host) ? url.href : '' };
}

const privateRanges = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  privateRanges.addSubnet(address, prefix, 'ipv4');
}
for (const [address, prefix] of [
  ['::', 127],
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  privateRanges.addSubnet(address, prefix, 'ipv6');
}

export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (!family) return true;
  return privateRanges.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

async function assertPublic(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('Refusing to fetch a private network address');
  }
}

/** Fetches a page found on the open web, re-checking every redirect hop so it cannot reach the local network. */
export async function fetchPublicHtml(start: URL, timeoutMs = 7000, maxBytes = 1_500_000): Promise<string> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const response = await fetch(url, {
      signal,
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LeadForge)', Accept: 'text/html' },
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      const next = parseHttpUrl(new URL(location, url).href);
      if (!next) throw new Error('Unsupported redirect');
      url = next;
      continue;
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('html') || !response.body) {
      await response.body?.cancel();
      return '';
    }
    const decoder = new TextDecoder();
    let html = '';
    for await (const chunk of response.body) {
      html += decoder.decode(chunk, { stream: true });
      if (html.length >= maxBytes) break;
    }
    return html;
  }
  throw new Error('Too many redirects');
}
