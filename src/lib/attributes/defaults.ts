import type {
  CCType,
  DamageType,
  Scaling,
  Subclass,
  TeamfightRole,
} from "@/lib/types";

export interface SubclassDefault {
  teamfightRoles: TeamfightRole[];
  cc: { type: CCType; severity: number };
  scaling: Scaling;
  isFrontline: boolean;
  isEngage: boolean;
  isPeel: boolean;
  hypercarry: boolean;
  /** Damage hint, used only when meta + DDragon can't resolve a type. */
  damageHint: DamageType;
}

/**
 * Riot subclass → default team-fight attributes. This is where ~80% of the
 * comp-suggestion quality comes from. Bounded influence in the engine, so
 * approximate values are fine; tune here.
 */
export const SUBCLASS_DEFAULTS: Record<Subclass, SubclassDefault> = {
  Vanguard: {
    teamfightRoles: ["ENGAGE"],
    cc: { type: "HARD", severity: 2 },
    scaling: "MID",
    isFrontline: true,
    isEngage: true,
    isPeel: false,
    hypercarry: false,
    damageHint: "AD",
  },
  Warden: {
    teamfightRoles: ["PEEL"],
    cc: { type: "HARD", severity: 1 },
    scaling: "LATE",
    isFrontline: true,
    isEngage: false,
    isPeel: true,
    hypercarry: false,
    damageHint: "AD",
  },
  Enchanter: {
    teamfightRoles: ["PEEL"],
    cc: { type: "SOFT", severity: 1 },
    scaling: "MID",
    isFrontline: false,
    isEngage: false,
    isPeel: true,
    hypercarry: false,
    damageHint: "AP",
  },
  Catcher: {
    teamfightRoles: ["CATCH"],
    cc: { type: "HARD", severity: 2 },
    scaling: "MID",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    hypercarry: false,
    damageHint: "AP",
  },
  Juggernaut: {
    teamfightRoles: ["PEEL", "DIVE"],
    cc: { type: "SOFT", severity: 1 },
    scaling: "MID",
    isFrontline: true,
    isEngage: false,
    isPeel: false,
    hypercarry: false,
    damageHint: "AD",
  },
  Diver: {
    teamfightRoles: ["DIVE"],
    cc: { type: "SOFT", severity: 1 },
    scaling: "MID",
    isFrontline: true,
    isEngage: true,
    isPeel: false,
    hypercarry: false,
    damageHint: "AD",
  },
  Burst: {
    teamfightRoles: ["BACKLINE_DPS", "FLANK"],
    cc: { type: "HARD", severity: 1 },
    scaling: "MID",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    hypercarry: false,
    damageHint: "AP",
  },
  Battlemage: {
    teamfightRoles: ["POKE", "BACKLINE_DPS"],
    cc: { type: "SOFT", severity: 1 },
    scaling: "MID",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    hypercarry: false,
    damageHint: "AP",
  },
  Artillery: {
    teamfightRoles: ["POKE"],
    cc: { type: "SOFT", severity: 1 },
    scaling: "LATE",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    hypercarry: false,
    damageHint: "AP",
  },
  Marksman: {
    teamfightRoles: ["BACKLINE_DPS"],
    cc: { type: "NONE", severity: 0 },
    scaling: "LATE",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    hypercarry: true,
    damageHint: "AD",
  },
  Assassin: {
    teamfightRoles: ["FLANK", "DIVE"],
    cc: { type: "NONE", severity: 0 },
    scaling: "MID",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    hypercarry: false,
    damageHint: "AD",
  },
  Skirmisher: {
    teamfightRoles: ["BACKLINE_DPS"],
    cc: { type: "SOFT", severity: 1 },
    scaling: "MID",
    isFrontline: false,
    isEngage: false,
    isPeel: false,
    hypercarry: false,
    damageHint: "AD",
  },
};
