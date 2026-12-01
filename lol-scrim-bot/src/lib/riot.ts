import { config } from '../config.js';

export type RiotMatch = {
  metadata: { matchId: string; participants: string[] };
  info: {
    gameMode: string;
    gameDuration: number;
    queueId: number;
    participants: Array<{
      puuid: string;
      riotIdGameName?: string;
      riotIdTagline?: string;
      summonerName?: string;
      championName: string;
      teamId: number;
      win: boolean;
      kills: number;
      deaths: number;
      assists: number;
      totalMinionsKilled: number;
      neutralMinionsKilled: number;
    }>;
    teams: Array<{ teamId: number; win: boolean }>;
  };
};

function assertKey() {
  if (!config.riotApiKey) {
    throw new Error('RIOT_API_KEY 없음. .env에 넣고 재시작.');
  }
}

async function riotGet<T>(url: string): Promise<T> {
  assertKey();
  const res = await fetch(url, {
    headers: { 'X-Riot-Token': config.riotApiKey },
  });
  if (res.status === 404) throw new Error('경기 없음(404). 코드/지역 확인.');
  if (res.status === 401 || res.status === 403) throw new Error('Riot API 키 거부됨.');
  if (res.status === 429) throw new Error('Riot rate limit. 잠깐 후 재시도.');
  if (!res.ok) throw new Error(`Riot API ${res.status}`);
  return (await res.json()) as T;
}

/** normalize: KR_123 / kr_123 / 123 → KR_123 when platform=kr */
export function normalizeMatchId(raw: string): string {
  const s = raw.trim();
  const m = s.match(/^([A-Za-z0-9]+)_(\d+)$/);
  if (m) return `${m[1].toUpperCase()}_${m[2]}`;
  const digits = s.replace(/\D/g, '');
  if (!digits) throw new Error('경기코드 형식 이상');
  return `${config.riotPlatform.toUpperCase()}_${digits}`;
}

export async function fetchMatch(matchId: string): Promise<RiotMatch> {
  const id = normalizeMatchId(matchId);
  const url = `https://${config.riotRegion}.api.riotgames.com/lol/match/v5/matches/${id}`;
  return riotGet<RiotMatch>(url);
}

export async function resolvePuuid(gameName: string, tagLine: string): Promise<string> {
  const name = encodeURIComponent(gameName);
  const tag = encodeURIComponent(tagLine);
  const url = `https://${config.riotRegion}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${name}/${tag}`;
  const data = await riotGet<{ puuid: string }>(url);
  return data.puuid;
}

export function formatRiotId(p: RiotMatch['info']['participants'][number]): string {
  if (p.riotIdGameName && p.riotIdTagline) return `${p.riotIdGameName}#${p.riotIdTagline}`;
  return p.summonerName || 'Unknown';
}
