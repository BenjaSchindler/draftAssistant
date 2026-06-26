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

function row(over: Partial<LaneMetaEntry>): LaneMetaEntry {
  return {
    championKey: 0,
    position: "MID",
    winrate: 0.5,
    pickrate: 0.05,
    banrate: 0.02,
    roleRate: 0.9,
    kda: 2,
    tier: 3,
    rank: 10,
    ...over,
  };
}

const attrs: AttributeTable = {
  "1": attr(1, { name: "HighBan" }),
  "2": attr(2, { name: "Rising" }),
  "3": attr(3, { name: "Niche" }),
  "4": attr(4, { name: "Hypercarry", subclass: "Marksman", hypercarry: true }),
};

const snap: MetaSnapshot = {
  patch: "t",
  version: "t",
  fetchedAt: 0,
  laneMeta: {
    [laneKey(1, "MID")]: row({ championKey: 1, tier: 1, banrate: 0.2 }),
    [laneKey(2, "MID")]: row({ championKey: 2, rank: 5, rankPrevPatch: 20 }),
    [laneKey(3, "MID")]: row({ championKey: 3, pickrate: 0.008 }),
    [laneKey(4, "MID")]: row({ championKey: 4, tier: 2 }),
  },
  matchups: {},
  synergies: {},
  damageTypes: {},
  coverage: {
    positions: ["MID"],
    laneMetaCount: 4,
    analyzed: 0,
    unmatchedLaneNames: [],
    analysisFailures: [],
  },
};

function find(key: number) {
  const res = suggest(
    { ourPicks: [], enemyPicks: [], bans: [], openRole: "MID" },
    snap,
    attrs,
  );
  return res.candidates.find((c) => c.championKey === key)!;
}

describe("engine meta badges", () => {
  it("surfaces the meta tier (1 → S) on the candidate", () => {
    expect(find(1).tier).toBe(1);
    expect(find(2).tier).toBe(3);
  });

  it("tags a High-ban champion", () => {
    expect(
      find(1).tags.some((t) => t.kind === "priority" && t.label === "High-ban"),
    ).toBe(true);
  });

  it("tags a champion rising vs last patch", () => {
    // rank 5 now, 20 last patch → up 15 → Rising
    expect(
      find(2).tags.some((t) => t.kind === "trend" && t.label.startsWith("Rising")),
    ).toBe(true);
  });

  it("tags an off-meta / pocket pick", () => {
    expect(
      find(3).tags.some((t) => t.kind === "priority" && t.label === "Off-meta"),
    ).toBe(true);
  });

  it("keeps the power-timing (Hypercarry) tag for a marksman", () => {
    expect(find(4).tags.some((t) => t.kind === "scaling")).toBe(true);
  });
});
