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

Request (champion ids are **numeric** keys):

```jsonc
{
  "ourPicks":   [ { "championKey": 222, "position": "ADC" } ],
  "enemyPicks": [ { "championKey": 238, "position": "MID" } ],
  "bans":       [ 103 ],
  "openRole":   "MID",
  "pool":       [ 103, 134, 99, … ] | null,   // the open-role player's champ keys
  "proficiency":{ "103": 1.0, … },            // championKey → 0..1
  "topN":       12
}
```

Response (`SuggestionResponse`):

```jsonc
{
  "openRole": "MID", "stage": "B", "phase": "counter", "patch": "16.13", "degraded": false,
  "candidates": [
    { "championKey": 54, "position": "MID", "display": 60, "inPool": false, "blindSafe": true,
      "proficiency": 1.0,
      "contributions": { "base": 1.8, "matchup": 2.4, "synergy": 0, "comp": 3.0, "blind": 1.2 },
      "reasons": [ "Good vs Zed (+6%)", "Adds missing AP damage", "Provides engage" ],
      "matchupDetail": [ { "vsKey": 238, "delta": 0.06 } ],
      "synergyDetail": [] }, …
  ],
  "comp": {
    "vector": { "adShare": 1, "apShare": 0, "frontline": 0, "engage": 0, "ccScore": 0, "hasHypercarry": true, "size": 1 },
    "ourArchetype": { "primary": "PROTECT", "scores": { … } },
    "enemyArchetype": { "primary": "ENGAGE", "scores": { … } },
    "gaps": [ "NEED_AP", "NEED_FRONTLINE", "NEED_ENGAGE", "NEED_CC" ],
    "warnings": [], "rpsNote": null
  }
}
```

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
