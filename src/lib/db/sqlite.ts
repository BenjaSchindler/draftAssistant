import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

let db: Database.Database | null = null;

function dbPath(): string {
  return path.join(process.cwd(), "data", "cache", "draft.db");
}

export function getDb(): Database.Database {
  if (db) return db;
  const file = dbPath();
  mkdirSync(path.dirname(file), { recursive: true });
  db = new Database(file);
  db.pragma("journal_mode = WAL");
  migrate(db);
  return db;
}

function migrate(d: Database.Database) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS meta_snapshot (
      patch      TEXT PRIMARY KEY,
      version    TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      json       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS team (
      id   TEXT PRIMARY KEY,
      json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS player_pool (
      puuid      TEXT NOT NULL,
      patch      TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      json       TEXT NOT NULL,
      PRIMARY KEY (puuid, patch)
    );
  `);
}
