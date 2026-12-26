import { randomUUID } from 'node:crypto';
import type { Lead } from '../../shared/types.ts';
import type { Database } from '../db/database.ts';
import { fingerprintOf, similarNames } from '../leads/identity.ts';
import type { LeadRepository } from '../leads/repository.ts';
import type { CsvRow } from '../lib/csv.ts';
import { classifyPhone } from '../lib/phone.ts';
import type { BatchRecord } from './batches.ts';
import { type Listing, toListing } from './listing.ts';

type Outcome =
  | 'imported'
  | 'known'
  | 'possible_duplicate'
  | 'rejected_name'
  | 'rejected_closed'
  | 'rejected_website'
  | 'rejected_phone';

export interface ImportResult {
  checked: number;
  imported: Pick<Lead, 'id' | 'name' | 'category' | 'score' | 'website'>[];
}

export class Importer {
  readonly #db: Database;
  readonly #leads: LeadRepository;

  constructor(db: Database, leads: LeadRepository) {
    this.#db = db;
    this.#leads = leads;
  }

  /**
   * Imports rows not yet seen by this batch. Safe to call repeatedly with a growing file: rows, counters and
   * leads commit together, so a crash can neither lose a business nor count it twice.
   */
  import(batch: BatchRecord, rows: CsvRow[]): ImportResult {
    return this.#db.transaction(() => {
      const tally: Record<Outcome, number> = {
        imported: 0,
        known: 0,
        possible_duplicate: 0,
        rejected_name: 0,
        rejected_closed: 0,
        rejected_website: 0,
        rejected_phone: 0,
      };
      const imported: string[] = [];
      const room = batch.target_count - batch.imported_count;

      for (const row of rows) {
        if (tally.imported >= room) break;
        const listing = toListing(row, batch);
        const identity = listing.source_id
          ? `source:${listing.source_id.toLowerCase()}`
          : `fingerprint:${fingerprintOf(listing)}`;
        const isNew = this.#db.run(
          "INSERT OR IGNORE INTO batch_seen (batch_id,identity,outcome,first_seen_at) VALUES (?,?,'pending',?)",
          batch.id,
          identity,
          new Date().toISOString(),
        );
        if (!isNew) continue;

        const { outcome, leadId } = this.#place(batch, listing);
        tally[outcome]++;
        if (outcome === 'imported' && leadId) imported.push(leadId);
        this.#db.run(
          'UPDATE batch_seen SET outcome=?, lead_id=? WHERE batch_id=? AND identity=?',
          outcome,
          leadId,
          batch.id,
          identity,
        );
      }

      const checked = Object.values(tally).reduce((sum, count) => sum + count, 0);
      if (checked) {
        this.#db.run(
          `UPDATE batches SET found_count=found_count+?, imported_count=imported_count+?, duplicate_count=duplicate_count+?,
             rejected_name_count=rejected_name_count+?, rejected_closed_count=rejected_closed_count+?,
             rejected_website_count=rejected_website_count+?, rejected_phone_count=rejected_phone_count+?,
             filtered_count=filtered_count+?, last_progress_at=? WHERE id=?`,
          checked,
          tally.imported,
          tally.known + tally.possible_duplicate,
          tally.rejected_name,
          tally.rejected_closed,
          tally.rejected_website,
          tally.rejected_phone,
          tally.rejected_name + tally.rejected_closed + tally.rejected_website + tally.rejected_phone,
          new Date().toISOString(),
          batch.id,
        );
      }
      return { checked, imported: imported.map((id) => this.#leads.require(id)) };
    });
  }

  #place(batch: BatchRecord, listing: Listing): { outcome: Outcome; leadId: string | null } {
    const { hasWebsite, closed, ...lead } = listing;
    if (!lead.name) return { outcome: 'rejected_name', leadId: null };

    const known = lead.source_id
      ? this.#db.get<{ id: string }>('SELECT id FROM leads WHERE source_id=?', lead.source_id)
      : this.#db.get<{ id: string }>('SELECT id FROM leads WHERE fingerprint=?', fingerprintOf(lead));
    if (known) {
      this.#leads.absorb(known.id, lead);
      return { outcome: 'known', leadId: known.id };
    }

    if (closed) return { outcome: 'rejected_closed', leadId: null };
    if (batch.no_website && hasWebsite) return { outcome: 'rejected_website', leadId: null };
    if (batch.must_have_phone && !lead.phone) return { outcome: 'rejected_phone', leadId: null };

    const twin = this.#findTwin(lead.name, lead.phone ?? '', lead.country ?? '');
    if (twin) {
      this.#queueReview(batch.id, twin, listing);
      return { outcome: 'possible_duplicate', leadId: twin };
    }

    const leadId = this.#leads.insert(lead);
    this.#leads.log(leadId, 'imported', batch.name);
    return { outcome: 'imported', leadId };
  }

  /** Another listing with the same phone and a similar name is probably the same business listed twice. */
  #findTwin(name: string, rawPhone: string, country: string): string | null {
    const phone = classifyPhone(rawPhone, country).e164;
    if (!phone) return null;
    const matches = this.#db.all<{ id: string; name: string }>(
      'SELECT id,name FROM leads WHERE phone_e164=?',
      phone,
    );
    return matches.find((match) => similarNames(match.name, name))?.id ?? null;
  }

  #queueReview(batchId: string, existingId: string, listing: Listing): void {
    const { hasWebsite: _w, closed: _c, ...payload } = listing;
    this.#db.run(
      `INSERT OR IGNORE INTO duplicate_candidates
         (id,batch_id,existing_lead_id,source_id,fingerprint,name,category,address,phone,website,reason,status,created_at,payload_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)`,
      randomUUID(),
      batchId,
      existingId,
      listing.source_id ?? null,
      listing.source_id ?? fingerprintOf(listing),
      listing.name,
      listing.category ?? '',
      listing.address ?? '',
      listing.phone ?? '',
      listing.website || listing.social_url || '',
      'Same phone number and a similar name',
      new Date().toISOString(),
      JSON.stringify(payload),
    );
  }
}
