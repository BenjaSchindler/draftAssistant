// Server/script-side only (DDragon CDN fetch). Never imported by client components.
import type { ChampionStatic, ChampionsResponse } from "@/lib/types";

const DDRAGON = "https://ddragon.leagueoflegends.com";
const LOCALE = "en_US";
const DAY = 86_400;

/** Latest live patch version, e.g. "15.12.1". */
export async function getLatestVersion(): Promise<string> {
  const res = await fetch(`${DDRAGON}/api/versions.json`, {
    next: { revalidate: DAY },
  });
  if (!res.ok) throw new Error(`DDragon versions ${res.status}`);
  const versions: string[] = await res.json();
  if (!versions.length) throw new Error("DDragon returned no versions");
  return versions[0];
}

/** Normalized champion list for a given patch. */
export async function getChampions(version: string): Promise<ChampionStatic[]> {
  const res = await fetch(
    `${DDRAGON}/cdn/${version}/data/${LOCALE}/champion.json`,
    { next: { revalidate: DAY } },
  );
  if (!res.ok) throw new Error(`DDragon champion.json ${res.status}`);
  const json = await res.json();

  const champions: ChampionStatic[] = Object.values(
    json.data as Record<string, RawChampion>,
  ).map((c) => ({
    id: c.id,
    key: Number(c.key),
    name: c.name,
    title: c.title,
    tags: c.tags,
    partype: c.partype,
    info: c.info,
    stats: {
      attackrange: c.stats.attackrange,
      hp: c.stats.hp,
      movespeed: c.stats.movespeed,
    },
    imageSquare: `${DDRAGON}/cdn/${version}/img/champion/${c.image.full}`,
  }));

  champions.sort((a, b) => a.name.localeCompare(b.name));
  return champions;
}

/** Version + normalized champion universe — the payload the UI consumes. */
export async function getChampionData(): Promise<ChampionsResponse> {
  const patch = await getLatestVersion();
  const champions = await getChampions(patch);
  return { patch, champions };
}

/** Major.minor patch key (e.g. "15.12") used to key per-patch caches. */
export function patchKey(version: string): string {
  const [major, minor] = version.split(".");
  return `${major}.${minor}`;
}

interface RawChampion {
  id: string;
  key: string;
  name: string;
  title: string;
  tags: ChampionStatic["tags"];
  partype: string;
  info: ChampionStatic["info"];
  stats: { attackrange: number; hp: number; movespeed: number };
  image: { full: string };
}
