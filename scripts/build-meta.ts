// Build the per-patch meta snapshot from OP.GG MCP and store it in SQLite.
// Run: npm run build:meta   (uses the local tsx)
//
// Fetches lane tier lists (1 call/position) + per-champion analysis (matchups,
// synergies, damage type) for champions at/above a tier threshold, normalizes
// everything keyed by numeric champion id, and upserts one MetaSnapshot row.
import { getChampions, getLatestVersion, patchKey } from "@/lib/ddragon";
import { withOpggClient, callOpggTool } from "@/lib/opgg/mcpClient";
import { parseOpggResponse } from "@/lib/opgg/parse";
import {
  buildNameIndex,
  extractAnalysis,
  extractLaneMeta,
  toOpggPosition,
} from "@/lib/opgg/normalize";
import { putMetaSnapshot } from "@/lib/db/repositories";
import { POSITIONS, laneKey } from "@/lib/types";
import type {
  LaneMetaEntry,
  MatchupEntry,
  MetaSnapshot,
  Position,
  SynergyEntry,
  DamageType,
} from "@/lib/types";

const ANALYSIS_TIER_MAX = Number(process.env.ANALYSIS_TIER_MAX ?? 3);
const MAX_ANALYZE = Number(process.env.MAX_ANALYZE ?? 300);
const CONCURRENCY = Number(process.env.OPGG_CONCURRENCY ?? 4);

const ANALYSIS_FIELDS = [
  "champion",
  "data.damage_type",
  "data.summary.average_stats.{win_rate,pick_rate,ban_rate,tier}",
  "data.strong_counters[].{champion_id,win_rate,play}",
  "data.weak_counters[].{champion_id,win_rate,play}",
  "data.synergies.jungle[].{synergy_champion_id,win_rate,play}",
  "data.synergies.mid[].{synergy_champion_id,win_rate,play}",
  "data.synergies.adc[].{synergy_champion_id,win_rate,play}",
  "data.synergies.support[].{synergy_champion_id,win_rate,play}",
];

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, i: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function main() {
  const version = await getLatestVersion();
  const patch = patchKey(version);
  const champions = await getChampions(version);
  const index = buildNameIndex(champions);
  console.log(`Patch ${patch} (v${version}), ${champions.length} champions`);

  const laneMeta: Record<string, LaneMetaEntry> = {};
  const matchups: Record<string, MatchupEntry[]> = {};
  const synergies: Record<string, SynergyEntry[]> = {};
  const damageTypes: Record<string, DamageType> = {};
  const unmatchedLaneNames = new Set<string>();
  const analysisFailures: string[] = [];

  await withOpggClient(async (client) => {
    // 1) Lane tier lists — one call per position.
    for (const position of POSITIONS) {
      const opggPos = toOpggPosition(position);
      const res = await callOpggTool(client, "lol_list_lane_meta_champions", {
        position: opggPos,
        desired_output_fields: [
          `data.positions.${opggPos}[].{champion,win_rate,pick_rate,ban_rate,role_rate,kda,tier,rank,rank_prev,rank_prev_patch}`,
        ],
      });
      if (!res.text) {
        console.warn(`  lane meta ${position}: empty response`);
        continue;
      }
      const { entries, unmatched } = extractLaneMeta(
        parseOpggResponse(res.text),
        position,
        index,
      );
      for (const e of entries) laneMeta[laneKey(e.championKey, e.position)] = e;
      unmatched.forEach((n) => unmatchedLaneNames.add(n));
      console.log(`  lane meta ${position}: ${entries.length} champs`);
    }

    // 2) Choose the analysis set: each champion at its best (lowest-tier) lane.
    const best = new Map<number, { position: Position; tier: number; rank: number }>();
    for (const e of Object.values(laneMeta)) {
      const cur = best.get(e.championKey);
      if (!cur || e.tier < cur.tier || (e.tier === cur.tier && e.rank < cur.rank)) {
        best.set(e.championKey, { position: e.position, tier: e.tier, rank: e.rank });
      }
    }
    let analysisSet = [...best.entries()]
      .filter(([, b]) => b.tier <= ANALYSIS_TIER_MAX)
      .sort((a, b) => a[1].tier - b[1].tier || a[1].rank - b[1].rank)
      .map(([key, b]) => ({ key, position: b.position }));

    const skipped = analysisSet.length - Math.min(analysisSet.length, MAX_ANALYZE);
    analysisSet = analysisSet.slice(0, MAX_ANALYZE);
    console.log(
      `Analyzing ${analysisSet.length} champions (tier<=${ANALYSIS_TIER_MAX})` +
        (skipped > 0 ? `, SKIPPED ${skipped} over MAX_ANALYZE=${MAX_ANALYZE}` : ""),
    );

    // 3) Per-champion analysis (matchups + synergies + damage type).
    let done = 0;
    await mapLimit(analysisSet, CONCURRENCY, async ({ key, position }) => {
      const champion = index.upperSnakeByKey.get(key);
      if (!champion) return;
      try {
        const res = await callOpggTool(client, "lol_get_champion_analysis", {
          game_mode: "ranked",
          champion,
          position: toOpggPosition(position),
          desired_output_fields: ANALYSIS_FIELDS,
        });
        if (!res.text) throw new Error("empty response");
        const a = extractAnalysis(parseOpggResponse(res.text));
        if (a.matchups.length) matchups[laneKey(key, position)] = a.matchups;
        if (a.synergies.length) synergies[String(key)] = a.synergies;
        if (a.damageType !== "UNKNOWN") damageTypes[String(key)] = a.damageType;
      } catch (e) {
        analysisFailures.push(`${champion}: ${e instanceof Error ? e.message : e}`);
      } finally {
        if (++done % 25 === 0) console.log(`  analyzed ${done}/${analysisSet.length}`);
      }
    });
  });

  const snapshot: MetaSnapshot = {
    patch,
    version,
    fetchedAt: Date.now(),
    laneMeta,
    matchups,
    synergies,
    damageTypes,
    coverage: {
      positions: POSITIONS,
      laneMetaCount: Object.keys(laneMeta).length,
      analyzed: Object.keys(matchups).length,
      unmatchedLaneNames: [...unmatchedLaneNames],
      analysisFailures,
    },
  };
  putMetaSnapshot(snapshot);

  console.log("\n=== SNAPSHOT STORED ===");
  console.log(`patch=${patch} laneMeta=${snapshot.coverage.laneMetaCount} matchupSets=${snapshot.coverage.analyzed} synergySets=${Object.keys(synergies).length} damageTypes=${Object.keys(damageTypes).length}`);
  if (unmatchedLaneNames.size)
    console.log(`unmatched lane names (${unmatchedLaneNames.size}):`, [...unmatchedLaneNames].join(", "));
  if (analysisFailures.length)
    console.log(`analysis failures (${analysisFailures.length}):`, analysisFailures.slice(0, 10).join(" | "));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("BUILD-META FAILED:", e);
    process.exit(1);
  });
