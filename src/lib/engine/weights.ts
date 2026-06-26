import type { Archetype, Stage } from "./types";
import type { Position, Subclass } from "@/lib/types";

/** Per-stage term weights. Stage from number of known enemy picks E. */
export const STAGE_WEIGHTS: Record<
  Stage,
  {
    base: number;
    matchup: number;
    synergy: number;
    comp: number;
    target: number;
    blind: number;
    timing: number;
  }
> = {
  A: { base: 1.0, matchup: 0.0, synergy: 0.6, comp: 0.8, target: 0.8, blind: 1.0, timing: 1.0 }, // E=0 blind
  B: { base: 0.8, matchup: 0.9, synergy: 0.9, comp: 1.0, target: 1.0, blind: 0.3, timing: 0.7 }, // E=1–3
  C: { base: 0.5, matchup: 1.3, synergy: 1.0, comp: 1.0, target: 0.7, blind: 0.0, timing: 0.2 }, // E=4–5
};

export function stageFor(enemyCount: number): Stage {
  return enemyCount === 0 ? "A" : enemyCount <= 3 ? "B" : "C";
}

/** Per-term clamps in win-rate-point space (fractions). */
export const CLAMP = {
  base: 0.06,
  matchup: 0.08,
  synergy: 0.04,
  blind: 0.03,
  comp: 0.07,
  target: 0.05,
  timing: 0.05,
} as const;

/**
 * Pick-order strategy. How much each role gains from being picked *late* (after
 * seeing the enemy), i.e. how counterpickable it is. Top is the classic island
 * lane you save for a counter; jungle/support are flexible and safe to commit
 * early. Drives the `T_timing` deferral penalty so the engine doesn't blindly
 * fill TOP→…→SUPPORT but instead picks safe/flexible roles first.
 */
export const ROLE_DEFER: Record<Position, number> = {
  TOP: 1.0, // most counterpickable — save for last
  MID: 0.6,
  ADC: 0.4,
  JUNGLE: 0.3,
  SUPPORT: 0.25, // most flexible — fine to show early
};

/** Scales ROLE_DEFER into win-rate-point space for the timing penalty. */
export const TIMING_K = 0.05;

/** Scales a candidate's affinity to the chosen game-plan archetype into
 *  win-rate-point space for the `T_target` term (affinity 1.0 → +0.05). */
export const TARGET_K = 0.05;

/** Player-mastery comfort: champions you've invested in float toward the top. A
 *  champion with ≥ MASTERY_FULL mastery points contributes the full MASTERY_W to
 *  the comfort bonus (in win-rate-point space). */
export const MASTERY_W = 0.04;
export const MASTERY_FULL = 300_000;

/** Subclass → archetype affinity weights (summed across a team). */
export const SUBCLASS_AFFINITY: Record<Subclass, Partial<Record<Archetype, number>>> = {
  Vanguard: { ENGAGE: 1.0, PICK: 0.3 },
  Warden: { PROTECT: 1.0, ENGAGE: 0.2 },
  Enchanter: { PROTECT: 1.0 },
  Catcher: { PICK: 1.0, ENGAGE: 0.3 },
  Diver: { ENGAGE: 0.7, PICK: 0.3 },
  Juggernaut: { SPLIT: 0.8, ENGAGE: 0.2 },
  Artillery: { POKE: 1.0 },
  Battlemage: { POKE: 0.6, ENGAGE: 0.2 },
  Burst: { PICK: 0.5, POKE: 0.3 },
  Assassin: { PICK: 0.7, SPLIT: 0.2 },
  Skirmisher: { SPLIT: 0.7 },
  Marksman: { PROTECT: 0.4, POKE: 0.2 },
};

/** Soft rock-paper-scissors: M[ours][enemy] favorability in [-1, 1]. */
export const RPS: Record<Archetype, Record<Archetype, number>> = {
  ENGAGE: { ENGAGE: 0, PROTECT: -0.4, POKE: 0.5, PICK: -0.3, SPLIT: 0.3 },
  PROTECT: { ENGAGE: 0.4, PROTECT: 0, POKE: -0.3, PICK: 0.2, SPLIT: -0.2 },
  POKE: { ENGAGE: -0.5, PROTECT: 0.3, POKE: 0, PICK: -0.2, SPLIT: 0.4 },
  PICK: { ENGAGE: 0.3, PROTECT: -0.2, POKE: 0.2, PICK: 0, SPLIT: 0.3 },
  SPLIT: { ENGAGE: -0.3, PROTECT: 0.2, POKE: -0.4, PICK: -0.3, SPLIT: 0 },
};

export const ARCHETYPE_LABEL: Record<Archetype, string> = {
  ENGAGE: "Engage / Teamfight",
  PROTECT: "Protect the Carry",
  POKE: "Poke / Siege",
  PICK: "Pick",
  SPLIT: "Split Push",
};

/** Compact archetype names for inline reasons and card badges. */
export const ARCHETYPE_SHORT: Record<Archetype, string> = {
  ENGAGE: "Engage",
  PROTECT: "Protect",
  POKE: "Poke",
  PICK: "Pick",
  SPLIT: "Split",
};
