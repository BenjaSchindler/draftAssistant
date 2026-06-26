import { NextResponse } from "next/server";
import { getTeam, putPools } from "@/lib/db/repositories";
import { buildPlayerPool } from "@/lib/riot/poolBuilder";
import { RiotError } from "@/lib/riot/api";
import type { PlayerPool } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const deep = new URL(req.url).searchParams.get("deep") === "1";
  const team = getTeam();
  if (!team || team.players.length === 0) {
    return NextResponse.json({ error: "no team configured" }, { status: 400 });
  }

  const pools: PlayerPool[] = [];
  const errors: { role: string; riotId: string; error: string }[] = [];

  // Sequential to stay well under Riot rate limits.
  for (const p of team.players) {
    try {
      pools.push(await buildPlayerPool(p, { deep }));
    } catch (e) {
      errors.push({
        role: p.role,
        riotId: `${p.gameName}#${p.tagLine}`,
        error:
          e instanceof RiotError
            ? e.status === 404
              ? "Riot ID not found"
              : e.status === 401 || e.status === 403
                ? "Riot key invalid/expired"
                : `Riot API ${e.status}`
            : e instanceof Error
              ? e.message
              : "error",
      });
    }
  }

  putPools(pools);
  return NextResponse.json({ pools, errors });
}
