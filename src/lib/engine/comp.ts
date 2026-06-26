import type {
  AttributeTable,
  ChampionAttributes,
  DamageType,
} from "@/lib/types";
import type { Archetype, ArchetypeResult, TeamVector } from "./types";
import { ARCHETYPES } from "./types";
import { ARCHETYPE_LABEL, RPS, SUBCLASS_AFFINITY } from "./weights";
import { CLAMP } from "./weights";

const CARRY_SUBCLASSES = new Set([
  "Marksman",
  "Burst",
  "Battlemage",
  "Artillery",
  "Assassin",
  "Skirmisher",
]);

function damagePoint(dt: DamageType): { ad: number; ap: number } {
  if (dt === "AD") return { ad: 1, ap: 0 };
  if (dt === "AP") return { ad: 0, ap: 1 };
  return { ad: 0.5, ap: 0.5 }; // BOTH / UNKNOWN
}

function ccPoints(a: ChampionAttributes): number {
  if (a.cc.type === "HARD") return a.cc.severity * 2;
  if (a.cc.type === "SOFT") return a.cc.severity;
  return 0;
}

export function teamVector(
  keys: number[],
  attrs: AttributeTable,
): TeamVector {
  let ad = 0,
    ap = 0,
    frontline = 0,
    engage = 0,
    peel = 0,
    cc = 0,
    carries = 0,
    size = 0;
  let hasHypercarry = false;
  for (const k of keys) {
    const a = attrs[String(k)];
    if (!a) continue;
    size++;
    const dp = damagePoint(a.damageType);
    ad += dp.ad;
    ap += dp.ap;
    if (a.isFrontline) frontline++;
    if (a.isEngage) engage++;
    if (a.isPeel) peel++;
    cc += ccPoints(a);
    if (a.hypercarry) hasHypercarry = true;
    if (CARRY_SUBCLASSES.has(a.subclass)) carries++;
  }
  const total = ad + ap;
  return {
    adShare: total ? ad / total : 0.5,
    apShare: total ? ap / total : 0.5,
    frontline,
    engage,
    peel,
    ccScore: cc,
    hasHypercarry,
    damageDealers: carries,
    size,
  };
}

export function archetypeOf(
  keys: number[],
  attrs: AttributeTable,
): ArchetypeResult {
  const scores: Record<Archetype, number> = {
    ENGAGE: 0,
    PROTECT: 0,
    POKE: 0,
    PICK: 0,
    SPLIT: 0,
  };
  for (const k of keys) {
    const a = attrs[String(k)];
    if (!a) continue;
    const aff = SUBCLASS_AFFINITY[a.subclass];
    for (const arch of ARCHETYPES) {
      scores[arch] += aff[arch] ?? 0;
    }
  }
  const sorted = [...ARCHETYPES].sort((x, y) => scores[y] - scores[x]);
  return {
    primary: sorted[0],
    secondary: scores[sorted[1]] > 0 ? sorted[1] : null,
    coherence: scores[sorted[0]] - scores[sorted[1]],
    scores,
  };
}

export interface CompNeed {
  bonus: number; // 0..CLAMP.comp
  reasons: string[];
}

/** Marginal comp value of adding `cand` to a team with the given vector. */
export function compNeed(
  cand: ChampionAttributes,
  vector: TeamVector,
  ourArch: ArchetypeResult,
  enemyArch: ArchetypeResult | null,
): CompNeed {
  let bonus = 0;
  const reasons: string[] = [];
  const givesAP = cand.damageType === "AP" || cand.damageType === "BOTH";
  const givesAD = cand.damageType === "AD" || cand.damageType === "BOTH";

  if (vector.size >= 1) {
    if (vector.apShare < 0.25 && givesAP) {
      bonus += (0.25 - vector.apShare) * 0.12;
      reasons.push("Adds missing AP damage");
    }
    if (vector.adShare < 0.25 && givesAD) {
      bonus += (0.25 - vector.adShare) * 0.12;
      reasons.push("Adds missing AD damage");
    }
  }
  if (cand.isFrontline) {
    if (vector.frontline === 0) {
      bonus += 0.03;
      reasons.push("Provides a frontline");
    } else if (vector.frontline === 1) {
      bonus += 0.012;
    }
  }
  if (cand.isEngage && vector.engage === 0) {
    bonus += 0.02;
    reasons.push("Provides engage");
  }
  if (cand.cc.type === "HARD" && vector.ccScore < 3) {
    bonus += Math.min(0.015, 0.005 * cand.cc.severity);
    reasons.push("Adds hard CC");
  }
  if (cand.hypercarry && !vector.hasHypercarry) {
    bonus += 0.015;
    reasons.push("Adds a scaling carry");
  }

  // Archetype fit vs enemy (small): does the champ push us toward a comp that
  // beats the enemy's?
  if (enemyArch) {
    const aff = SUBCLASS_AFFINITY[cand.subclass];
    let bestArch: Archetype | null = null;
    let bestW = 0;
    for (const arch of ARCHETYPES) {
      const w = aff[arch] ?? 0;
      if (w > bestW) {
        bestW = w;
        bestArch = arch;
      }
    }
    if (bestArch && RPS[bestArch][enemyArch.primary] > 0.2) {
      bonus += 0.01;
      reasons.push(`Comp angle counters enemy ${ARCHETYPE_LABEL[enemyArch.primary]}`);
    }
  }

  return { bonus: Math.min(CLAMP.comp, Math.max(0, bonus)), reasons };
}

/** Gaps in our current (partial) comp — for the UI status panel. */
export function compGaps(vector: TeamVector): string[] {
  const gaps: string[] = [];
  if (vector.size === 0) return gaps;
  if (vector.apShare < 0.2) gaps.push("NEED_AP");
  if (vector.adShare < 0.2) gaps.push("NEED_AD");
  if (vector.frontline === 0) gaps.push("NEED_FRONTLINE");
  if (vector.engage === 0) gaps.push("NEED_ENGAGE");
  if (vector.ccScore < 3) gaps.push("NEED_CC");
  if (!vector.hasHypercarry) gaps.push("NEED_SCALING");
  return gaps;
}

export function compWarnings(
  vector: TeamVector,
  ourArch: ArchetypeResult,
  enemyArch: ArchetypeResult | null,
): { warnings: string[]; rpsNote: string | null } {
  const warnings: string[] = [];
  if (vector.damageDealers >= 3 && vector.apShare < 0.15)
    warnings.push("ALL_AD_WARNING");
  if (vector.damageDealers >= 3 && vector.adShare < 0.15)
    warnings.push("ALL_AP_WARNING");
  if (vector.size >= 4 && vector.frontline === 0) warnings.push("NO_FRONTLINE");
  if (vector.size >= 4 && vector.engage === 0 && ourArch.primary === "ENGAGE")
    warnings.push("NO_ENGAGE");

  let rpsNote: string | null = null;
  if (enemyArch && vector.size >= 3) {
    const fav = RPS[ourArch.primary][enemyArch.primary];
    if (fav <= -0.3) {
      warnings.push("COUNTERED_BY_ENEMY_COMP");
      rpsNote = `Our ${ARCHETYPE_LABEL[ourArch.primary]} is weak into enemy ${ARCHETYPE_LABEL[enemyArch.primary]}`;
    } else if (fav >= 0.3) {
      rpsNote = `Our ${ARCHETYPE_LABEL[ourArch.primary]} is favored into enemy ${ARCHETYPE_LABEL[enemyArch.primary]}`;
    }
  }
  return { warnings, rpsNote };
}
