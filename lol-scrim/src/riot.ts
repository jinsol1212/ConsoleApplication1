const platform = () => (process.env.RIOT_PLATFORM || 'kr').toLowerCase();
const region = () => (process.env.RIOT_REGION || 'asia').toLowerCase();
const apiKey = () => process.env.RIOT_API_KEY?.trim() || '';

export type RiotMatch = {
  metadata: { matchId: string };
  info: {
    gameMode: string;
    gameDuration: number;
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

export function hasRiotKey() {
  return Boolean(apiKey());
}

export function normalizeMatchId(raw: string): string {
  const s = raw.trim();
  const m = s.match(/^([A-Za-z0-9]+)_(\d+)$/);
  if (m) return `${m[1]!.toUpperCase()}_${m[2]}`;
  const digits = s.replace(/\D/g, '');
  if (!digits) throw new Error('경기코드 형식 이상');
  return `${platform().toUpperCase()}_${digits}`;
}

async function riotGet<T>(url: string): Promise<T> {
  if (!apiKey()) throw new Error('RIOT_API_KEY 없음');
  const res = await fetch(url, { headers: { 'X-Riot-Token': apiKey() } });
  if (res.status === 404) throw new Error('경기 없음(404)');
  if (res.status === 401 || res.status === 403) throw new Error('Riot API 키 거부');
  if (res.status === 429) throw new Error('Riot rate limit');
  if (!res.ok) throw new Error(`Riot API ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchMatch(matchId: string): Promise<RiotMatch> {
  const id = normalizeMatchId(matchId);
  return riotGet(`https://${region()}.api.riotgames.com/lol/match/v5/matches/${id}`);
}

export function formatRiotId(p: RiotMatch['info']['participants'][number]): string {
  if (p.riotIdGameName && p.riotIdTagline) return `${p.riotIdGameName}#${p.riotIdTagline}`;
  return p.summonerName || 'Unknown';
}
