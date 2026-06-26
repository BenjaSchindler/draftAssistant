// Rebuild champion pools for the saved team and store them. Run:
//   npm run build:pools          (mastery + rank, fast)
//   npm run build:pools -- --deep (also sample recent ranked games for win rates)
import { getTeam, putPools } from "@/lib/db/repositories";
import { buildPlayerPool } from "@/lib/riot/poolBuilder";
import type { PlayerPool } from "@/lib/types";

const deep = process.argv.includes("--deep");

async function main() {
  const team = getTeam();
  if (!team?.players?.length) {
    console.error("No team configured. Set one up at /team first.");
    process.exit(1);
  }
  const pools: PlayerPool[] = [];
  for (const p of team.players) {
    try {
      const pool = await buildPlayerPool(p, { deep });
      pools.push(pool);
      console.log(
        `${p.role}: ${pool.gameName}#${pool.tagLine} ${pool.rank ?? "Unranked"} ` +
          `(${pool.champions.length} champs${pool.sampleSize ? `, ${pool.sampleSize} games` : ""})`,
      );
    } catch (e) {
      console.error(
        `${p.role} ${p.gameName}#${p.tagLine}: ${e instanceof Error ? e.message : e}`,
      );
    }
  }
  putPools(pools);
  console.log(`Saved ${pools.length} pools${deep ? " (deep)" : ""}.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
