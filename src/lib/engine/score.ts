import type { AttributeTable, MetaSnapshot, Position } from "@/lib/types";
import { laneKey } from "@/lib/types";
import type { ArchetypeResult, DraftInput, Stage, TeamVector } from "./types";
import { CLAMP, STAGE_WEIGHTS } from "./weights";
import { compNeed } from "./comp";

const clampSym = (x: number, c: number) => Math.max(-c, Math.min(c, x));

export interface TermResult {
  base: number;
  matchup: number;
  synergy: number;
  comp: number;
  blind: number;
  matchupDetail: { vsKey: number; delta: number }[];
  synergyDetail: { withKey: number; delta: number }[];
  compReasons: string[];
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

  // T_blind — 10th-percentile matchup safety (only meaningful with data)
  const wrs = muList.map((m) => m.winrate).sort((a, b) => a - b);
  let blind = 0;
  let blindSafe = false;
  if (wrs.length >= 3) {
    const p10 = percentile(wrs, 0.1);
    blind = clampSym(p10 - 0.47, CLAMP.blind);
    blindSafe = p10 >= 0.48;
  }

  return {
    base,
    matchup,
    synergy,
    comp: cn.bonus,
    blind,
    matchupDetail,
    synergyDetail,
    compReasons: cn.reasons,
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
    blind: number;
  };
}

/** Apply stage weights + proficiency gate; emit display score and per-term
 *  contributions in percentage points (sum + 50 ≈ display). */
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
    w.blind * t.blind;
  const score = gProf * raw + comfortNudge;
  const display = Math.max(0, Math.min(100, 50 + 100 * score));
  return {
    display,
    contributions: {
      base: 100 * gProf * w.base * t.base,
      matchup: 100 * gProf * w.matchup * t.matchup,
      synergy: 100 * gProf * w.synergy * t.synergy,
      comp: 100 * gProf * w.comp * t.comp,
      blind: 100 * gProf * w.blind * t.blind,
    },
  };
}
