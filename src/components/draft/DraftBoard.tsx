"use client";

import { useEffect, useState } from "react";
import { POSITION_LABELS, POSITIONS, type Position } from "@/lib/types";
import {
  useDraftStore,
  onClockTarget,
  selectEffectiveRole,
  selectUsedChampionIds,
  type Target,
} from "@/store/draftStore";
import { PhaseBar } from "./PhaseBar";
import { PickColumn } from "./PickColumn";
import { BanTray } from "./BanTray";
import { SuggestionPanel } from "./SuggestionPanel";
import { ChampionPicker } from "@/components/champion/ChampionPicker";

function sameTarget(a: Target | null, b: Target | null): boolean {
  if (!a || !b || a.kind !== b.kind || a.side !== b.side) return false;
  return a.kind === "ban" && b.kind === "ban"
    ? a.index === b.index
    : a.kind === "pick" && b.kind === "pick"
      ? a.role === b.role
      : false;
}

export function DraftBoard() {
  const state = useDraftStore();
  const [editing, setEditing] = useState<Target | null>(null);

  // Restore the last draft from localStorage after mount (avoids SSR mismatch).
  useEffect(() => {
    useDraftStore.persist.rehydrate();
  }, []);

  // Label our side's slots with the configured player names; clear the enemy side.
  const advisingSide = state.advisingSide;
  useEffect(() => {
    fetch("/api/team")
      .then((r) => r.json())
      .then((team: { players?: { role: Position; gameName: string }[] }) => {
        const ours: Partial<Record<Position, string | null>> = {};
        for (const p of team.players ?? []) ours[p.role] = p.gameName;
        const clear: Partial<Record<Position, string | null>> = {};
        for (const r of POSITIONS) clear[r] = null;
        const setNames = useDraftStore.getState().setPlayerNames;
        setNames(advisingSide, ours);
        setNames(advisingSide === "blue" ? "red" : "blue", clear);
      })
      .catch(() => {});
  }, [advisingSide]);

  const onClock = onClockTarget(state);
  const effectiveRole = selectEffectiveRole(state);
  const usedIds = selectUsedChampionIds(state);

  const blueIsUs = state.advisingSide === "blue";

  function handleSelect(championId: string) {
    const fresh = useDraftStore.getState();
    const oc = onClockTarget(fresh);
    if (editing && sameTarget(editing, oc)) {
      fresh.place(championId);
    } else if (editing?.kind === "pick") {
      fresh.setPick(editing.side, editing.role, championId);
    } else if (editing?.kind === "ban") {
      fresh.setBan(editing.side, editing.index, championId);
    }
    setEditing(null);
  }

  return (
    <div className="flex flex-col">
      <PhaseBar />

      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(220px,1fr)_minmax(320px,1.5fr)_minmax(220px,1fr)]">
        <section>
          <ColumnHeader side="blue" us={blueIsUs} />
          <PickColumn
            side="blue"
            onClockRole={
              onClock?.kind === "pick" && onClock.side === "blue"
                ? onClock.role
                : null
            }
            activeRole={effectiveRole}
            onEdit={setEditing}
          />
        </section>

        <section className="order-last lg:order-none">
          <SuggestionPanel />
        </section>

        <section>
          <ColumnHeader side="red" us={!blueIsUs} />
          <PickColumn
            side="red"
            onClockRole={
              onClock?.kind === "pick" && onClock.side === "red"
                ? onClock.role
                : null
            }
            activeRole={effectiveRole}
            onEdit={setEditing}
          />
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] px-4 py-3">
        <BanTray
          side="blue"
          onClockIndex={
            onClock?.kind === "ban" && onClock.side === "blue"
              ? onClock.index
              : null
          }
          onEdit={setEditing}
        />
        <BanTray
          side="red"
          onClockIndex={
            onClock?.kind === "ban" && onClock.side === "red"
              ? onClock.index
              : null
          }
          onEdit={setEditing}
        />
      </div>

      <ChampionPicker
        open={editing !== null}
        title={pickerTitle(editing)}
        disabledIds={usedIds}
        onSelect={handleSelect}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}

function pickerTitle(t: Target | null): string {
  if (!t) return "Pick a champion";
  const side = t.side === "blue" ? "Blue" : "Red";
  if (t.kind === "ban") return `${side} — ban`;
  return `${side} — ${POSITION_LABELS[t.role]}`;
}

function ColumnHeader({ side, us }: { side: "blue" | "red"; us: boolean }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <span
        className={`text-sm font-bold ${
          side === "blue" ? "text-blue-400" : "text-red-400"
        }`}
      >
        {side === "blue" ? "Blue" : "Red"}
      </span>
      <span className="text-[11px] uppercase tracking-wide text-neutral-500">
        {us ? "Us" : "Enemy"}
      </span>
    </div>
  );
}

