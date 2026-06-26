"use client";

import { useChampions } from "@/hooks/useChampions";
import { useDraftStore } from "@/store/draftStore";

export function PhaseBar() {
  const { data } = useChampions();
  const mode = useDraftStore((s) => s.mode);
  const setMode = useDraftStore((s) => s.setMode);
  const advisingSide = useDraftStore((s) => s.advisingSide);
  const setAdvisingSide = useDraftStore((s) => s.setAdvisingSide);
  const undo = useDraftStore((s) => s.undo);
  const reset = useDraftStore((s) => s.reset);
  const canUndo = useDraftStore((s) => s.history.length > 0);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] px-4 py-2">
      <div className="flex items-center gap-3">
        <span className="text-sm font-bold">LoL Draft</span>
        {data && (
          <span className="text-xs text-neutral-500">patch {data.patch}</span>
        )}
        <Segmented
          options={[
            { value: "sequence", label: "Draft" },
            { value: "free", label: "Free" },
          ]}
          value={mode}
          onChange={(v) => setMode(v as "sequence" | "free")}
        />
      </div>

      <div className="text-sm text-neutral-500">
        {mode === "sequence"
          ? "Draft mode — pick & ban in order, then Lock In"
          : "Free mode — click any slot to edit"}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs text-neutral-500">We are</span>
        <Segmented
          options={[
            { value: "blue", label: "Blue" },
            { value: "red", label: "Red" },
          ]}
          value={advisingSide}
          onChange={(v) => setAdvisingSide(v as "blue" | "red")}
        />
        <button
          onClick={undo}
          disabled={!canUndo}
          className="rounded border border-[var(--color-rift-border)] px-2 py-1 text-xs text-neutral-300 hover:bg-white/10 disabled:opacity-40"
        >
          ↶ Undo
        </button>
        <button
          onClick={reset}
          className="rounded border border-[var(--color-rift-border)] px-2 py-1 text-xs text-neutral-300 hover:bg-white/10"
        >
          Reset
        </button>
      </div>
    </div>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex overflow-hidden rounded border border-[var(--color-rift-border)]">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`px-2.5 py-1 text-xs ${
            value === o.value
              ? "bg-blue-600 text-white"
              : "text-neutral-300 hover:bg-white/10"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
