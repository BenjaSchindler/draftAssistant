# Architecture

A single **Next.js (App Router) + TypeScript** app. The App Router gives us the UI
and the backend (route handlers) in one repo and one process, so the Riot key stays
server-side with no separate API server or CORS. Heavy/slow work (fetching the meta
snapshot, building pools) runs as **offline `tsx` scripts**, never in a request.

## Layers

```
┌─────────────────────────── browser ───────────────────────────┐
│  Draft board / Team / Meta (React, Tailwind)                   │
│  Zustand store (draft state)   ·   TanStack Query (server data) │
└───────────────▲───────────────────────────┬────────────────────┘
                │ JSON                        │ JSON
┌───────────────┴───────────────────────────▼────────────────────┐
│  Next.js route handlers (/api/*)  — server, runtime: "nodejs"   │
│   champions/static · meta/tierlist · draft/suggest · team/* · …  │
└───────┬──────────────────┬───────────────────┬──────────────────┘
        │                  │                   │
   Data Dragon       Scoring engine        SQLite + model JSON
   (lib/ddragon)     (lib/engine, pure)    (lib/db, data/model)
                          ▲   ▲
                          │   └── champion-attributes.json
                          └────── MetaSnapshot (from SQLite)

Offline (tsx scripts, not in request path):
  build:meta ──OP.GG MCP──▶ MetaSnapshot ──▶ SQLite
  build:attributes ─DDragon+meta─▶ champion-attributes.json
  build:pools ──Riot API──▶ PlayerPool[] ──▶ SQLite
```

A few rules keep it clean:

- **Pure engine.** `src/lib/engine/*` takes plain objects in and returns plain
  objects out — no fetching, no DB. That makes it deterministic and unit-testable,
  and means the `/api/draft/suggest` handler is just "load snapshot + attrs → call
  `suggest()`".
- **Secret isolation.** Anything that reads `Riot_Key` lives under `src/lib/riot` /
  `src/lib/config` and is only imported by server routes and scripts — never a client
  component. Client code only imports hooks, UI, types, and pure constants.
- **Numeric champion key is canonical.** The store uses DDragon string ids for the
  UI; the hooks map them to numeric keys before calling the engine, which works
  entirely in key-space.

## The hot path: a live suggestion

```
1. User clicks a ban/pick on the board
2. draftStore (Zustand) updates synchronously → board repaints instantly
3. useSuggestions builds a request from the store + champion index + team pools:
     { ourPicks, enemyPicks, bans, openRole, pool, proficiency }   (ids → numeric keys)
4. The request is debounced ~300ms and sent to POST /api/draft/suggest
     (TanStack Query with keepPreviousData → no flicker while recomputing)
5. The route loads the MetaSnapshot (SQLite) + attribute table (JSON) and calls suggest()
6. The engine ranks candidates and returns SuggestionResponse (candidates + comp status)
7. The SuggestionPanel renders cards, the "why" breakdown, comp gaps/warnings
```

Step 2 never awaits the network — the board is always responsive; only the panel
waits.

## Frontend state

- **Zustand** (`src/store/draftStore.ts`) owns the *draft board*: mode
  (Sequence/Free), `sequenceStep`, `advisingSide`, role-fixed `picks` per side, `bans`,
  `activeRole`, and a history stack for **universal undo**. Pure **selectors**
  (`onClockTarget`, `selectEffectiveRole`, `selectUsedChampionIds`, `selectPhase`)
  derive everything else; components subscribe narrowly to avoid re-renders.
- **TanStack Query** owns *server data*: champions (`staleTime: Infinity`),
  suggestions (debounced, `keepPreviousData`), and pools.

## Backend modules

| Module | Responsibility |
|---|---|
| `lib/ddragon.ts` | Data Dragon: version + champion list + icon URLs |
| `lib/opgg/{mcpClient,parse,normalize}.ts` | OP.GG MCP client, text-format parser, → `MetaSnapshot` |
| `lib/riot/{api,poolBuilder}.ts` | Riot client (routing, retry) + champion-pool aggregation |
| `lib/attributes/{defaults,load}.ts` | subclass defaults + attribute-table loader |
| `lib/engine/*` | the deterministic ranker (see [ENGINE](ENGINE.md)) |
| `lib/db/{sqlite,repositories}.ts` | better-sqlite3 + typed get/put |
| `lib/config/env.ts` | reads `Riot_Key` (with `.env.local` fallback for scripts) |

## Why these choices

- **Manual draft input** instead of reading the client — a browser can't reach the
  LCU API (lockfile + self-signed cert + localhost-only). See the README note.
- **Deterministic engine** instead of an LLM — free, instant, explainable, no extra
  API key. The "why" breakdown is the product.
- **OP.GG MCP** for meta — the only sanctioned, programmatic, low-ToS-risk source.
- **better-sqlite3** — synchronous reads inside the request handler with zero setup;
  the dataset is tiny and rebuildable.
