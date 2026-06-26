"use client";

import { useEffect } from "react";
import { useChampionIndex } from "@/hooks/useChampions";
import { useDraftStore } from "@/store/draftStore";
import {
  DRAFT_SEQUENCE,
  describeStep,
  SEQUENCE_LENGTH,
} from "@/lib/draft-sequence";
import { ChampIcon } from "@/components/champion/ChampIcon";

/**
 * The "you're on the clock" bar for Sequence (Draft) mode. Shows whose turn it
 * is, the champion currently hovered, and the Lock In / Ban + Cancel actions
 * that commit the pick and pass the turn — like real champ select.
 */
export function ActionBar() {
  const mode = useDraftStore((s) => s.mode);
  const step = useDraftStore((s) => s.sequenceStep);
  const pending = useDraftStore((s) => s.pending);
  const lockIn = useDraftStore((s) => s.lockIn);
  const clearHover = useDraftStore((s) => s.clearHover);
  const { byId } = useChampionIndex();

  const hasPending = pending !== null;

  // Enter locks in the hovered champion, Esc cancels it. Ignored while typing in
  // the champion-search box (the picker handles its own keys).
  useEffect(() => {
    if (mode !== "sequence" || !hasPending) return;
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (e.key === "Enter") {
        e.preventDefault();
        lockIn();
      } else if (e.key === "Escape") {
        e.preventDefault();
        clearHover();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, hasPending, lockIn, clearHover]);

  if (mode !== "sequence") return null;

  const done = step >= SEQUENCE_LENGTH;
  const cur = done ? null : DRAFT_SEQUENCE[step];
  const champ = pending ? byId.get(pending.championId) : undefined;
  const isBan = cur?.type === "ban";
  const sideName = cur?.side === "blue" ? "Blue" : "Red";
  const sideText = cur?.side === "blue" ? "text-blue-400" : "text-red-400";
  const accent = cur?.side === "blue" ? "border-l-blue-500" : "border-l-red-500";

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-b border-l-4 ${
        done ? "border-l-green-500" : accent
      } border-[var(--color-rift-border)] bg-black/20 px-4 py-2.5`}
    >
      {done ? (
        <span className="text-sm font-semibold text-green-400">
          ✓ Draft complete — all picks and bans are locked.
        </span>
      ) : (
        <div className="flex items-center gap-2 text-sm">
          <span className="rounded bg-white/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-neutral-300">
            {describeStep(step)}
          </span>
          <span className={`font-semibold ${sideText}`}>{sideName}</span>
          <span className="text-neutral-400">{isBan ? "to ban" : "to pick"}</span>
        </div>
      )}

      {!done &&
        (champ ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-neutral-500">Hovering</span>
            <ChampIcon champion={champ} size={28} className="rounded" />
            <span className="text-sm font-medium text-neutral-100">
              {champ.name}
            </span>
            <button
              onClick={lockIn}
              className={`rounded-md px-3 py-1.5 text-sm font-bold text-white shadow ${
                isBan
                  ? "bg-red-600 hover:bg-red-500"
                  : "bg-green-600 hover:bg-green-500"
              }`}
              title={isBan ? "Ban (Enter)" : "Lock In (Enter)"}
            >
              {isBan ? `🚫 Ban ${champ.name}` : `🔒 Lock In ${champ.name}`}
            </button>
            <button
              onClick={clearHover}
              className="rounded-md border border-[var(--color-rift-border)] px-2.5 py-1.5 text-xs text-neutral-300 hover:bg-white/10"
              title="Cancel (Esc)"
            >
              Cancel
            </button>
          </div>
        ) : (
          <span className="text-xs text-neutral-500">
            {isBan
              ? "Choose a champion to ban, then confirm."
              : "Choose a champion or a suggestion, then Lock In."}
          </span>
        ))}
    </div>
  );
}
