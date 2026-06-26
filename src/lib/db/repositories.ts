import { getDb } from "./sqlite";
import type { MetaSnapshot, PlayerPool, TeamConfig } from "@/lib/types";

export function putMetaSnapshot(snap: MetaSnapshot): void {
  getDb()
    .prepare(
      `INSERT INTO meta_snapshot (patch, version, fetched_at, json)
       VALUES (@patch, @version, @fetchedAt, @json)
       ON CONFLICT(patch) DO UPDATE SET
         version = excluded.version,
         fetched_at = excluded.fetched_at,
         json = excluded.json`,
    )
    .run({
      patch: snap.patch,
      version: snap.version,
      fetchedAt: snap.fetchedAt,
      json: JSON.stringify(snap),
    });
}

export function getLatestMetaSnapshot(): MetaSnapshot | null {
  const row = getDb()
    .prepare(`SELECT json FROM meta_snapshot ORDER BY fetched_at DESC LIMIT 1`)
    .get() as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as MetaSnapshot) : null;
}

export function getMetaSnapshot(patch: string): MetaSnapshot | null {
  const row = getDb()
    .prepare(`SELECT json FROM meta_snapshot WHERE patch = ?`)
    .get(patch) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as MetaSnapshot) : null;
}

// ---- team config + champion pools (stored as single blobs) ----

export function putTeam(team: TeamConfig): void {
  getDb()
    .prepare(
      `INSERT INTO team (id, json) VALUES ('config', ?)
       ON CONFLICT(id) DO UPDATE SET json = excluded.json`,
    )
    .run(JSON.stringify(team));
}

export function getTeam(): TeamConfig | null {
  const row = getDb()
    .prepare(`SELECT json FROM team WHERE id = 'config'`)
    .get() as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as TeamConfig) : null;
}

export function putPools(pools: PlayerPool[]): void {
  getDb()
    .prepare(
      `INSERT INTO team (id, json) VALUES ('pools', ?)
       ON CONFLICT(id) DO UPDATE SET json = excluded.json`,
    )
    .run(JSON.stringify(pools));
}

export function getPools(): PlayerPool[] {
  const row = getDb()
    .prepare(`SELECT json FROM team WHERE id = 'pools'`)
    .get() as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as PlayerPool[]) : [];
}
