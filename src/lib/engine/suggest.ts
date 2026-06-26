import type { AttributeTable, MetaSnapshot, Position } from "@/lib/types";
import { laneKey } from "@/lib/types";
import type {
  DraftInput,
  ScoredCandidate,
  SuggestionResponse,
} from "./types";
import { archetypeOf, compGaps, compWarnings, teamVector } from "./comp";
import { combine, computeTerms, type TermResult } from "./score";
import { stageFor } from "./weights";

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

  const enemyCount = input.enemyPicks.length;
  const stage = stageFor(enemyCount);
  const phase = enemyCount > 0 ? "counter" : "blind";

  const used = new Set<number>([...input.bans, ...ourKeys, ...enemyKeys]);

  let candidates: number[];
  if (input.pool && input.pool.length) {
    // Restrict the player's (global) pool to champions playable at the open role.
    const roleFiltered = input.pool.filter(
      (k) => !used.has(k) && playableAt(k, input.openRole, snap, attrs),
    );
    candidates =
      roleFiltered.length > 0
        ? roleFiltered
        : input.pool.filter((k) => !used.has(k)); // fallback if positions unknown
  } else if (snap) {
    candidates = Object.values(snap.laneMeta)
      .filter((e) => e.position === input.openRole)
      .map((e) => e.championKey)
      .filter((k) => !used.has(k));
  } else {
    candidates = Object.values(attrs)
      .filter((a) => a.positions.includes(input.openRole))
      .map((a) => a.championKey)
      .filter((k) => !used.has(k));
  }
  candidates = [...new Set(candidates)];

  const usePool = !!(input.pool && input.pool.length);
  const scored: ScoredCandidate[] = candidates.map((key) => {
    const terms = computeTerms(
      key,
      input.openRole,
      input,
      snap,
      attrs,
      vector,
      ourArch,
      enemyArch,
    );
    const prof = input.proficiency?.[String(key)];
    const proficiency = prof ?? (usePool ? 0.35 : 1.0);
    const gProf = usePool ? 0.5 + 0.5 * proficiency : 1.0;
    const comfortNudge = usePool ? 0.02 * Math.max(0, proficiency - 0.8) : 0;
    const { display, contributions } = combine(terms, stage, gProf, comfortNudge);
    return {
      championKey: key,
      position: input.openRole,
      display,
      proficiency,
      inPool: usePool,
      blindSafe: terms.blindSafe,
      contributions,
      reasons: buildReasons(terms, opts.names),
      matchupDetail: terms.matchupDetail,
      synergyDetail: terms.synergyDetail,
    };
  });

  scored.sort((a, b) => b.display - a.display);
  const top = scored.slice(0, input.topN ?? 12);

  const gaps = compGaps(vector);
  const { warnings, rpsNote } = compWarnings(vector, ourArch, enemyArch);

  return {
    openRole: input.openRole,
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
    },
    patch: snap?.patch ?? null,
    degraded: !snap,
  };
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
  for (const r of t.compReasons) out.push(r);
  if (t.blindSafe) out.push("Safe blind pick");

  return out.slice(0, 4);
}
