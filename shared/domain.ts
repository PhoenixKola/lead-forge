export const LEAD_STATUSES = [
  'new',
  'contacted',
  'follow_up',
  'interested',
  'won',
  'lost',
  'not_interested',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const CLOSED_STATUSES: readonly LeadStatus[] = ['won', 'lost', 'not_interested'];

export const STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  follow_up: 'Follow-up',
  interested: 'Interested',
  won: 'Won',
  lost: 'Lost',
  not_interested: 'Not interested',
};

export const PRIORITIES = ['low', 'normal', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const CHANNELS = ['phone', 'whatsapp', 'email', 'instagram'] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABELS: Record<Channel, string> = {
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  email: 'Email',
  instagram: 'Instagram',
};

export const COMPANY_SIZES = ['solo', 'small', 'medium', 'large'] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export const PHONE_TYPES = ['mobile', 'landline', 'unknown'] as const;
export type PhoneType = (typeof PHONE_TYPES)[number];

export interface OutcomeRule {
  label: string;
  hint: string;
  status: LeadStatus;
  /** Days until the automatic next touch; null clears the follow-up. */
  followUpDays: number | null;
}

export const OUTCOMES = {
  no_answer: {
    label: 'No answer',
    hint: 'Try again in 2 days',
    status: 'contacted',
    followUpDays: 2,
  },
  message_sent: {
    label: 'Message sent',
    hint: 'Check back in 3 days',
    status: 'contacted',
    followUpDays: 3,
  },
  callback: {
    label: 'Call back',
    hint: 'Queue for tomorrow',
    status: 'follow_up',
    followUpDays: 1,
  },
  interested: {
    label: 'Interested',
    hint: 'Follow up in 2 days',
    status: 'interested',
    followUpDays: 2,
  },
  won: { label: 'Won', hint: 'Close as a client', status: 'won', followUpDays: null },
  not_interested: {
    label: 'Not interested',
    hint: 'Close the lead',
    status: 'not_interested',
    followUpDays: null,
  },
} as const satisfies Record<string, OutcomeRule>;
export type Outcome = keyof typeof OUTCOMES;
export const OUTCOME_KEYS = Object.keys(OUTCOMES) as [Outcome, ...Outcome[]];

export const SEARCH_LANGUAGES = {
  en: 'English',
  it: 'Italian',
  sq: 'Albanian',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  pt: 'Portuguese',
  nl: 'Dutch',
  el: 'Greek',
} as const;
export type SearchLanguage = keyof typeof SEARCH_LANGUAGES;
export const SEARCH_LANGUAGE_CODES = Object.keys(SEARCH_LANGUAGES) as [SearchLanguage, ...SearchLanguage[]];

export const ACTIVE_BATCH_STATUSES = ['starting', 'working', 'retrying'] as const;
export const BATCH_STATUSES = [
  'queued',
  ...ACTIVE_BATCH_STATUSES,
  'complete',
  'exhausted',
  'stopped',
  'error',
] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const isLiveBatch = (status: BatchStatus) =>
  status === 'queued' || (ACTIVE_BATCH_STATUSES as readonly string[]).includes(status);

export const SORTS = [
  'score_desc',
  'created_desc',
  'updated_desc',
  'reviews_desc',
  'rating_desc',
  'follow_asc',
  'name_asc',
] as const;
export type LeadSort = (typeof SORTS)[number];

/** Hottest first; a score belongs to the first level it reaches. */
export const HEAT_LEVELS = [
  { from: 80, label: 'White hot' },
  { from: 65, label: 'Hot' },
  { from: 45, label: 'Warm' },
  { from: 0, label: 'Cold' },
] as const;
