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

  CREATE TABLE IF NOT EXISTS scrims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 10,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS scrim_players (
    scrim_id INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    team INTEGER,
    PRIMARY KEY (scrim_id, player_id),
    FOREIGN KEY (scrim_id) REFERENCES scrims(id) ON DELETE CASCADE,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS matches (
    match_id TEXT PRIMARY KEY,
    scrim_id INTEGER,
    game_mode TEXT,
    game_duration_sec INTEGER,
    won_team INTEGER,
    raw_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (scrim_id) REFERENCES scrims(id) ON DELETE SET NULL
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
export type Scrim = {
  id: number;
  title: string;
  capacity: number;
  status: string;
  created_at: string;
};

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
    const [game, tag] = riotId.split('#');
    if (!game || !tag) {
      return db
        .prepare(`SELECT * FROM players WHERE lower(riot_id) = lower(?)`)
        .get(riotId) as Player | undefined;
    }
    return db
      .prepare(
        `SELECT * FROM players
         WHERE lower(riot_id) = lower(?)
            OR (lower(riot_id) = lower(? || '#' || ?))`,
      )
      .get(riotId, game, tag) as Player | undefined;
  },

  deletePlayer(playerId: string) {
    db.prepare(`DELETE FROM players WHERE id = ?`).run(playerId);
  },

  createScrim(title: string, capacity = 10): Scrim {
    return db
      .prepare(
        `INSERT INTO scrims (title, capacity) VALUES (?, ?) RETURNING *`,
      )
      .get(title.trim() || '롤 내전', capacity) as Scrim;
  },

  getScrim(scrimId: number): Scrim | undefined {
    return db.prepare(`SELECT * FROM scrims WHERE id = ?`).get(scrimId) as Scrim | undefined;
  },

  latestOpenScrim(): Scrim | undefined {
    return db
      .prepare(`SELECT * FROM scrims WHERE status = 'open' ORDER BY id DESC LIMIT 1`)
      .get() as Scrim | undefined;
  },

  listScrims(limit = 20): Scrim[] {
    return db
      .prepare(`SELECT * FROM scrims ORDER BY id DESC LIMIT ?`)
      .all(limit) as Scrim[];
  },

  scrimRoster(scrimId: number) {
    return db
      .prepare(
        `SELECT sp.player_id, sp.team, p.name, p.riot_id
         FROM scrim_players sp
         JOIN players p ON p.id = sp.player_id
         WHERE sp.scrim_id = ?
         ORDER BY sp.team NULLS FIRST, p.name COLLATE NOCASE`,
      )
      .all(scrimId) as Array<{
      player_id: string;
      team: number | null;
      name: string;
      riot_id: string | null;
    }>;
  },

  joinScrim(scrimId: number, playerId: string) {
    const scrim = store.getScrim(scrimId);
    if (!scrim || scrim.status !== 'open') throw new Error('모집 마감/없음');
    const roster = store.scrimRoster(scrimId);
    if (roster.some((r) => r.player_id === playerId)) throw new Error('이미 참가');
    if (roster.length >= scrim.capacity) throw new Error('인원 가득');
    db.prepare(`INSERT INTO scrim_players (scrim_id, player_id) VALUES (?, ?)`).run(
      scrimId,
      playerId,
    );
  },

  leaveScrim(scrimId: number, playerId: string) {
    db.prepare(`DELETE FROM scrim_players WHERE scrim_id = ? AND player_id = ?`).run(
      scrimId,
      playerId,
    );
  },

  closeScrim(scrimId: number) {
    db.prepare(`UPDATE scrims SET status = 'closed' WHERE id = ?`).run(scrimId);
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

  balanceScrim(scrimId: number) {
    const roster = store.scrimRoster(scrimId);
    if (roster.length < 2) throw new Error('최소 2명');
    const rated: RatedPlayer[] = roster.map((r) => {
      const s = store.playerStats(r.player_id);
      return {
        id: r.player_id,
        name: r.name,
        rating: ratingFromStats(s),
        games: s.games || 0,
      };
    });
    const result = partitionBalanced(rated);
    store.applyTeams(
      scrimId,
      result.team1.map((p) => p.id),
      result.team2.map((p) => p.id),
    );
    return result;
  },

  shuffleScrim(scrimId: number) {
    const roster = store.scrimRoster(scrimId);
    if (roster.length < 2) throw new Error('최소 2명');
    const { team1, team2 } = shuffleTeams(roster);
    store.applyTeams(
      scrimId,
      team1.map((p) => p.player_id),
      team2.map((p) => p.player_id),
    );
    return { team1, team2 };
  },

  applyTeams(scrimId: number, team1: string[], team2: string[]) {
    const upd = db.prepare(`UPDATE scrim_players SET team = ? WHERE scrim_id = ? AND player_id = ?`);
    db.exec('BEGIN');
    try {
      for (const pid of team1) upd.run(1, scrimId, pid);
      for (const pid of team2) upd.run(2, scrimId, pid);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  },

  saveMatch(input: {
    matchId: string;
    scrimId: number | null;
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
        `INSERT INTO matches (match_id, scrim_id, game_mode, game_duration_sec, won_team, raw_json)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        input.matchId,
        input.scrimId,
        input.gameMode,
        input.durationSec,
        input.wonTeam,
        input.rawJson,
      );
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
      if (input.scrimId) {
        db.prepare(`UPDATE scrims SET status = 'done' WHERE id = ?`).run(input.scrimId);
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
        `SELECT match_id, scrim_id, game_mode, game_duration_sec, won_team, created_at
         FROM matches ORDER BY created_at DESC LIMIT ?`,
      )
      .all(limit) as Array<{
      match_id: string;
      scrim_id: number | null;
      game_mode: string | null;
      game_duration_sec: number | null;
      won_team: number | null;
      created_at: string;
    }>;
  },
};
