import { readFileSync } from "node:fs";
import path from "node:path";
import type { AttributeTable, ChampionAttributes } from "@/lib/types";

let cache: AttributeTable | null = null;

/** Load the curated champion attribute table (cached in module scope). */
export function loadAttributes(): AttributeTable {
  if (cache) return cache;
  try {
    const raw = readFileSync(
      path.join(process.cwd(), "data", "model", "champion-attributes.json"),
      "utf8",
    );
    cache = JSON.parse(raw) as AttributeTable;
  } catch {
    cache = {};
  }
  return cache;
}

export function getAttributes(
  championKey: number,
): ChampionAttributes | undefined {
  return loadAttributes()[String(championKey)];
}
