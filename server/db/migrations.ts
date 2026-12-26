import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Lead } from '../../shared/types.ts';
import { scoreLead } from '../leads/scoring.ts';
import { classifyPhone } from '../lib/phone.ts';
import type { Database } from './database.ts';
import { STARTER_TEMPLATES } from './starter-templates.ts';

/** The schema as shipped in 1.x, reproduced so fresh installs and upgrades share one path. */
const BASELINE = `
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY, source_id TEXT, fingerprint TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  category TEXT DEFAULT '', categories TEXT DEFAULT '', address TEXT DEFAULT '', city TEXT DEFAULT '',
  country TEXT DEFAULT '', phone TEXT DEFAULT '', website TEXT DEFAULT '', email TEXT DEFAULT '',
  instagram TEXT DEFAULT '', maps_url TEXT DEFAULT '', latitude REAL, longitude REAL, rating REAL,
  review_count INTEGER DEFAULT 0, status TEXT NOT NULL DEFAULT 'new', follow_up_at TEXT, batch_id TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_source_id ON leads(source_id) WHERE source_id IS NOT NULL AND source_id != '';
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_follow_up ON leads(follow_up_at);
CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at DESC);
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  body TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL, detail TEXT DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY, scraper_job_id TEXT, name TEXT NOT NULL, query TEXT NOT NULL,
  country TEXT DEFAULT '', city TEXT DEFAULT '', category TEXT DEFAULT '',
  target_count INTEGER NOT NULL DEFAULT 50, no_website INTEGER NOT NULL DEFAULT 1,
  must_have_phone INTEGER NOT NULL DEFAULT 1, language TEXT DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'queued', found_count INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0, duplicate_count INTEGER NOT NULL DEFAULT 0,
  filtered_count INTEGER NOT NULL DEFAULT 0, error TEXT DEFAULT '', created_at TEXT NOT NULL, completed_at TEXT
);
CREATE TABLE IF NOT EXISTS batch_seen (
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE, identity TEXT NOT NULL,
  outcome TEXT NOT NULL, lead_id TEXT, first_seen_at TEXT NOT NULL, PRIMARY KEY (batch_id, identity)
);
CREATE TABLE IF NOT EXISTS lead_tags (
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE, tag TEXT NOT NULL,
  created_at TEXT NOT NULL, PRIMARY KEY (lead_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_lead_tags_tag ON lead_tags(tag);
CREATE TABLE IF NOT EXISTS saved_views (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, filters_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS duplicate_candidates (
  id TEXT PRIMARY KEY, batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
  existing_lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  source_id TEXT, fingerprint TEXT NOT NULL, name TEXT NOT NULL, category TEXT DEFAULT '',
  address TEXT DEFAULT '', city TEXT DEFAULT '', country TEXT DEFAULT '', phone TEXT DEFAULT '',
  website TEXT DEFAULT '', email TEXT DEFAULT '', instagram TEXT DEFAULT '', maps_url TEXT DEFAULT '',
  rating REAL, review_count INTEGER DEFAULT 0, reason TEXT DEFAULT 'duplicate',
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, resolved_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_duplicate_candidate_unique ON duplicate_candidates(batch_id, existing_lead_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_duplicate_candidate_status ON duplicate_candidates(status, created_at DESC);
`;

const TEXT = "TEXT NOT NULL DEFAULT ''";
const COUNT = 'INTEGER NOT NULL DEFAULT 0';

const V1_COLUMNS: Record<string, Record<string, string>> = {
  batches: {
    extract_email: COUNT,
    find_instagram: COUNT,
    rejected_website_count: COUNT,
    rejected_phone_count: COUNT,
    rejected_name_count: COUNT,
    languages: `TEXT DEFAULT '["en"]'`,
    pass_index: COUNT,
    pass_attempt: COUNT,
    plan_total: COUNT,
    current_query: "TEXT DEFAULT ''",
    current_language: "TEXT DEFAULT ''",
    recovery_count: COUNT,
    last_progress_at: 'TEXT',
    job_started_at: 'TEXT',
  },
  leads: {
    contact_person: "TEXT DEFAULT ''",
    contact_role: "TEXT DEFAULT ''",
    whatsapp: "TEXT DEFAULT ''",
    preferred_contact: "TEXT DEFAULT ''",
    company_size: "TEXT DEFAULT ''",
    priority: "TEXT DEFAULT 'normal'",
    next_action: "TEXT DEFAULT ''",
    last_contacted_at: 'TEXT',
  },
};

const V2_COLUMNS: Record<string, Record<string, string>> = {
  leads: {
    phone_e164: TEXT,
    phone_type: "TEXT NOT NULL DEFAULT 'unknown'",
    social_url: TEXT,
    thumbnail: TEXT,
    open_hours: 'TEXT',
    timezone: TEXT,
    owner_name: TEXT,
    description: TEXT,
    score: COUNT,
    deleted_at: 'TEXT',
  },
  batches: {
    latitude: 'REAL',
    longitude: 'REAL',
    plan_json: 'TEXT',
    pass_label: TEXT,
    rejected_closed_count: COUNT,
    dry_passes: COUNT,
    pass_found_start: COUNT,
  },
  duplicate_candidates: { payload_json: 'TEXT' },
};

function addColumns(db: Database, tables: Record<string, Record<string, string>>) {
  for (const [table, columns] of Object.entries(tables)) {
    const existing = new Set(
      db.all<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`).map((c) => c.name),
    );
    for (const [name, definition] of Object.entries(columns)) {
      if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    }
  }
}

function upgradeToV2(db: Database) {
  addColumns(db, V2_COLUMNS);
  db.exec(`
    CREATE TABLE templates (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL,
      subject ${TEXT}, body TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX idx_leads_score ON leads(score DESC);
    CREATE INDEX idx_leads_phone_e164 ON leads(phone_e164) WHERE phone_e164 != '';
    CREATE INDEX idx_leads_batch ON leads(batch_id);
    CREATE INDEX idx_notes_lead ON notes(lead_id, created_at DESC);
    CREATE INDEX idx_activities_lead ON activities(lead_id, created_at DESC);
    CREATE INDEX idx_activities_type ON activities(type, created_at);
    UPDATE leads SET rating = NULL WHERE rating = 0 AND review_count = 0;
    UPDATE batches SET status='stopped', completed_at=COALESCE(completed_at, created_at),
      error='Interrupted by the 2.0 upgrade. Run it again to continue.'
      WHERE status NOT IN ('complete','error','exhausted','stopped');
  `);

  for (const lead of db.all<Lead>('SELECT * FROM leads')) {
    const phone = classifyPhone(lead.phone, lead.country);
    const next = { ...lead, phone_type: phone.type };
    db.run(
      'UPDATE leads SET phone_e164=?, phone_type=?, score=? WHERE id=?',
      phone.e164,
      phone.type,
      scoreLead(next).score,
      lead.id,
    );
  }

  const now = new Date().toISOString();
  for (const template of STARTER_TEMPLATES) {
    db.insert('templates', { id: randomUUID(), ...template, created_at: now, updated_at: now });
  }
}

const MIGRATIONS: ((db: Database) => void)[] = [
  (db) => {
    db.exec(BASELINE);
    addColumns(db, V1_COLUMNS);
  },
  upgradeToV2,
];

export function migrate(db: Database): void {
  const version = db.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (version >= MIGRATIONS.length) return;

  const hasData = db.count("SELECT COUNT(*) c FROM sqlite_master WHERE name='leads'") > 0;
  if (hasData && db.file !== ':memory:') {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    db.snapshot(path.join(path.dirname(db.file), 'backups', `before-upgrade-v${version}-${stamp}.db`));
  }

  // Constraints are checked after the fact because legacy rows may predate them.
  db.exec('PRAGMA foreign_keys = OFF');
  db.transaction(() => {
    for (const step of MIGRATIONS.slice(version)) step(db);
    db.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
  });
}
