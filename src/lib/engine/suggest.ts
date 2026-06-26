import type {
  AttributeTable,
  ChampionAttributes,
  LaneMetaEntry,
  MetaSnapshot,
  Position,
} from "@/lib/types";
import { laneKey } from "@/lib/types";
import type {
  Archetype,
  CandidateTag,
  DraftInput,
  RolePool,
  ScoredCandidate,
  SuggestionResponse,
} from "./types";
import { inputRoles } from "./types";
import {
  archetypeOf,
  compGaps,
  compWarnings,
  counterArchetypes,
  recommendArchetype,
  selectAnchor,
  teamVector,
} from "./comp";
import { combine, computeTerms, type TermResult } from "./score";
import { ARCHETYPE_SHORT, MASTERY_FULL, MASTERY_W, stageFor } from "./weights";

export interface SuggestOptions {
  /** championKey → display name, for human-readable reasons. */
  names?: Record<string, string>;
}

export function suggest(
  input: DraftInput,
  snap: MetaSnapshot | null,
  attrs: AttributeTable,
  opts: SuggestOptions = {},
): SuggestionResponse {
  const ourKeys = input.ourPicks.map((p) => p.championKey);
  const enemyKeys = input.enemyPicks.map((p) => p.championKey);

  const vector = teamVector(ourKeys, attrs);
  const ourArch = archetypeOf(ourKeys, attrs);
  const enemyArch = enemyKeys.length ? archetypeOf(enemyKeys, attrs) : null;

  // The "suggested comp", and the archetype we actually score toward: an explicit
  // preference wins; "AUTO" follows the recommendation; anything else disables it.
  const recommend = recommendArchetype(ourArch, enemyArch, vector);
  const pref = input.preferredArchetype ?? null;
  const targetArchetype: Archetype | null =
    pref === "AUTO" ? recommend.archetype : pref;
  const targetShort = targetArchetype ? ARCHETYPE_SHORT[targetArchetype] : null;

  const enemyCount = input.enemyPicks.length;
  const stage = stageFor(enemyCount);
  const phase = enemyCount > 0 ? "counter" : "blind";

  const used = new Set<number>([...input.bans, ...ourKeys, ...enemyKeys]);
  const roles = inputRoles(input);

  // Score every (champion, role) across all open roles, then keep the best role
  // per champion. The pick-order is flexible: the engine decides which role to
  // fill now via the timing term, rather than always filling top first.
  const best = new Map<number, ScoredCandidate>();
  const flex = new Map<number, Set<Position>>();

  for (const role of roles) {
    const { pool, proficiency, mastery } = roleResources(input, role, roles.length);
    const hasPool = !!(pool && pool.length);
    const candidates = candidatesForRole(role, pool, used, snap, attrs);

    for (const key of candidates) {
      let seen = flex.get(key);
      if (!seen) flex.set(key, (seen = new Set()));
      seen.add(role);

      const terms = computeTerms(
        key,
        role,
        input,
        snap,
        attrs,
        vector,
        ourArch,
        enemyArch,
        targetArchetype,
      );
      // Comfort applies only to champions actually in the player's pool (the ones
      // they play). A pool champ is gated by its proficiency and gets a mastery
      // bonus; everything else is shown but never ranked above a played champ.
      const prof = proficiency?.[String(key)];
      const inPoolChamp = prof !== undefined;
      const masteryPts = mastery?.[String(key)] ?? 0;
      const proficiencyVal = prof ?? 0;
      const gProf = hasPool ? 0.5 + 0.5 * proficiencyVal : 1.0;
      const comfortNudge =
        hasPool && inPoolChamp
          ? 0.02 * Math.max(0, proficiencyVal - 0.8) +
            MASTERY_W * Math.min(1, masteryPts / MASTERY_FULL)
          : 0;
      const { display, contributions } = combine(
        terms,
        stage,
        gProf,
        comfortNudge,
      );

      const prev = best.get(key);
      if (!prev || display > prev.display) {
        const lane = snap?.laneMeta[laneKey(key, role)];
        const kit = buildTags(
          attrs[String(key)],
          terms,
          enemyCount === 0,
          targetShort,
          opts.names,
        );
        best.set(key, {
          championKey: key,
          position: role,
          display,
          proficiency: proficiencyVal,
          inPool: inPoolChamp,
          mastery: masteryPts,
          blindSafe: terms.blindSafe,
          flexRoles: [], // filled in after all roles are scored
          tier: lane?.tier ?? null,
          tags: mergeCardTags(kit, metaTags(lane)),
          contributions,
          reasons: buildReasons(terms, opts.names),
          matchupDetail: terms.matchupDetail,
          synergyDetail: terms.synergyDetail,
        });
      }
    }
  }

  const scored = [...best.values()].map((c) => ({
    ...c,
    flexRoles: orderRoles(flex.get(c.championKey)),
  }));
  // Played (in-pool) champions always rank above unplayed ones; within each group
  // by score, then by mastery so the champs you've invested in surface first.
  scored.sort((a, b) => {
    if (a.inPool !== b.inPool) return a.inPool ? -1 : 1;
    if (b.display !== a.display) return b.display - a.display;
    return b.mastery - a.mastery;
  });
  const top = scored.slice(0, input.topN ?? 12);

  const gaps = compGaps(vector);
  const { warnings, rpsNote } = compWarnings(vector, ourArch, enemyArch);

  // "Their comp → go X / Y" advice, once the enemy read is confident (≥2 picks).
  const enemyPlan =
    enemyArch && enemyCount >= 2
      ? {
          archetype: enemyArch.primary,
          counters: counterArchetypes(enemyArch.primary),
        }
      : null;

  // The win-condition anchor for the active plan — chosen from the full scored
  // list (not just the visible top N) so an off-screen key pick still surfaces.
  const anchor = targetArchetype
    ? selectAnchor(targetArchetype, scored, input.ourPicks, attrs)
    : null;

  return {
    openRoles: roles,
    stage,
    phase,
    candidates: top,
    comp: {
      vector,
      ourArchetype: ourArch,
      enemyArchetype: enemyArch,
      gaps,
      warnings,
      rpsNote,
      recommendedArchetype: recommend.archetype,
      recommendReason: recommend.reason,
      targetArchetype,
      anchor,
      enemyPlan,
    },
    patch: snap?.patch ?? null,
    degraded: !snap,
  };
}

/** Resolve the candidate pool + proficiency + mastery for a role (per-role, with
 *  the single-role fields as a back-compat fallback). */
function roleResources(
  input: DraftInput,
  role: Position,
  roleCount: number,
): Pick<RolePool, "pool" | "proficiency" | "mastery"> {
  const rd = input.roleData?.find((d) => d.role === role);
  if (rd)
    return { pool: rd.pool ?? null, proficiency: rd.proficiency, mastery: rd.mastery };
  if (roleCount === 1)
    return {
      pool: input.pool ?? null,
      proficiency: input.proficiency,
      mastery: input.mastery,
    };
  return { pool: null, proficiency: undefined, mastery: undefined };
}

/** Every champion playable at the role (meta champs, else the attribute table),
 *  plus the player's pool champs — we always show the full set of options and let
 *  comfort/mastery + the played-first sort decide the order. */
function candidatesForRole(
  role: Position,
  pool: number[] | null | undefined,
  used: Set<number>,
  snap: MetaSnapshot | null,
  attrs: AttributeTable,
): number[] {
  const set = new Set<number>();
  if (snap) {
    for (const e of Object.values(snap.laneMeta))
      if (e.position === role && !used.has(e.championKey)) set.add(e.championKey);
  } else {
    for (const a of Object.values(attrs))
      if (a.positions.includes(role) && !used.has(a.championKey))
        set.add(a.championKey);
  }
  // Ensure the player's pool champs for this role are present even if the snapshot
  // lacks lane data for them.
  if (pool)
    for (const k of pool)
      if (!used.has(k) && playableAt(k, role, snap, attrs)) set.add(k);
  return [...set];
}

const ROLE_ORDER: Position[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
function orderRoles(set: Set<Position> | undefined): Position[] {
  if (!set) return [];
  return ROLE_ORDER.filter((r) => set.has(r));
}

/** Stat-driven badges from the OP.GG lane-meta row: pick/ban priority and the
 *  rank trend vs last patch. (Tier is surfaced separately as `tier`.) */
function metaTags(lane: LaneMetaEntry | undefined): CandidateTag[] {
  if (!lane) return [];
  const out: CandidateTag[] = [];

  // Pick/ban priority — one tag, most salient first.
  if (lane.banrate >= 0.12)
    out.push({
      kind: "priority",
      label: "High-ban",
      detail: `Banned ~${Math.round(lane.banrate * 100)}% of games`,
    });
  else if (lane.pickrate >= 0.08)
    out.push({
      kind: "priority",
      label: "Popular",
      detail: `Picked ~${Math.round(lane.pickrate * 100)}% of games`,
    });
  else if (lane.pickrate > 0 && lane.pickrate <= 0.008)
    out.push({
      kind: "priority",
      label: "Off-meta",
      detail: "Rarely played — a pocket pick",
    });

  // Trend vs last patch (rank number down = climbing).
  const prev = lane.rankPrevPatch;
  if (prev && lane.rank) {
    const d = prev - lane.rank;
    if (d >= 8)
      out.push({ kind: "trend", label: "Rising ▲", detail: `Up ${d} ranks since last patch` });
    else if (d <= -8)
      out.push({ kind: "trend", label: "Falling ▼", detail: `Down ${-d} ranks since last patch` });
  }
  return out;
}

/** Merge kit tags (counter/blind first) with the stat tags, capped for the card. */
function mergeCardTags(kit: CandidateTag[], meta: CandidateTag[]): CandidateTag[] {
  const lead = kit.filter((t) => t.kind === "counter" || t.kind === "safe");
  const rest = kit.filter((t) => t.kind !== "counter" && t.kind !== "safe");
  return [...lead, ...meta, ...rest].slice(0, 5);
}

function playableAt(
  key: number,
  role: Position,
  snap: MetaSnapshot | null,
  attrs: AttributeTable,
): boolean {
  if (snap?.laneMeta[laneKey(key, role)]) return true;
  const a = attrs[String(key)];
  return !!a && a.positions.includes(role);
}

/** Glanceable trait badges for a card: a strong-counter tag (draft-aware) plus the
 *  champion's salient kit traits (CC, engage, frontline, scaling, damage type). */
function buildTags(
  a: ChampionAttributes | undefined,
  t: TermResult,
  blindPhase: boolean,
  targetShort: string | null,
  names?: Record<string, string>,
): CandidateTag[] {
  const tags: CandidateTag[] = [];

  // Strongest favorable matchup among known enemies.
  const strong = [...t.matchupDetail]
    .filter((m) => m.delta >= 0.03)
    .sort((x, y) => y.delta - x.delta)[0];
  if (strong) {
    const nm = names?.[String(strong.vsKey)] ?? "lane";
    tags.push({
      kind: "counter",
      label: `Counters ${nm}`,
      detail: `Favored vs ${nm} (+${Math.round(strong.delta * 100)}%)`,
    });
  }
  // "Good blind" — only meaningful before enemies are known. OP.GG charts every
  // champ's worst counters, so a pure matchup-floor (`blindSafe`) is almost never
  // true; treat a champ that's simply strong at its role (≥~52% WR) as a fine
  // first pick too.
  if (blindPhase && (t.blindSafe || t.base >= 0.02))
    tags.push({
      kind: "safe",
      label: "Good blind",
      detail: t.blindSafe
        ? "No scary worst-case matchup — safe to show early"
        : "Strong at this role — reasonable to first-pick",
    });
  // Fits the chosen / suggested game plan.
  if (targetShort && t.target > 0)
    tags.push({
      kind: "target",
      label: `${targetShort} plan`,
      detail: t.targetReason ?? `Fits the ${targetShort} game plan`,
    });

  if (a) {
    if (a.cc.type === "HARD")
      tags.push({ kind: "cc", label: "Hard CC", detail: "Reliable lockdown" });
    else if (a.cc.type === "SOFT" && a.cc.severity >= 2)
      tags.push({ kind: "cc", label: "CC", detail: "Some crowd control" });
    if (a.isEngage)
      tags.push({ kind: "engage", label: "Engage", detail: "Can start fights" });
    if (a.isFrontline)
      tags.push({
        kind: "frontline",
        label: "Frontline",
        detail: "Soaks damage up front",
      });
    if (a.hypercarry)
      tags.push({
        kind: "scaling",
        label: "Hypercarry",
        detail: "Wins the game if it scales",
      });
    else if (a.scaling === "LATE")
      tags.push({ kind: "scaling", label: "Scales", detail: "Strong late game" });
    if (a.isPeel)
      tags.push({ kind: "peel", label: "Peel", detail: "Protects the carry" });
    if (a.teamfightRoles.includes("POKE"))
      tags.push({ kind: "poke", label: "Poke", detail: "Pokes from range" });
    if (a.damageType === "AP") tags.push({ kind: "ap", label: "AP" });
    else if (a.damageType === "AD") tags.push({ kind: "ad", label: "AD" });
  }

  return tags.slice(0, 4);
}

function buildReasons(
  t: TermResult,
  names?: Record<string, string>,
): string[] {
  const nm = (k: number) => names?.[String(k)] ?? `#${k}`;
  const out: string[] = [];

  const byMag = [...t.matchupDetail].sort(
    (a, b) => Math.abs(b.delta) - Math.abs(a.delta),
  );
  for (const m of byMag.slice(0, 2)) {
    const pct = Math.round(m.delta * 100);
    out.push(
      m.delta >= 0
        ? `Good vs ${nm(m.vsKey)} (+${pct}%)`
        : `Weak vs ${nm(m.vsKey)} (${pct}%)`,
    );
  }
  if (t.targetReason) out.push(t.targetReason);
  for (const r of t.compReasons) out.push(r);
  if (t.timingReason) out.push(t.timingReason);
  if (t.blindSafe) out.push("Safe blind pick");

  return out.slice(0, 4);
}
