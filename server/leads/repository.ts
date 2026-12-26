import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import {
  CHANNEL_LABELS,
  type Channel,
  LEAD_STATUSES,
  type LeadSort,
  type LeadStatus,
  OUTCOMES,
  type OutcomeRule,
  STATUS_LABELS,
} from '../../shared/domain.ts';
import type {
  BulkInput,
  ContactInput,
  ContactUndo,
  LeadCreate,
  LeadFilter,
  LeadPatch,
  Selection,
} from '../../shared/schemas.ts';
import type {
  Activity,
  BoardData,
  Facet,
  Facets,
  Lead,
  LeadDetail,
  LeadPage,
  LeadPoint,
  Note,
} from '../../shared/types.ts';
import type { Database } from '../db/database.ts';
import { notFound } from '../lib/errors.ts';
import { classifyPhone } from '../lib/phone.ts';
import { classifyWebsite } from '../lib/url.ts';
import { buildWhere, ORDER } from './filters.ts';
import { fingerprintOf } from './identity.ts';
import { scoreLead } from './scoring.ts';

interface LeadRow extends Omit<Lead, 'open_hours' | 'tags'> {
  open_hours: string | null;
  fingerprint: string;
  deleted_at: string | null;
}

export type NewLead = Pick<Lead, 'name'> &
  Partial<Omit<Lead, 'id' | 'tags' | 'score' | 'phone_e164' | 'phone_type' | 'created_at' | 'updated_at'>>;

const TRASH_DAYS = 30;
const EXPORT_COLUMNS = [
  'name',
  'category',
  'address',
  'city',
  'country',
  'contact_person',
  'contact_role',
  'phone',
  'phone_type',
  'whatsapp',
  'email',
  'instagram',
  'website',
  'social_url',
  'maps_url',
  'rating',
  'review_count',
  'score',
  'priority',
  'status',
  'preferred_contact',
  'company_size',
  'next_action',
  'follow_up_at',
  'last_contacted_at',
  'tags',
  'created_at',
] as const;

const iso = () => new Date().toISOString();

export function followUpIn(days: number, from = new Date()): string {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  date.setHours(9, 0, 0, 0);
  return date.toISOString();
}

export class LeadRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  list(filter: LeadFilter, sort: LeadSort, limit: number, offset: number): LeadPage {
    const { where, params } = buildWhere(filter);
    return {
      items: this.#hydrate(
        this.#db.all<LeadRow>(
          `SELECT * FROM leads WHERE ${where} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`,
          ...params,
          limit,
          offset,
        ),
      ),
      total: this.#db.count(`SELECT COUNT(*) c FROM leads WHERE ${where}`, ...params),
    };
  }

  board(filter: LeadFilter, sort: LeadSort, perColumn = 40): BoardData {
    return Object.fromEntries(
      LEAD_STATUSES.map((status) => [status, this.list({ ...filter, status }, sort, perColumn, 0)]),
    ) as BoardData;
  }

  points(filter: LeadFilter): LeadPoint[] {
    const { where, params } = buildWhere(filter);
    return this.#db.all<LeadPoint>(
      `SELECT id,name,category,latitude,longitude,score,status FROM leads
       WHERE ${where} AND latitude IS NOT NULL AND longitude IS NOT NULL`,
      ...params,
    );
  }

  facets(): Facets {
    const facet = (column: string) =>
      this.#db.all<Facet>(
        `SELECT ${column} value, COUNT(*) count FROM leads WHERE deleted_at IS NULL AND ${column}!=''
         GROUP BY ${column} ORDER BY count DESC, value COLLATE NOCASE`,
      );
    return {
      countries: facet('country'),
      cities: facet('city'),
      categories: facet('category'),
      tags: this.#db.all<Facet>(
        `SELECT t.tag value, COUNT(*) count FROM lead_tags t JOIN leads l ON l.id=t.lead_id AND l.deleted_at IS NULL
         GROUP BY t.tag ORDER BY count DESC, value COLLATE NOCASE`,
      ),
    };
  }

  find(id: string): Lead | undefined {
    const row = this.#db.get<LeadRow>('SELECT * FROM leads WHERE id=? AND deleted_at IS NULL', id);
    return row && this.#hydrate([row])[0];
  }

  require(id: string): Lead {
    const lead = this.find(id);
    if (!lead) throw notFound('Lead');
    return lead;
  }

  detail(id: string): LeadDetail {
    const lead = this.require(id);
    return {
      lead,
      reasons: scoreLead(lead).reasons,
      notes: this.#db.all<Note>(
        'SELECT id,body,created_at FROM notes WHERE lead_id=? ORDER BY created_at DESC',
        id,
      ),
      activities: this.#db.all<Activity>(
        'SELECT id,type,detail,created_at FROM activities WHERE lead_id=? ORDER BY created_at DESC, rowid DESC LIMIT 100',
        id,
      ),
      batch: lead.batch_id
        ? (this.#db.get<NonNullable<LeadDetail['batch']>>(
            'SELECT id,name,query,created_at FROM batches WHERE id=?',
            lead.batch_id,
          ) ?? null)
        : null,
    };
  }

  create(input: LeadCreate): Lead {
    return this.#db.transaction(() => {
      const site = classifyWebsite(input.website ?? '');
      const id = this.insert({
        ...input,
        website: site.website,
        social_url: site.social,
        instagram: input.instagram || site.instagram,
      });
      this.log(id, 'created', 'Added by hand');
      return this.require(id);
    });
  }

  /** Raw insert used by both manual creation and the discovery importer. */
  insert(input: NewLead): string {
    const id = randomUUID();
    const now = iso();
    const country = input.country ?? '';
    const phone = classifyPhone(input.phone ?? '', country);
    let fingerprint = fingerprintOf(input);
    if (this.#db.get('SELECT 1 FROM leads WHERE fingerprint=?', fingerprint)) fingerprint += `:${id}`;

    const lead = {
      source_id: input.source_id || null,
      name: input.name,
      category: input.category ?? '',
      address: input.address ?? '',
      city: input.city ?? '',
      country,
      phone: input.phone ?? '',
      phone_e164: phone.e164,
      phone_type: phone.type,
      whatsapp: input.whatsapp ?? '',
      email: input.email ?? '',
      instagram: input.instagram ?? '',
      website: input.website ?? '',
      social_url: input.social_url ?? '',
      maps_url: input.maps_url ?? '',
      thumbnail: input.thumbnail ?? '',
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      rating: input.rating ?? null,
      review_count: input.review_count ?? 0,
      timezone: input.timezone ?? '',
      owner_name: input.owner_name ?? '',
      description: input.description ?? '',
      contact_person: input.contact_person ?? '',
      contact_role: input.contact_role ?? '',
      next_action: input.next_action ?? '',
      priority: input.priority ?? 'normal',
      status: input.status ?? 'new',
      batch_id: input.batch_id ?? null,
    } as const;

    this.#db.insert('leads', {
      id,
      fingerprint,
      ...lead,
      open_hours: input.open_hours ? JSON.stringify(input.open_hours) : null,
      score: scoreLead(lead).score,
      created_at: now,
      updated_at: now,
    });
    return id;
  }

  update(id: string, patch: LeadPatch): Lead {
    return this.#db.transaction(() => {
      const before = this.require(id);
      const { tags, ...fields } = patch;
      const next: Lead = { ...before, ...fields };

      if (fields.website !== undefined) {
        const site = classifyWebsite(fields.website);
        next.website = site.website;
        if (site.social) next.social_url = site.social;
        if (site.instagram && !next.instagram) next.instagram = site.instagram;
      }
      if (fields.phone !== undefined || fields.country !== undefined) {
        const phone = classifyPhone(next.phone, next.country);
        next.phone_e164 = phone.e164;
        next.phone_type = phone.type;
      }
      if (
        fields.status === 'contacted' &&
        before.status !== 'contacted' &&
        fields.last_contacted_at === undefined
      ) {
        next.last_contacted_at = iso();
      }
      this.#write(before, next);

      if (tags) this.#setTags(before, tags);
      if (next.status !== before.status) {
        this.log(id, 'status', `${STATUS_LABELS[before.status]} → ${STATUS_LABELS[next.status]}`);
      }
      if (next.priority !== before.priority)
        this.log(id, 'priority', `${before.priority} → ${next.priority}`);
      if (next.follow_up_at !== before.follow_up_at) this.log(id, 'follow_up', next.follow_up_at ?? '');
      return this.require(id);
    });
  }

  /** Applies an outreach outcome: status, last contact, next touch and an optional note, atomically. */
  contact(id: string, input: ContactInput): Lead {
    return this.#db.transaction(() => {
      const before = this.require(id);
      const rule: OutcomeRule = OUTCOMES[input.outcome];
      const channel: Channel | '' = input.channel ?? before.preferred_contact;
      // A missed call must not demote someone who already said they were interested.
      const status: LeadStatus =
        rule.status === 'contacted' && !['new', 'follow_up'].includes(before.status)
          ? before.status
          : rule.status;
      const followUp =
        input.follow_up_at !== undefined
          ? input.follow_up_at
          : rule.followUpDays === null
            ? null
            : followUpIn(rule.followUpDays);

      this.#write(before, { ...before, status, follow_up_at: followUp, last_contacted_at: iso() });
      this.log(id, 'contact', `${rule.label}${channel ? ` · ${CHANNEL_LABELS[channel]}` : ''}`);
      if (status !== before.status)
        this.log(id, 'status', `${STATUS_LABELS[before.status]} → ${STATUS_LABELS[status]}`);
      if (input.note) this.addNote(id, input.note);
      return this.require(id);
    });
  }

  /** Takes back the latest outcome, including its history entries. A note written with it is kept. */
  undoContact(id: string, previous: ContactUndo): Lead {
    return this.#db.transaction(() => {
      const before = this.require(id);
      const logged = this.#db.get<{ created_at: string }>(
        "SELECT created_at FROM activities WHERE lead_id=? AND type='contact' ORDER BY created_at DESC LIMIT 1",
        id,
      );
      if (logged)
        this.#db.run(
          "DELETE FROM activities WHERE lead_id=? AND type IN ('contact','status') AND created_at>=?",
          id,
          logged.created_at,
        );
      this.#write(before, { ...before, ...previous });
      return this.require(id);
    });
  }

  addNote(id: string, body: string): Note {
    this.require(id);
    const note = { id: randomUUID(), body, created_at: iso() };
    this.#db.transaction(() => {
      this.#db.insert('notes', { ...note, lead_id: id });
      this.#db.run('UPDATE leads SET updated_at=? WHERE id=?', note.created_at, id);
    });
    return note;
  }

  deleteNote(id: string, noteId: string): void {
    if (!this.#db.run('DELETE FROM notes WHERE id=? AND lead_id=?', noteId, id)) throw notFound('Note');
  }

  resolve(selection: Selection): string[] {
    if ('ids' in selection) return [...new Set(selection.ids)];
    const { where, params } = buildWhere(selection.filter);
    return this.#db
      .all<{ id: string }>(`SELECT id FROM leads WHERE ${where}`, ...params)
      .map((row) => row.id);
  }

  bulk({ selection, action }: BulkInput): string[] {
    return this.#db.transaction(() => {
      const ids = this.resolve(selection);
      const now = iso();
      for (const id of ids) {
        switch (action.type) {
          case 'delete':
            this.#db.run('UPDATE leads SET deleted_at=? WHERE id=? AND deleted_at IS NULL', now, id);
            break;
          case 'restore':
            this.#db.run('UPDATE leads SET deleted_at=NULL WHERE id=?', id);
            break;
          case 'status':
            this.update(id, { status: action.status });
            break;
          case 'priority':
            this.update(id, { priority: action.priority });
            break;
          case 'follow_up':
            this.update(id, { follow_up_at: action.follow_up_at });
            break;
          case 'add_tag':
            this.#db.run(
              'INSERT OR IGNORE INTO lead_tags (lead_id,tag,created_at) VALUES (?,?,?)',
              id,
              action.tag,
              now,
            );
            break;
          case 'remove_tag':
            this.#db.run('DELETE FROM lead_tags WHERE lead_id=? AND tag=?', id, action.tag);
            break;
        }
      }
      return ids;
    });
  }

  exportRows(selection: Selection): { rows: Record<string, unknown>[]; columns: readonly string[] } {
    const wanted = new Set(this.resolve(selection));
    const rows = this.#hydrate(
      this.#db
        .all<LeadRow>('SELECT * FROM leads WHERE deleted_at IS NULL ORDER BY score DESC, id')
        .filter((row) => wanted.has(row.id)),
    ).map((lead) => ({ ...lead, tags: lead.tags.join(' | ') }));
    return { rows, columns: EXPORT_COLUMNS };
  }

  /** Fills gaps on an existing lead from a fresher listing; never overwrites what the user typed. */
  absorb(id: string, fresh: NewLead): void {
    const before = this.find(id);
    if (!before) return;
    const next = { ...before };
    for (const key of [
      'category',
      'address',
      'city',
      'country',
      'phone',
      'website',
      'social_url',
      'email',
      'instagram',
      'maps_url',
      'thumbnail',
      'timezone',
      'owner_name',
      'description',
    ] as const) {
      if (!next[key] && fresh[key]) next[key] = fresh[key];
    }
    next.latitude ??= fresh.latitude ?? null;
    next.longitude ??= fresh.longitude ?? null;
    next.open_hours = fresh.open_hours ?? next.open_hours;
    next.rating = fresh.rating ?? next.rating;
    next.review_count = Math.max(next.review_count, fresh.review_count ?? 0);
    const phone = classifyPhone(next.phone, next.country);
    this.#write(before, { ...next, phone_e164: phone.e164, phone_type: phone.type });
  }

  trashCount(): number {
    return this.#db.count('SELECT COUNT(*) c FROM leads WHERE deleted_at IS NOT NULL');
  }

  emptyTrash(): number {
    return this.#db.run('DELETE FROM leads WHERE deleted_at IS NOT NULL');
  }

  purgeExpired(): number {
    const cutoff = new Date(Date.now() - TRASH_DAYS * 86_400_000).toISOString();
    return this.#db.run('DELETE FROM leads WHERE deleted_at IS NOT NULL AND deleted_at < ?', cutoff);
  }

  log(leadId: string, type: string, detail = ''): void {
    this.#db.insert('activities', { id: randomUUID(), lead_id: leadId, type, detail, created_at: iso() });
  }

  #write(before: Lead, next: Lead): void {
    const changes: Record<string, SQLInputValue> = {};
    const scored = { ...next, score: scoreLead(next).score };
    for (const key of Object.keys(scored) as (keyof Lead)[]) {
      if (key === 'tags' || key === 'id') continue;
      const value =
        key === 'open_hours' ? (scored.open_hours ? JSON.stringify(scored.open_hours) : null) : scored[key];
      const previous =
        key === 'open_hours' ? (before.open_hours ? JSON.stringify(before.open_hours) : null) : before[key];
      if (value !== previous) changes[key] = value as SQLInputValue;
    }
    if (Object.keys(changes).length) this.#db.update('leads', before.id, { ...changes, updated_at: iso() });
  }

  #setTags(lead: Lead, tags: string[]): void {
    const wanted = new Set(tags);
    for (const tag of lead.tags) {
      if (!wanted.has(tag)) this.#db.run('DELETE FROM lead_tags WHERE lead_id=? AND tag=?', lead.id, tag);
    }
    for (const tag of wanted) {
      this.#db.run(
        'INSERT OR IGNORE INTO lead_tags (lead_id,tag,created_at) VALUES (?,?,?)',
        lead.id,
        tag,
        iso(),
      );
    }
  }

  #hydrate(rows: LeadRow[]): Lead[] {
    if (!rows.length) return [];
    const tags = new Map<string, string[]>();
    const ids = JSON.stringify(rows.map((row) => row.id));
    for (const { lead_id, tag } of this.#db.all<{ lead_id: string; tag: string }>(
      'SELECT lead_id, tag FROM lead_tags WHERE lead_id IN (SELECT value FROM json_each(?)) ORDER BY tag COLLATE NOCASE',
      ids,
    )) {
      const list = tags.get(lead_id);
      if (list) list.push(tag);
      else tags.set(lead_id, [tag]);
    }
    return rows.map(({ fingerprint: _f, deleted_at: _d, open_hours, ...row }) => ({
      ...row,
      open_hours: open_hours ? JSON.parse(open_hours) : null,
      tags: tags.get(row.id) ?? [],
    }));
  }
}
