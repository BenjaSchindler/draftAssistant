// One-off probe: discover OP.GG MCP tool names, input schemas, and response
// shapes so we can write the normalizer against reality. Writes raw samples to
// data/cache/ (gitignored). Run: ./node_modules/.bin/tsx scripts/probe-opgg.ts
//
// NOTE: the SDK's strict listTools() validation rejects OP.GG's tool defs
// (some have a non-"object" outputSchema), so we fetch the list raw with a
// permissive schema instead.
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { withOpggClient, callOpggTool } from "../src/lib/opgg/mcpClient";

const OUT = "data/cache";

async function main() {
  await withOpggClient(async (client) => {
    // Raw tools/list (bypass strict result validation).
    let toolNames: string[] = [];
    try {
      const raw = (await client.request(
        { method: "tools/list", params: {} },
        z.any(),
      )) as { tools?: Array<{ name: string; description?: string; inputSchema?: unknown }> };
      const tools = raw.tools ?? [];
      toolNames = tools.map((t) => t.name);
      writeFileSync(`${OUT}/opgg-tools.json`, JSON.stringify(raw, null, 2));
      console.log(`\n=== ${tools.length} TOOLS ===`);
      for (const t of tools) console.log(" -", t.name);

      console.log("\n=== lol_* INPUT SCHEMAS ===");
      for (const t of tools.filter((x) => x.name.startsWith("lol_"))) {
        const s = t.inputSchema as
          | { required?: string[]; properties?: Record<string, unknown> }
          | undefined;
        console.log(
          ` ${t.name}: required=${JSON.stringify(s?.required ?? [])} props=${JSON.stringify(Object.keys(s?.properties ?? {}))}`,
        );
      }
    } catch (e) {
      console.log("raw tools/list failed:", e instanceof Error ? e.message : e);
    }

    const attempts: Array<{ name: string; args: Record<string, unknown> }> = [
      { name: "lol_list_lane_meta_champions", args: { position: "MID" } },
      { name: "lol_get_champion_analysis", args: { champion: "Ahri", position: "MID" } },
      { name: "lol_get_lane_matchup_guide", args: { champion: "Ahri", position: "MID" } },
      { name: "lol_get_champion_synergies", args: { champion: "Jinx" } },
    ];

    console.log("\n=== SAMPLE CALLS ===");
    for (const a of attempts) {
      if (toolNames.length && !toolNames.includes(a.name)) {
        console.log(`SKIP ${a.name}: not in tool list`);
        continue;
      }
      try {
        const r = await callOpggTool(client, a.name, a.args);
        writeFileSync(
          `${OUT}/opgg-sample-${a.name}.json`,
          JSON.stringify(r, null, 2),
        );
        const topKeys =
          r.structured && typeof r.structured === "object"
            ? Object.keys(r.structured as Record<string, unknown>)
            : [];
        console.log(
          `OK ${a.name}: isError=${r.isError} topKeys=${JSON.stringify(topKeys)} textLen=${r.text?.length ?? 0}`,
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.log(`ERR ${a.name}: ${msg}`);
        writeFileSync(
          `${OUT}/opgg-error-${a.name}.json`,
          JSON.stringify({ error: msg }, null, 2),
        );
      }
    }
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("PROBE FAILED:", e);
    process.exit(1);
  });
