import type { AttributeTable, MetaSnapshot, Position } from "@/lib/types";
import { laneKey, POSITION_LABELS } from "@/lib/types";
import type { Archetype, ArchetypeResult, DraftInput, Stage, TeamVector } from "./types";
import { inputRoles } from "./types";
import { CLAMP, ROLE_DEFER, STAGE_WEIGHTS, TIMING_K } from "./weights";
import { compNeed, targetFit } from "./comp";

const clampSym = (x: number, c: number) => Math.max(-c, Math.min(c, x));

export interface TermResult {
  base: number;
  matchup: number;
  synergy: number;
  comp: number;
  target: number;
  blind: number;
  timing: number;
  matchupDetail: { vsKey: number; delta: number }[];
  synergyDetail: { withKey: number; delta: number }[];
  compReasons: string[];
  targetReason: string | null;
  timingReason: string | null;
  blindSafe: boolean;
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.floor(p * (sorted.length - 1))];
}

function isBotPair(role: Position, allyPos?: Position | null): boolean {
  if (!allyPos) return false;
  const s = new Set([role, allyPos]);
  return s.has("ADC") && s.has("SUPPORT");
}

export function computeTerms(
  candKey: number,
  role: Position,
  input: DraftInput,
  snap: MetaSnapshot | null,
  attrs: AttributeTable,
  vector: TeamVector,
  ourArch: ArchetypeResult,
  enemyArch: ArchetypeResult | null,
  target: Archetype | null,
): TermResult {
  const lane = snap?.laneMeta[laneKey(candKey, role)];
  const laneBase = lane?.winrate ?? 0.5;
  const base = lane ? clampSym(lane.winrate - 0.5, CLAMP.base) : 0;

  // T_matchup — vs each known enemy (candidate's WR relative to its own average)
  const muList = snap?.matchups[laneKey(candKey, role)] ?? [];
  const muMap = new Map(muList.map((m) => [m.vsKey, m.winrate]));
  let matchup = 0;
  const matchupDetail: { vsKey: number; delta: number }[] = [];
  for (const e of input.enemyPicks) {
    const wr = muMap.get(e.championKey);
    if (wr === undefined) continue;
    const delta = wr - laneBase;
    const w = !e.position || e.position === role ? 1.0 : 0.25;
    matchup += w * clampSym(delta, CLAMP.matchup);
    matchupDetail.push({ vsKey: e.championKey, delta });
  }

  // T_synergy — paired with each locked ally
  const synList = snap?.synergies[String(candKey)] ?? [];
  const synMap = new Map(synList.map((s) => [s.withKey, s.winrate]));
  let synergy = 0;
  const synergyDetail: { withKey: number; delta: number }[] = [];
  for (const ally of input.ourPicks) {
    const wr = synMap.get(ally.championKey);
    if (wr === undefined) continue;
    const delta = wr - 0.5;
    const w = isBotPair(role, ally.position) ? 1.0 : 0.5;
    synergy += w * clampSym(delta, CLAMP.synergy);
    synergyDetail.push({ withKey: ally.championKey, delta });
  }

  // T_comp — fills a team gap
  const cand = attrs[String(candKey)];
  const cn = cand
    ? compNeed(cand, vector, ourArch, enemyArch)
    : { bonus: 0, reasons: [] };

  // T_target — nudges toward the chosen / auto-suggested game-plan archetype
  const tf = cand ? targetFit(cand, target) : { bonus: 0, reason: null };

  // T_blind — 10th-percentile matchup safety (only meaningful with data)
  const wrs = muList.map((m) => m.winrate).sort((a, b) => a - b);
  let blind = 0;
  let blindSafe = false;
  if (wrs.length >= 3) {
    const p10 = percentile(wrs, 0.1);
    blind = clampSym(p10 - 0.47, CLAMP.blind);
    blindSafe = p10 >= 0.48;
  }

  // T_timing — pick-order strategy. While we still have other roles to fill and
  // the enemy's laner for THIS role is unknown, defer counterpickable roles
  // (negative nudge) so we commit safe/flexible roles first and save e.g. top
  // for a counter-pick. Self-cancels once that enemy laner is on the board, or
  // when this is our last open role (nothing left to pick instead).
  const otherRolesOpen = inputRoles(input).length > 1;
  const enemyHasRole = input.enemyPicks.some((e) => e.position === role);
  let timing = 0;
  let timingReason: string | null = null;
  if (otherRolesOpen && !enemyHasRole) {
    timing = -Math.min(CLAMP.timing, ROLE_DEFER[role] * TIMING_K);
    if (ROLE_DEFER[role] >= 0.55)
      timingReason = `Better saved as a counter-pick — fill another role first (${POSITION_LABELS[role]})`;
  }

  return {
    base,
    matchup,
    synergy,
    comp: cn.bonus,
    target: tf.bonus,
    blind,
    timing,
    matchupDetail,
    synergyDetail,
    compReasons: cn.reasons,
    targetReason: tf.reason,
    timingReason,
    blindSafe,
  };
}

export interface Combined {
  display: number;
  contributions: {
    base: number;
    matchup: number;
    synergy: number;
    comp: number;
    target: number;
    blind: number;
    timing: number;
    comfort: number;
  };
}

/** Apply stage weights + proficiency gate; emit display score and per-term
 *  contributions in percentage points (sum + 50 = display).
 *
 *  Term contributions are reported BEFORE the proficiency gate (the champ's raw
 *  strength); the gate's dampening (`gProf < 1`) and the one-trick `comfortNudge`
 *  are surfaced together as a single, visible `comfort` line so the breakdown
 *  stays exactly additive. With no pool `gProf = 1` and `comfort = 0`. */
export function combine(
  t: TermResult,
  stage: Stage,
  gProf: number,
  comfortNudge: number,
): Combined {
  const w = STAGE_WEIGHTS[stage];
  const raw =
    w.base * t.base +
    w.matchup * t.matchup +
    w.synergy * t.synergy +
    w.comp * t.comp +
    w.target * t.target +
    w.blind * t.blind +
    w.timing * t.timing;
  const score = gProf * raw + comfortNudge;
  const display = Math.max(0, Math.min(100, 50 + 100 * score));
  return {
    display,
    contributions: {
      base: 100 * w.base * t.base,
      matchup: 100 * w.matchup * t.matchup,
      synergy: 100 * w.synergy * t.synergy,
      comp: 100 * w.comp * t.comp,
      target: 100 * w.target * t.target,
      blind: 100 * w.blind * t.blind,
      timing: 100 * w.timing * t.timing,
      comfort: 100 * ((gProf - 1) * raw + comfortNudge),
    },
  };
}
