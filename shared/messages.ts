import type { Lead } from './types.ts';

export const MESSAGE_FIELDS = ['name', 'contact', 'category', 'city', 'rating', 'reviews'] as const;
type Field = (typeof MESSAGE_FIELDS)[number];

type MessageLead = Pick<Lead, 'name' | 'contact_person' | 'category' | 'city' | 'rating' | 'review_count'>;

/** Fills {placeholders}. `missing` lists the ones this lead has no value for, so the sender can fix the wording. */
export function fillMessage(template: string, lead: MessageLead): { text: string; missing: Field[] } {
  const values: Record<Field, string> = {
    name: lead.name,
    contact: lead.contact_person.trim().split(/\s+/)[0] ?? '',
    category: lead.category.toLowerCase(),
    city: lead.city,
    rating: lead.rating ? lead.rating.toFixed(1) : '',
    reviews: lead.review_count ? String(lead.review_count) : '',
  };
  const missing = new Set<Field>();
  const text = template.replace(/([ \t]*)\{(\w+)\}/g, (whole, space: string, key: string) => {
    if (!Object.hasOwn(values, key)) return whole;
    const field = key as Field;
    if (values[field]) return space + values[field];
    // Greetings read naturally without a name ("Hi {contact}," becomes "Hi,"), so that one is never reported.
    if (field !== 'contact') missing.add(field);
    return '';
  });
  return { text, missing: [...missing] };
}
