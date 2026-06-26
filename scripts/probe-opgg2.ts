// Probe round 2: capture champion_analysis / synergies / matchup output shapes
// with CORRECT args, and test UPPER_SNAKE_CASE name encoding for tricky names.
import { writeFileSync } from "node:fs";
import { withOpggClient, callOpggTool } from "../src/lib/opgg/mcpClient";

const OUT = "data/cache";

async function main() {
  await withOpggClient(async (client) => {
    const calls: Array<{ tag: string; name: string; args: Record<string, unknown> }> = [
      {
        tag: "analysis-ahri",
        name: "lol_get_champion_analysis",
        args: {
          game_mode: "ranked",
          champion: "AHRI",
          position: "mid",
          desired_output_fields: [
            "champion",
            "data.damage_type",
            "data.summary.average_stats.{win_rate,pick_rate,ban_rate,tier,kda,play}",
            "data.strong_counters[].{champion_id,champion_name,win_rate,play}",
            "data.weak_counters[].{champion_id,champion_name,win_rate,play}",
            "data.synergies.jungle[].{synergy_champion_id,synergy_champion_name,win_rate,score,play}",
          ],
        },
      },
      {
        tag: "synergies-jinx",
        name: "lol_get_champion_synergies",
        args: {
          champion: "JINX",
          my_position: "adc",
          synergy_position: "support",
          desired_output_fields: [
            "champion",
            "data.synergies[].{synergy_champion_id,synergy_champion_name,win_rate,score,play}",
          ],
        },
      },
      {
        tag: "matchup-ahri-zed",
        name: "lol_get_lane_matchup_guide",
        args: { position: "mid", my_champion: "AHRI", opponent_champion: "ZED" },
      },
      // name-encoding tests (tricky DDragon names → ?)
      {
        tag: "name-twistedfate",
        name: "lol_get_champion_analysis",
        args: {
          game_mode: "ranked",
          champion: "TWISTED_FATE",
          position: "mid",
          desired_output_fields: ["champion", "data.summary.average_stats.{win_rate}"],
        },
      },
      {
        tag: "name-belveth-nounderscore",
        name: "lol_get_champion_analysis",
        args: {
          game_mode: "ranked",
          champion: "BELVETH",
          position: "jungle",
          desired_output_fields: ["champion", "data.summary.average_stats.{win_rate}"],
        },
      },
      {
        tag: "name-monkeyking-wukong",
        name: "lol_get_champion_analysis",
        args: {
          game_mode: "ranked",
          champion: "WUKONG",
          position: "jungle",
          desired_output_fields: ["champion", "data.summary.average_stats.{win_rate}"],
        },
      },
    ];

    for (const c of calls) {
      try {
        const r = await callOpggTool(client, c.name, c.args);
        writeFileSync(`${OUT}/opgg2-${c.tag}.json`, JSON.stringify(r, null, 2));
        console.log(`OK ${c.tag}: textLen=${r.text?.length ?? 0}`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.log(`ERR ${c.tag}: ${msg}`);
      }
    }
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("PROBE2 FAILED:", e);
    process.exit(1);
  });
