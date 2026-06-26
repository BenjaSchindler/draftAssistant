import type { Side } from "@/lib/types";

export type DraftActionType = "ban" | "pick";

export interface DraftStep {
  type: DraftActionType;
  side: Side;
}

/**
 * Standard 5v5 ranked/tournament draft order: 6 bans, 6 picks, 4 bans, 4 picks.
 * Blue picks at sequence positions 1,4,5,8,9; red at 2,3,6,7,10 (the classic snake).
 */
export const DRAFT_SEQUENCE: DraftStep[] = [
  // Ban phase 1 — alternating, blue first
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  // Pick phase 1 — B / R R / B B / R
  { type: "pick", side: "blue" }, // B1
  { type: "pick", side: "red" }, // R1
  { type: "pick", side: "red" }, // R2
  { type: "pick", side: "blue" }, // B2
  { type: "pick", side: "blue" }, // B3
  { type: "pick", side: "red" }, // R3
  // Ban phase 2 — red first
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  { type: "ban", side: "red" },
  { type: "ban", side: "blue" },
  // Pick phase 2 — R / B B / R
  { type: "pick", side: "red" }, // R4
  { type: "pick", side: "blue" }, // B4
  { type: "pick", side: "blue" }, // B5
  { type: "pick", side: "red" }, // R5
];

export const SEQUENCE_LENGTH = DRAFT_SEQUENCE.length;

/** Human label for a step, e.g. "Ban 3" or "Pick 2". */
export function describeStep(index: number): string {
  if (index < 0 || index >= DRAFT_SEQUENCE.length) return "Draft complete";
  const step = DRAFT_SEQUENCE[index];
  const ordinal =
    DRAFT_SEQUENCE.slice(0, index + 1).filter((s) => s.type === step.type)
      .length;
  return `${step.type === "ban" ? "Ban" : "Pick"} ${ordinal}`;
}
