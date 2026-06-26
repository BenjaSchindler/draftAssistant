import { describe, it, expect } from "vitest";
import { counterArchetypes } from "./comp";

// The RPS-derived "their comp → go X / Y" advice. Values come from the RPS matrix
// in weights.ts; these lock the surfaced counters so a matrix tweak is intentional.
describe("counterArchetypes", () => {
  it("counters Protect-the-Carry with Poke then Split", () => {
    expect(counterArchetypes("PROTECT")).toEqual(["POKE", "SPLIT"]);
  });

  it("counters Engage with Protect then Pick", () => {
    expect(counterArchetypes("ENGAGE")).toEqual(["PROTECT", "PICK"]);
  });

  it("counters Poke with Engage then Pick", () => {
    expect(counterArchetypes("POKE")).toEqual(["ENGAGE", "PICK"]);
  });

  it("counters Split with Poke then Engage", () => {
    expect(counterArchetypes("SPLIT")).toEqual(["POKE", "ENGAGE"]);
  });

  it("gives the single clear counter for Pick", () => {
    expect(counterArchetypes("PICK")).toEqual(["PROTECT"]);
  });

  it("respects the max cap", () => {
    expect(counterArchetypes("SPLIT", 1)).toEqual(["POKE"]);
  });

  it("never returns the enemy's own archetype", () => {
    for (const a of ["ENGAGE", "PROTECT", "POKE", "PICK", "SPLIT"] as const) {
      expect(counterArchetypes(a)).not.toContain(a);
      expect(counterArchetypes(a).length).toBeGreaterThan(0);
    }
  });
});
