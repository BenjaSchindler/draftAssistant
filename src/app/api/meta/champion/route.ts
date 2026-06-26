import { NextResponse } from "next/server";
import { getLatestMetaSnapshot } from "@/lib/db/repositories";
import { laneKey, POSITIONS, type Position } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const key = Number(searchParams.get("key"));
  const position = (searchParams.get("position") ?? "").toUpperCase() as Position;
  if (!key || !POSITIONS.includes(position)) {
    return NextResponse.json({ error: "key and position required" }, { status: 400 });
  }

  const snap = getLatestMetaSnapshot();
  if (!snap) return NextResponse.json({ lane: null, strongAgainst: [], weakAgainst: [], synergies: [] });

  const lane = snap.laneMeta[laneKey(key, position)] ?? null;

  // Matchups were computed at the champion's analyzed position; fall back to any.
  let matchups = snap.matchups[laneKey(key, position)];
  if (!matchups) {
    const anyKey = Object.keys(snap.matchups).find((k) => k.startsWith(`${key}:`));
    matchups = anyKey ? snap.matchups[anyKey] : [];
  }

  const strongAgainst = matchups
    .filter((m) => m.winrate > 0.5)
    .sort((a, b) => b.winrate - a.winrate);
  const weakAgainst = matchups
    .filter((m) => m.winrate <= 0.5)
    .sort((a, b) => a.winrate - b.winrate);
  const synergies = (snap.synergies[String(key)] ?? [])
    .slice()
    .sort((a, b) => b.winrate - a.winrate)
    .slice(0, 6);

  return NextResponse.json({ patch: snap.patch, lane, strongAgainst, weakAgainst, synergies });
}
