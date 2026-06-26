"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ChampionsResponse, ChampionStatic } from "@/lib/types";

async function fetchChampions(): Promise<ChampionsResponse> {
  const res = await fetch("/api/champions/static");
  if (!res.ok) throw new Error("Failed to load champions");
  return res.json();
}

/** Static champion universe — fetched once, cached for the session. */
export function useChampions() {
  return useQuery({
    queryKey: ["champions"],
    queryFn: fetchChampions,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/** Lookup maps keyed by DDragon id and numeric key, derived from the champion list. */
export function useChampionIndex() {
  const { data, ...rest } = useChampions();
  const index = useMemo(() => {
    const byId = new Map<string, ChampionStatic>();
    const byKey = new Map<number, ChampionStatic>();
    for (const c of data?.champions ?? []) {
      byId.set(c.id, c);
      byKey.set(c.key, c);
    }
    return { byId, byKey };
  }, [data]);
  return { ...rest, data, ...index };
}
