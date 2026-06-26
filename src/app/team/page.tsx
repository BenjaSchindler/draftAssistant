"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { POSITION_LABELS, POSITIONS, type Position } from "@/lib/types";
import type { PlayerConfig, PlayerPool } from "@/lib/types";
import { usePools } from "@/hooks/usePools";
import { useChampionIndex } from "@/hooks/useChampions";
import { ChampIcon } from "@/components/champion/ChampIcon";

const PLATFORMS = [
  "la2",
  "la1",
  "na1",
  "br1",
  "euw1",
  "eun1",
  "kr",
  "jp1",
  "oc1",
  "tr1",
  "ru",
];

type Row = { role: Position; gameName: string; tagLine: string; platform: string };

function emptyRows(): Row[] {
  return POSITIONS.map((role) => ({
    role,
    gameName: "",
    tagLine: "",
    platform: "la2",
  }));
}

export default function TeamPage() {
  const [rows, setRows] = useState<Row[]>(emptyRows());
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deep, setDeep] = useState(false);
  const [errors, setErrors] = useState<{ riotId: string; error: string }[]>([]);
  const { data: pools } = usePools();
  const qc = useQueryClient();

  useEffect(() => {
    fetch("/api/team")
      .then((r) => r.json())
      .then((team: { players?: PlayerConfig[] }) => {
        if (team.players?.length) {
          setRows(
            POSITIONS.map((role) => {
              const p = team.players!.find((x) => x.role === role);
              return {
                role,
                gameName: p?.gameName ?? "",
                tagLine: p?.tagLine ?? "",
                platform: p?.platform ?? "la2",
              };
            }),
          );
        }
      })
      .catch(() => {});
  }, []);

  function update(role: Position, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.role === role ? { ...r, ...patch } : r)));
  }

  async function save() {
    setSaving(true);
    const players = rows.filter((r) => r.gameName && r.tagLine);
    await fetch("/api/team", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ players }),
    });
    setSaving(false);
  }

  async function refresh() {
    setRefreshing(true);
    setErrors([]);
    await save();
    const res = await fetch(`/api/team/refresh${deep ? "?deep=1" : ""}`, {
      method: "POST",
    });
    const data = await res.json();
    setErrors(data.errors ?? []);
    await qc.invalidateQueries({ queryKey: ["pools"] });
    setRefreshing(false);
  }

  return (
    <main className="min-h-0 w-full flex-1 overflow-y-auto"><div className="mx-auto max-w-4xl p-6">
      <h1 className="mb-1 text-xl font-bold">Team setup</h1>
      <p className="mb-4 text-sm text-neutral-400">
        Enter each player&apos;s Riot ID. We pull champion pools (mastery + rank)
        to personalize draft suggestions. Tick “deep” to also sample recent
        ranked games for real win rates (slower).
      </p>

      <div className="space-y-2">
        {rows.map((r) => (
          <div
            key={r.role}
            className="flex flex-wrap items-center gap-2 rounded border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] p-2"
          >
            <span className="w-16 text-xs font-semibold uppercase text-neutral-400">
              {POSITION_LABELS[r.role]}
            </span>
            <input
              value={r.gameName}
              onChange={(e) => update(r.role, { gameName: e.target.value })}
              placeholder="Game name"
              className="min-w-0 flex-1 rounded border border-[var(--color-rift-border)] bg-black/30 px-2 py-1 text-sm outline-none focus:border-blue-500"
            />
            <span className="text-neutral-500">#</span>
            <input
              value={r.tagLine}
              onChange={(e) => update(r.role, { tagLine: e.target.value })}
              placeholder="TAG"
              className="w-20 rounded border border-[var(--color-rift-border)] bg-black/30 px-2 py-1 text-sm outline-none focus:border-blue-500"
            />
            <select
              value={r.platform}
              onChange={(e) => update(r.role, { platform: e.target.value })}
              className="rounded border border-[var(--color-rift-border)] bg-black/30 px-2 py-1 text-sm"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          onClick={save}
          disabled={saving}
          className="rounded border border-[var(--color-rift-border)] px-3 py-1.5 text-sm hover:bg-white/10 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save team"}
        </button>
        <button
          onClick={refresh}
          disabled={refreshing}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {refreshing ? "Fetching pools…" : "Fetch champion pools"}
        </button>
        <label className="flex items-center gap-1.5 text-xs text-neutral-400">
          <input
            type="checkbox"
            checked={deep}
            onChange={(e) => setDeep(e.target.checked)}
          />
          deep (sample recent games for win rates)
        </label>
      </div>

      {errors.length > 0 && (
        <div className="mt-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-300">
          {errors.map((e, i) => (
            <div key={i}>
              {e.riotId}: {e.error}
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 space-y-3">
        {pools?.map((pool) => (
          <PoolCard key={pool.role} pool={pool} />
        ))}
      </div>
      </div>
    </main>
  );
}

function PoolCard({ pool }: { pool: PlayerPool }) {
  const { byKey } = useChampionIndex();
  return (
    <div className="rounded border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold uppercase text-neutral-400">
            {POSITION_LABELS[pool.role]}
          </span>{" "}
          <span className="text-sm text-neutral-200">
            {pool.gameName}
            <span className="text-neutral-500">#{pool.tagLine}</span>
          </span>
        </div>
        <span className="text-xs text-neutral-500">
          {pool.rank ?? "Unranked"}
          {pool.sampleSize > 0 && ` · ${pool.sampleSize} games sampled`}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {pool.champions.slice(0, 14).map((c) => {
          const champ = byKey.get(c.championKey);
          if (!champ) return null;
          return (
            <div
              key={c.championKey}
              className="flex flex-col items-center"
              title={`${champ.name} · M${c.masteryLevel}${
                c.winrate !== null
                  ? ` · ${Math.round(c.winrate * 100)}% (${c.games}g)`
                  : ""
              }`}
            >
              <ChampIcon champion={champ} size={36} className="rounded" />
              <span className="text-[10px] text-neutral-500">
                {c.winrate !== null
                  ? `${Math.round(c.winrate * 100)}%`
                  : `M${c.masteryLevel}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
