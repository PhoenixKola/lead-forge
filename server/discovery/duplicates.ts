import type { DuplicateCandidate } from '../../shared/types.ts';
import type { Database } from '../db/database.ts';
import type { LeadRepository, NewLead } from '../leads/repository.ts';
import { notFound } from '../lib/errors.ts';

interface CandidateRow {
  id: string;
  existing_lead_id: string;
  payload_json: string | null;
  name: string;
  category: string;
  address: string;
  phone: string;
  website: string;
  reason: string;
  created_at: string;
}

export class DuplicateQueue {
  readonly #db: Database;
  readonly #leads: LeadRepository;

  constructor(db: Database, leads: LeadRepository) {
    this.#db = db;
    this.#leads = leads;
  }

  pending(): DuplicateCandidate[] {
    return this.#rows().map(({ existing_lead_id, payload_json: _p, ...row }) => {
      const { id, name, category, address, phone, website } = this.#leads.require(existing_lead_id);
      return { ...row, existing: { id, name, category, address, phone, website } };
    });
  }

  count(): number {
    return this.#db.count(
      "SELECT COUNT(*) c FROM duplicate_candidates d JOIN leads l ON l.id=d.existing_lead_id AND l.deleted_at IS NULL WHERE d.status='pending'",
    );
  }

  resolve(id: string, action: 'merge' | 'dismiss' | 'keep_both'): void {
    this.#db.transaction(() => {
      const row = this.#db.get<CandidateRow>(
        "SELECT * FROM duplicate_candidates WHERE id=? AND status='pending'",
        id,
      );
      if (!row) throw notFound('Duplicate');
      const { name, category, address, phone, website } = row;
      const listing: NewLead = row.payload_json
        ? JSON.parse(row.payload_json)
        : { name, category, address, phone, website };

      if (action === 'merge') {
        this.#leads.absorb(row.existing_lead_id, listing);
        this.#leads.log(row.existing_lead_id, 'merged', name);
      }
      if (action === 'keep_both') {
        const taken =
          listing.source_id && this.#db.get('SELECT 1 FROM leads WHERE source_id=?', listing.source_id);
        if (!taken) this.#leads.log(this.#leads.insert(listing), 'imported', 'Kept as a separate business');
      }
      const status = { merge: 'merged', dismiss: 'dismissed', keep_both: 'kept' }[action];
      this.#db.update('duplicate_candidates', id, { status, resolved_at: new Date().toISOString() });
    });
  }

  #rows(): CandidateRow[] {
    return this.#db.all<CandidateRow>(
      `SELECT d.id,d.existing_lead_id,d.payload_json,d.name,d.category,d.address,d.phone,d.website,d.reason,d.created_at
       FROM duplicate_candidates d JOIN leads l ON l.id=d.existing_lead_id AND l.deleted_at IS NULL
       WHERE d.status='pending' ORDER BY d.created_at DESC LIMIT 100`,
    );
  }
}
