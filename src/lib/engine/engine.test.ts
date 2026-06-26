import { describe, it, expect } from "vitest";
import { suggest } from "./suggest";
import { laneKey } from "@/lib/types";
import type {
  AttributeTable,
  ChampionAttributes,
  LaneMetaEntry,
  MetaSnapshot,
  Position,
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

function laneAt(
  key: number,
  position: Position,
  winrate: number,
): LaneMetaEntry {
  return {
    championKey: key,
    position,
    winrate,
    pickrate: 0.05,
    banrate: 0.02,
    roleRate: 0.9,
    kda: 2,
    tier: 2,
    rank: key,
  };
}
const lane = (key: number, winrate: number) => laneAt(key, "MID", winrate);

// A flat [0.5,0.5,0.5] matchup spread — neutral base + safe blind.
const flatMatchups = [
  { vsKey: 80, winrate: 0.5, play: 50 },
  { vsKey: 81, winrate: 0.5, play: 50 },
  { vsKey: 82, winrate: 0.5, play: 50 },
];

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
  // Twins: identical in every scored dimension except role — isolates T_timing.
  "20": attr(20, { subclass: "Skirmisher", damageType: "AD", positions: ["TOP"], name: "TopTwin" }),
  "21": attr(21, { subclass: "Skirmisher", damageType: "AD", positions: ["MID"], name: "MidTwin" }),
  // MID twins differing only by subclass archetype — isolates T_target.
  "30": attr(30, { subclass: "Vanguard", damageType: "AD", positions: ["MID"], name: "EngageMid" }),
  "31": attr(31, { subclass: "Skirmisher", damageType: "AD", positions: ["MID"], name: "SplitMid" }),
  // Hypercarry ADCs — the PROTECT win-condition anchor.
  "40": attr(40, { subclass: "Marksman", damageType: "AD", positions: ["ADC"], hypercarry: true, name: "HyperADC" }),
  "41": attr(41, { subclass: "Marksman", damageType: "AD", positions: ["ADC"], hypercarry: true, name: "HyperADC2" }),
  // A strong meta TOP the player does NOT play — for the show-all / played-first tests.
  "22": attr(22, { subclass: "Juggernaut", damageType: "AD", positions: ["TOP"], name: "MetaTop" }),
};

const snap: MetaSnapshot = {
  patch: "test",
  version: "test",
  fetchedAt: 0,
  laneMeta: {
    [laneKey(1, "MID")]: lane(1, 0.5),
    [laneKey(2, "MID")]: lane(2, 0.5),
    [laneKey(20, "TOP")]: laneAt(20, "TOP", 0.5),
    [laneKey(21, "MID")]: laneAt(21, "MID", 0.5),
    [laneKey(30, "MID")]: laneAt(30, "MID", 0.5),
    [laneKey(31, "MID")]: laneAt(31, "MID", 0.5),
    [laneKey(40, "ADC")]: laneAt(40, "ADC", 0.52),
    [laneKey(41, "ADC")]: laneAt(41, "ADC", 0.5),
    [laneKey(22, "TOP")]: laneAt(22, "TOP", 0.58),
  },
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
    [laneKey(20, "TOP")]: flatMatchups,
    [laneKey(21, "MID")]: flatMatchups,
    [laneKey(30, "MID")]: flatMatchups,
    [laneKey(31, "MID")]: flatMatchups,
    [laneKey(22, "TOP")]: flatMatchups,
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
      c.contributions.target +
      c.contributions.blind +
      c.contributions.timing +
      c.contributions.comfort;
    expect(Math.abs(50 + sum - c.display)).toBeLessThan(1e-6);
  });

  it("surfaces player comfort as its own contribution when a pool is loaded", () => {
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [],
        bans: [],
        openRoles: ["TOP"],
        roleData: [{ role: "TOP", pool: [20], proficiency: { "20": 0 } }],
      },
      snap,
      attrs,
    );
    const c = res.candidates.find((x) => x.championKey === 20)!;
    expect(c.inPool).toBe(true);
    // Low proficiency dampens the score → a negative, visible comfort line.
    expect(c.contributions.comfort).toBeLessThan(0);
    // The breakdown (incl. comfort) still sums exactly to the displayed score.
    const sum =
      c.contributions.base +
      c.contributions.matchup +
      c.contributions.synergy +
      c.contributions.comp +
      c.contributions.target +
      c.contributions.blind +
      c.contributions.timing +
      c.contributions.comfort;
    expect(Math.abs(50 + sum - c.display)).toBeLessThan(1e-6);
  });

  it("leaves the comfort contribution at zero when no pool is loaded", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRole: "TOP" },
      snap,
      attrs,
    );
    const c = res.candidates.find((x) => x.championKey === 20)!;
    expect(c.contributions.comfort).toBe(0);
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

  it("ranks across all open roles, not just the first one", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRoles: ["TOP", "MID"] },
      snap,
      attrs,
    );
    const positions = new Set(res.candidates.map((c) => c.position));
    expect(positions.has("TOP")).toBe(true);
    expect(positions.has("MID")).toBe(true);
  });

  it("flexible pick-order: defers a counter-heavy role — an identical MID twin outranks the TOP twin at blind", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRoles: ["TOP", "MID"] },
      snap,
      attrs,
    );
    const top = res.candidates.find((c) => c.championKey === 20)!; // TOP
    const mid = res.candidates.find((c) => c.championKey === 21)!; // MID
    expect(mid.display).toBeGreaterThan(top.display);
    expect(top.contributions.timing).toBeLessThan(0); // top carries a deferral penalty
    expect(mid.contributions.timing).toBeGreaterThan(top.contributions.timing);
  });

  it("lifts the role-deferral once the enemy laner for that role is known", () => {
    const blind = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRoles: ["TOP", "MID"] },
      snap,
      attrs,
    );
    const known = suggest(
      {
        ourPicks: [],
        enemyPicks: [{ championKey: 70, position: "TOP" }],
        bans: [],
        openRoles: ["TOP", "MID"],
      },
      snap,
      attrs,
    );
    const topBlind = blind.candidates.find((c) => c.championKey === 20)!;
    const topKnown = known.candidates.find((c) => c.championKey === 20)!;
    expect(topBlind.contributions.timing).toBeLessThan(0);
    expect(topKnown.contributions.timing).toBe(0);
  });

  it("a single focused role keeps the timing term neutral", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRoles: ["TOP"] },
      snap,
      attrs,
    );
    const top = res.candidates.find((c) => c.championKey === 20)!;
    expect(top.contributions.timing).toBe(0); // nothing else to pick instead
  });

  it("attaches trait tags to candidates (blind-safe, damage type)", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRoles: ["TOP"] },
      snap,
      attrs,
    );
    const c = res.candidates.find((x) => x.championKey === 20)!; // AD, flat matchups
    const kinds = c.tags.map((t) => t.kind);
    expect(kinds).toContain("safe");
    expect(kinds).toContain("ad");
  });

  it("tags a strong counter when an enemy laner is known", () => {
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [{ championKey: 99, position: "MID" }],
        bans: [],
        openRole: "MID",
      },
      snap,
      attrs,
    );
    const c = res.candidates.find((x) => x.championKey === 1)!; // 58% vs 99
    expect(c.tags.some((t) => t.kind === "counter")).toBe(true);
  });

  it("biases toward the chosen game-plan archetype (T_target)", () => {
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [],
        bans: [],
        openRole: "MID",
        preferredArchetype: "ENGAGE",
      },
      snap,
      attrs,
    );
    const engage = res.candidates.find((c) => c.championKey === 30)!; // Vanguard
    const split = res.candidates.find((c) => c.championKey === 31)!; // Skirmisher
    expect(res.comp.targetArchetype).toBe("ENGAGE");
    expect(engage.contributions.target).toBeGreaterThan(0);
    expect(split.contributions.target).toBe(0);
    expect(engage.display).toBeGreaterThan(split.display);
    expect(engage.tags.some((t) => t.kind === "target")).toBe(true);
  });

  it("leaves T_target at zero when no game plan is set", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRole: "MID" },
      snap,
      attrs,
    );
    expect(res.comp.targetArchetype).toBeNull();
    for (const c of res.candidates) expect(c.contributions.target).toBe(0);
  });

  it("auto-recommends a comp that counters the enemy and applies it under AUTO", () => {
    // Enemy 99 is an Assassin → enemy archetype PICK; PROTECT is the RPS counter.
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [{ championKey: 99, position: "MID" }],
        bans: [],
        openRole: "MID",
        preferredArchetype: "AUTO",
      },
      snap,
      attrs,
    );
    expect(res.comp.enemyArchetype?.primary).toBe("PICK");
    expect(res.comp.recommendedArchetype).toBe("PROTECT");
    expect(res.comp.targetArchetype).toBe("PROTECT");
  });

  it("names a win-condition anchor for the plan, with a backup", () => {
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [],
        bans: [],
        openRoles: ["ADC", "MID"],
        preferredArchetype: "PROTECT",
      },
      snap,
      attrs,
    );
    const anchor = res.comp.anchor!;
    expect(anchor.label).toMatch(/hypercarry/i);
    expect(anchor.primary).toBe(40); // higher-WR hypercarry leads
    expect(anchor.role).toBe("ADC");
    expect(anchor.secured).toBe(false);
    expect(anchor.alternatives.some((a) => a.championKey === 41)).toBe(true);
  });

  it("switches the anchor to a backup when the primary is banned", () => {
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [],
        bans: [40],
        openRoles: ["ADC", "MID"],
        preferredArchetype: "PROTECT",
      },
      snap,
      attrs,
    );
    expect(res.comp.anchor!.primary).toBe(41); // banned 40 → next-best hypercarry
  });

  it("marks the anchor secured once we've locked a champion that fulfils it", () => {
    const res = suggest(
      {
        ourPicks: [{ championKey: 40, position: "ADC" }],
        enemyPicks: [],
        bans: [],
        openRoles: ["MID"],
        preferredArchetype: "PROTECT",
      },
      snap,
      attrs,
    );
    expect(res.comp.anchor!.secured).toBe(true);
    expect(res.comp.anchor!.primary).toBe(40);
    expect(res.comp.anchor!.role).toBe("ADC");
  });

  it("has no anchor when no game plan is active", () => {
    const res = suggest(
      { ourPicks: [], enemyPicks: [], bans: [], openRoles: ["ADC"] },
      snap,
      attrs,
    );
    expect(res.comp.anchor).toBeNull();
  });

  it("shows every champion for the role but ranks played champs above unplayed ones", () => {
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [],
        bans: [],
        openRoles: ["TOP"],
        // We play a weak champ (20); 22 is meta but not in our pool.
        roleData: [
          {
            role: "TOP",
            pool: [20],
            proficiency: { "20": 0.3 },
            mastery: { "20": 50000 },
          },
        ],
      },
      snap,
      attrs,
    );
    const ids = res.candidates.map((c) => c.championKey);
    expect(ids).toContain(22); // unplayed meta champ is still shown
    const played = res.candidates.find((c) => c.championKey === 20)!;
    const unplayed = res.candidates.find((c) => c.championKey === 22)!;
    expect(played.inPool).toBe(true);
    expect(unplayed.inPool).toBe(false);
    expect(unplayed.display).toBeGreaterThan(played.display); // 22 is the better meta pick
    expect(ids.indexOf(20)).toBeLessThan(ids.indexOf(22)); // …but a played champ ranks first
  });

  it("ranks a higher-mastery champion above an equally-proficient one (uses mastery)", () => {
    const res = suggest(
      {
        ourPicks: [],
        enemyPicks: [],
        bans: [],
        openRoles: ["MID"],
        roleData: [
          {
            role: "MID",
            pool: [30, 31],
            proficiency: { "30": 1, "31": 1 },
            mastery: { "30": 300000, "31": 20000 },
          },
        ],
      },
      snap,
      attrs,
    );
    const ids = res.candidates.map((c) => c.championKey);
    const hi = res.candidates.find((c) => c.championKey === 30)!;
    const lo = res.candidates.find((c) => c.championKey === 31)!;
    expect(hi.mastery).toBe(300000);
    expect(hi.contributions.comfort).toBeGreaterThan(lo.contributions.comfort);
    expect(ids.indexOf(30)).toBeLessThan(ids.indexOf(31));
  });
});
