export type RatedPlayer = {
  id: string;
  name: string;
  rating: number;
  games: number;
};

export type BalanceResult = {
  team1: RatedPlayer[];
  team2: RatedPlayer[];
  sum1: number;
  sum2: number;
  diff: number;
};

export function ratingFromStats(s: {
  games: number;
  wins: number | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
}): number {
  const games = s.games || 0;
  if (games <= 0) return 1000;

  const wins = s.wins || 0;
  const kills = s.kills || 0;
  const deaths = s.deaths || 0;
  const assists = s.assists || 0;
  const wr = wins / games;
  const kda = deaths === 0 ? kills + assists : (kills + assists) / deaths;
  const score = 700 + wr * 400 + Math.min(kda, 8) * 37.5;
  const trust = Math.min(games / 5, 1);
  return Math.round(1000 * (1 - trust) + score * trust);
}

/** size = floor(n/2) team1 분할 중 |sum1-sum2| 최소. 동점이면 랜덤 */
export function partitionBalanced(players: RatedPlayer[]): BalanceResult {
  const n = players.length;
  if (n < 2) {
    return { team1: players, team2: [], sum1: players[0]?.rating ?? 0, sum2: 0, diff: 0 };
  }

  const half = Math.floor(n / 2);
  const total = players.reduce((a, p) => a + p.rating, 0);
  let bestDiff = Infinity;
  const bestMasks: number[] = [];
  const limit = 1 << n;

  for (let mask = 0; mask < limit; mask++) {
    let bits = 0;
    let sum1 = 0;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        bits++;
        sum1 += players[i]!.rating;
      }
    }
    if (bits !== half) continue;
    const diff = Math.abs(sum1 - (total - sum1));
    if (diff < bestDiff) {
      bestDiff = diff;
      bestMasks.length = 0;
      bestMasks.push(mask);
    } else if (diff === bestDiff) {
      bestMasks.push(mask);
    }
  }

  const mask = bestMasks[Math.floor(Math.random() * bestMasks.length)] ?? 0;
  const team1: RatedPlayer[] = [];
  const team2: RatedPlayer[] = [];
  for (let i = 0; i < n; i++) {
    if (mask & (1 << i)) team1.push(players[i]!);
    else team2.push(players[i]!);
  }
  const sum1 = team1.reduce((a, p) => a + p.rating, 0);
  const sum2 = team2.reduce((a, p) => a + p.rating, 0);
  return { team1, team2, sum1, sum2, diff: Math.abs(sum1 - sum2) };
}

export function shuffleTeams<T>(players: T[]): { team1: T[]; team2: T[] } {
  const arr = [...players];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  const half = Math.ceil(arr.length / 2);
  return { team1: arr.slice(0, half), team2: arr.slice(half) };
}
