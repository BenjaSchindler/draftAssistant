"use client";

import { useQuery } from "@tanstack/react-query";
import type { PlayerPool } from "@/lib/types";

export function usePools() {
  return useQuery({
    queryKey: ["pools"],
    queryFn: async (): Promise<PlayerPool[]> => {
      const res = await fetch("/api/team/pools");
      if (!res.ok) throw new Error("failed to load pools");
      return (await res.json()).pools as PlayerPool[];
    },
    staleTime: 5 * 60_000,
  });
}
