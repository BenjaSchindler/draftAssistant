"use client";

import type { Side } from "@/lib/types";
import { useChampionIndex } from "@/hooks/useChampions";
import { ChampIcon } from "@/components/champion/ChampIcon";
import { useDraftStore } from "@/store/draftStore";
import type { Target } from "@/store/draftStore";

interface BanTrayProps {
  side: Side;
  onClockIndex: number | null; // ban slot highlighted when this side is on the clock
  pendingIndex: number | null; // ban slot currently hovered, awaiting Lock In
  pendingChampionId: string | null;
  interactiveAll: boolean; // Free mode: every ban slot is clickable
  onEdit: (target: Target) => void;
}

export function BanTray({
  side,
  onClockIndex,
  pendingIndex,
  pendingChampionId,
  interactiveAll,
  onEdit,
}: BanTrayProps) {
  const bans = useDraftStore((s) => s.bans[side]);
  const { byId } = useChampionIndex();

  const label = side === "blue" ? "🔵 Bans" : "🔴 Bans";

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold text-neutral-400">{label}</span>
      <div className="flex gap-1.5">
        {bans.map((id, i) => {
          const committed = id ? byId.get(id) : undefined;
          const isPending =
            !id && pendingIndex === i && pendingChampionId !== null;
          const champ =
            committed ?? (isPending ? byId.get(pendingChampionId!) : undefined);
          const isOnClock = onClockIndex === i;
          const clickable = interactiveAll || isOnClock;
          return (
            <button
              key={i}
              disabled={!clickable}
              onClick={() => onEdit({ kind: "ban", side, index: i })}
              title={champ?.name ?? "Empty ban"}
              className={`relative flex h-9 w-9 items-center justify-center rounded border border-[var(--color-rift-border)] bg-black/30 ${
                isOnClock ? "ring-2 ring-yellow-400" : ""
              } ${isPending ? "ring-2 ring-yellow-400/80 animate-pulse" : ""} ${
                clickable ? "hover:bg-white/10" : "cursor-default"
              }`}
            >
              {champ ? (
                <>
                  <ChampIcon
                    champion={champ}
                    size={32}
                    className={`rounded ${
                      isPending ? "opacity-50" : "opacity-70 grayscale"
                    }`}
                  />
                  <span className="absolute inset-0 flex items-center justify-center text-lg text-red-500/80">
                    /
                  </span>
                </>
              ) : (
                <span className="text-neutral-600">▢</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
