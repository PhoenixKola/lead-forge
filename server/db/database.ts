import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import { migrate } from './migrations.ts';

export type Params = SQLInputValue[];

/** Thin typed layer over node:sqlite with a prepared-statement cache and nestable transactions. */
export class Database {
  readonly file: string;
  readonly #raw: DatabaseSync;
  readonly #statements = new Map<string, StatementSync>();
  #depth = 0;

  constructor(file: string) {
    this.file = file;
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.#raw = new DatabaseSync(file);
    this.#raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
    migrate(this);
    this.#raw.exec('PRAGMA foreign_keys = ON;');
  }

  #prepare(sql: string): StatementSync {
    let statement = this.#statements.get(sql);
    if (!statement) {
      statement = this.#raw.prepare(sql);
      this.#statements.set(sql, statement);
    }
    return statement;
  }

  all<T>(sql: string, ...params: Params): T[] {
    return this.#prepare(sql).all(...params) as T[];
  }

  get<T>(sql: string, ...params: Params): T | undefined {
    return this.#prepare(sql).get(...params) as T | undefined;
  }

  run(sql: string, ...params: Params): number {
    return Number(this.#prepare(sql).run(...params).changes);
  }

  count(sql: string, ...params: Params): number {
    return this.get<{ c: number }>(sql, ...params)?.c ?? 0;
  }

  exec(sql: string): void {
    this.#raw.exec(sql);
  }

  insert(table: string, row: Record<string, SQLInputValue>): void {
    const keys = Object.keys(row);
    this.run(
      `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
      ...Object.values(row),
    );
  }

  update(table: string, id: string, row: Record<string, SQLInputValue>): void {
    const keys = Object.keys(row);
    if (!keys.length) return;
    this.run(
      `UPDATE ${table} SET ${keys.map((key) => `${key}=?`).join(',')} WHERE id=?`,
      ...Object.values(row),
      id,
    );
  }

  transaction<T>(work: () => T): T {
    const savepoint = `sp_${this.#depth}`;
    this.exec(this.#depth ? `SAVEPOINT ${savepoint}` : 'BEGIN IMMEDIATE');
    this.#depth++;
    try {
      const result = work();
      this.#depth--;
      this.exec(this.#depth ? `RELEASE ${savepoint}` : 'COMMIT');
      return result;
    } catch (error) {
      this.#depth--;
      this.exec(this.#depth ? `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}` : 'ROLLBACK');
      throw error;
    }
  }

  /** VACUUM INTO yields a consistent snapshot that includes data still sitting in the WAL. */
  snapshot(target: string): void {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    this.#raw.prepare('VACUUM INTO ?').run(target);
  }

  close(): void {
    this.#statements.clear();
    this.#raw.close();
  }
}
