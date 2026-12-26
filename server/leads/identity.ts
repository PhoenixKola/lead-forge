import { createHash } from 'node:crypto';

const normalize = (value: string | undefined) => (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

interface Identifiable {
  name: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
}

export const fingerprintOf = (lead: Identifiable) =>
  createHash('sha256')
    .update([lead.name, lead.phone, lead.address, lead.city, lead.country].map(normalize).join('|'))
    .digest('hex');

const tokens = (name: string) =>
  new Set(
    name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 1),
  );

/** Same words in both names (accent- and order-insensitive); branches sharing a phone but not a name stay separate. */
export function similarNames(a: string, b: string): boolean {
  const left = tokens(a);
  const right = tokens(b);
  if (!left.size || !right.size) return normalize(a) === normalize(b);
  const shared = [...left].filter((token) => right.has(token)).length;
  return shared / Math.min(left.size, right.size) >= 0.6;
}
