/** 내전 팀 밸런스: 전적 점수 합 차이 최소인 분할 찾기 */

export type RatedPlayer = {
  userId: string;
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

/** 승률·KDA 기반 점수. 전적 없으면 기본 1000 */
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
  // 경험 근처: 승률 50% + KDA 3 ≈ 1000
  const score = 700 + wr * 400 + Math.min(kda, 8) * 37.5;
  // 표본 적으면 1000으로 살짝 당김
  const trust = Math.min(games / 5, 1);
  return Math.round(1000 * (1 - trust) + score * trust);
}

/**
 * size = floor(n/2) 인 team1 부분집합 중 |sum1-sum2| 최소.
 * n<=20 (내전 상한). 동점이면 그중 랜덤.
 */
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
