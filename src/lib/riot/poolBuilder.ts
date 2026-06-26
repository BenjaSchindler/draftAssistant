import type { ChampPoolEntry, PlayerConfig, PlayerPool } from "@/lib/types";
import {
  getAccount,
  getLeague,
  getMastery,
  getMatch,
  getMatchIds,
  regionForPlatform,
} from "./api";

const RANKED_SOLO = 420;
const DAY = 86_400_000;

/**
 * Build one player's champion pool. Shallow (default) = mastery + rank only
 * (1–3 calls). Deep = also samples recent ranked matches for real win rates.
 */
export async function buildPlayerPool(
  cfg: PlayerConfig,
  opts: { deep?: boolean; matchCount?: number } = {},
): Promise<PlayerPool> {
  const region = regionForPlatform(cfg.platform);
  const acct = await getAccount(region, cfg.gameName, cfg.tagLine);

  const [mastery, league] = await Promise.all([
    getMastery(cfg.platform, acct.puuid),
    getLeague(cfg.platform, acct.puuid),
  ]);
  const solo =
    league.find((l) => l.queueType === "RANKED_SOLO_5x5") ?? league[0];
  const rank = solo ? `${solo.tier} ${solo.rank}` : null;

  const byChamp = new Map<number, ChampPoolEntry>();
  for (const m of mastery) {
    byChamp.set(m.championId, {
      championKey: m.championId,
      games: 0,
      wins: 0,
      winrate: null,
      masteryPoints: m.championPoints,
      masteryLevel: m.championLevel,
      lastPlayed: m.lastPlayTime,
      proficiency: 0,
    });
  }

  let sampleSize = 0;
  if (opts.deep) {
    const ids = await getMatchIds(
      region,
      acct.puuid,
      opts.matchCount ?? 20,
      RANKED_SOLO,
    );
    for (const id of ids) {
      try {
        const match = await getMatch(region, id);
        const p = match.info?.participants?.find((x) => x.puuid === acct.puuid);
        if (!p) continue;
        sampleSize++;
        let e = byChamp.get(p.championId);
        if (!e) {
          e = {
            championKey: p.championId,
            games: 0,
            wins: 0,
            winrate: null,
            masteryPoints: 0,
            masteryLevel: 0,
            lastPlayed: 0,
            proficiency: 0,
          };
          byChamp.set(p.championId, e);
        }
        e.games++;
        if (p.win) e.wins++;
      } catch {
        /* skip unreadable match */
      }
    }
    for (const e of byChamp.values()) {
      if (e.games > 0) e.winrate = e.wins / e.games;
    }
  }

  const now = Date.now();
  for (const e of byChamp.values()) {
    const masteryFactor = Math.min(1, e.masteryPoints / 100_000);
    const gamesFactor = Math.min(1, e.games / 12);
    const recency = e.lastPlayed && now - e.lastPlayed < 30 * DAY ? 1 : 0.8;
    const core =
      e.games > 0 ? 0.6 * gamesFactor + 0.4 * masteryFactor : masteryFactor;
    e.proficiency = Math.min(1, core) * recency;
  }

  const champions = [...byChamp.values()]
    .sort(
      (a, b) => b.proficiency - a.proficiency || b.masteryPoints - a.masteryPoints,
    )
    .slice(0, 30);

  return {
    role: cfg.role,
    gameName: acct.gameName,
    tagLine: acct.tagLine,
    puuid: acct.puuid,
    platform: cfg.platform,
    rank,
    sampleSize,
    champions,
    builtAt: now,
  };
}
