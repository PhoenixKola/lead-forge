import { CLOSED_STATUSES, type LeadSort } from '../../shared/domain.ts';
import type { LeadFilter } from '../../shared/schemas.ts';
import type { Params } from '../db/database.ts';

const OPEN = `status NOT IN (${CLOSED_STATUSES.map((status) => `'${status}'`).join(',')})`;
const SEARCHED = [
  'name',
  'phone',
  'whatsapp',
  'email',
  'instagram',
  'address',
  'city',
  'category',
  'contact_person',
];

export const DUE = `follow_up_at IS NOT NULL AND follow_up_at <= ? AND ${OPEN}`;
export const UPCOMING = `follow_up_at > ? AND ${OPEN}`;

export const ORDER: Record<LeadSort, string> = {
  score_desc: 'score DESC, review_count DESC, id',
  created_desc: 'created_at DESC, id',
  updated_desc: 'updated_at DESC, id',
  reviews_desc: 'review_count DESC, id',
  rating_desc: 'rating DESC NULLS LAST, review_count DESC, id',
  follow_asc: 'follow_up_at ASC NULLS LAST, id',
  name_asc: 'name COLLATE NOCASE ASC, id',
};

export function buildWhere(
  filter: LeadFilter,
  now = new Date().toISOString(),
): { where: string; params: Params } {
  const clauses = ['deleted_at IS NULL'];
  const params: Params = [];
  const add = (clause: string, ...values: Params) => {
    clauses.push(clause);
    params.push(...values);
  };
  const presence = (column: string, value: 'none' | 'yes' | undefined) => {
    if (value) add(`${column} ${value === 'yes' ? '!=' : '='} ''`);
  };

  for (const term of filter.q?.split(/\s+/).filter(Boolean) ?? []) {
    const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
    const digits = term.replace(/\D/g, '');
    const columns = SEARCHED.map((column) => `${column} LIKE ? ESCAPE '\\'`);
    const values: Params = SEARCHED.map(() => like);
    if (digits.length >= 4) {
      columns.push('phone_e164 LIKE ?');
      values.push(`%${digits.replace(/^0+/, '')}%`);
    }
    add(`(${columns.join(' OR ')})`, ...values);
  }
  if (filter.status) add('status=?', filter.status);
  if (filter.priority) add('priority=?', filter.priority);
  if (filter.country) add('country=?', filter.country);
  if (filter.city) add('city=?', filter.city);
  if (filter.category) add('category=?', filter.category);
  if (filter.batch) add('batch_id=?', filter.batch);
  if (filter.minScore) add('score>=?', filter.minScore);
  if (filter.tag) add('EXISTS (SELECT 1 FROM lead_tags t WHERE t.lead_id=leads.id AND t.tag=?)', filter.tag);
  presence('website', filter.website);
  presence('email', filter.email);
  presence('instagram', filter.instagram);
  if (filter.phone === 'none') add("phone=''");
  else if (filter.phone) add('phone_type=?', filter.phone);
  if (filter.follow === 'due') add(DUE, now);
  if (filter.follow === 'upcoming') add(UPCOMING, now);
  if (filter.follow === 'none') add('follow_up_at IS NULL');

  return { where: clauses.join(' AND '), params };
}
