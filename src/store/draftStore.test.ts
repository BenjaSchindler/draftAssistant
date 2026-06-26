import { beforeEach, describe, expect, it } from "vitest";
import { POSITIONS } from "@/lib/types";
import {
  useDraftStore,
  pendingTarget,
  selectIsOurPickTurn,
} from "./draftStore";

const s = () => useDraftStore.getState();
const emptyPicks = () => POSITIONS.map((role) => ({ role, championId: null }));
const emptyBans = () => Array.from({ length: 5 }, () => null);

// DRAFT_SEQUENCE: steps 0–5 = bans (B/R/B/R/B/R), 6 = first pick (Blue B1),
// 7 = Red R1, ... We are Blue by default.
beforeEach(() => {
  useDraftStore.setState({
    mode: "sequence",
    sequenceStep: 0,
    advisingSide: "blue",
    picks: { blue: emptyPicks(), red: emptyPicks() },
    bans: { blue: emptyBans(), red: emptyBans() },
    activeRole: null,
    history: [],
    pending: null,
  });
});

describe("hover (preview)", () => {
  it("previews a champion without committing or advancing the turn", () => {
    s().hover("Aatrox");
    expect(s().pending?.championId).toBe("Aatrox");
    expect(s().bans.blue[0]).toBeNull(); // not committed yet
    expect(s().sequenceStep).toBe(0); // turn hasn't passed
    expect(s().history).toHaveLength(0);
  });

  it("is a no-op in Free mode (there is no on-clock step to lock into)", () => {
    useDraftStore.setState({ mode: "free" });
    s().hover("Ahri");
    expect(s().pending).toBeNull();
  });

  it("is cleared when switching modes", () => {
    s().hover("Aatrox");
    s().setMode("free");
    expect(s().pending).toBeNull();
  });
});

describe("lockIn (commit + pass turn)", () => {
  it("commits the hovered ban and passes the turn to the other team", () => {
    s().hover("Aatrox");
    s().lockIn();
    expect(s().bans.blue[0]).toBe("Aatrox");
    expect(s().sequenceStep).toBe(1); // Red to ban now
    expect(s().pending).toBeNull();
    expect(s().history).toHaveLength(1);
  });

  it("alternates ban turns between blue and red", () => {
    s().hover("Aatrox");
    s().lockIn(); // Blue ban -> step 1 (Red)
    s().hover("Ahri");
    s().lockIn(); // Red ban -> step 2 (Blue)
    expect(s().bans.blue[0]).toBe("Aatrox");
    expect(s().bans.red[0]).toBe("Ahri");
    expect(s().sequenceStep).toBe(2);
  });

  it("locks a pick into the chosen role and advances", () => {
    useDraftStore.setState({ sequenceStep: 6 }); // Blue's first pick
    s().hover("Garen", "TOP");
    expect(pendingTarget(s())).toEqual({ kind: "pick", side: "blue", role: "TOP" });
    s().lockIn();
    expect(s().picks.blue.find((p) => p.role === "TOP")?.championId).toBe("Garen");
    expect(s().sequenceStep).toBe(7); // Red to pick (R1)
  });

  it("does nothing when no champion is hovered", () => {
    s().lockIn();
    expect(s().sequenceStep).toBe(0);
    expect(s().history).toHaveLength(0);
  });
});

describe("undo", () => {
  it("reverts the last lock-in and restores the turn", () => {
    s().hover("Aatrox");
    s().lockIn();
    expect(s().sequenceStep).toBe(1);
    s().undo();
    expect(s().bans.blue[0]).toBeNull();
    expect(s().sequenceStep).toBe(0);
    expect(s().pending).toBeNull();
    expect(s().history).toHaveLength(0);
  });
});

describe("selectIsOurPickTurn", () => {
  it("is false during ban steps and the enemy's pick, true on our pick", () => {
    expect(selectIsOurPickTurn(s())).toBe(false); // step 0: Blue ban
    useDraftStore.setState({ sequenceStep: 6 }); // Blue pick, we are Blue
    expect(selectIsOurPickTurn(s())).toBe(true);
    useDraftStore.setState({ sequenceStep: 7 }); // Red pick, we are Blue
    expect(selectIsOurPickTurn(s())).toBe(false);
  });

  it("is always true in Free mode", () => {
    useDraftStore.setState({ mode: "free" });
    expect(selectIsOurPickTurn(s())).toBe(true);
  });
});
