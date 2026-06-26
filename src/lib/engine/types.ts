import type { Position } from "@/lib/types";

export type Archetype = "ENGAGE" | "PROTECT" | "POKE" | "PICK" | "SPLIT";
export const ARCHETYPES: Archetype[] = [
  "ENGAGE",
  "PROTECT",
  "POKE",
  "PICK",
  "SPLIT",
];

export type Stage = "A" | "B" | "C";

export interface EnginePick {
  championKey: number;
  position?: Position | null;
}

export interface DraftInput {
  ourPicks: EnginePick[];
  enemyPicks: EnginePick[];
  bans: number[];
  openRole: Position;
  /** Candidate keys (our pool at openRole). null/undefined = consider all meta champs at the role. */
  pool?: number[] | null;
  /** championKey → proficiency 0..1 (M4). */
  proficiency?: Record<string, number>;
  topN?: number;
}

export interface Contribution {
  base: number;
  matchup: number;
  synergy: number;
  comp: number;
  blind: number;
}

export interface ScoredCandidate {
  championKey: number;
  position: Position;
  display: number; // 0..100
  proficiency: number; // 0..1
  inPool: boolean;
  blindSafe: boolean;
  contributions: Contribution; // percentage points (sum + 50 ≈ display)
  reasons: string[];
  matchupDetail: { vsKey: number; delta: number }[];
  synergyDetail: { withKey: number; delta: number }[];
}

export interface TeamVector {
  adShare: number;
  apShare: number;
  frontline: number;
  engage: number;
  peel: number;
  ccScore: number;
  hasHypercarry: boolean;
  damageDealers: number;
  size: number;
}

export interface ArchetypeResult {
  primary: Archetype;
  secondary: Archetype | null;
  coherence: number;
  scores: Record<Archetype, number>;
}

export interface CompStatus {
  vector: TeamVector;
  ourArchetype: ArchetypeResult;
  enemyArchetype: ArchetypeResult | null;
  gaps: string[];
  warnings: string[];
  rpsNote: string | null;
}

export interface SuggestionResponse {
  openRole: Position;
  stage: Stage;
  phase: "blind" | "counter";
  candidates: ScoredCandidate[];
  comp: CompStatus;
  patch: string | null;
  degraded: boolean; // no meta snapshot available
}
