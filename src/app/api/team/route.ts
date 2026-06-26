import { NextResponse } from "next/server";
import { getTeam, putTeam } from "@/lib/db/repositories";
import { POSITIONS, type PlayerConfig, type Position } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getTeam() ?? { players: [] });
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.players)) {
    return NextResponse.json({ error: "invalid team" }, { status: 400 });
  }
  const players: PlayerConfig[] = body.players
    .filter(
      (p: PlayerConfig) =>
        p &&
        POSITIONS.includes(p.role as Position) &&
        p.gameName &&
        p.tagLine &&
        p.platform,
    )
    .map((p: PlayerConfig) => ({
      role: p.role,
      gameName: String(p.gameName).trim(),
      tagLine: String(p.tagLine).replace(/^#/, "").trim(),
      platform: String(p.platform).trim(),
    }));
  putTeam({ players });
  return NextResponse.json({ players });
}
