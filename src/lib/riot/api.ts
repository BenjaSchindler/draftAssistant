import { riotKey } from "@/lib/config/env";

export type RegionalCluster = "americas" | "europe" | "asia" | "sea";

const PLATFORM_TO_REGION: Record<string, RegionalCluster> = {
  na1: "americas",
  br1: "americas",
  la1: "americas",
  la2: "americas",
  euw1: "europe",
  eun1: "europe",
  tr1: "europe",
  ru: "europe",
  kr: "asia",
  jp1: "asia",
  oc1: "sea",
  ph2: "sea",
  sg2: "sea",
  th2: "sea",
  tw2: "sea",
  vn2: "sea",
};

export const PLATFORMS = Object.keys(PLATFORM_TO_REGION);

export function regionForPlatform(platform: string): RegionalCluster {
  return PLATFORM_TO_REGION[platform] ?? "americas";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch with the Riot token, retrying on 429/5xx using Retry-After. */
async function riotFetch(url: string): Promise<Response> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "X-Riot-Token": riotKey() } });
    if (res.status === 429 || res.status >= 500) {
      const ra = Number(res.headers.get("retry-after") ?? "1") || 1;
      await sleep(ra * 1000);
      continue;
    }
    return res;
  }
  throw new Error(`Riot API retries exhausted: ${url}`);
}

export class RiotError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface RiotAccount {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export async function getAccount(
  region: RegionalCluster,
  gameName: string,
  tagLine: string,
): Promise<RiotAccount> {
  const res = await riotFetch(
    `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
  );
  if (!res.ok)
    throw new RiotError(res.status, `account lookup failed (${res.status})`);
  return res.json();
}

export interface Mastery {
  championId: number;
  championLevel: number;
  championPoints: number;
  lastPlayTime: number;
}

export async function getMastery(
  platform: string,
  puuid: string,
): Promise<Mastery[]> {
  const res = await riotFetch(
    `https://${platform}.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}`,
  );
  if (!res.ok) throw new RiotError(res.status, `mastery failed (${res.status})`);
  return res.json();
}

export interface LeagueEntry {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
}

export async function getLeague(
  platform: string,
  puuid: string,
): Promise<LeagueEntry[]> {
  const res = await riotFetch(
    `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${puuid}`,
  );
  if (!res.ok) return [];
  return res.json();
}

export async function getMatchIds(
  region: RegionalCluster,
  puuid: string,
  count = 20,
  queue?: number,
): Promise<string[]> {
  const q = queue ? `&queue=${queue}` : "";
  const res = await riotFetch(
    `https://${region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids?start=0&count=${count}${q}`,
  );
  if (!res.ok) return [];
  return res.json();
}

export interface MatchParticipant {
  puuid: string;
  championId: number;
  win: boolean;
  teamPosition?: string;
}

export interface Match {
  info?: { participants?: MatchParticipant[] };
}

export async function getMatch(
  region: RegionalCluster,
  matchId: string,
): Promise<Match> {
  const res = await riotFetch(
    `https://${region}.api.riotgames.com/lol/match/v5/matches/${matchId}`,
  );
  if (!res.ok) throw new RiotError(res.status, `match failed (${res.status})`);
  return res.json();
}
