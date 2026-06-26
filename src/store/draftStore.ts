import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Position, Side } from "@/lib/types";
import { POSITIONS } from "@/lib/types";
import type { Archetype } from "@/lib/engine/types";
import { DRAFT_SEQUENCE, SEQUENCE_LENGTH } from "@/lib/draft-sequence";

/** The user's team-comp game plan: a specific archetype, "AUTO" (follow the
 *  engine's suggestion), or "OFF" (don't influence suggestions). */
export type CompPlan = Archetype | "AUTO" | "OFF";

/** A champion we're planning the draft around (the game plan's win condition),
 *  kept by DDragon id so it reconciles against picks/bans. */
export interface PinnedAnchor {
  championId: string;
  role: Position | null;
}

// Safe on the server (no localStorage there); the board rehydrates on mount.
const noopStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

export type Mode = "free" | "sequence";

export interface PickSlotState {
  role: Position;
  championId: string | null; // DDragon id, e.g. "Aatrox"
  playerName?: string | null; // bound from team setup (M4)
}

export type Target =
  | { kind: "pick"; side: Side; role: Position }
  | { kind: "ban"; side: Side; index: number };

/** A champion previewed on the on-clock slot, awaiting Lock In (Sequence mode). */
export interface PendingHover {
  championId: string;
  role?: Position; // for pick steps: which open role the hover targets
}

interface HistoryEntry {
  target: Target;
  prevId: string | null;
  prevStep: number;
}

const BANS_PER_SIDE = 5;

export interface DraftState {
  mode: Mode;
  sequenceStep: number; // index into DRAFT_SEQUENCE; === SEQUENCE_LENGTH when done
  advisingSide: Side; // the side we get suggestions for (our team)
  picks: Record<Side, PickSlotState[]>;
  bans: Record<Side, (string | null)[]>;
  activeRole: Position | null; // user override for the suggestion target
  preferredComp: CompPlan; // team-comp game plan biasing the suggestion score
  pinnedAnchor: PinnedAnchor | null; // the win-condition pick we're planning around
  history: HistoryEntry[];
  pending: PendingHover | null; // champ hovered on the on-clock slot, awaiting Lock In

  setMode: (mode: Mode) => void;
  setAdvisingSide: (side: Side) => void;
  setActiveRole: (role: Position | null) => void;
  setPreferredComp: (pref: CompPlan) => void;
  /** Pin (or replace) the win-condition champion we're drafting toward. */
  pinAnchor: (championId: string, role: Position | null) => void;
  clearPinnedAnchor: () => void;

  /** Assign to an explicit slot (Free mode / manual correction). No auto-advance. */
  setPick: (side: Side, role: Position, championId: string | null) => void;
  setBan: (side: Side, index: number, championId: string | null) => void;

  /** Fast path: place a champion at the on-clock target and advance (Sequence).
   *  For a pick step, an explicit `role` overrides which slot is filled — the
   *  pick-order within a side is flexible, so suggestions/clicks choose the role.
   *  Used by picker + suggestions. */
  place: (championId: string, role?: Position) => void;

  /** Sequence mode: preview a champion on the on-clock slot without committing. */
  hover: (championId: string, role?: Position) => void;
  /** Cancel the current hover preview. */
  clearHover: () => void;
  /** Commit the hovered champion to the on-clock slot and pass the turn. */
  lockIn: () => void;

  undo: () => void;
  reset: () => void;
  setPlayerNames: (
    side: Side,
    names: Partial<Record<Position, string | null>>,
  ) => void;
}

function emptyPicks(): PickSlotState[] {
  return POSITIONS.map((role) => ({ role, championId: null }));
}

function emptyBans(): (string | null)[] {
  return Array.from({ length: BANS_PER_SIDE }, () => null);
}

export const useDraftStore = create<DraftState>()(
  persist(
    (set, get) => ({
  mode: "sequence",
  sequenceStep: 0,
  advisingSide: "blue",
  picks: { blue: emptyPicks(), red: emptyPicks() },
  bans: { blue: emptyBans(), red: emptyBans() },
  activeRole: null,
  preferredComp: "AUTO",
  pinnedAnchor: null,
  history: [],
  pending: null,

  setMode: (mode) => set({ mode, pending: null }),
  setAdvisingSide: (side) => set({ advisingSide: side }),
  setActiveRole: (role) => set({ activeRole: role }),
  setPreferredComp: (pref) => set({ preferredComp: pref }),
  pinAnchor: (championId, role) =>
    set({ pinnedAnchor: { championId, role } }),
  clearPinnedAnchor: () => set({ pinnedAnchor: null }),

  setPick: (side, role, championId) =>
    set((s) => {
      const target: Target = { kind: "pick", side, role };
      const prevId = s.picks[side].find((p) => p.role === role)?.championId ?? null;
      const picks = {
        ...s.picks,
        [side]: s.picks[side].map((p) =>
          p.role === role ? { ...p, championId } : p,
        ),
      };
      return {
        picks,
        history: [...s.history, { target, prevId, prevStep: s.sequenceStep }],
      };
    }),

  setBan: (side, index, championId) =>
    set((s) => {
      const target: Target = { kind: "ban", side, index };
      const prevId = s.bans[side][index] ?? null;
      const bans = {
        ...s.bans,
        [side]: s.bans[side].map((b, i) => (i === index ? championId : b)),
      };
      return {
        bans,
        history: [...s.history, { target, prevId, prevStep: s.sequenceStep }],
      };
    }),

  place: (championId, role) =>
    set((s) => {
      const base = onClockTarget(s);
      if (!base) return s;
      // For pick steps, let the caller pick which of our roles to fill (flexible
      // pick-order); otherwise fall back to the on-clock default.
      const target: Target =
        role && base.kind === "pick"
          ? { kind: "pick", side: base.side, role }
          : base;
      return commitAdvance(s, target, championId);
    }),

  hover: (championId, role) =>
    set((s) => {
      // Only meaningful during an active draft step; Free mode commits directly.
      if (!selectCurrentStep(s)) return s;
      return { pending: { championId, role } };
    }),

  clearHover: () => set({ pending: null }),

  lockIn: () =>
    set((s) => {
      if (!s.pending) return s;
      const target = pendingTarget(s);
      if (!target) return s;
      return commitAdvance(s, target, s.pending.championId);
    }),

  undo: () =>
    set((s) => {
      const entry = s.history[s.history.length - 1];
      if (!entry) return s;
      const history = s.history.slice(0, -1);
      if (entry.target.kind === "ban") {
        const { side, index } = entry.target;
        return {
          history,
          pending: null,
          sequenceStep: entry.prevStep,
          bans: {
            ...s.bans,
            [side]: s.bans[side].map((b, i) =>
              i === index ? entry.prevId : b,
            ),
          },
        };
      }
      const { side, role } = entry.target;
      return {
        history,
        pending: null,
        sequenceStep: entry.prevStep,
        picks: {
          ...s.picks,
          [side]: s.picks[side].map((p) =>
            p.role === role ? { ...p, championId: entry.prevId } : p,
          ),
        },
      };
    }),

  reset: () =>
    set((s) => ({
      sequenceStep: 0,
      activeRole: null,
      pinnedAnchor: null,
      history: [],
      pending: null,
      picks: {
        blue: emptyPicks().map((p, i) => ({
          ...p,
          playerName: s.picks.blue[i]?.playerName ?? null,
        })),
        red: emptyPicks(),
      },
      bans: { blue: emptyBans(), red: emptyBans() },
    })),

  setPlayerNames: (side, names) =>
    set((s) => ({
      picks: {
        ...s.picks,
        [side]: s.picks[side].map((p) => ({
          ...p,
          playerName:
            p.role in names ? (names[p.role] ?? null) : (p.playerName ?? null),
        })),
      },
    })),
    }),
    {
      name: "lol-draft-board",
      storage: createJSONStorage(() =>
        typeof window !== "undefined" ? window.localStorage : noopStorage,
      ),
      partialize: (s) => ({
        mode: s.mode,
        advisingSide: s.advisingSide,
        picks: s.picks,
        bans: s.bans,
        sequenceStep: s.sequenceStep,
        activeRole: s.activeRole,
        preferredComp: s.preferredComp,
        pinnedAnchor: s.pinnedAnchor,
      }),
      skipHydration: true,
    },
  ),
);

// ---- Pure selectors (call with the store state) ----

export function selectCurrentStep(s: DraftState) {
  if (s.mode !== "sequence" || s.sequenceStep >= SEQUENCE_LENGTH) return null;
  return DRAFT_SEQUENCE[s.sequenceStep];
}

function firstEmptyBanIndex(s: DraftState, side: Side): number {
  const idx = s.bans[side].findIndex((b) => b === null);
  return idx === -1 ? s.bans[side].length - 1 : idx;
}

function firstEmptyRole(s: DraftState, side: Side): Position | null {
  const slot = s.picks[side].find((p) => p.championId === null);
  return slot ? slot.role : null;
}

/** The slot the current sequence step points at (null in Free mode / when done). */
export function onClockTarget(s: DraftState): Target | null {
  const step = selectCurrentStep(s);
  if (!step) return null;
  if (step.type === "ban") {
    return { kind: "ban", side: step.side, index: firstEmptyBanIndex(s, step.side) };
  }
  const role =
    (s.activeRole &&
    s.picks[step.side].find((p) => p.role === s.activeRole)?.championId === null
      ? s.activeRole
      : firstEmptyRole(s, step.side)) ?? POSITIONS[0];
  return { kind: "pick", side: step.side, role };
}

/** Where the current hover would land if locked in (null when nothing is pending). */
export function pendingTarget(s: DraftState): Target | null {
  if (!s.pending) return null;
  const step = selectCurrentStep(s);
  if (!step) return null;
  if (step.type === "ban") {
    return { kind: "ban", side: step.side, index: firstEmptyBanIndex(s, step.side) };
  }
  const wanted = s.pending.role;
  const role =
    (wanted &&
    s.picks[step.side].find((p) => p.role === wanted)?.championId === null
      ? wanted
      : firstEmptyRole(s, step.side)) ?? POSITIONS[0];
  return { kind: "pick", side: step.side, role };
}

/** True when it's our team's turn to pick (always true in Free mode). */
export function selectIsOurPickTurn(s: DraftState): boolean {
  if (s.mode !== "sequence") return true;
  const oc = onClockTarget(s);
  return oc?.kind === "pick" && oc.side === s.advisingSide;
}

/** Commit a champion to a slot: records history, advances the sequence, and
 *  clears any pending hover. Shared by place() and lockIn(). */
function commitAdvance(
  s: DraftState,
  target: Target,
  championId: string,
): Partial<DraftState> {
  const prevStep = s.sequenceStep;
  const advancing = s.mode === "sequence" && s.sequenceStep < SEQUENCE_LENGTH;
  const sequenceStep = advancing ? s.sequenceStep + 1 : s.sequenceStep;
  if (target.kind === "ban") {
    const prevId = s.bans[target.side][target.index] ?? null;
    return {
      bans: {
        ...s.bans,
        [target.side]: s.bans[target.side].map((b, i) =>
          i === target.index ? championId : b,
        ),
      },
      sequenceStep,
      history: [...s.history, { target, prevId, prevStep }],
      pending: null,
    };
  }
  const prevId =
    s.picks[target.side].find((p) => p.role === target.role)?.championId ?? null;
  return {
    picks: {
      ...s.picks,
      [target.side]: s.picks[target.side].map((p) =>
        p.role === target.role ? { ...p, championId } : p,
      ),
    },
    sequenceStep,
    history: [...s.history, { target, prevId, prevStep }],
    pending: null,
  };
}

export function enemySide(s: DraftState): Side {
  return s.advisingSide === "blue" ? "red" : "blue";
}

/** The role we show suggestions for: user override, else our next empty slot. */
export function selectEffectiveRole(s: DraftState): Position | null {
  return s.activeRole ?? firstEmptyRole(s, s.advisingSide);
}

/** Our still-empty roles, in board order. */
export function ourOpenRoles(
  picks: Record<Side, PickSlotState[]>,
  side: Side,
): Position[] {
  return picks[side].filter((p) => p.championId === null).map((p) => p.role);
}

/** Roles to rank suggestions for: a focused role (if the user clicked one and
 *  it's still empty), else ALL our open roles (flexible pick-order). */
export function suggestionRoles(
  picks: Record<Side, PickSlotState[]>,
  side: Side,
  activeRole: Position | null,
): Position[] {
  const open = ourOpenRoles(picks, side);
  if (activeRole && open.includes(activeRole)) return [activeRole];
  return open;
}

export function selectKnownEnemyCount(s: DraftState): number {
  return s.picks[enemySide(s)].filter((p) => p.championId !== null).length;
}

export function selectPhase(s: DraftState): "blind" | "counter" {
  return selectKnownEnemyCount(s) > 0 ? "counter" : "blind";
}

export function selectUsedChampionIds(s: DraftState): Set<string> {
  const ids = new Set<string>();
  for (const side of ["blue", "red"] as Side[]) {
    for (const p of s.picks[side]) if (p.championId) ids.add(p.championId);
    for (const b of s.bans[side]) if (b) ids.add(b);
  }
  return ids;
}
