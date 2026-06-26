# LoL Draft Assistant

A web app that helps a 5-player team draft a winning composition in League of
Legends. It combines three things:

1. **The current meta** — champion win/pick/ban rates, tier lists, lane matchups,
   and duo synergies (from OP.GG).
2. **Team-composition theory** — the five classic comp archetypes (engage, poke,
   pick, protect-the-carry, split-push) and a soft rock-paper-scissors matrix.
3. **Your champion pools** — what each of you actually plays, pulled from the Riot
   API (mastery, rank, and optionally recent-game win rates).

During champ select you fill a **manual draft board** (bans + both teams' picks) and
the **suggestion panel updates live**: safe blind picks early, then counters and
comp-fillers as picks come in — always restricted to champions you play, with an
explainable "why" for every suggestion. The pick-order is **flexible**: at each of your
turns it ranks champions across *all* your open roles and tells you which role to
commit now (e.g. take a safe support/jungle blind, save top for a counter-pick).

> **Why manual input?** A browser cannot read the live League client (the LCU API
> needs lockfile auth + a self-signed cert and is localhost-only), and Riot's
> Spectator API never exposed live champ select. So one person (the shotcaller)
> clicks the bans/picks; everything else is automatic. A desktop auto-sync app is a
> possible future upgrade, intentionally out of scope.

---

## How it works (at a glance)

```mermaid
flowchart TD
  subgraph Sources["Data sources (the 'founts')"]
    DD["Data Dragon CDN<br/>static champion data + icons<br/>(no key)"]
    OPGG["OP.GG MCP server<br/>meta: WR / tiers / matchups / synergies<br/>(mcp-api.op.gg)"]
    RIOT["Riot API<br/>champion pools: mastery / rank / matches<br/>(needs Riot_Key)"]
  end

  subgraph Build["Offline builders (per patch / on demand)"]
    BM["build:meta → MetaSnapshot"]
    BA["build:attributes → champion-attributes.json"]
    BP["build:pools → PlayerPool[]"]
  end

  subgraph Store["Storage"]
    SQL[("SQLite: data/cache/draft.db<br/>meta_snapshot · team")]
    MODEL["data/model/*.json<br/>subclass map + attribute table"]
  end

  subgraph App["Next.js app"]
    UI["Draft board (React + Zustand)"]
    SUG["POST /api/draft/suggest"]
    ENG["Scoring engine (pure TS)"]
  end

  OPGG --> BM --> SQL
  DD --> BA --> MODEL
  RIOT --> BP --> SQL
  DD --> UI
  UI -->|draft state + pool| SUG --> ENG
  SQL --> ENG
  MODEL --> ENG
  ENG -->|ranked suggestions + comp status| UI
```

The **scoring engine** is deterministic (no LLM): for each candidate champion it
scores `base meta WR + matchup vs enemies + synergy with allies + comp-need +
blind-safety + pick-order timing`, gated by how well the assigned player plays it,
then ranks. It scores **all of your open roles at once**, so it tells you *which* role
to commit now — flexible/safe roles early, counter-heavy roles like top saved for a
counter-pick — rather than always filling top first. See
[`docs/ENGINE.md`](docs/ENGINE.md).

---

## Quickstart

```bash
# 1. Install (Node 22+)
npm install

# 2. Add your Riot API key (already in .env.local if you set it up)
#    Get one at https://developer.riotgames.com — prefer a *Personal* key
#    (no expiry) over a Development key (expires every ~24h).
echo 'Riot_Key=RGAPI-xxxx' > .env.local

# 3. Build the meta snapshot + attribute table (do this once, then per patch)
npm run build:meta
npm run build:attributes

# 4. Run it
npm run dev          # → http://localhost:3000
```

Then:

- **`/team`** — enter your 5 Riot IDs (`Name#TAG` + server), click **Fetch champion
  pools**. Optionally run `npm run build:pools -- --deep` for real win rates.
- **`/draft`** — the live draft board. Pick "We are Blue/Red", fill bans + picks,
  read the suggestions.
- **`/meta`** — tier lists per lane + champion matchup/synergy detail.

---

## Project layout

```
src/
  app/                      # Next.js App Router: pages + /api route handlers
    api/champions/static    #   GET normalized Data Dragon champion list
    api/meta/tierlist       #   GET tier list slice from the snapshot
    api/draft/suggest       #   POST draft state → ranked suggestions  (the hot path)
    api/team[...]           #   GET/PUT team config, POST refresh pools, GET pools
    api/health              #   GET snapshot freshness + coverage
    draft/ team/            #   the two main screens
  components/               # React UI (draft board, suggestion panel, pickers)
  hooks/                    # React Query hooks (champions, suggestions, pools)
  store/draftStore.ts       # Zustand draft state + selectors
  lib/
    ddragon.ts              # Data Dragon client
    opgg/                   # OP.GG MCP client + response parser + normalizer
    riot/                   # Riot API client + champion-pool builder
    attributes/             # champion attribute table (defaults + loader)
    engine/                 # the deterministic scoring engine (pure, unit-tested)
    db/                     # SQLite (better-sqlite3) + repositories
    types.ts                # shared types
scripts/                    # build:meta / build:attributes / build:pools (tsx)
data/
  model/                    # git-tracked: champion-subclass.json, champion-attributes.json
  cache/                    # gitignored: draft.db, fetched samples
```

## Documentation

| Doc | What's in it |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Modules, the request lifecycle, data flow |
| [`docs/DATA-SOURCES.md`](docs/DATA-SOURCES.md) | The three "founts": Data Dragon, OP.GG MCP, Riot API — formats, quirks, ToS |
| [`docs/ENGINE.md`](docs/ENGINE.md) | The exact scoring formula, comp/archetype model, proficiency |
| [`docs/DATABASE.md`](docs/DATABASE.md) | SQLite schema + the git-tracked model files + caches |
| [`docs/API.md`](docs/API.md) | Every HTTP endpoint with request/response shapes |
| [`docs/OPERATIONS.md`](docs/OPERATIONS.md) | Scripts, per-patch refresh, troubleshooting |

## Tech stack

Next.js 15 (App Router) · TypeScript · React 19 · Tailwind v4 · Zustand · TanStack
Query · better-sqlite3 · `@modelcontextprotocol/sdk` (OP.GG MCP) · Vitest.

## Tests

```bash
npm test          # engine unit tests (deterministic, no I/O)
npm run typecheck # tsc --noEmit across app + scripts
```
