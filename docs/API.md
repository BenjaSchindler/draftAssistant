# HTTP API

All routes are Next.js App Router handlers under `src/app/api/`, `runtime: "nodejs"`.
The browser never talks to Riot/OP.GG directly — it only calls these.

---

### `GET /api/champions/static`

Normalized Data Dragon champion universe. Cached 1 day.

```jsonc
{ "patch": "16.13.1",
  "champions": [ { "id": "Aatrox", "key": 266, "name": "Aatrox", "tags": ["Fighter"],
                   "stats": { "attackrange": 175, ... }, "imageSquare": "https://…/Aatrox.png" }, … ] }
```

---

### `POST /api/draft/suggest`  · the hot path

Request (champion ids are **numeric** keys). The engine ranks across **all** the open
roles you send (flexible pick-order) — send one role to focus it:

```jsonc
{
  "ourPicks":   [ { "championKey": 222, "position": "ADC" } ],
  "enemyPicks": [ { "championKey": 238, "position": "MID" } ],
  "bans":       [ 103 ],
  "openRoles":  [ "TOP", "JUNGLE", "MID" ],    // roles still to fill (≥1)
  "roleData":   [                              // per-role pool + proficiency + mastery
    { "role": "MID", "pool": [ 103, 134, … ], "proficiency": { "103": 1.0 }, "mastery": { "103": 480000 } },
    { "role": "TOP", "pool": null, "proficiency": {}, "mastery": {} }, …
  ],
  "preferredArchetype": "AUTO",                // game-plan bias (see below)
  "topN":       18
}
```

`openRole` + top-level `pool`/`proficiency`/`mastery` (single-role form) are still
accepted for back-compat. Unknown/empty `openRoles` → `400`.

The engine scores **every champion** playable in each open role (the `pool` no longer
filters the list). The pool drives **comfort** instead: champions with a `proficiency`
entry are "played" and are always ranked above unplayed champs, ordered by proficiency +
`mastery` points. Send a large `topN` to get the full ranked list.

`preferredArchetype` biases scoring toward a team-composition style via the `T_target`
term: an archetype (`ENGAGE` · `PROTECT` · `POKE` · `PICK` · `SPLIT`) commits to that
plan, `"AUTO"` follows the engine's own suggestion, and omitting it (or `null`) disables
the term. Unrecognised values are treated as off.

Response (`SuggestionResponse`):

```jsonc
{
  "openRoles": ["TOP","JUNGLE","MID"], "stage": "B", "phase": "counter", "patch": "16.13", "degraded": false,
  "candidates": [
    { "championKey": 54, "position": "MID", "display": 60, "inPool": false, "blindSafe": true,
      "proficiency": 0, "mastery": 0, "flexRoles": [ "MID" ], "tier": 2,
      "tags": [ { "kind": "counter", "label": "Counters Zed" }, { "kind": "priority", "label": "High-ban" },
                { "kind": "trend", "label": "Rising ▲" }, { "kind": "cc", "label": "Hard CC" } ],
      "contributions": { "base": 1.8, "matchup": 2.4, "synergy": 0, "comp": 3.0, "target": 2.0, "blind": 1.2, "timing": 0, "comfort": 0 },
      "reasons": [ "Good vs Zed (+6%)", "Adds missing AP damage", "Provides engage" ],
      "matchupDetail": [ { "vsKey": 238, "delta": 0.06 } ],
      "synergyDetail": [] }, …
  ],
  "comp": {
    "vector": { "adShare": 1, "apShare": 0, "frontline": 0, "engage": 0, "ccScore": 0, "hasHypercarry": true, "size": 1 },
    "ourArchetype": { "primary": "PROTECT", "scores": { … } },
    "enemyArchetype": { "primary": "ENGAGE", "scores": { … } },
    "gaps": [ "NEED_AP", "NEED_FRONTLINE", "NEED_ENGAGE", "NEED_CC" ],
    "warnings": [], "rpsNote": null,
    "recommendedArchetype": "PROTECT", "recommendReason": "Counters enemy Engage / Teamfight",
    "targetArchetype": "PROTECT",
    "anchor": { "archetype": "PROTECT", "label": "Hypercarry to protect", "role": "ADC",
                "primary": 222, "alternatives": [ { "championKey": 51, "role": "ADC" } ], "secured": false },
    "enemyPlan": { "archetype": "ENGAGE", "counters": [ "PROTECT", "PICK" ] }
  }
}
```

Each candidate's `position` is the role the engine suggests playing it in; `flexRoles`
lists every open role it could fill (length > 1 ⇒ a flexible pick). The `timing`
contribution is the pick-order nudge (negative = "better saved for a later
counter-pick"; see [ENGINE](ENGINE.md#pick-order--role-timing-t_timing)). The `target`
contribution is the game-plan bonus (see below); the `comfort` contribution is the
player-proficiency + mastery adjustment, folded into one line (0 until champion pools are
built). `inPool` marks a champion the player actually plays (always ranked above unplayed
champs); `mastery` is their raw mastery points (0 if unknown). `tier` is the OP.GG meta tier at the
suggested role (1=S … 5=D, or null with no lane data). `tags` are glanceable badges
(`counter`, `safe` = good blind, `target` = fits the game plan, `cc`, `engage`,
`frontline`, `peel`, `scaling` = power timing, `poke`, `priority` = pick/ban priority
(High-ban / Popular / Off-meta), `trend` = rank move vs last patch, `ap`, `ad`) for the
UI to render on each card.

`comp.recommendedArchetype` (+ `recommendReason`) is the engine's **suggested comp**
given the draft so far — the RPS counter to the enemy's read, or the identity we're
leaning into — or `null` when there's no signal yet. `comp.targetArchetype` is the
archetype actually biasing this response (the resolved `preferredArchetype`: an explicit
choice, the recommendation under `"AUTO"`, or `null` when off).

`comp.enemyPlan` is the **"beat their comp" hint** — the enemy's primary archetype plus
the comp styles that counter it on the RPS matrix, best-first (e.g. they're building
`PROTECT` → `["POKE","SPLIT"]`). It's `null` until the enemy read is confident (≥2 enemy
picks); the UI renders it as a one-click "Enemy comp → go X / Y" that sets your game plan.

`comp.anchor` is the active plan's **win condition** — the key champion + lane to draft
around (`primary`, the best still-available pick; `alternatives`, backups with lanes;
`secured: true` once we've locked a champion that fulfils it). It's `null` when no plan
is active. Since the candidate set excludes banned/picked champions, `primary`
auto-advances to the next-best when the planned pick is taken.

`degraded: true` means there's no meta snapshot (run `build:meta`) — the engine then
ranks on comp + proficiency only. Contributions are in points and (with +50) sum to
`display`.

---

### `GET /api/meta/tierlist?position=MID`

Tier-list slice from the snapshot, sorted by rank.

```jsonc
{ "patch": "16.13", "position": "MID",
  "entries": [ { "championKey": 517, "winrate": 0.51, "pickrate": 0.09, "banrate": 0.20, "tier": 1, "rank": 1 }, … ] }
```

---

### `GET /api/team`  ·  `PUT /api/team`

Read / upsert the roster.

```jsonc
// PUT body and GET response
{ "players": [ { "role": "TOP", "gameName": "MCG Ruby", "tagLine": "MCG", "platform": "la2" }, … ] }
```

`PUT` sanitizes (valid role, trims `#` from the tag) before saving.

---

### `POST /api/team/refresh?deep=1`

Builds champion pools for the saved team via the Riot API (sequential, rate-safe).
`?deep=1` also samples recent ranked games for win rates. Returns:

```jsonc
{ "pools": [ PlayerPool, … ],
  "errors": [ { "role": "MID", "riotId": "Name#TAG", "error": "Riot ID not found" } ] }
```

Per-player errors are reported (e.g. `Riot key invalid/expired`, `Riot ID not found`)
without failing the whole refresh.

---

### `GET /api/team/pools`

```jsonc
{ "pools": [ { "role": "ADC", "gameName": "…", "rank": "DIAMOND IV", "sampleSize": 0,
              "champions": [ { "championKey": 67, "masteryLevel": 48, "masteryPoints": 502118,
                               "winrate": null, "proficiency": 1.0 }, … ] }, … ] }
```

---

### `GET /api/health`

Snapshot freshness + coverage (handy for "is the data there?").

```jsonc
{ "ok": true,
  "meta": { "patch": "16.13", "version": "16.13.1", "ageHours": 0,
            "coverage": { "laneMetaCount": 265, "analyzed": 149, "unmatchedLaneNames": [], "analysisFailures": [] } } }
```
