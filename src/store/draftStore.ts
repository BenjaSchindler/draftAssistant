import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Position, Side } from "@/lib/types";
import { POSITIONS } from "@/lib/types";
import { DRAFT_SEQUENCE, SEQUENCE_LENGTH } from "@/lib/draft-sequence";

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
  history: HistoryEntry[];

  setMode: (mode: Mode) => void;
  setAdvisingSide: (side: Side) => void;
  setActiveRole: (role: Position | null) => void;

  /** Assign to an explicit slot (Free mode / manual correction). No auto-advance. */
  setPick: (side: Side, role: Position, championId: string | null) => void;
  setBan: (side: Side, index: number, championId: string | null) => void;

  /** Fast path: place a champion at the on-clock target and advance (Sequence),
   *  or at the advising side's effective role (Free). Used by picker + suggestions. */
  place: (championId: string) => void;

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
  history: [],

  setMode: (mode) => set({ mode }),
  setAdvisingSide: (side) => set({ advisingSide: side }),
  setActiveRole: (role) => set({ activeRole: role }),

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

  place: (championId) =>
    set((s) => {
      const target = onClockTarget(s);
      if (!target) return s;
      const prevStep = s.sequenceStep;
      const advancing =
        s.mode === "sequence" && s.sequenceStep < SEQUENCE_LENGTH;

      if (target.kind === "ban") {
        const prevId = s.bans[target.side][target.index] ?? null;
        return {
          bans: {
            ...s.bans,
            [target.side]: s.bans[target.side].map((b, i) =>
              i === target.index ? championId : b,
            ),
          },
          sequenceStep: advancing ? s.sequenceStep + 1 : s.sequenceStep,
          history: [...s.history, { target, prevId, prevStep }],
        };
      }

      const prevId =
        s.picks[target.side].find((p) => p.role === target.role)?.championId ??
        null;
      return {
        picks: {
          ...s.picks,
          [target.side]: s.picks[target.side].map((p) =>
            p.role === target.role ? { ...p, championId } : p,
          ),
        },
        sequenceStep: advancing ? s.sequenceStep + 1 : s.sequenceStep,
        history: [...s.history, { target, prevId, prevStep }],
      };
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
      history: [],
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

export function enemySide(s: DraftState): Side {
  return s.advisingSide === "blue" ? "red" : "blue";
}

/** The role we show suggestions for: user override, else our next empty slot. */
export function selectEffectiveRole(s: DraftState): Position | null {
  return s.activeRole ?? firstEmptyRole(s, s.advisingSide);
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
