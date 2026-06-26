"use client";

import type { Side } from "@/lib/types";
import { useChampionIndex } from "@/hooks/useChampions";
import { ChampIcon } from "@/components/champion/ChampIcon";
import { useDraftStore } from "@/store/draftStore";
import type { Target } from "@/store/draftStore";

interface BanTrayProps {
  side: Side;
  onClockIndex: number | null; // ban index highlighted when this side is on the clock
  onEdit: (target: Target) => void;
}

export function BanTray({ side, onClockIndex, onEdit }: BanTrayProps) {
  const bans = useDraftStore((s) => s.bans[side]);
  const setBan = useDraftStore((s) => s.setBan);
  const { byId } = useChampionIndex();

  const label = side === "blue" ? "🔵 Bans" : "🔴 Bans";

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold text-neutral-400">{label}</span>
      <div className="flex gap-1.5">
        {bans.map((id, i) => {
          const champ = id ? byId.get(id) : undefined;
          const isOnClock = onClockIndex === i;
          return (
            <button
              key={i}
              onClick={() => onEdit({ kind: "ban", side, index: i })}
              title={champ?.name ?? "Empty ban"}
              className={`relative flex h-9 w-9 items-center justify-center rounded border border-[var(--color-rift-border)] bg-black/30 ${
                isOnClock ? "ring-2 ring-yellow-400" : ""
              } hover:bg-white/10`}
            >
              {champ ? (
                <>
                  <ChampIcon
                    champion={champ}
                    size={32}
                    className="rounded opacity-70 grayscale"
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
