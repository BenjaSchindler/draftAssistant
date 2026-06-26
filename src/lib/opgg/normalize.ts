import type {
  ChampionStatic,
  DamageType,
  LaneMetaEntry,
  MatchupEntry,
  Position,
  SynergyEntry,
} from "@/lib/types";
import type { OpggValue } from "./parse";

// ---- position mapping (OP.GG uses lowercase) ----
const POS_TO_OPGG: Record<Position, string> = {
  TOP: "top",
  JUNGLE: "jungle",
  MID: "mid",
  ADC: "adc",
  SUPPORT: "support",
};
export function toOpggPosition(p: Position): string {
  return POS_TO_OPGG[p];
}

// ---- champion name index (DDragon name <-> numeric key) ----
export interface NameIndex {
  byNormName: Map<string, number>; // "twistedfate" -> 4
  upperSnakeByKey: Map<number, string>; // 4 -> "TWISTED_FATE"
}

export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** OP.GG champion arg form, e.g. "Twisted Fate" -> "TWISTED_FATE", "Bel'Veth" -> "BELVETH". */
export function toUpperSnake(name: string): string {
  return name
    .toUpperCase()
    .replace(/['.]/g, "")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export function buildNameIndex(champions: ChampionStatic[]): NameIndex {
  const byNormName = new Map<string, number>();
  const upperSnakeByKey = new Map<number, string>();
  for (const c of champions) {
    byNormName.set(normalizeName(c.name), c.key);
    upperSnakeByKey.set(c.key, toUpperSnake(c.name));
  }
  return { byNormName, upperSnakeByKey };
}

// ---- safe navigation helpers ----
function obj(v: OpggValue | undefined): Record<string, OpggValue> | undefined {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, OpggValue>)
    : undefined;
}
function arr(v: OpggValue | undefined): OpggValue[] {
  return Array.isArray(v) ? v : [];
}
function num(v: OpggValue | undefined, fallback = 0): number {
  return typeof v === "number" && !Number.isNaN(v) ? v : fallback;
}

// ---- lane meta extraction ----
export function extractLaneMeta(
  parsed: OpggValue,
  position: Position,
  index: NameIndex,
): { entries: LaneMetaEntry[]; unmatched: string[] } {
  const root = obj(parsed);
  const positions = obj(obj(root?.data)?.positions);
  // Prefer the requested position; fall back to the first array present.
  let rows = arr(positions?.[toOpggPosition(position)]);
  if (rows.length === 0 && positions) {
    for (const v of Object.values(positions)) {
      if (Array.isArray(v)) {
        rows = v;
        break;
      }
    }
  }

  const entries: LaneMetaEntry[] = [];
  const unmatched: string[] = [];
  for (const r of rows) {
    const row = obj(r);
    if (!row) continue;
    const name = typeof row.champion === "string" ? row.champion : "";
    const key = index.byNormName.get(normalizeName(name));
    if (key === undefined) {
      if (name) unmatched.push(name);
      continue;
    }
    entries.push({
      championKey: key,
      position,
      winrate: num(row.win_rate),
      pickrate: num(row.pick_rate),
      banrate: num(row.ban_rate),
      roleRate: num(row.role_rate),
      kda: num(row.kda),
      tier: num(row.tier, 5),
      rank: num(row.rank, 999),
      rankPrev: num(row.rank_prev, 0) || undefined,
      rankPrevPatch: num(row.rank_prev_patch, 0) || undefined,
    });
  }
  return { entries, unmatched };
}

// ---- champion analysis extraction (matchups + synergies + damage type) ----
export interface AnalysisResult {
  damageType: DamageType;
  matchups: MatchupEntry[];
  synergies: SynergyEntry[];
}

function damageType(v: OpggValue | undefined): DamageType {
  const s = typeof v === "string" ? v.toUpperCase() : "";
  return s === "AD" || s === "AP" || s === "BOTH" ? (s as DamageType) : "UNKNOWN";
}

function dedupByKey<T extends { play: number }>(
  rows: Array<{ k: number; row: T }>,
): T[] {
  const best = new Map<number, T>();
  for (const { k, row } of rows) {
    const prev = best.get(k);
    if (!prev || row.play > prev.play) best.set(k, row);
  }
  return [...best.values()];
}

export function extractAnalysis(parsed: OpggValue): AnalysisResult {
  const data = obj(obj(parsed)?.data);

  // matchups: weak_counters → my WR directly; strong_counters → 1 - their WR.
  const matchupRows: Array<{ k: number; row: MatchupEntry }> = [];
  for (const r of arr(data?.weak_counters)) {
    const row = obj(r);
    if (!row) continue;
    const k = num(row.champion_id, -1);
    if (k < 0) continue;
    matchupRows.push({
      k,
      row: { vsKey: k, winrate: num(row.win_rate), play: num(row.play) },
    });
  }
  for (const r of arr(data?.strong_counters)) {
    const row = obj(r);
    if (!row) continue;
    const k = num(row.champion_id, -1);
    if (k < 0) continue;
    matchupRows.push({
      k,
      row: { vsKey: k, winrate: 1 - num(row.win_rate, 0.5), play: num(row.play) },
    });
  }

  // synergies: data.synergies is an object of per-position arrays.
  const synRows: Array<{ k: number; row: SynergyEntry }> = [];
  const syn = obj(data?.synergies);
  if (syn) {
    for (const v of Object.values(syn)) {
      for (const r of arr(v)) {
        const row = obj(r);
        if (!row) continue;
        const k = num(row.synergy_champion_id, -1);
        if (k < 0) continue;
        synRows.push({
          k,
          row: { withKey: k, winrate: num(row.win_rate), play: num(row.play) },
        });
      }
    }
  }

  return {
    damageType: damageType(data?.damage_type),
    matchups: dedupByKey(matchupRows),
    synergies: dedupByKey(synRows),
  };
}
