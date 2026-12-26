import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { type TemplateInput, viewSchema } from '../../shared/schemas.ts';
import type { SavedView, Template } from '../../shared/types.ts';
import type { Database } from '../db/database.ts';
import { notFound } from '../lib/errors.ts';

/** Small user-owned collections: saved lead views and message templates. */
export class Library {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  views(): SavedView[] {
    return this.#db
      .all<{ id: string; name: string; filters_json: string }>(
        'SELECT * FROM saved_views ORDER BY created_at',
      )
      .flatMap(({ id, name, filters_json }) => {
        // Views saved by 1.x store blank strings for unset filters and may use retired sort keys.
        const stored = Object.entries(JSON.parse(filters_json) as Record<string, unknown>).filter(
          ([, value]) => value !== '',
        );
        const parsed = viewSchema.shape.filters.safeParse(
          Object.fromEntries(stored.filter(([key, value]) => key !== 'sort' || value !== 'priority_desc')),
        );
        return parsed.success ? [{ id, name, filters: parsed.data }] : [];
      });
  }

  addView({ name, filters }: z.output<typeof viewSchema>): SavedView {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.#db.insert('saved_views', {
      id,
      name,
      filters_json: JSON.stringify(filters),
      created_at: now,
      updated_at: now,
    });
    return { id, name, filters };
  }

  removeView(id: string): void {
    if (!this.#db.run('DELETE FROM saved_views WHERE id=?', id)) throw notFound('View');
  }

  templates(): Template[] {
    return this.#db.all<Template>(
      'SELECT id,name,channel,subject,body FROM templates ORDER BY created_at, rowid',
    );
  }

  addTemplate(input: TemplateInput): Template {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.#db.insert('templates', { id, ...input, created_at: now, updated_at: now });
    return { id, ...input };
  }

  saveTemplate(id: string, { name, channel, subject, body }: TemplateInput): Template {
    const changed = this.#db.run(
      'UPDATE templates SET name=?,channel=?,subject=?,body=?,updated_at=? WHERE id=?',
      name,
      channel,
      subject,
      body,
      new Date().toISOString(),
      id,
    );
    if (!changed) throw notFound('Template');
    return { id, name, channel, subject, body };
  }

  removeTemplate(id: string): void {
    if (!this.#db.run('DELETE FROM templates WHERE id=?', id)) throw notFound('Template');
  }
}
