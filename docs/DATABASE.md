# Storage & Databases

There are **three** persistence layers, by purpose:

| Layer | Location | Tracked in git? | Holds |
|---|---|---|---|
| **SQLite** | `data/cache/draft.db` | ❌ gitignored | meta snapshot, team config, pools |
| **Model JSON** | `data/model/*.json` | ✅ tracked | curated champion knowledge |
| **HTTP cache** | Next.js fetch cache | n/a | Data Dragon responses (1-day) |

Nothing here is per-user-account sensitive except the pools (which contain public
Riot data); the **Riot API key never touches any of these** — it lives only in
`.env.local`.

---

## 1. SQLite (`data/cache/draft.db`)

Driver: **better-sqlite3** (synchronous, single file, zero-config). Opened once per
process via `src/lib/db/sqlite.ts` (WAL mode); all access goes through
`src/lib/db/repositories.ts`. The whole DB is small (a few MB) and is **rebuildable**
from the sources, so it's gitignored.

### Schema

```sql
CREATE TABLE meta_snapshot (
  patch      TEXT PRIMARY KEY,   -- "16.13" (major.minor)
  version    TEXT NOT NULL,      -- "16.13.1" (full DDragon version)
  fetched_at INTEGER NOT NULL,   -- epoch ms
  json       TEXT NOT NULL       -- the full MetaSnapshot (see below)
);

CREATE TABLE team (
  id   TEXT PRIMARY KEY,         -- 'config' = TeamConfig, 'pools' = PlayerPool[]
  json TEXT NOT NULL
);
```

Both tables store JSON blobs rather than normalized columns — the data is read
whole (the engine loads the entire snapshot into memory) and only written in bulk by
the build scripts, so a relational schema would add friction for no gain at this
scale.

### `meta_snapshot.json` → `MetaSnapshot`

One row per patch. Written by `npm run build:meta`. Shape (`src/lib/types.ts`):

```ts
{
  patch, version, fetchedAt,
  laneMeta:    { "<key>:<POSITION>": LaneMetaEntry },  // ~265 entries
  matchups:    { "<key>:<POSITION>": MatchupEntry[] }, // candidate's WR vs opponents
  synergies:   { "<key>": SynergyEntry[] },            // candidate's duo WRs
  damageTypes: { "<key>": "AD"|"AP"|"BOTH"|"UNKNOWN" },
  coverage:    { positions, laneMetaCount, analyzed, unmatchedLaneNames, analysisFailures }
}
```

`<key>` is the numeric DDragon champion key; `<POSITION>` is `TOP|JUNGLE|MID|ADC|SUPPORT`.
The `coverage` block is a self-audit: how many champions were analyzed and which
names/champions failed (so silent gaps are visible — last build had none).

### `team` rows

- **`id = 'config'`** → `TeamConfig`: `{ players: PlayerConfig[] }`, where each
  `PlayerConfig` is `{ role, gameName, tagLine, platform }`. Written by `PUT /api/team`.
- **`id = 'pools'`** → `PlayerPool[]`: one entry per role with the player's `rank`,
  `sampleSize`, and a ranked `champions: ChampPoolEntry[]` (championKey, games, wins,
  winrate, mastery, lastPlayed, **proficiency**). Written by `POST /api/team/refresh`
  or `npm run build:pools`.

### Reads

- `getLatestMetaSnapshot()` — the engine and `/api/health`, `/api/meta/tierlist`.
- `getTeam()` / `getPools()` — `/api/team*` and `build:pools`.

---

## 2. Model JSON (`data/model/`, git-tracked)

This is the **curated "knowledge"** — source code, not runtime state, so it's
committed and code-reviewable.

### `champion-subclass.json`

Hand/agent-curated map of every champion (by DDragon id) to one of Riot's 12
subclasses + their common positions:

```json
{ "Ahri": { "subclass": "Burst", "positions": ["MID"] },
  "Thresh": { "subclass": "Catcher", "positions": ["SUPPORT"] }, ... }
```

This single file is where most comp-suggestion quality comes from. Edit it to tune
how a champion is treated.

### `champion-attributes.json`

The **built** attribute table the engine reads, produced by `npm run build:attributes`
by merging three layers (later wins):

1. **DDragon-derived** — `range` from `attackrange`, a rough damage type from
   `info.attack`/`info.magic`.
2. **Subclass defaults** (`src/lib/attributes/defaults.ts`) — teamfight role, CC
   type/severity, scaling, frontline/engage/peel, hypercarry flag.
3. **OP.GG damage type** — the authoritative AD/AP/BOTH from the meta snapshot.

Each entry (`ChampionAttributes`, keyed by championKey) drives the comp model:
`subclass`, `positions`, `damageType`, `teamfightRoles`, `cc`, `scaling`,
`hypercarry`, `range`, `isFrontline`, `isEngage`, `isPeel`. Loaded (and cached) by
`src/lib/attributes/load.ts`.

> `build:attributes` reads damage types from the meta snapshot, so run `build:meta`
> first for best results (it still works without — it falls back to DDragon-derived
> types).

---

## 3. Next.js HTTP cache

Data Dragon fetches use `fetch(url, { next: { revalidate: 86400 } })`, so champion
data and the version are cached for a day and shared across requests. The
`/api/champions/static` route also sets `revalidate = 86400`. No manual
invalidation needed — it follows the patch.

---

## Rebuilding everything

The cache is disposable. To rebuild from scratch:

```bash
rm -rf data/cache            # drop SQLite + samples
npm run build:meta           # re-fetch meta → meta_snapshot
npm run build:attributes     # re-derive champion-attributes.json
# set up the team at /team, then:
npm run build:pools          # re-fetch pools (or use the Fetch button)
```
