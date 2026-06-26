"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useDraftStore, selectEffectiveRole } from "@/store/draftStore";
import { useChampionIndex } from "@/hooks/useChampions";
import { usePools } from "@/hooks/usePools";
import type { SuggestionResponse } from "@/lib/engine/types";
import type { Side } from "@/lib/types";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function useSuggestions() {
  const picks = useDraftStore((s) => s.picks);
  const bans = useDraftStore((s) => s.bans);
  const advisingSide = useDraftStore((s) => s.advisingSide);
  const openRole = useDraftStore(selectEffectiveRole);
  const { byId } = useChampionIndex();
  const { data: pools } = usePools();

  const body = useMemo(() => {
    if (!openRole) return "";
    const enemy: Side = advisingSide === "blue" ? "red" : "blue";
    const toKey = (id: string | null) =>
      id ? (byId.get(id)?.key ?? null) : null;
    const picksFor = (side: Side) =>
      picks[side]
        .map((p) => ({ key: toKey(p.championId), position: p.role }))
        .filter((p): p is { key: number; position: typeof p.position } => p.key !== null)
        .map((p) => ({ championKey: p.key, position: p.position }));
    const banKeys = [...bans.blue, ...bans.red]
      .map(toKey)
      .filter((k): k is number => k !== null);

    // Restrict to the open-role player's champion pool when we have it.
    const pool = pools?.find((p) => p.role === openRole);
    const poolKeys = pool?.champions.map((c) => c.championKey) ?? null;
    const proficiency: Record<string, number> = {};
    for (const c of pool?.champions ?? [])
      proficiency[String(c.championKey)] = c.proficiency;

    return JSON.stringify({
      ourPicks: picksFor(advisingSide),
      enemyPicks: picksFor(enemy),
      bans: banKeys,
      openRole,
      pool: poolKeys,
      proficiency,
      topN: 12,
    });
  }, [picks, bans, advisingSide, openRole, byId, pools]);

  const debouncedBody = useDebounced(body, 300);

  const query = useQuery({
    queryKey: ["suggest", debouncedBody],
    enabled: debouncedBody !== "",
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<SuggestionResponse> => {
      const res = await fetch("/api/draft/suggest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: debouncedBody,
      });
      if (!res.ok) throw new Error("suggestion request failed");
      return res.json();
    },
  });

  return { ...query, openRole };
}
