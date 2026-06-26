"use client";

import { useEffect, useState } from "react";
import { POSITION_LABELS, POSITIONS, type Position, type Side } from "@/lib/types";
import {
  useDraftStore,
  onClockTarget,
  pendingTarget,
  ourOpenRoles,
  selectEffectiveRole,
  selectUsedChampionIds,
  type Target,
} from "@/store/draftStore";
import { PhaseBar } from "./PhaseBar";
import { ActionBar } from "./ActionBar";
import { PickColumn } from "./PickColumn";
import { BanTray } from "./BanTray";
import { SuggestionPanel } from "./SuggestionPanel";
import { ChampionPicker } from "@/components/champion/ChampionPicker";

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
  const pTarget = pendingTarget(state);
  const effectiveRole = selectEffectiveRole(state);
  const usedIds = selectUsedChampionIds(state);

  const blueIsUs = state.advisingSide === "blue";
  const inDraft = state.mode === "sequence";

  // The hovered champion (awaiting Lock In) and where it would land.
  const pendingChampionId = state.pending?.championId ?? null;
  const pendingPickSide = pTarget?.kind === "pick" ? pTarget.side : null;
  const pendingPickRole = pTarget?.kind === "pick" ? pTarget.role : null;
  const pendingBanSide = pTarget?.kind === "ban" ? pTarget.side : null;
  const pendingBanIndex = pTarget?.kind === "ban" ? pTarget.index : null;

  // Which pick slots to ring as "on the clock". While a champion is hovered we
  // focus the exact slot it will fill; otherwise we ring the picking side's empty
  // slots (or the user's focused role on our side). Bans ring a single slot.
  function onClockRolesFor(side: Side): Position[] {
    if (pTarget?.kind === "pick" && pTarget.side === side) return [pTarget.role];
    if (onClock?.kind !== "pick" || onClock.side !== side) return [];
    const empty = ourOpenRoles(state.picks, side);
    if (side === state.advisingSide && state.activeRole && empty.includes(state.activeRole))
      return [state.activeRole];
    return empty;
  }

  // Which slots actually open the picker on click. In Draft mode only the
  // on-clock side's empty slots are editable (turn order is enforced — use Undo
  // to fix mistakes); Free mode lets you edit any slot.
  function editableRolesFor(side: Side): Position[] {
    if (!inDraft) return POSITIONS;
    if (onClock?.kind === "pick" && onClock.side === side)
      return ourOpenRoles(state.picks, side);
    return [];
  }

  function handleSelect(championId: string) {
    const fresh = useDraftStore.getState();
    if (!editing) return;
    if (!inDraft) {
      // Free mode: commit immediately to the clicked slot.
      if (editing.kind === "ban") fresh.setBan(editing.side, editing.index, championId);
      else fresh.setPick(editing.side, editing.role, championId);
    } else {
      // Draft mode: the picker only opens for the on-clock slot, so preview it
      // (the ActionBar's Lock In commits it and passes the turn).
      fresh.hover(championId, editing.kind === "pick" ? editing.role : undefined);
    }
    setEditing(null);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PhaseBar />
      <ActionBar />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[minmax(220px,1fr)_minmax(320px,1.5fr)_minmax(220px,1fr)] lg:overflow-hidden">
        <section className="lg:min-h-0 lg:overflow-y-auto">
          <ColumnHeader side="blue" us={blueIsUs} />
          <PickColumn
            side="blue"
            onClockRoles={onClockRolesFor("blue")}
            editableRoles={editableRolesFor("blue")}
            activeRole={effectiveRole}
            pendingChampionId={pendingPickSide === "blue" ? pendingChampionId : null}
            pendingRole={pendingPickSide === "blue" ? pendingPickRole : null}
            canClear={!inDraft}
            onEdit={setEditing}
          />
        </section>

        <section className="order-last lg:order-none lg:min-h-0">
          <SuggestionPanel />
        </section>

        <section className="lg:min-h-0 lg:overflow-y-auto">
          <ColumnHeader side="red" us={!blueIsUs} />
          <PickColumn
            side="red"
            onClockRoles={onClockRolesFor("red")}
            editableRoles={editableRolesFor("red")}
            activeRole={effectiveRole}
            pendingChampionId={pendingPickSide === "red" ? pendingChampionId : null}
            pendingRole={pendingPickSide === "red" ? pendingPickRole : null}
            canClear={!inDraft}
            onEdit={setEditing}
          />
        </section>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-t border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] px-4 py-3">
        <BanTray
          side="blue"
          onClockIndex={
            onClock?.kind === "ban" && onClock.side === "blue"
              ? onClock.index
              : null
          }
          pendingIndex={pendingBanSide === "blue" ? pendingBanIndex : null}
          pendingChampionId={pendingBanSide === "blue" ? pendingChampionId : null}
          interactiveAll={!inDraft}
          onEdit={setEditing}
        />
        <BanTray
          side="red"
          onClockIndex={
            onClock?.kind === "ban" && onClock.side === "red"
              ? onClock.index
              : null
          }
          pendingIndex={pendingBanSide === "red" ? pendingBanIndex : null}
          pendingChampionId={pendingBanSide === "red" ? pendingChampionId : null}
          interactiveAll={!inDraft}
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

