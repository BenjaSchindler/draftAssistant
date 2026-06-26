import type {
  AttributeTable,
  ChampionAttributes,
  DamageType,
  Position,
} from "@/lib/types";
import type { AnchorPlan, Archetype, ArchetypeResult, TeamVector } from "./types";
import { ARCHETYPES } from "./types";
import { ARCHETYPE_LABEL, ARCHETYPE_SHORT, RPS, SUBCLASS_AFFINITY } from "./weights";
import { CLAMP, TARGET_K } from "./weights";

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

/** The "suggested comp": which archetype to aim for given the draft so far.
 *  Counters the enemy's read when known (via the RPS matrix, nudged toward the
 *  comp we're already building), otherwise leans into our emerging identity.
 *  Returns null when there's no meaningful signal yet (early blind pick). */
export function recommendArchetype(
  ourArch: ArchetypeResult,
  enemyArch: ArchetypeResult | null,
  vector: TeamVector,
): { archetype: Archetype | null; reason: string | null } {
  const ourMax = Math.max(0, ...ARCHETYPES.map((a) => ourArch.scores[a]));
  const lean = (a: Archetype) => (ourMax > 0 ? ourArch.scores[a] / ourMax : 0);

  if (enemyArch) {
    // Best RPS counter to the enemy's primary, tie-broken toward what we have.
    let best = ARCHETYPES[0];
    let bestScore = -Infinity;
    for (const a of ARCHETYPES) {
      const s = RPS[a][enemyArch.primary] + 0.5 * lean(a);
      if (s > bestScore) {
        bestScore = s;
        best = a;
      }
    }
    const reason =
      RPS[best][enemyArch.primary] > 0.15
        ? `Counters enemy ${ARCHETYPE_LABEL[enemyArch.primary]}`
        : `Holds up into enemy ${ARCHETYPE_LABEL[enemyArch.primary]}`;
    return { archetype: best, reason };
  }

  // No enemy read yet — suggest our emerging identity once it has taken shape.
  if (vector.size >= 2 && ourMax > 0) {
    return {
      archetype: ourArch.primary,
      reason: `Leaning into your ${ARCHETYPE_LABEL[ourArch.primary]}`,
    };
  }
  return { archetype: null, reason: null };
}

/** The archetypes that beat `enemy` on the RPS matrix, strongest first
 *  (favorability ≥ 0.15), capped to `max`. This is the "their comp → go X or Y"
 *  advice. Every archetype has at least one counter, so the result is non-empty. */
export function counterArchetypes(enemy: Archetype, max = 2): Archetype[] {
  return ARCHETYPES.filter((a) => RPS[a][enemy] >= 0.15)
    .sort((x, y) => RPS[y][enemy] - RPS[x][enemy])
    .slice(0, max);
}

/** Marginal value of `cand` toward a chosen game-plan archetype (the `T_target`
 *  term): the candidate's subclass→archetype affinity, scaled and clamped. */
export function targetFit(
  cand: ChampionAttributes,
  target: Archetype | null,
): { bonus: number; reason: string | null } {
  if (!target) return { bonus: 0, reason: null };
  const aff = SUBCLASS_AFFINITY[cand.subclass]?.[target] ?? 0;
  if (aff <= 0) return { bonus: 0, reason: null };
  return {
    bonus: Math.min(CLAMP.target, aff * TARGET_K),
    reason: `Fits the ${ARCHETYPE_SHORT[target]} game plan`,
  };
}

/** Per-archetype "win condition": the kit that defines the plan, and a label.
 *  Used to pick the anchor champion the draft should be built around. */
const ANCHOR: Record<
  Archetype,
  { label: string; pred: (a: ChampionAttributes) => boolean }
> = {
  ENGAGE: {
    label: "Engage / fight-starter",
    pred: (a) => a.isEngage || a.subclass === "Vanguard",
  },
  PROTECT: { label: "Hypercarry to protect", pred: (a) => a.hypercarry },
  POKE: {
    label: "Poke / siege threat",
    pred: (a) =>
      a.teamfightRoles.includes("POKE") ||
      a.subclass === "Artillery" ||
      a.subclass === "Battlemage",
  },
  PICK: {
    label: "Pick / catch threat",
    pred: (a) =>
      a.subclass === "Catcher" ||
      a.subclass === "Assassin" ||
      a.teamfightRoles.includes("CATCH"),
  },
  SPLIT: {
    label: "Split-push threat",
    pred: (a) => a.subclass === "Skirmisher" || a.subclass === "Juggernaut",
  },
};

/** The win-condition pick for a chosen game plan: the best still-available
 *  champion that embodies the archetype (across the scored candidates), the role
 *  to play it in, and backups. If we've already locked a champion that fulfils the
 *  plan it's reported as `secured`. `scored` must be sorted best-first. */
export function selectAnchor(
  archetype: Archetype,
  scored: { championKey: number; position: Position; display: number }[],
  ourPicks: { championKey: number; position?: Position | null }[],
  attrs: AttributeTable,
): AnchorPlan {
  const { label, pred } = ANCHOR[archetype];
  const has = (key: number) => {
    const a = attrs[String(key)];
    return !!a && pred(a);
  };

  const qualifying = scored.filter((c) => has(c.championKey));
  const backup = (c: { championKey: number; position: Position }) => ({
    championKey: c.championKey,
    role: c.position,
  });
  const secured = ourPicks.find((p) => has(p.championKey));
  if (secured) {
    return {
      archetype,
      label,
      role: secured.position ?? null,
      primary: secured.championKey,
      alternatives: qualifying.slice(0, 3).map(backup),
      secured: true,
    };
  }
  const primary = qualifying[0] ?? null;
  return {
    archetype,
    label,
    role: primary?.position ?? null,
    primary: primary?.championKey ?? null,
    alternatives: qualifying.slice(1, 4).map(backup),
    secured: false,
  };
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
