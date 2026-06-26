"use client";

import type { Position, Side } from "@/lib/types";
import { POSITION_LABELS } from "@/lib/types";
import { useChampionIndex } from "@/hooks/useChampions";
import { ChampIcon } from "@/components/champion/ChampIcon";
import { useDraftStore } from "@/store/draftStore";
import type { Target } from "@/store/draftStore";

interface PickColumnProps {
  side: Side;
  onClockRole: Position | null; // highlighted role if this side is on the clock for a pick
  activeRole: Position | null; // suggestion target highlight
  onEdit: (target: Target) => void;
}

export function PickColumn({
  side,
  onClockRole,
  activeRole,
  onEdit,
}: PickColumnProps) {
  const slots = useDraftStore((s) => s.picks[side]);
  const setPick = useDraftStore((s) => s.setPick);
  const setActiveRole = useDraftStore((s) => s.setActiveRole);
  const advisingSide = useDraftStore((s) => s.advisingSide);
  const { byId } = useChampionIndex();

  const accent = side === "blue" ? "border-l-blue-500" : "border-l-red-500";

  return (
    <div className="flex flex-col gap-2">
      {slots.map((slot) => {
        const champ = slot.championId ? byId.get(slot.championId) : undefined;
        const onClock = onClockRole === slot.role;
        const isActive = side === advisingSide && activeRole === slot.role;
        return (
          <div
            key={slot.role}
            onClick={() => {
              if (side === advisingSide) setActiveRole(slot.role);
              onEdit({ kind: "pick", side, role: slot.role });
            }}
            className={`group flex cursor-pointer items-center gap-3 rounded-md border border-l-4 ${accent} border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] p-2 transition ${
              onClock ? "ring-2 ring-yellow-400" : ""
            } ${isActive ? "outline outline-1 outline-blue-400/60" : ""} hover:bg-white/5`}
          >
            <span className="w-9 shrink-0 text-center text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
              {shortRole(slot.role)}
            </span>
            {champ ? (
              <ChampIcon champion={champ} size={40} className="rounded" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded border border-dashed border-neutral-600 text-neutral-600">
                +
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm text-neutral-100">
                {champ?.name ?? <span className="text-neutral-500">Empty</span>}
              </div>
              {slot.playerName && (
                <div className="truncate text-[11px] text-neutral-500">
                  {slot.playerName}
                </div>
              )}
            </div>
            {slot.championId && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setPick(side, slot.role, null);
                }}
                className="hidden rounded px-1.5 text-neutral-500 hover:text-red-400 group-hover:block"
                title="Clear"
              >
                ✕
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function shortRole(role: Position): string {
  return role === "JUNGLE"
    ? "JG"
    : role === "SUPPORT"
      ? "SUP"
      : role === "ADC"
        ? "BOT"
        : POSITION_LABELS[role].toUpperCase();
}
