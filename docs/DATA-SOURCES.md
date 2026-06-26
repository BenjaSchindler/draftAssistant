# Data Sources ("founts")

The app pulls from three external sources. None of them, alone, can answer "what
should I pick" — the app combines all three.

| Source | Gives us | Auth | Where it's used | Refresh cadence |
|---|---|---|---|---|
| **Data Dragon** | Static champion data + icons | none | everywhere (UI, builders) | per patch (auto, 1-day cache) |
| **OP.GG MCP** | Meta: win/pick/ban rates, tiers, matchups, synergies, damage type | none | `build:meta` → snapshot | per patch (manual `build:meta`) |
| **Riot API** | Champion pools: mastery, rank, match history | `Riot_Key` | `build:pools` / `/api/team/refresh` | on demand |

---

## 1. Data Dragon (DDragon)

Riot's official static-data CDN. Free, no API key, cache-friendly. Only changes
once per patch.

- **Client:** `src/lib/ddragon.ts`
- **Latest version:** `GET https://ddragon.leagueoflegends.com/api/versions.json`
  → first element, e.g. `"16.13.1"`. We also derive a `major.minor` patch key
  (`"16.13"`) to key per-patch caches.
- **Champions:** `GET .../cdn/{version}/data/en_US/champion.json` → normalized to
  `ChampionStatic` (`id`, numeric `key`, `name`, `title`, `tags`, `partype`,
  `info`, `stats.attackrange`, and an absolute `imageSquare` icon URL).
- **Icons:** `.../cdn/{version}/img/champion/{Image}.png`, loaded directly by the
  browser (HTTP-cached). The normalized records carry the full URL so the client
  never builds it.
- **Caching:** fetched via Next.js `fetch(..., { next: { revalidate: 86400 } })`.

The numeric `key` (e.g. Ahri = 103) is our **canonical champion id** across all
three sources — Match-V5 and OP.GG counters both use it, so it avoids name-mapping
where possible.

---

## 2. OP.GG MCP server (the meta)

The Riot API does **not** expose aggregated meta win rates / tier lists — those are
each stats site's own computation over millions of matches. We use **OP.GG's
official, MIT-licensed MCP server**, the lowest-ToS-risk programmatic meta source.

- **Endpoint:** `https://mcp-api.op.gg/mcp` (JSON-RPC over MCP "Streamable HTTP")
- **Client:** `src/lib/opgg/mcpClient.ts` using `@modelcontextprotocol/sdk`
- **Tools we call:**
  - `lol_list_lane_meta_champions` → per-lane tier list (WR, pick%, ban%, role%,
    KDA, tier 1–5). One call per position.
  - `lol_get_champion_analysis` → per champion: `damage_type` (AD/AP/BOTH),
    `strong_counters` / `weak_counters` (matchups, with numeric `champion_id`), and
    `synergies` by position. One call per analyzed champion.

### Two important quirks

**(a) Output is NOT JSON — it's a class-serialization text format.** OP.GG returns
a header declaring each class's fields in order, then one nested constructor
expression:

```
class Mid: champion,is_rip,play,win,kill,win_rate,pick_rate,role_rate,ban_rate,kda,tier,rank,...
...
LolListLaneMetaChampions("en_US","mid",Data(Positions([Mid("Sylas",false,42981,...,0.51,...,1,1,...), ...])))
```

`src/lib/opgg/parse.ts` is a small recursive-descent parser that turns this into
plain objects (zipping constructor args to the declared field names). `normalize.ts`
then maps those into our typed `MetaSnapshot`.

**(b) Counters are folded into "the candidate's win rate".** `strong_counters` lists
champions that beat the queried champ (their WR shown); `weak_counters` lists champs
it beats (the queried champ's WR shown). We normalize both into *the candidate's WR
into that opponent*:

```
weak_counters[i]   → matchup(c → opponent) = win_rate          (c is favored)
strong_counters[i] → matchup(c → opponent) = 1 − win_rate      (c is unfavored)
```

### Calling conventions (discovered by probing the live server)

- Positions are **lowercase**: `top | jungle | mid | adc | support`.
- `lol_get_champion_analysis` requires `game_mode` (we use `"ranked"`) and a
  `desired_output_fields` array (a **closed set** — you must select from the fields
  the tool advertises; you can't invent field names).
- Champion names for analysis are **UPPER_SNAKE of the display name**:
  "Twisted Fate" → `TWISTED_FATE`, "Bel'Veth" → `BELVETH`, "Wukong" → `WUKONG`
  (note: the *display* name, not the DDragon id `MonkeyKing`). See
  `toUpperSnake()` in `normalize.ts`.

### Robustness

- The SDK's strict `listTools()` validation rejects some of OP.GG's tool defs, so we
  fetch the tool list with a permissive schema and call tools directly.
- Every row is parsed defensively; unmatched champion names and per-champion analysis
  failures are recorded in the snapshot's `coverage` field (last build: **0 unmatched,
  0 failures**).
- If OP.GG is unreachable, the engine still runs on whatever is cached, and degrades
  to comp-only ranking if there's no snapshot at all.

### ToS note

OP.GG's MCP server is sanctioned and MIT-licensed, but has no published rate limits —
so we fetch **once per patch** (`build:meta`, ~5 + ~150 calls) and serve everything
from the local cache. Do not hammer it. The richer-but-ToS-restricted sites
(lolalytics, u.gg) are intentionally not used.

---

## 3. Riot API (champion pools)

Used only to learn **what each player plays**. Requires a key in `.env.local` as
`Riot_Key` (exact casing).

- **Client:** `src/lib/riot/api.ts` · **Pool builder:** `src/lib/riot/poolBuilder.ts`
- **Key is server-side only** — read via `src/lib/config/env.ts`, never imported into
  a client component, never sent to the browser.

### Routing

Riot has two routing kinds; we map a player's **platform** to its **regional cluster**:

| Platform (mastery/rank) | Regional cluster (account/match) |
|---|---|
| `la2`, `la1`, `na1`, `br1` | `americas` |
| `euw1`, `eun1`, `tr1`, `ru` | `europe` |
| `kr`, `jp1` | `asia` |
| `oc1`, `ph2`, `sg2`, `th2`, `tw2`, `vn2` | `sea` |

(This project's reference team is on **`la2` / LAS → `americas`**.)

### Endpoints

| Purpose | Endpoint | Routing |
|---|---|---|
| Riot ID → PUUID | `ACCOUNT-V1 /riot/account/v1/accounts/by-riot-id/{name}/{tag}` | regional |
| Champion mastery | `CHAMPION-MASTERY-V4 /lol/champion-mastery/v4/champion-masteries/by-puuid/{puuid}` | platform |
| Rank | `LEAGUE-V4 /lol/league/v4/entries/by-puuid/{puuid}` | platform |
| Match ids / detail | `MATCH-V5 /lol/match/v5/matches/by-puuid/{puuid}/ids` and `/matches/{id}` | regional |

### Two refresh depths

- **Shallow (default):** account + mastery + rank → ~3 calls/player. Builds the pool
  from mastery; `proficiency` comes from mastery points + recency. Fast and
  rate-safe.
- **Deep (`--deep` / `?deep=1`):** also samples recent **ranked-solo** matches
  (default 20) for real per-champion win rates. More calls, so it runs sequentially.

### Rate limits & resilience

- Limits are ~**20 req/s** and **100 req / 2 min** per key. Pools are fetched
  **player-by-player, sequentially**; `riotFetch` retries on `429`/`5xx` using the
  `Retry-After` header.
- Rank lookup degrades gracefully (returns "Unranked" rather than failing).

### Key expiry & ToS

- `RGAPI-` **Development** keys expire **every ~24h**. For a persistent friends app,
  register a free **Personal** key (no expiry).
- Compliant usage: we only read our own team's public account data (mastery, rank,
  match history) and never expose the key. No scraping of Riot's web properties.
