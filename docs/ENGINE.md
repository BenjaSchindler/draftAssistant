# The Scoring Engine

A **deterministic** (no-LLM) ranker. Given the current draft state, it scores every
eligible champion for the open role and returns the top N with an explainable
breakdown. Pure functions, no I/O — fully unit-tested (`src/lib/engine/engine.test.ts`).

- `engine/types.ts` — inputs/outputs
- `engine/weights.ts` — all tunable constants (stage weights, clamps, archetype affinities, RPS)
- `engine/comp.ts` — team vector, archetype classification, comp-need, gaps/warnings
- `engine/score.ts` — the five terms + the combine step
- `engine/suggest.ts` — orchestration (`suggest()` is the entry point)

Everything is computed in **win-rate-point space** (fractions: `0.01` = 1%) so the
final breakdown is additive and interpretable.

---

## 1. Candidate selection

For the open role, candidates are:

- **With a pool** (a player is assigned to the role): the player's champions,
  **restricted to those playable at that role** (so a mid main's support champs don't
  show up as mid picks). Falls back to the full pool if positions are unknown.
- **Without a pool:** every champion that has lane-meta data at that role.

Then **banned and already-picked champions are removed**.

## 2. The five terms

Each term is clamped so no single signal can dominate.

| Term | Meaning | Formula | Clamp |
|---|---|---|---|
| `T_base` | Meta strength | `laneWR(c, role) − 0.50` | ±0.06 |
| `T_matchup` | Counters known enemies | `Σ_e w(e) · clamp(matchupWR(c→e) − laneWR(c), ±0.08)` | per-enemy ±0.08 |
| `T_synergy` | Pairs with locked allies | `Σ_a w(a) · clamp(synergyWR(c,a) − 0.50, ±0.04)` | per-ally ±0.04 |
| `T_comp` | Fills a comp gap | marginal comp-need bonus (below) | 0 … +0.07 |
| `T_blind` | Safe blind pick | `clamp(p10(matchupWRs) − 0.47, ±0.03)` | ±0.03 |

- `matchupWR(c→e)` comes from the snapshot's folded counters (see
  [DATA-SOURCES](DATA-SOURCES.md)). Enemy weight `w(e)` = **1.0** if same lane as the
  open role, **0.25** otherwise. With no enemies known, `T_matchup = 0`.
- Ally weight `w(a)` = **1.0** for the bot-lane partner (ADC↔SUPPORT), **0.5** else.
- `T_blind` uses the 10th-percentile of the champion's matchup win rates — a champ
  whose realistic worst matchups stay near 48% is "safe to show before enemies are
  known". A champ is flagged `blindSafe` when that p10 ≥ 0.48.

### Comp-need (`T_comp`)

Computed in `comp.ts::compNeed` from the **team vector** of locked allies (AD/AP
share, frontline/engage counts, CC score, hypercarry flag). The candidate earns a
bonus for filling what's missing:

| Need | Trigger | Bonus |
|---|---|---|
| AP / AD | team share < 0.25 and champ supplies it | `(0.25 − share) · 0.12` |
| Frontline | none yet & champ is frontline | +0.03 (or +0.012 if one exists) |
| Engage | none yet & champ engages | +0.02 |
| Hard CC | team CC score < 3 & champ has hard CC | `min(0.015, 0.005·severity)` |
| Scaling | no hypercarry yet & champ is one | +0.015 |
| Archetype fit | champ pushes us toward a comp that beats the enemy's | +0.01 |

Total clamped to **+0.07**. (The penalty side — "all-AD", "no frontline" — surfaces
as **warnings**, never as a negative score.)

## 3. Proficiency gate

How well the assigned player plays the champion (from the pool's `proficiency`,
0…1). It multiplies the score:

```
G_prof      = 0.5 + 0.5 · proficiency      (with a pool)   |   1.0 (no pool)
comfortNudge= 0.02 · max(0, proficiency − 0.8)             |   0
```

Pool `proficiency` is computed in `poolBuilder.ts`:

```
masteryFactor = min(1, masteryPoints / 100000)
gamesFactor   = min(1, games / 12)                 // only with a deep refresh
recency       = lastPlayed within 30d ? 1.0 : 0.8
core          = games>0 ? 0.6·gamesFactor + 0.4·masteryFactor : masteryFactor
proficiency   = min(1, core) · recency
```

(With a shallow refresh, high-mastery champions cap at `proficiency ≈ 1.0` — the pool
*filter* is then the main personalization. A deep refresh adds win-rate signal.)

## 4. Combine + stage weighting

The term weights shift as the draft progresses (`stageFor(enemyCount)`):

| Stage | When | `W_base` | `W_matchup` | `W_synergy` | `W_comp` | `W_blind` |
|---|---|---|---|---|---|---|
| **A** blind / first pick | 0 enemies | 1.0 | 0.0 | 0.6 | 0.8 | 1.0 |
| **B** mid draft | 1–3 enemies | 0.8 | 0.9 | 0.9 | 1.0 | 0.3 |
| **C** counter / last pick | 4–5 enemies | 0.5 | 1.3 | 1.0 | 1.0 | 0.0 |

So early picks ride base WR + blind-safety + comp; late picks let counters dominate
while comp completion stays on.

```
raw     = Σ_x  W_x · T_x
score   = G_prof · raw + comfortNudge
display = clamp(50 + 100 · score, 0, 100)              // the 0–100 number in the UI
```

Each term's **contribution** (what the "why" panel shows, in points) is
`100 · G_prof · W_x · T_x`, and the contributions + 50 sum exactly to `display`
(asserted by a unit test).

## 5. Team-composition model

`comp.ts` classifies each side into the five Dignitas archetypes by summing
per-champion **subclass → archetype affinities** (`SUBCLASS_AFFINITY`):

```
ENGAGE · PROTECT · POKE · PICK · SPLIT
```

A soft **rock-paper-scissors matrix** (`RPS`, values in [−1, 1]) says which archetype
beats which — e.g. POKE beats ENGAGE (+0.5), ENGAGE loses to PROTECT (−0.4). It feeds
the small archetype-fit comp bonus and produces **warnings** like
`COUNTERED_BY_ENEMY_COMP`, `ALL_AD_WARNING`, `NO_FRONTLINE`, `NO_ENGAGE`, plus the
gap chips (`NEED_AP`, `NEED_FRONTLINE`, …) shown in the panel.

## 6. Worked example (verified, patch 16.13)

We have **Jinx** (ADC); enemy has **Zed** (mid) + **Leona** (support); we want a mid
pick. The engine returns:

- Comp read: **us = Protect-the-Carry**, **enemy = Engage**; gaps **NEED_AP /
  FRONTLINE / ENGAGE / CC**.
- Top picks **Malphite, Diana** (AP + frontline + engage — fill every gap), and
  **Kassadin** flagged *"Good vs Zed (+6%) · counters enemy Engage."*

## Tuning

All knobs live in `engine/weights.ts` (stage weights, clamps, affinities, RPS) and
`attributes/defaults.ts` (subclass → attributes). The breakdown is additive, so you
can sanity-check any suggestion by reading its contributions. There is no training
step — these are reasoned defaults.
