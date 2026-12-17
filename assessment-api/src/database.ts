import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { postgres } from "./postgres";
class LocalDatabase extends DatabaseSync {
  constructor() {
    const path = process.env.DB_PATH || "./data/surgery.sqlite3";
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    super(path);
    this.exec(`
 PRAGMA foreign_keys=ON;
 PRAGMA busy_timeout=5000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 email TEXT UNIQUE NOT NULL COLLATE NOCASE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'patient' CHECK(role IN ('patient','coordinator'))
 ) STRICT;
 CREATE TABLE IF NOT EXISTS sessions (
 digest TEXT PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS expiry ON sessions(expires);
 CREATE TABLE IF NOT EXISTS hospitals (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK(length(trim(name)) BETWEEN 2 AND 100),
 district TEXT NOT NULL CHECK(length(trim(district)) BETWEEN 2 AND 60)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
 service TEXT NOT NULL CHECK(length(trim(service)) BETWEEN 2 AND 100),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) STRICT;
 CREATE INDEX IF NOT EXISTS owner ON requests(patient_id,id);
 CREATE INDEX IF NOT EXISTS destination ON requests(hospital_id);
 CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON requests(patient_id,hospital_id,service COLLATE NOCASE) WHERE status='pending';
 `);
  }
}
type Value = string | number;
type Row = Record<string, Value>;
@Injectable()
export class Database implements OnModuleDestroy {
  private pool = process.env.DATABASE_URL ? postgres() : undefined;
  private local: LocalDatabase | undefined;
  constructor() {
    if (!this.pool) {
      if (process.env.NODE_ENV === "production")
        throw new Error("Production requires DATABASE_URL");
      this.local = new LocalDatabase();
    }
  }
  async onModuleInit() {
    if (this.pool) await this.pool.query("SELECT id FROM requests LIMIT 0");
  }
  prepare(sql: string) {
    let i = 0;
    const text = sql.replace(/\?/g, () => "$" + ++i);
    const all = async (...args: Value[]): Promise<Row[]> => {
      if (this.pool) return (await this.pool.query(text, args)).rows;
      return this.local!.prepare(sql).all(...args) as Row[];
    };
    return {
      all,
      get: async (...args: Value[]): Promise<Row | undefined> =>
        (await all(...args))[0],
      run: async (...args: Value[]) =>
        this.pool
          ? { changes: (await this.pool.query(text, args)).rowCount }
          : this.local!.prepare(sql).run(...args),
    };
  }
  async close() {
    this.local?.close();
    await this.pool?.end();
  }
  onModuleDestroy() {
    return this.close();
  }
}
