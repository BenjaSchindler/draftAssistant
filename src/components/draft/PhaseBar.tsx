"use client";

import { useChampions } from "@/hooks/useChampions";
import { useDraftStore } from "@/store/draftStore";
import { DRAFT_SEQUENCE, describeStep, SEQUENCE_LENGTH } from "@/lib/draft-sequence";

export function PhaseBar() {
  const { data } = useChampions();
  const mode = useDraftStore((s) => s.mode);
  const setMode = useDraftStore((s) => s.setMode);
  const step = useDraftStore((s) => s.sequenceStep);
  const advisingSide = useDraftStore((s) => s.advisingSide);
  const setAdvisingSide = useDraftStore((s) => s.setAdvisingSide);
  const undo = useDraftStore((s) => s.undo);
  const reset = useDraftStore((s) => s.reset);
  const canUndo = useDraftStore((s) => s.history.length > 0);

  const cur = mode === "sequence" ? DRAFT_SEQUENCE[step] : undefined;
  const done = step >= SEQUENCE_LENGTH;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] px-4 py-2">
      <div className="flex items-center gap-3">
        <span className="text-sm font-bold">LoL Draft</span>
        {data && (
          <span className="text-xs text-neutral-500">patch {data.patch}</span>
        )}
        <Segmented
          options={[
            { value: "sequence", label: "Sequence" },
            { value: "free", label: "Free" },
          ]}
          value={mode}
          onChange={(v) => setMode(v as "sequence" | "free")}
        />
      </div>

      <div className="text-sm">
        {mode === "sequence" ? (
          done ? (
            <span className="text-green-400">Draft complete</span>
          ) : (
            <span>
              <span className="text-neutral-400">{describeStep(step)} — </span>
              <span
                className={
                  cur?.side === "blue" ? "text-blue-400" : "text-red-400"
                }
              >
                {cur?.side === "blue" ? "Blue" : "Red"} to {cur?.type}
              </span>
            </span>
          )
        ) : (
          <span className="text-neutral-500">Free mode — click any slot</span>
        )}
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
