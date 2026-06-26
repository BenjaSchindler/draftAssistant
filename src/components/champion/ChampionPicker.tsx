"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChampions } from "@/hooks/useChampions";
import { ChampIcon } from "./ChampIcon";
import type { ChampionTag } from "@/lib/types";

const TAGS: ChampionTag[] = [
  "Fighter",
  "Tank",
  "Mage",
  "Assassin",
  "Marksman",
  "Support",
];

interface ChampionPickerProps {
  open: boolean;
  title?: string;
  /** Champion ids already picked/banned — shown dimmed and unselectable. */
  disabledIds: Set<string>;
  onSelect: (championId: string) => void;
  onClose: () => void;
}

export function ChampionPicker({
  open,
  title = "Pick a champion",
  disabledIds,
  onSelect,
  onClose,
}: ChampionPickerProps) {
  const { data } = useChampions();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<ChampionTag | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setTag(null);
      // focus after paint
      const t = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [open]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return data.champions.filter((c) => {
      if (tag && !c.tags.includes(tag)) return false;
      if (needle && !c.name.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [data, q, tag]);

  if (!open) return null;

  const firstEnabled = filtered.find((c) => !disabledIds.has(c.id));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-[8vh]"
      onMouseDown={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-3xl flex-col rounded-xl border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--color-rift-border)] p-3">
          <span className="text-sm font-semibold text-neutral-200">{title}</span>
          <button
            onClick={onClose}
            className="rounded px-2 py-1 text-xs text-neutral-400 hover:bg-white/10"
          >
            Esc ✕
          </button>
        </div>

        <div className="flex flex-col gap-2 p-3">
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && firstEnabled) {
                onSelect(firstEnabled.id);
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
            placeholder="Type a champion name… (Enter to pick the first match)"
            className="w-full rounded-md border border-[var(--color-rift-border)] bg-black/30 px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
          <div className="flex flex-wrap gap-1">
            {TAGS.map((t) => (
              <button
                key={t}
                onClick={() => setTag(tag === t ? null : t)}
                className={`rounded-full px-2.5 py-1 text-xs ${
                  tag === t
                    ? "bg-blue-600 text-white"
                    : "bg-white/5 text-neutral-300 hover:bg-white/10"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2 overflow-y-auto p-3 pt-0">
          {filtered.map((c) => {
            const disabled = disabledIds.has(c.id);
            return (
              <button
                key={c.id}
                disabled={disabled}
                onClick={() => onSelect(c.id)}
                title={c.name}
                className={`flex flex-col items-center gap-1 rounded-md p-1 ${
                  disabled
                    ? "cursor-not-allowed opacity-30"
                    : "hover:bg-white/10"
                }`}
              >
                <ChampIcon champion={c} size={48} className="rounded" />
                <span className="w-full truncate text-center text-[10px] text-neutral-300">
                  {c.name}
                </span>
              </button>
            );
          })}
          {!data && (
            <span className="col-span-full p-4 text-center text-sm text-neutral-500">
              Loading champions…
            </span>
          )}
          {data && filtered.length === 0 && (
            <span className="col-span-full p-4 text-center text-sm text-neutral-500">
              No champions match.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
