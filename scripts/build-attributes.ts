// Build the champion attribute table (the comp "brain") and write it to
// data/model/champion-attributes.json. Run: npm run build:attributes
//
// Merge order (later wins): DDragon-derived → subclass defaults → meta damage type.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getChampions, getLatestVersion } from "@/lib/ddragon";
import { getLatestMetaSnapshot } from "@/lib/db/repositories";
import { SUBCLASS_DEFAULTS } from "@/lib/attributes/defaults";
import type {
  AttributeTable,
  ChampionAttributes,
  DamageType,
  Position,
  Subclass,
} from "@/lib/types";

interface SubclassRow {
  subclass: Subclass;
  positions: Position[];
}

function damageFromInfo(attack: number, magic: number): DamageType {
  const d = magic - attack;
  if (d >= 3) return "AP";
  if (d <= -3) return "AD";
  return "BOTH";
}

async function main() {
  const version = await getLatestVersion();
  const champions = await getChampions(version);

  const subclassMap = JSON.parse(
    readFileSync(
      path.join(process.cwd(), "data", "model", "champion-subclass.json"),
      "utf8",
    ),
  ) as Record<string, SubclassRow>;

  const snap = getLatestMetaSnapshot();
  const metaDamage = snap?.damageTypes ?? {};

  const table: AttributeTable = {};
  const missingSubclass: string[] = [];

  for (const c of champions) {
    const sub = subclassMap[c.id];
    if (!sub) missingSubclass.push(c.id);
    const subclass: Subclass = sub?.subclass ?? "Skirmisher";
    const positions = sub?.positions ?? [];
    const def = SUBCLASS_DEFAULTS[subclass];

    const damageType: DamageType =
      (metaDamage[String(c.key)] as DamageType | undefined) ??
      (damageFromInfo(c.info.attack, c.info.magic) || def.damageHint);

    const attrs: ChampionAttributes = {
      championKey: c.key,
      id: c.id,
      name: c.name,
      subclass,
      positions,
      damageType,
      teamfightRoles: def.teamfightRoles,
      cc: def.cc,
      scaling: def.scaling,
      hypercarry: def.hypercarry,
      range: c.stats.attackrange >= 300 ? "RANGED" : "MELEE",
      isFrontline: def.isFrontline,
      isEngage: def.isEngage,
      isPeel: def.isPeel,
    };
    table[String(c.key)] = attrs;
  }

  writeFileSync(
    path.join(process.cwd(), "data", "model", "champion-attributes.json"),
    JSON.stringify(table, null, 1),
  );

  const n = Object.keys(table).length;
  const withMetaDamage = Object.keys(metaDamage).length;
  console.log(`Wrote champion-attributes.json: ${n} champions`);
  console.log(
    `  damage types: ${withMetaDamage} from OP.GG, rest derived from DDragon`,
  );
  if (missingSubclass.length)
    console.log(`  missing subclass (defaulted): ${missingSubclass.join(", ")}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("BUILD-ATTRIBUTES FAILED:", e);
    process.exit(1);
  });
