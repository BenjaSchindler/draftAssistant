import { NextResponse } from "next/server";
import { getLatestMetaSnapshot } from "@/lib/db/repositories";
import { loadAttributes } from "@/lib/attributes/load";
import { suggest } from "@/lib/engine/suggest";
import { POSITIONS, type Position } from "@/lib/types";
import { ARCHETYPES } from "@/lib/engine/types";
import type {
  Archetype,
  CompPreference,
  DraftInput,
  EnginePick,
  RolePool,
} from "@/lib/engine/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SuggestBody {
  ourPicks?: EnginePick[];
  enemyPicks?: EnginePick[];
  bans?: number[];
  openRoles?: string[];
  openRole?: string; // back-compat (single role)
  roleData?: RolePool[];
  pool?: number[] | null;
  proficiency?: Record<string, number>;
  mastery?: Record<string, number>;
  preferredArchetype?: string | null;
  topN?: number;
}

function numRecord(v: unknown): Record<string, number> | undefined {
  return v && typeof v === "object" ? (v as Record<string, number>) : undefined;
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

function asPosition(v: unknown): Position | null {
  const s = String(v ?? "").toUpperCase();
  return (POSITIONS as string[]).includes(s) ? (s as Position) : null;
}

const ARCHETYPE_SET = new Set<string>(ARCHETYPES);
function asPreference(v: unknown): CompPreference | null {
  if (typeof v !== "string") return null;
  const s = v.toUpperCase();
  if (s === "AUTO") return "AUTO";
  return ARCHETYPE_SET.has(s) ? (s as Archetype) : null;
}

function cleanRoleData(v: unknown): RolePool[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: RolePool[] = [];
  for (const d of v) {
    const role = asPosition(d?.role);
    if (!role) continue;
    out.push({
      role,
      pool: Array.isArray(d?.pool)
        ? d.pool.filter((k: unknown) => typeof k === "number")
        : null,
      proficiency: numRecord(d?.proficiency),
      mastery: numRecord(d?.mastery),
    });
  }
  return out;
}

export async function POST(req: Request) {
  let body: SuggestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  // Open roles: prefer the explicit array, else the single back-compat role.
  const fromArray = Array.isArray(body.openRoles)
    ? body.openRoles.map(asPosition).filter((r): r is Position => r !== null)
    : [];
  const single = asPosition(body.openRole);
  const openRoles = fromArray.length
    ? [...new Set(fromArray)]
    : single
      ? [single]
      : [];

  if (openRoles.length === 0) {
    return NextResponse.json({ error: "no open roles" }, { status: 400 });
  }

  const input: DraftInput = {
    ourPicks: cleanPicks(body.ourPicks),
    enemyPicks: cleanPicks(body.enemyPicks),
    bans: Array.isArray(body.bans)
      ? body.bans.filter((b) => typeof b === "number")
      : [],
    openRoles,
    roleData: cleanRoleData(body.roleData),
    pool: body.pool ?? null,
    proficiency: numRecord(body.proficiency),
    mastery: numRecord(body.mastery),
    preferredArchetype: asPreference(body.preferredArchetype),
    topN: typeof body.topN === "number" ? body.topN : 12,
  };

  const snap = getLatestMetaSnapshot();
  const attrs = loadAttributes();
  const names: Record<string, string> = {};
  for (const [k, a] of Object.entries(attrs)) names[k] = a.name;

  const result = suggest(input, snap, attrs, { names });
  return NextResponse.json(result);
}
