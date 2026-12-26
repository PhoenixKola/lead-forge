import fs from 'node:fs/promises';
import path from 'node:path';
import type { Backup } from '../../shared/types.ts';
import type { Database } from '../db/database.ts';

export class Backups {
  readonly #db: Database;
  readonly #dir: string;

  constructor(db: Database, dataDir: string) {
    this.#db = db;
    this.#dir = path.join(dataDir, 'backups');
  }

  async create(): Promise<Backup> {
    const filename = `leadforge-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
    const target = path.join(this.#dir, filename);
    this.#db.snapshot(target);
    return this.#describe(filename);
  }

  async list(): Promise<Backup[]> {
    const names = await fs.readdir(this.#dir).catch(() => []);
    const backups = await Promise.all(
      names.filter((name) => name.endsWith('.db')).map((name) => this.#describe(name)),
    );
    return backups.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async #describe(filename: string): Promise<Backup> {
    const { size, mtime } = await fs.stat(path.join(this.#dir, filename));
    return { filename, size, created_at: mtime.toISOString() };
  }
}
