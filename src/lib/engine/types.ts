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

/** The user's game-plan choice fed to the engine: a specific archetype to commit
 *  to, or "AUTO" to follow the engine's own recommendation. (null/undefined =
 *  disabled — the `T_target` term contributes nothing.) */
export type CompPreference = Archetype | "AUTO";

export interface EnginePick {
  championKey: number;
  position?: Position | null;
}

/** Per-role candidate pool + proficiency (one entry per open role). */
export interface RolePool {
  role: Position;
  /** The player's champion pool for the role (the champs they play). Used for
   *  comfort + to rank played champs first; the engine still scores ALL champs. */
  pool?: number[] | null;
  /** championKey → proficiency 0..1. Presence marks a champion as "played". */
  proficiency?: Record<string, number>;
  /** championKey → mastery points (raw), for the mastery comfort bonus. */
  mastery?: Record<string, number>;
}

export interface DraftInput {
  ourPicks: EnginePick[];
  enemyPicks: EnginePick[];
  bans: number[];
  /** Roles we still need to fill. The engine ranks champions across ALL of them
   *  (pick-order is flexible) unless the caller focuses a single role. */
  openRoles?: Position[];
  /** Back-compat / single-role focus; equivalent to openRoles:[openRole]. */
  openRole?: Position;
  /** Per-role pools + proficiency. Preferred when openRoles has >1 entry. */
  roleData?: RolePool[];
  /** Single-role pool (used with openRole). null = all meta champs at the role. */
  pool?: number[] | null;
  /** Single-role championKey → proficiency 0..1 (used with openRole). */
  proficiency?: Record<string, number>;
  /** Single-role championKey → mastery points (used with openRole). */
  mastery?: Record<string, number>;
  /** Preferred team-comp game plan to bias scoring toward. A specific archetype
   *  commits to that plan; "AUTO" follows the engine's recommendation; null /
   *  undefined disables the `T_target` term. */
  preferredArchetype?: CompPreference | null;
  topN?: number;
}

/** The open roles a DraftInput targets (normalizes openRole/openRoles). */
export function inputRoles(input: DraftInput): Position[] {
  if (input.openRoles && input.openRoles.length) return input.openRoles;
  return input.openRole ? [input.openRole] : [];
}

export interface Contribution {
  base: number;
  matchup: number;
  synergy: number;
  comp: number;
  target: number;
  blind: number;
  timing: number;
  /** Player-comfort adjustment: the proficiency gate's dampening plus the
   *  one-trick nudge, folded into one line (0 when no pool is loaded). */
  comfort: number;
}

/** A glanceable trait badge shown on a suggestion card. */
export type CandidateTagKind =
  | "counter" // strong vs a known enemy
  | "safe" // blind-safe
  | "target" // fits the chosen game plan
  | "cc"
  | "engage"
  | "frontline"
  | "peel"
  | "scaling" // power timing (hypercarry / scales late)
  | "poke"
  | "priority" // pick/ban priority (High-ban / Popular / Off-meta)
  | "trend" // rank movement vs last patch (Rising / Falling)
  | "ap"
  | "ad";

export interface CandidateTag {
  kind: CandidateTagKind;
  label: string;
  detail?: string; // tooltip
}

export interface ScoredCandidate {
  championKey: number;
  position: Position; // the open role this candidate is suggested for
  display: number; // 0..100
  proficiency: number; // 0..1
  inPool: boolean; // true = a champion the player actually plays (in their pool)
  mastery: number; // raw mastery points (0 if unknown)
  blindSafe: boolean;
  /** Open roles this champion can fill (>1 ⇒ a flexible pick). */
  flexRoles: Position[];
  /** Meta tier at the suggested role (1=S … 5=D), or null with no lane data. */
  tier: number | null;
  /** Glanceable trait badges (blind-safe, CC, counters X, …). */
  tags: CandidateTag[];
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

/** The "win condition" of a chosen game plan: the key champion + lane to secure
 *  (the hypercarry for Protect, the split threat for Split, …). `primary` is the
 *  best still-available pick for it, `alternatives` are backups if it's taken, and
 *  `secured` means we've already locked a champion that fulfils the plan. */
/** A candidate champion + the lane to play it in (an anchor pick or backup). */
export interface AnchorPick {
  championKey: number;
  role: Position;
}

export interface AnchorPlan {
  archetype: Archetype;
  label: string; // e.g. "Hypercarry to protect"
  role: Position | null; // lane of the primary / secured pick
  primary: number | null; // best available anchor championKey
  alternatives: AnchorPick[]; // next-best available anchors (backups), with lanes
  secured: boolean; // we already have a champion that fulfils the win condition
}

export interface CompStatus {
  vector: TeamVector;
  ourArchetype: ArchetypeResult;
  enemyArchetype: ArchetypeResult | null;
  gaps: string[];
  warnings: string[];
  rpsNote: string | null;
  /** The engine's recommended game-plan archetype given the draft so far (the
   *  "suggested comp"), with a short rationale. null when there's no signal yet. */
  recommendedArchetype: Archetype | null;
  recommendReason: string | null;
  /** The archetype actually biasing the score this call (the resolved preference:
   *  an explicit choice, the recommendation under AUTO, or null when disabled). */
  targetArchetype: Archetype | null;
  /** The win-condition pick for the active game plan (null when no plan / target). */
  anchor: AnchorPlan | null;
  /** How to play against the enemy's comp once it's readable (≥2 enemy picks):
   *  their primary archetype + the comp styles that beat it (best-first). null
   *  until there's a confident enemy read. Drives the "Enemy comp → go X / Y" hint. */
  enemyPlan: { archetype: Archetype; counters: Archetype[] } | null;
}

export interface SuggestionResponse {
  openRoles: Position[];
  stage: Stage;
  phase: "blind" | "counter";
  candidates: ScoredCandidate[];
  comp: CompStatus;
  patch: string | null;
  degraded: boolean; // no meta snapshot available
}
