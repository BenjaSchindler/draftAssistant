# Operations

## Prerequisites

- **Node 22+** and npm.
- A **Riot API key** in `.env.local` as `Riot_Key=RGAPI-…` (only needed for champion
  pools). Get one at https://developer.riotgames.com.
  - **Development** keys expire every ~24h. For a friends app, register a free
    **Personal** key (no expiry, fine for a small private community).

## Scripts

| Command | What it does | When |
|---|---|---|
| `npm run dev` | Run the app at `localhost:3000` | development |
| `npm run build` / `npm start` | Production build / serve | deploy |
| `npm run typecheck` | `tsc --noEmit` over app + scripts | before commit |
| `npm test` | Engine unit tests (Vitest) | before commit |
| `npm run build:meta` | Fetch the meta snapshot from OP.GG → SQLite | **each new patch** |
| `npm run build:attributes` | Rebuild `champion-attributes.json` | after `build:meta`, or when editing the subclass map |
| `npm run build:pools` | Rebuild pools for the saved team (mastery + rank) | when a pool is stale |
| `npm run build:pools -- --deep` | …also sample recent games for win rates | occasionally (slower) |

Scripts run via the **local** `tsx` (`npm run …`). Don't use `npx tsx` — it can
resolve a different tsx and fail.

## First-time setup

```bash
npm install
echo 'Riot_Key=RGAPI-xxxx' > .env.local
npm run build:meta            # ~5 + ~150 OP.GG calls, < 1 min
npm run build:attributes
npm run dev
# → open /team, enter the 5 Riot IDs, click "Fetch champion pools"
# → open /draft
```

## Per-patch maintenance (~every 2 weeks)

The meta only changes per patch. When a new patch lands:

```bash
npm run build:meta            # refresh win rates / tiers / matchups / synergies
npm run build:attributes      # picks up new champions + fresh damage types
# pools refresh themselves on demand (or: npm run build:pools)
```

`GET /api/health` shows the cached patch, its age, and coverage flags.

## Tuning the suggestions

- **Comp behaviour / champion treatment:** edit `data/model/champion-subclass.json`
  (subclass + positions), then `npm run build:attributes`.
- **Default attributes per subclass:** `src/lib/attributes/defaults.ts`.
- **Weights, clamps, archetype affinities, RPS matrix:** `src/lib/engine/weights.ts`.

All weights are reasoned defaults; the additive "why" breakdown lets you see exactly
why a champion is ranked where it is.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Suggestions say "No meta data" / `degraded: true` | No snapshot — run `npm run build:meta`. |
| `Riot key invalid/expired` on pool refresh | Dev key expired (~24h) — regenerate, or switch to a Personal key. |
| `Riot ID not found` | Wrong `Name#TAG` or wrong **server** (platform) for that player. |
| Pool refresh slow / partial | Rate limits (100 req/2 min). Use shallow (default) refresh; `--deep` is slower by design. Re-run to fill any failures. |
| `build:meta` shows unmatched names | A champion OP.GG knows but DDragon doesn't map — listed in coverage; usually a brand-new champion. Re-run after DDragon updates. |
| Wrong roles on the board | Fix each player's role row in `/team` and re-fetch, or edit the saved `team` config. |
| Tailwind/build oddities | `rm -rf .next && npm run build`. |

## Deployment notes

- Runs anywhere Node runs. For a shared instance, deploy the Next app and run
  `build:meta` on a schedule (per patch). The SQLite file lives on the server's disk
  (`data/cache/draft.db`); on ephemeral/serverless hosts, point it at persistent
  storage or rebuild on boot.
- **Never** commit `.env.local` (it's gitignored). The Riot key is read only on the
  server.

## Possible future work

The current build (M0–M5) is complete: draft board, meta data layer, scoring
engine, champion pools, and the `/meta` browser. Natural next steps if you want
them:

- **Desktop auto-sync** — an Electron/Tauri companion that reads the live League
  client (LCU API) during champ select, so bans/picks fill in automatically instead
  of by hand (the one thing a pure website can't do).
- **Richer matchup data** — OP.GG's analysis gives ~3 strong + 3 weak counters per
  champion; a deeper source (or your own Match-V5 aggregation) would broaden it.
- **Deep pools by default** — schedule `build:pools --deep` so personal win rates
  are always fresh.
- **Further UI polish** — keyboard-only drafting, a dedicated phone layout (Board /
  Suggestions tabs), and an in-app "Riot key expired" prompt.
