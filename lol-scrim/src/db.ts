import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { partitionBalanced, ratingFromStats, shuffleTeams, type RatedPlayer } from './balance.js';

const dataDir = path.resolve('data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'scrim.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    riot_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS matches (
    match_id TEXT PRIMARY KEY,
    game_mode TEXT,
    game_duration_sec INTEGER,
    won_team INTEGER,
    raw_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS match_players (
    match_id TEXT NOT NULL,
    player_id TEXT,
    riot_id TEXT NOT NULL,
    champion TEXT,
    team_id INTEGER,
    win INTEGER NOT NULL,
    kills INTEGER NOT NULL,
    deaths INTEGER NOT NULL,
    assists INTEGER NOT NULL,
    cs INTEGER NOT NULL,
    PRIMARY KEY (match_id, riot_id),
    FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE SET NULL
  );
`);

function id() {
  return crypto.randomUUID();
}

export type Player = { id: string; name: string; riot_id: string | null; created_at: string };

export const store = {
  listPlayers(): Player[] {
    return db.prepare(`SELECT * FROM players ORDER BY name COLLATE NOCASE`).all() as Player[];
  },

  upsertPlayer(name: string, riotId?: string | null): Player {
    const n = name.trim();
    if (!n) throw new Error('이름 필요');
    const existing = db.prepare(`SELECT * FROM players WHERE lower(name) = lower(?)`).get(n) as
      | Player
      | undefined;
    if (existing) {
      if (riotId != null) {
        db.prepare(`UPDATE players SET riot_id = ? WHERE id = ?`).run(riotId.trim() || null, existing.id);
      }
      return store.getPlayer(existing.id)!;
    }
    const pid = id();
    db.prepare(`INSERT INTO players (id, name, riot_id) VALUES (?, ?, ?)`).run(
      pid,
      n,
      riotId?.trim() || null,
    );
    return store.getPlayer(pid)!;
  },

  getPlayer(playerId: string): Player | undefined {
    return db.prepare(`SELECT * FROM players WHERE id = ?`).get(playerId) as Player | undefined;
  },

  findByRiotId(riotId: string): Player | undefined {
    return db
      .prepare(`SELECT * FROM players WHERE lower(riot_id) = lower(?)`)
      .get(riotId) as Player | undefined;
  },

  deletePlayer(playerId: string) {
    db.prepare(`DELETE FROM players WHERE id = ?`).run(playerId);
  },

  playerStats(playerId: string) {
    return db
      .prepare(
        `SELECT
           COUNT(*) AS games,
           SUM(win) AS wins,
           SUM(kills) AS kills,
           SUM(deaths) AS deaths,
           SUM(assists) AS assists,
           SUM(cs) AS cs
         FROM match_players WHERE player_id = ?`,
      )
      .get(playerId) as {
      games: number;
      wins: number | null;
      kills: number | null;
      deaths: number | null;
      assists: number | null;
      cs: number | null;
    };
  },

  playersWithStats() {
    return store.listPlayers().map((p) => {
      const s = store.playerStats(p.id);
      return {
        ...p,
        stats: s,
        rating: ratingFromStats(s),
      };
    });
  },

  balance(playerIds: string[]) {
    const rated = store.ratedFromIds(playerIds);
    return partitionBalanced(rated);
  },

  shuffle(playerIds: string[]) {
    const rated = store.ratedFromIds(playerIds);
    const { team1, team2 } = shuffleTeams(rated);
    const sum1 = team1.reduce((a, p) => a + p.rating, 0);
    const sum2 = team2.reduce((a, p) => a + p.rating, 0);
    return { team1, team2, sum1, sum2, diff: Math.abs(sum1 - sum2) };
  },

  ratedFromIds(playerIds: string[]): RatedPlayer[] {
    const uniq = [...new Set(playerIds.map(String))];
    if (uniq.length < 2) throw new Error('최소 2명 선택');
    return uniq.map((pid) => {
      const p = store.getPlayer(pid);
      if (!p) throw new Error(`플레이어 없음: ${pid}`);
      const s = store.playerStats(pid);
      return {
        id: p.id,
        name: p.name,
        rating: ratingFromStats(s),
        games: s.games || 0,
      };
    });
  },

  saveMatch(input: {
    matchId: string;
    gameMode: string;
    durationSec: number;
    wonTeam: number;
    rawJson: string | null;
    players: Array<{
      playerId: string | null;
      riotId: string;
      champion: string;
      teamId: number;
      win: boolean;
      kills: number;
      deaths: number;
      assists: number;
      cs: number;
    }>;
  }) {
    const exists = db.prepare(`SELECT 1 FROM matches WHERE match_id = ?`).get(input.matchId);
    if (exists) throw new Error('이미 저장된 경기코드');

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO matches (match_id, game_mode, game_duration_sec, won_team, raw_json)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(input.matchId, input.gameMode, input.durationSec, input.wonTeam, input.rawJson);

      const ins = db.prepare(
        `INSERT INTO match_players
         (match_id, player_id, riot_id, champion, team_id, win, kills, deaths, assists, cs)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const p of input.players) {
        ins.run(
          input.matchId,
          p.playerId,
          p.riotId,
          p.champion,
          p.teamId,
          p.win ? 1 : 0,
          p.kills,
          p.deaths,
          p.assists,
          p.cs,
        );
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  },

  leaderboard(limit = 20) {
    return db
      .prepare(
        `SELECT
           p.id, p.name,
           COUNT(*) AS games,
           SUM(mp.win) AS wins,
           SUM(mp.kills) AS kills,
           SUM(mp.deaths) AS deaths,
           SUM(mp.assists) AS assists
         FROM match_players mp
         JOIN players p ON p.id = mp.player_id
         WHERE mp.player_id IS NOT NULL
         GROUP BY p.id
         ORDER BY wins DESC, games DESC
         LIMIT ?`,
      )
      .all(limit) as Array<{
      id: string;
      name: string;
      games: number;
      wins: number;
      kills: number;
      deaths: number;
      assists: number;
    }>;
  },

  listMatches(limit = 20) {
    return db
      .prepare(
        `SELECT match_id, game_mode, game_duration_sec, won_team, created_at
         FROM matches ORDER BY created_at DESC LIMIT ?`,
      )
      .all(limit) as Array<{
      match_id: string;
      game_mode: string | null;
      game_duration_sec: number | null;
      won_team: number | null;
      created_at: string;
    }>;
  },

  matchDetail(matchId: string) {
    const match = db.prepare(`SELECT * FROM matches WHERE match_id = ?`).get(matchId);
    if (!match) return null;
    const players = db
      .prepare(
        `SELECT mp.*, p.name AS player_name
         FROM match_players mp
         LEFT JOIN players p ON p.id = mp.player_id
         WHERE mp.match_id = ?
         ORDER BY mp.team_id, mp.kills DESC`,
      )
      .all(matchId);
    return { match, players };
  },
};
