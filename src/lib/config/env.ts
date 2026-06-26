import { readFileSync } from "node:fs";
import path from "node:path";

let loaded = false;

// Next.js auto-loads .env.local for the app; tsx scripts do not, so load it
// lazily here. Never log or expose the key.
function ensureEnv() {
  if (loaded) return;
  loaded = true;
  if (process.env.Riot_Key) return;
  try {
    const txt = readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of txt.split("\n")) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
      }
    }
  } catch {
    /* no .env.local */
  }
}

export function riotKey(): string {
  ensureEnv();
  const k = process.env.Riot_Key;
  if (!k) {
    throw new Error(
      "Riot_Key is not set. Add it to .env.local (see .env.example).",
    );
  }
  return k;
}

export function hasRiotKey(): boolean {
  ensureEnv();
  return !!process.env.Riot_Key;
}
