import { z } from 'zod';
import {
  CHANNELS,
  COMPANY_SIZES,
  LEAD_STATUSES,
  OUTCOME_KEYS,
  PRIORITIES,
  SEARCH_LANGUAGE_CODES,
  SORTS,
} from './domain.ts';

const text = (max: number) => z.string().trim().max(max);
const isoDate = z.iso.datetime({ offset: true }).transform((value) => new Date(value).toISOString());
const tag = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .transform((value) => value.replace(/\s+/g, ' '));

export const leadFilterSchema = z.object({
  q: text(200).optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  country: text(120).optional(),
  city: text(120).optional(),
  category: text(160).optional(),
  tag: text(40).optional(),
  batch: text(64).optional(),
  website: z.enum(['none', 'yes']).optional(),
  phone: z.enum(['mobile', 'landline', 'none']).optional(),
  email: z.enum(['none', 'yes']).optional(),
  instagram: z.enum(['none', 'yes']).optional(),
  follow: z.enum(['due', 'upcoming', 'none']).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
});
export type LeadFilter = z.infer<typeof leadFilterSchema>;

export const leadQuerySchema = leadFilterSchema.extend({
  sort: z.enum(SORTS).default('score_desc'),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0),
});

const leadFields = {
  category: text(160),
  address: text(400),
  city: text(120),
  country: text(120),
  phone: text(60),
  whatsapp: text(60),
  email: text(200),
  instagram: text(300),
  website: text(500),
  contact_person: text(120),
  contact_role: text(120),
  next_action: text(400),
};

export const leadCreateSchema = z
  .object({ name: text(200).min(1, 'Company name is required') })
  .extend(z.object(leadFields).partial().shape);
export type LeadCreate = z.infer<typeof leadCreateSchema>;

export const leadPatchSchema = z
  .object({
    ...leadFields,
    name: text(200).min(1, 'Company name is required'),
    status: z.enum(LEAD_STATUSES),
    priority: z.enum(PRIORITIES),
    preferred_contact: z.union([z.enum(CHANNELS), z.literal('')]),
    company_size: z.union([z.enum(COMPANY_SIZES), z.literal('')]),
    follow_up_at: isoDate.nullable(),
    last_contacted_at: isoDate.nullable(),
    tags: z.array(tag).max(30),
  })
  .partial();
export type LeadPatch = z.infer<typeof leadPatchSchema>;

export const contactSchema = z.object({
  outcome: z.enum(OUTCOME_KEYS),
  channel: z.enum(CHANNELS).optional(),
  note: text(5000).optional(),
  follow_up_at: isoDate.nullable().optional(),
});
export type ContactInput = z.infer<typeof contactSchema>;

/** The state a lead had before an outcome was logged. */
export const contactUndoSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  follow_up_at: isoDate.nullable(),
  last_contacted_at: isoDate.nullable(),
});
export type ContactUndo = z.infer<typeof contactUndoSchema>;

/** Bulk operations target explicit ids or everything matching a filter. */
export const selectionSchema = z.union([
  z.object({ ids: z.array(z.string().max(64)).min(1).max(5000) }),
  z.object({ filter: leadFilterSchema }),
]);
export type Selection = z.infer<typeof selectionSchema>;

export const bulkSchema = z.object({
  selection: selectionSchema,
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('delete') }),
    z.object({ type: z.literal('restore') }),
    z.object({ type: z.literal('status'), status: z.enum(LEAD_STATUSES) }),
    z.object({ type: z.literal('priority'), priority: z.enum(PRIORITIES) }),
    z.object({ type: z.literal('follow_up'), follow_up_at: isoDate.nullable() }),
    z.object({ type: z.literal('add_tag'), tag }),
    z.object({ type: z.literal('remove_tag'), tag }),
  ]),
});
export type BulkInput = z.infer<typeof bulkSchema>;

export const exportSchema = z.object({ selection: selectionSchema });
export const noteSchema = z.object({ body: text(5000).min(1, 'Note cannot be empty') });
export const viewSchema = z.object({
  name: text(60).min(1, 'View name is required'),
  filters: leadFilterSchema.extend({ sort: z.enum(SORTS).optional() }),
});

export const templateSchema = z.object({
  name: text(80).min(1, 'Template name is required'),
  channel: z.enum(['whatsapp', 'email']),
  subject: text(200).default(''),
  body: text(4000).min(1, 'Template body is required'),
});
export type TemplateInput = z.infer<typeof templateSchema>;

export const placeSchema = z.object({
  name: text(120).min(1),
  region: text(160).default(''),
  country: text(120),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  population: z.number().min(0).default(0),
});
export type Place = z.infer<typeof placeSchema>;

export const discoverySchema = z
  .object({
    city: text(120).min(1, 'Choose a city'),
    country: text(120).min(1, 'Country is required'),
    place: placeSchema.nullable().default(null),
    category: text(120).default(''),
    target: z.number().int().min(1).max(5000).default(50),
    languages: z.array(z.enum(SEARCH_LANGUAGE_CODES)).min(1).max(4).default(['en']),
    noWebsite: z.boolean().default(true),
    mustHavePhone: z.boolean().default(true),
    enrich: z.boolean().default(false),
  })
  .refine((value) => !(value.noWebsite && value.enrich), {
    message: 'Email and Instagram lookup needs businesses that have a website.',
    path: ['enrich'],
  });
export type DiscoveryInput = z.infer<typeof discoverySchema>;
export type DiscoveryRequest = z.input<typeof discoverySchema>;

export const duplicateResolutionSchema = z.object({ action: z.enum(['merge', 'dismiss', 'keep_both']) });
