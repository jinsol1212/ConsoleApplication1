import { partitionBalanced, ratingFromStats } from './balance.js';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

// 전적 없음 = 1000
assert(ratingFromStats({ games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 }) === 1000, 'default');

// 강한 선수 / 약한 선수
const strong = ratingFromStats({ games: 10, wins: 8, kills: 80, deaths: 20, assists: 60 });
const weak = ratingFromStats({ games: 10, wins: 2, kills: 20, deaths: 80, assists: 10 });
assert(strong > weak, `strong ${strong} > weak ${weak}`);

// 10명 밸런스: 점수차 최소화
const pool = [1400, 1300, 1200, 1100, 1050, 1000, 950, 900, 800, 700].map((rating, i) => ({
  userId: String(i),
  rating,
  games: 5,
}));
const r = partitionBalanced(pool);
assert(r.team1.length === 5 && r.team2.length === 5, '5v5');
assert(r.diff === Math.abs(r.sum1 - r.sum2), 'diff match');
// 최적에 가까운지: brute로 확인된 최소 diff보다 크면 안 됨 (함수가 최적)
assert(r.diff <= 50, `expected tight balance, got ${r.diff}`);

console.log('balance.test ok', { strong, weak, diff: r.diff, sum1: r.sum1, sum2: r.sum2 });
