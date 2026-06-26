import { NextResponse } from "next/server";
import { getLatestMetaSnapshot } from "@/lib/db/repositories";
import { POSITIONS, type Position } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const position = (searchParams.get("position") ?? "MID").toUpperCase() as Position;
  if (!POSITIONS.includes(position)) {
    return NextResponse.json({ error: "invalid position" }, { status: 400 });
  }

  const snap = getLatestMetaSnapshot();
  if (!snap) return NextResponse.json({ patch: null, position, entries: [] });

  const entries = Object.values(snap.laneMeta)
    .filter((e) => e.position === position)
    .sort((a, b) => a.rank - b.rank);

  return NextResponse.json({ patch: snap.patch, position, entries });
}
