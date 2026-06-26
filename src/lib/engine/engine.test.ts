import { describe, it, expect } from "vitest";
import { suggest } from "./suggest";
import { laneKey } from "@/lib/types";
import type {
  AttributeTable,
  ChampionAttributes,
  LaneMetaEntry,
  MetaSnapshot,
} from "@/lib/types";

function attr(key: number, over: Partial<ChampionAttributes>): ChampionAttributes {
  return {
    championKey: key,
    id: `C${key}`,
    name: `C${key}`,
    subclass: "Skirmisher",
    positions: ["MID"],
    damageType: "AD",
    teamfightRoles: ["BACKLINE_DPS"],
    cc: { type: "NONE", severity: 0 },
    scaling: "MID",
    hypercarry: false,
    range: "MELEE",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    ...over,
  };
}

function lane(key: number, winrate: number): LaneMetaEntry {
  return {
    championKey: key,
    position: "MID",
    winrate,
    pickrate: 0.05,
    banrate: 0.02,
    roleRate: 0.9,
    kda: 2,
    tier: 2,
    rank: key,
  };
}

const attrs: AttributeTable = {
  "1": attr(1, { subclass: "Burst", damageType: "AP", name: "ApMid" }),
  "2": attr(2, { subclass: "Assassin", damageType: "AD", name: "AdMid" }),
  "99": attr(99, { subclass: "Assassin", damageType: "AD", name: "EnemyMid" }),
  "10": attr(10, { subclass: "Marksman", damageType: "AD", positions: ["ADC"] }),
  "11": attr(11, {
    subclass: "Juggernaut",
    damageType: "AD",
    positions: ["TOP"],
    isFrontline: true,
  }),
};

const snap: MetaSnapshot = {
  patch: "test",
  version: "test",
  fetchedAt: 0,
  laneMeta: { [laneKey(1, "MID")]: lane(1, 0.5), [laneKey(2, "MID")]: lane(2, 0.5) },
  matchups: {
    [laneKey(1, "MID")]: [
      { vsKey: 99, winrate: 0.58, play: 100 },
      { vsKey: 50, winrate: 0.5, play: 50 },
      { vsKey: 51, winrate: 0.49, play: 50 },
    ],
    [laneKey(2, "MID")]: [
      { vsKey: 99, winrate: 0.5, play: 100 },
      { vsKey: 50, winrate: 0.5, play: 50 },
      { vsKey: 51, winrate: 0.5, play: 50 },
    ],
  },
  synergies: {},
  damageTypes: { "1": "AP", "2": "AD" },
  coverage: {
    positions: ["MID"],
    laneMetaCount: 2,
    analyzed: 2,
    unmatchedLaneNames: [],
    analysisFailures: [],
  },
};

describe("engine.suggest", () => {
  it("ranks a hard counter above a neutral pick when the enemy laner is known", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [{ championKey: 99, position: "MID" }], bans: [], openRole: "MID" },
      snap,
      attrs,
    );
    const ids = res.candidates.map((c) => c.championKey);
    expect(res.stage).toBe("B");
    expect(res.phase).toBe("counter");
    expect(ids.indexOf(1)).toBeLessThan(ids.indexOf(2)); // counter (1) ranks first
  });

  it("favors an AP pick when the team is all-AD (comp need), at blind stage", () => {
    const res = suggest(
      {
        ourPicks: [
          { championKey: 10, position: "ADC" },
          { championKey: 11, position: "TOP" },
        ],
        enemyPicks: [],
        bans: [],
        openRole: "MID",
      },
      snap,
      attrs,
    );
    const ids = res.candidates.map((c) => c.championKey);
    expect(res.stage).toBe("A");
    expect(res.comp.gaps).toContain("NEED_AP");
    expect(ids.indexOf(1)).toBeLessThan(ids.indexOf(2)); // AP (1) before AD (2)
  });

  it("excludes banned and already-picked champions", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [1], openRole: "MID" },
      snap,
      attrs,
    );
    expect(res.candidates.map((c) => c.championKey)).not.toContain(1);
  });

  it("at blind stage, matchup weight is zero (no enemy influence)", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRole: "MID" },
      snap,
      attrs,
    );
    const c1 = res.candidates.find((c) => c.championKey === 1)!;
    expect(c1.contributions.matchup).toBe(0);
  });

  it("per-term contributions sum to (display − 50)", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [{ championKey: 99, position: "MID" }], bans: [], openRole: "MID" },
      snap,
      attrs,
    );
    const c = res.candidates.find((x) => x.championKey === 1)!;
    const sum =
      c.contributions.base +
      c.contributions.matchup +
      c.contributions.synergy +
      c.contributions.comp +
      c.contributions.blind;
    expect(Math.abs(50 + sum - c.display)).toBeLessThan(1e-6);
  });

  it("runs with no snapshot (degraded) without throwing", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRole: "MID" },
      null,
      attrs,
    );
    expect(res.degraded).toBe(true);
    expect(res.candidates.length).toBeGreaterThan(0);
  });
});
