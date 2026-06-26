import { NextResponse } from "next/server";
import { getLatestMetaSnapshot } from "@/lib/db/repositories";
import { loadAttributes } from "@/lib/attributes/load";
import { suggest } from "@/lib/engine/suggest";
import { POSITIONS, type Position } from "@/lib/types";
import type { DraftInput, EnginePick } from "@/lib/engine/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SuggestBody {
  ourPicks?: EnginePick[];
  enemyPicks?: EnginePick[];
  bans?: number[];
  openRole?: string;
  pool?: number[] | null;
  proficiency?: Record<string, number>;
  topN?: number;
}

function cleanPicks(v: unknown): EnginePick[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((p): p is EnginePick => !!p && typeof p.championKey === "number")
    .map((p) => ({
      championKey: p.championKey,
      position: p.position ?? null,
    }));
}

export async function POST(req: Request) {
  let body: SuggestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const openRole = String(body.openRole ?? "").toUpperCase() as Position;
  if (!POSITIONS.includes(openRole)) {
    return NextResponse.json({ error: "invalid openRole" }, { status: 400 });
  }

  const input: DraftInput = {
    ourPicks: cleanPicks(body.ourPicks),
    enemyPicks: cleanPicks(body.enemyPicks),
    bans: Array.isArray(body.bans)
      ? body.bans.filter((b) => typeof b === "number")
      : [],
    openRole,
    pool: body.pool ?? null,
    proficiency: body.proficiency,
    topN: typeof body.topN === "number" ? body.topN : 12,
  };

  const snap = getLatestMetaSnapshot();
  const attrs = loadAttributes();
  const names: Record<string, string> = {};
  for (const [k, a] of Object.entries(attrs)) names[k] = a.name;

  const result = suggest(input, snap, attrs, { names });
  return NextResponse.json(result);
}
