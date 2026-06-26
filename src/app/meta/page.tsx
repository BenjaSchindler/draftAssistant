"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  POSITIONS,
  POSITION_LABELS,
  type LaneMetaEntry,
  type MatchupEntry,
  type Position,
  type SynergyEntry,
} from "@/lib/types";
import { useChampionIndex } from "@/hooks/useChampions";
import { ChampIcon } from "@/components/champion/ChampIcon";

type SortCol = "tier" | "winrate" | "pickrate" | "banrate" | "kda";

const TIER_COLOR: Record<number, string> = {
  1: "bg-emerald-500/20 text-emerald-300",
  2: "bg-green-500/20 text-green-300",
  3: "bg-yellow-500/20 text-yellow-300",
  4: "bg-orange-500/20 text-orange-300",
  5: "bg-red-500/20 text-red-300",
};

export default function MetaPage() {
  const [position, setPosition] = useState<Position>("MID");
  const [sort, setSort] = useState<{ col: SortCol; dir: 1 | -1 }>({
    col: "tier",
    dir: 1,
  });
  const [selected, setSelected] = useState<number | null>(null);

  const { data } = useQuery({
    queryKey: ["tierlist", position],
    queryFn: async (): Promise<{ patch: string | null; entries: LaneMetaEntry[] }> => {
      const r = await fetch(`/api/meta/tierlist?position=${position}`);
      return r.json();
    },
  });

  const entries = [...(data?.entries ?? [])].sort((a, b) => {
    const av = a[sort.col];
    const bv = b[sort.col];
    return (av - bv) * sort.dir;
  });

  function toggleSort(col: SortCol) {
    setSort((s) =>
      s.col === col ? { col, dir: (s.dir * -1) as 1 | -1 } : { col, dir: col === "tier" ? 1 : -1 },
    );
  }

  return (
    <main className="min-h-0 w-full flex-1 overflow-y-auto"><div className="mx-auto max-w-4xl p-6">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-xl font-bold">Meta tier list</h1>
        <span className="text-xs text-neutral-500">
          {data?.patch ? `patch ${data.patch}` : "no meta data — run npm run build:meta"}
        </span>
      </div>

      <div className="mb-3 inline-flex overflow-hidden rounded border border-[var(--color-rift-border)]">
        {POSITIONS.map((p) => (
          <button
            key={p}
            onClick={() => setPosition(p)}
            className={`px-3 py-1.5 text-sm ${
              position === p ? "bg-blue-600 text-white" : "text-neutral-300 hover:bg-white/10"
            }`}
          >
            {POSITION_LABELS[p]}
          </button>
        ))}
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[var(--color-rift-border)] text-left text-xs text-neutral-500">
            <th className="py-2">Champion</th>
            <SortTh label="Tier" col="tier" sort={sort} onClick={toggleSort} />
            <SortTh label="Win %" col="winrate" sort={sort} onClick={toggleSort} />
            <SortTh label="Pick %" col="pickrate" sort={sort} onClick={toggleSort} />
            <SortTh label="Ban %" col="banrate" sort={sort} onClick={toggleSort} />
            <SortTh label="KDA" col="kda" sort={sort} onClick={toggleSort} />
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <Row key={e.championKey} e={e} onClick={() => setSelected(e.championKey)} />
          ))}
        </tbody>
      </table>
      {entries.length === 0 && (
        <p className="mt-6 text-center text-sm text-neutral-500">
          No data for this lane. Run <code>npm run build:meta</code>.
        </p>
      )}

      {selected !== null && (
        <ChampionDetail
          championKey={selected}
          position={position}
          onClose={() => setSelected(null)}
        />
      )}
      </div>
    </main>
  );
}

function SortTh({
  label,
  col,
  sort,
  onClick,
}: {
  label: string;
  col: SortCol;
  sort: { col: SortCol; dir: 1 | -1 };
  onClick: (c: SortCol) => void;
}) {
  return (
    <th className="py-2">
      <button onClick={() => onClick(col)} className="hover:text-neutral-200">
        {label}
        {sort.col === col ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
}

function Row({ e, onClick }: { e: LaneMetaEntry; onClick: () => void }) {
  const { byKey } = useChampionIndex();
  const champ = byKey.get(e.championKey);
  return (
    <tr
      onClick={onClick}
      className="cursor-pointer border-b border-[var(--color-rift-border)]/50 hover:bg-white/5"
    >
      <td className="flex items-center gap-2 py-1.5">
        {champ && <ChampIcon champion={champ} size={28} className="rounded" />}
        <span className="text-neutral-200">{champ?.name ?? e.championKey}</span>
      </td>
      <td>
        <span className={`rounded px-1.5 py-0.5 text-xs ${TIER_COLOR[e.tier] ?? ""}`}>
          {e.tier}
        </span>
      </td>
      <td className="tabular-nums text-neutral-300">{(e.winrate * 100).toFixed(1)}</td>
      <td className="tabular-nums text-neutral-400">{(e.pickrate * 100).toFixed(1)}</td>
      <td className="tabular-nums text-neutral-400">{(e.banrate * 100).toFixed(1)}</td>
      <td className="tabular-nums text-neutral-400">{e.kda.toFixed(2)}</td>
    </tr>
  );
}

function ChampionDetail({
  championKey,
  position,
  onClose,
}: {
  championKey: number;
  position: Position;
  onClose: () => void;
}) {
  const { byKey } = useChampionIndex();
  const champ = byKey.get(championKey);
  const { data } = useQuery({
    queryKey: ["meta-champion", championKey, position],
    queryFn: async (): Promise<{
      strongAgainst: MatchupEntry[];
      weakAgainst: MatchupEntry[];
      synergies: SynergyEntry[];
    }> => {
      const r = await fetch(`/api/meta/champion?key=${championKey}&position=${position}`);
      return r.json();
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] p-4"
        onMouseDown={(ev) => ev.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          {champ && <ChampIcon champion={champ} size={40} className="rounded" />}
          <span className="text-lg font-semibold">{champ?.name}</span>
          <span className="text-xs text-neutral-500">{POSITION_LABELS[position]}</span>
          <button onClick={onClose} className="ml-auto text-neutral-400 hover:text-neutral-200">
            ✕
          </button>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <MatchupList title="Strong against" rows={data?.strongAgainst ?? []} good />
          <MatchupList title="Weak against" rows={data?.weakAgainst ?? []} />
          <SynergyList rows={data?.synergies ?? []} />
        </div>
        {!data && <p className="mt-3 text-sm text-neutral-500">Loading…</p>}
      </div>
    </div>
  );
}

function MatchupList({
  title,
  rows,
  good,
}: {
  title: string;
  rows: MatchupEntry[];
  good?: boolean;
}) {
  const { byKey } = useChampionIndex();
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase text-neutral-400">{title}</h3>
      {rows.length === 0 && <p className="text-xs text-neutral-600">—</p>}
      {rows.map((m) => {
        const c = byKey.get(m.vsKey);
        return (
          <div key={m.vsKey} className="flex items-center gap-2 py-0.5">
            {c && <ChampIcon champion={c} size={22} className="rounded" />}
            <span className="flex-1 truncate text-xs text-neutral-300">{c?.name}</span>
            <span className={`text-xs tabular-nums ${good ? "text-green-400" : "text-red-400"}`}>
              {(m.winrate * 100).toFixed(0)}%
            </span>
          </div>
        );
      })}
    </div>
  );
}

function SynergyList({ rows }: { rows: SynergyEntry[] }) {
  const { byKey } = useChampionIndex();
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase text-neutral-400">Pairs well with</h3>
      {rows.length === 0 && <p className="text-xs text-neutral-600">—</p>}
      {rows.map((s) => {
        const c = byKey.get(s.withKey);
        return (
          <div key={s.withKey} className="flex items-center gap-2 py-0.5">
            {c && <ChampIcon champion={c} size={22} className="rounded" />}
            <span className="flex-1 truncate text-xs text-neutral-300">{c?.name}</span>
            <span className="text-xs tabular-nums text-sky-300">
              {(s.winrate * 100).toFixed(0)}%
            </span>
          </div>
        );
      })}
    </div>
  );
}
