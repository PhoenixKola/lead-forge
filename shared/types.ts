import type { BatchStatus, Channel, CompanySize, LeadStatus, PhoneType, Priority } from './domain.ts';
import type { LeadFilter, TemplateInput } from './schemas.ts';

export type OpenHours = Partial<Record<string, string[]>>;

export interface ScoreReason {
  points: number;
  label: string;
}

export interface Lead {
  id: string;
  source_id: string | null;
  name: string;
  category: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  phone_e164: string;
  phone_type: PhoneType;
  whatsapp: string;
  email: string;
  instagram: string;
  website: string;
  social_url: string;
  maps_url: string;
  thumbnail: string;
  latitude: number | null;
  longitude: number | null;
  rating: number | null;
  review_count: number;
  open_hours: OpenHours | null;
  timezone: string;
  owner_name: string;
  description: string;
  status: LeadStatus;
  priority: Priority;
  contact_person: string;
  contact_role: string;
  preferred_contact: Channel | '';
  company_size: CompanySize | '';
  next_action: string;
  follow_up_at: string | null;
  last_contacted_at: string | null;
  batch_id: string | null;
  score: number;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface Note {
  id: string;
  body: string;
  created_at: string;
}

export interface Activity {
  id: string;
  type: string;
  detail: string;
  created_at: string;
}

export interface LeadDetail {
  lead: Lead;
  reasons: ScoreReason[];
  notes: Note[];
  activities: Activity[];
  batch: Pick<Batch, 'id' | 'name' | 'query' | 'created_at'> | null;
}

export interface LeadPage {
  items: Lead[];
  total: number;
}

export type BoardData = Record<LeadStatus, LeadPage>;

export type LeadPoint = Pick<
  Lead,
  'id' | 'name' | 'category' | 'latitude' | 'longitude' | 'score' | 'status'
>;

export interface Facet {
  value: string;
  count: number;
}

export interface Facets {
  countries: Facet[];
  cities: Facet[];
  categories: Facet[];
  tags: Facet[];
}

export interface Batch {
  id: string;
  name: string;
  query: string;
  city: string;
  country: string;
  category: string;
  target_count: number;
  no_website: number;
  must_have_phone: number;
  extract_email: number;
  languages: string[];
  latitude: number | null;
  longitude: number | null;
  status: BatchStatus;
  found_count: number;
  imported_count: number;
  duplicate_count: number;
  filtered_count: number;
  rejected_website_count: number;
  rejected_phone_count: number;
  rejected_name_count: number;
  rejected_closed_count: number;
  pass_index: number;
  plan_total: number;
  current_query: string;
  current_language: string;
  pass_label: string;
  recovery_count: number;
  error: string;
  created_at: string;
  job_started_at: string | null;
  completed_at: string | null;
}

/** A map centre in a search plan; `first` and `last` are the pass indexes that cover it. */
export interface PlanTile {
  latitude: number;
  longitude: number;
  first: number;
  last: number;
}

export interface BatchPage {
  items: Batch[];
  total: number;
  importedTotal: number;
}

export interface SavedView {
  id: string;
  name: string;
  filters: LeadFilter & { sort?: string };
}

export interface Template extends TemplateInput {
  id: string;
}

export interface DuplicateCandidate {
  id: string;
  name: string;
  category: string;
  address: string;
  phone: string;
  website: string;
  reason: string;
  created_at: string;
  existing: Pick<Lead, 'id' | 'name' | 'category' | 'address' | 'phone' | 'website'>;
}

export interface Overview {
  total: number;
  statuses: Record<LeadStatus, number>;
  /** Leads still in status "new", counted per entry of HEAT_LEVELS. */
  untouchedHeat: number[];
  due: number;
  upcoming: number;
  contactedToday: number;
  newThisWeek: number;
  duplicatesPending: number;
  trashed: number;
}

export interface Insights {
  funnel: { reached: number; engaged: number; won: number; total: number };
  daily: { day: string; imported: number; contacted: number }[];
  categories: { label: string; total: number; engaged: number; avgScore: number }[];
  cities: { label: string; total: number; engaged: number; avgScore: number }[];
  scoreBands: { from: number; to: number; count: number }[];
}

export interface Health {
  version: string;
  node: string;
  scraper: { online: boolean; url: string; error?: string };
}

export interface Backup {
  filename: string;
  size: number;
  created_at: string;
}

export type ServerEvent =
  | {
      type: 'leads';
      reason: 'imported' | 'changed';
      count: number;
      latest?: Pick<Lead, 'id' | 'name' | 'category' | 'score'>[];
    }
  | { type: 'batch'; batch: Batch }
  | { type: 'batch_removed'; id: string };
