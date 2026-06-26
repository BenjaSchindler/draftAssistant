# The Scoring Engine

A **deterministic** (no-LLM) ranker. Given the current draft state, it scores every
eligible champion across **all of our still-open roles** and returns the top N with an
explainable breakdown — so the pick-order is flexible (it won't blindly fill
TOP→…→SUPPORT; it decides *which* role to commit now). Pure functions, no I/O — fully
unit-tested (`src/lib/engine/engine.test.ts`).

- `engine/types.ts` — inputs/outputs
- `engine/weights.ts` — all tunable constants (stage weights, clamps, archetype affinities, RPS)
- `engine/comp.ts` — team vector, archetype classification, comp-need, gaps/warnings
- `engine/score.ts` — the five terms + the combine step
- `engine/suggest.ts` — orchestration (`suggest()` is the entry point)

Everything is computed in **win-rate-point space** (fractions: `0.01` = 1%) so the
final breakdown is additive and interpretable.

---

## 1. Candidate selection

The engine ranks across **every open role on our side at once** (or a single role if
the user clicks one to focus it). For each open role it scores **every champion
playable there** — from the meta snapshot, else the attribute table — plus the
player's pool champs. **Banned and already-picked champions are removed.** A champion
that qualifies for more than one open role is scored in each, and the **best-scoring
role is kept** (the others are surfaced as a `flexRoles` "⇄" badge — a flexible pick).

A champion **pool** (the player's team is configured) no longer *filters* the list —
the full set of options is always shown. Instead the pool drives **comfort**:
champions the player actually plays are ranked **above** ones they don't, ordered by
proficiency + mastery (see §3).

## 2. The seven terms

Each term is clamped so no single signal can dominate.

| Term | Meaning | Formula | Clamp |
|---|---|---|---|
| `T_base` | Meta strength | `laneWR(c, role) − 0.50` | ±0.06 |
| `T_matchup` | Counters known enemies | `Σ_e w(e) · clamp(matchupWR(c→e) − laneWR(c), ±0.08)` | per-enemy ±0.08 |
| `T_synergy` | Pairs with locked allies | `Σ_a w(a) · clamp(synergyWR(c,a) − 0.50, ±0.04)` | per-ally ±0.04 |
| `T_comp` | Fills a comp gap | marginal comp-need bonus (below) | 0 … +0.07 |
| `T_target` | Fits the chosen game plan | `clamp(affinity(c → target) · 0.05, +0.05)` | 0 … +0.05 |
| `T_blind` | Safe blind pick | `clamp(p10(matchupWRs) − 0.47, ±0.03)` | ±0.03 |
| `T_timing` | Pick-order strategy | role-deferral penalty (below) | −0.05 … 0 |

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

### Game plan / target comp (`T_target`)

A **chosen team-composition style** to steer the draft toward. The user picks one of
the five archetypes (`ENGAGE · PROTECT · POKE · PICK · SPLIT`), or leaves it on **Auto**
to follow the engine's own suggestion, or **Off** to disable it. Each candidate is
rewarded for its subclass's affinity to that target archetype (the same
`SUBCLASS_AFFINITY` table the comp model uses):

```
T_target = clamp(SUBCLASS_AFFINITY[subclass][target] · 0.05, +0.05)     (0 if no target)
```

So a Vanguard (`ENGAGE 1.0`) gets the full **+0.05** toward an Engage plan, a Diver
(`ENGAGE 0.7`) gets **+0.035**, a champ with no affinity to the target gets **0**.
It is bonus-only (never penalises) and goes through the proficiency gate like every
other term.

**The suggested comp** (`comp.ts::recommendArchetype`, surfaced as
`comp.recommendedArchetype` + `recommendReason`): when an enemy comp is readable it
recommends the archetype with the best **RPS** matchup against the enemy's primary
(tie-broken toward what we're already building); otherwise, once we have ≥2 picks, it
suggests the identity we're leaning into; else `null`. Under **Auto** that
recommendation becomes the scoring target — so at true blind first-pick (no signal)
the term contributes nothing and it grows more opinionated as the draft fills in.

### Win-condition anchor

Each game plan has a **win condition** — the key champion + lane to build around
(`comp.ts::selectAnchor`, surfaced as `comp.anchor`). For the active target archetype
it picks the **highest-scoring still-available** candidate whose kit embodies the plan:

| Plan | Anchor (defining kit) |
|---|---|
| PROTECT | the **hypercarry** to protect |
| SPLIT | a **Skirmisher / Juggernaut** side-lane threat |
| POKE | an **Artillery / Battlemage** (or POKE teamfight role) |
| PICK | a **Catcher / Assassin** (or CATCH role) |
| ENGAGE | a **Vanguard / engage** fight-starter |

It returns `{ role, primary, alternatives, secured }`. Because candidates already
exclude banned/picked champions, `primary` is always pickable and **auto-switches** to
the next-best when the planned one is taken; `alternatives` are the backups (each with
its lane). If we've already locked a champion that fulfils the plan it's flagged
`secured`. The UI lets the user **pin** the anchor, flags it when it's banned or enemy-
picked, and offers a one-click switch to `primary`.

### Pick-order / role-timing (`T_timing`)

This is what makes the pick-order flexible. Each role has a **deferral value**
`ROLE_DEFER` — how much it gains from being picked *late*, i.e. how counterpickable it
is:

```
TOP 1.0  >  MID 0.6  >  ADC 0.4  >  JUNGLE 0.3  >  SUPPORT 0.25
```

While we **still have other roles to fill** *and* the **enemy's laner for this role is
unknown**, committing a counter-heavy role now wastes its counterpick potential, so the
candidate gets a small negative nudge:

```
T_timing(role) = −min(0.05, ROLE_DEFER[role] · 0.05)     (else 0)
```

It is **0** when the enemy's matching laner is already on the board (now you *want* to
counter that role — the matchup term rewards the actual counter) or when it's our last
open role (nothing else to pick instead). Net effect: at blind/first-pick the engine
favours flexible roles (support, jungle) and **defers top**; once the enemy top is
revealed the penalty lifts and top counters surge up the list. The deferral can never
dominate — at most ~5 points before stage weighting, versus ±6 base and ±8 matchup.

## 3. Proficiency gate (player comfort)

How well the assigned player plays the champion (from the pool's `proficiency`,
0…1) — i.e. how *comfortable* they are on it. It multiplies the score, so a champion
the player can't pilot has all of its meta/matchup upside discounted, plus a comfort /
mastery bonus for the champs they actually play:

```
G_prof      = 0.5 + 0.5 · proficiency           (pooled champ)  |  0.5 (other champ, pool exists)  |  1.0 (no pool)
comfortNudge= 0.02·max(0, proficiency − 0.8) + 0.04·min(1, masteryPoints / 300000)   (pooled champ)  |  0
```

Only champions in the player's **pool** (the ones they play) get the comfort gate +
mastery bonus; champions they don't play are still **shown** but score lower and are
**always ranked below** played champs (a hard tiebreak in the sort: in-pool first, then
score, then mastery). With no pool at all, every champion is treated as equally
comfortable (`G_prof = 1`). The combined effect is surfaced as its own **`comfort`**
line in the breakdown (§4). Mastery points come straight from the pool, so the bonus
works on a shallow (mastery-only) refresh — your most-played champs float to the top.

Pool `proficiency` is computed in `poolBuilder.ts`:

```
masteryFactor = min(1, masteryPoints / 100000)
gamesFactor   = min(1, games / 12)                 // only with a deep refresh
recency       = lastPlayed within 30d ? 1.0 : 0.8
core          = games>0 ? 0.6·gamesFactor + 0.4·masteryFactor : masteryFactor
proficiency   = min(1, core) · recency
```

(With a shallow refresh, `proficiency` is mastery-only and champions over ~100k mastery
saturate near 1.0, so the **mastery bonus** above is what separates your mains. A deep
refresh adds win-rate signal via `gamesFactor`.)

## 4. Combine + stage weighting

The term weights shift as the draft progresses (`stageFor(enemyCount)`):

| Stage | When | `W_base` | `W_matchup` | `W_synergy` | `W_comp` | `W_target` | `W_blind` | `W_timing` |
|---|---|---|---|---|---|---|---|---|
| **A** blind / first pick | 0 enemies | 1.0 | 0.0 | 0.6 | 0.8 | 0.8 | 1.0 | 1.0 |
| **B** mid draft | 1–3 enemies | 0.8 | 0.9 | 0.9 | 1.0 | 1.0 | 0.3 | 0.7 |
| **C** counter / last pick | 4–5 enemies | 0.5 | 1.3 | 1.0 | 1.0 | 0.7 | 0.0 | 0.2 |

So early picks ride base WR + blind-safety + comp and steer toward flexible roles; late
picks let counters dominate while comp completion stays on (role-timing matters most
early, when there's still a choice of which role to commit).

```
raw     = Σ_x  W_x · T_x
score   = G_prof · raw + comfortNudge
display = clamp(50 + 100 · score, 0, 100)              // the 0–100 number in the UI
```

Each term's **contribution** (what the "why" panel shows, in points) is reported
*before* the gate as `100 · W_x · T_x`, and the gate's dampening plus the one-trick
nudge are folded into a single **comfort** contribution:

```
comfort = 100 · ((G_prof − 1) · raw + comfortNudge)
```

All contributions (the seven terms **+ comfort**) + 50 sum exactly to `display`
(asserted by a unit test). Reporting the terms pre-gate keeps each one readable as the
champion's raw strength, with `comfort` showing how the player's practice adjusts it.

### Trait tags

Each candidate also carries a meta `tier` (1=S … 5=D, rendered as a coloured chip) and
`tags` — short, glanceable badges rendered on the card. These come from three layers:

- **Draft-aware:** **Counters X** (its strongest favorable matchup) and **Good blind**
  (shown pre-enemies for a matchup-safe *or* simply strong-at-role champ — OP.GG charts
  every champ's worst counters, so a pure matchup-floor is almost never safe, hence the
  meta-strength fallback).
- **Stat-driven (OP.GG lane meta):** **High-ban / Popular / Off-meta** pick-ban priority
  (ban ≥12% / pick ≥8% / pick ≤0.8%) and a **Rising ▲ / Falling ▼** trend (rank moved ≥8
  vs last patch, from `rank_prev_patch`).
- **Kit (attribute table):** **Hard CC**, **Engage**, **Frontline**, **Peel**,
  **Hypercarry/Scales** (power timing — OP.GG has no game-phase data, so this is our
  `scaling`/`hypercarry` model), **Poke**, **AP/AD**.

Capped at five per card, draft-aware first, then stat, then kit.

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

It also drives the **"beat their comp" hint** (`counterArchetypes` →
`comp.enemyPlan`): once the enemy read is confident (≥2 enemy picks), the engine reads
their primary archetype and returns the comp styles that counter it on the matrix,
best-first (favorability ≥ 0.15, e.g. enemy `PROTECT` → `[POKE, SPLIT]`). The panel
renders it as a one-click *"Enemy comp → go X / Y"* that sets the game-plan target —
closing the loop from "what are they building" to "what we should build against it".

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
