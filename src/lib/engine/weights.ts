import type { Archetype, Stage } from "./types";
import type { Subclass } from "@/lib/types";

/** Per-stage term weights. Stage from number of known enemy picks E. */
export const STAGE_WEIGHTS: Record<
  Stage,
  { base: number; matchup: number; synergy: number; comp: number; blind: number }
> = {
  A: { base: 1.0, matchup: 0.0, synergy: 0.6, comp: 0.8, blind: 1.0 }, // E=0 blind
  B: { base: 0.8, matchup: 0.9, synergy: 0.9, comp: 1.0, blind: 0.3 }, // E=1–3
  C: { base: 0.5, matchup: 1.3, synergy: 1.0, comp: 1.0, blind: 0.0 }, // E=4–5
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
} as const;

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
