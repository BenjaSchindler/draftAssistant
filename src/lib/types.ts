// Shared types used across the server (data layer + engine) and the client (UI).
// Positions are UPPERCASE everywhere internally (engine, API, store); the UI maps
// them to friendly labels. ADC == bot-lane carry.

export type Position = "TOP" | "JUNGLE" | "MID" | "ADC" | "SUPPORT";

export const POSITIONS: Position[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];

export const POSITION_LABELS: Record<Position, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MID: "Mid",
  ADC: "Bot",
  SUPPORT: "Support",
};

/** Blue side = our team (advised by default); red side = enemy. */
export type Side = "blue" | "red";

export type ChampionTag =
  | "Fighter"
  | "Mage"
  | "Assassin"
  | "Marksman"
  | "Tank"
  | "Support";

/** Normalized Data Dragon champion record (the static champion universe). */
export interface ChampionStatic {
  /** DDragon data key, e.g. "MonkeyKing" — stable id used for icon URLs. */
  id: string;
  /** Numeric championId used by Match-V5, e.g. 62. Canonical cross-source key. */
  key: number;
  /** Display name, e.g. "Wukong". */
  name: string;
  title: string;
  tags: ChampionTag[];
  partype: string;
  info: { attack: number; defense: number; magic: number; difficulty: number };
  stats: { attackrange: number; hp: number; movespeed: number };
  /** Absolute CDN URL for the square icon. */
  imageSquare: string;
}

export interface ChampionsResponse {
  patch: string; // full DDragon version, e.g. "15.12.1"
  champions: ChampionStatic[];
}

// ---- Meta snapshot (from OP.GG, normalized, one per patch) ----
// Everything is keyed by the numeric DDragon champion `key` (canonical id).
// Win rates are fractions (0.51 = 51%). Tier: 1=OP … 5=Weak.

export type DamageType = "AD" | "AP" | "BOTH" | "UNKNOWN";

export interface LaneMetaEntry {
  championKey: number;
  position: Position;
  winrate: number;
  pickrate: number;
  banrate: number;
  roleRate: number;
  kda: number;
  tier: number;
  rank: number;
  /** Rank in the previous data window / previous patch (for trend badges).
   *  Optional — populated by build:meta; absent in older snapshots. */
  rankPrev?: number;
  rankPrevPatch?: number;
}

/** Candidate champion's win rate INTO an opponent (both at `position`). */
export interface MatchupEntry {
  vsKey: number;
  winrate: number; // the candidate's WR vs vsKey
  play: number;
}

/** Candidate champion's win rate when paired WITH an ally. */
export interface SynergyEntry {
  withKey: number;
  winrate: number;
  play: number;
}

export interface MetaSnapshot {
  patch: string; // major.minor, e.g. "16.13"
  version: string; // full DDragon version, e.g. "16.13.1"
  fetchedAt: number; // epoch ms
  laneMeta: Record<string, LaneMetaEntry>; // key `${championKey}:${POSITION}`
  matchups: Record<string, MatchupEntry[]>; // key `${championKey}:${POSITION}`
  synergies: Record<string, SynergyEntry[]>; // key `${championKey}`
  damageTypes: Record<string, DamageType>; // key `${championKey}`
  coverage: {
    positions: Position[];
    laneMetaCount: number;
    analyzed: number;
    unmatchedLaneNames: string[];
    analysisFailures: string[];
  };
}

export function laneKey(championKey: number, position: Position): string {
  return `${championKey}:${position}`;
}

// ---- Curated champion attributes (the team-comp "brain") ----

export type Subclass =
  | "Vanguard"
  | "Warden"
  | "Enchanter"
  | "Catcher"
  | "Juggernaut"
  | "Diver"
  | "Burst"
  | "Battlemage"
  | "Artillery"
  | "Marksman"
  | "Assassin"
  | "Skirmisher";

export type TeamfightRole =
  | "ENGAGE"
  | "PEEL"
  | "DIVE"
  | "POKE"
  | "BACKLINE_DPS"
  | "FLANK"
  | "CATCH";

export type Scaling = "EARLY" | "MID" | "LATE";
export type CCType = "HARD" | "SOFT" | "NONE";
export type AttackRange = "MELEE" | "RANGED";

export interface ChampionAttributes {
  championKey: number;
  id: string; // DDragon id
  name: string;
  subclass: Subclass;
  positions: Position[];
  damageType: DamageType;
  teamfightRoles: TeamfightRole[];
  cc: { type: CCType; severity: number }; // severity 0–3
  scaling: Scaling;
  hypercarry: boolean;
  range: AttackRange;
  isFrontline: boolean;
  isEngage: boolean;
  isPeel: boolean;
}

export type AttributeTable = Record<string, ChampionAttributes>; // key = `${championKey}`

// ---- Team config & champion pools (Riot API) ----

export interface PlayerConfig {
  role: Position; // blue side is role-fixed; this is the player's assigned role
  gameName: string;
  tagLine: string;
  platform: string; // e.g. "la2", "na1", "euw1"
}

export interface TeamConfig {
  players: PlayerConfig[];
}

export interface ChampPoolEntry {
  championKey: number;
  games: number;
  wins: number;
  winrate: number | null; // null until a deep (match-history) refresh
  masteryPoints: number;
  masteryLevel: number;
  lastPlayed: number;
  proficiency: number; // 0..1
}

export interface PlayerPool {
  role: Position;
  gameName: string;
  tagLine: string;
  puuid: string;
  platform: string;
  rank: string | null;
  sampleSize: number; // matches sampled (0 if mastery-only)
  champions: ChampPoolEntry[];
  builtAt: number;
}
