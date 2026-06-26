"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useDraftStore, suggestionRoles } from "@/store/draftStore";
import { useChampionIndex } from "@/hooks/useChampions";
import { usePools } from "@/hooks/usePools";
import type { SuggestionResponse } from "@/lib/engine/types";
import type { Position, Side } from "@/lib/types";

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
  const activeRole = useDraftStore((s) => s.activeRole);
  const preferredComp = useDraftStore((s) => s.preferredComp);
  const { byId } = useChampionIndex();
  const { data: pools } = usePools();

  // All our open roles (or a single focused one) — pick-order is flexible.
  const openRoles = useMemo(
    () => suggestionRoles(picks, advisingSide, activeRole),
    [picks, advisingSide, activeRole],
  );

  const body = useMemo(() => {
    if (!openRoles.length) return "";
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

    // Per-role pools: each open role draws from that role's player's pool.
    const roleData = openRoles.map((role: Position) => {
      const pool = pools?.find((p) => p.role === role);
      const proficiency: Record<string, number> = {};
      const mastery: Record<string, number> = {};
      for (const c of pool?.champions ?? []) {
        proficiency[String(c.championKey)] = c.proficiency;
        mastery[String(c.championKey)] = c.masteryPoints;
      }
      return {
        role,
        pool: pool?.champions.map((c) => c.championKey) ?? null,
        proficiency,
        mastery,
      };
    });

    return JSON.stringify({
      ourPicks: picksFor(advisingSide),
      enemyPicks: picksFor(enemy),
      bans: banKeys,
      openRoles,
      roleData,
      preferredArchetype: preferredComp === "OFF" ? null : preferredComp,
      // Return the full ranked list — the panel does its own search + windowing.
      topN: 1000,
    });
  }, [picks, bans, advisingSide, openRoles, byId, pools, preferredComp]);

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

  return { ...query, openRoles };
}
