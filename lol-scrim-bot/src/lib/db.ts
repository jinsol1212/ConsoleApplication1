import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { partitionBalanced, ratingFromStats } from './balance.js';

const dataDir = path.resolve('data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'scrim.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS scrims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    host_id TEXT NOT NULL,
    title TEXT NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 10,
    status TEXT NOT NULL DEFAULT 'open', -- open | closed | done
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS scrim_players (
    scrim_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    team INTEGER, -- 1 | 2 | null
    joined_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (scrim_id, user_id),
    FOREIGN KEY (scrim_id) REFERENCES scrims(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS matches (
    match_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    scrim_id INTEGER,
    game_mode TEXT,
    game_duration_sec INTEGER,
    won_team INTEGER, -- 100 blue / 200 red from Riot, or 1/2 for custom
    raw_json TEXT NOT NULL,
    saved_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (scrim_id) REFERENCES scrims(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS match_players (
    match_id TEXT NOT NULL,
    puuid TEXT,
    riot_id TEXT,
    discord_user_id TEXT,
    champion TEXT,
    team_id INTEGER,
    win INTEGER NOT NULL,
    kills INTEGER NOT NULL,
    deaths INTEGER NOT NULL,
    assists INTEGER NOT NULL,
    cs INTEGER NOT NULL,
    PRIMARY KEY (match_id, riot_id),
    FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS riot_links (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    game_name TEXT NOT NULL,
    tag_line TEXT NOT NULL,
    puuid TEXT,
    PRIMARY KEY (guild_id, user_id)
  );
`);

export type Scrim = {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  host_id: string;
  title: string;
  capacity: number;
  status: 'open' | 'closed' | 'done';
  created_at: string;
};

export type ScrimPlayer = {
  scrim_id: number;
  user_id: string;
  display_name: string;
  team: number | null;
  joined_at: string;
};

export const store = {
  createScrim(input: {
    guildId: string;
    channelId: string;
    hostId: string;
    title: string;
    capacity: number;
  }): Scrim {
    const r = db
      .prepare(
        `INSERT INTO scrims (guild_id, channel_id, host_id, title, capacity)
         VALUES (?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(input.guildId, input.channelId, input.hostId, input.title, input.capacity) as Scrim;
    return r;
  },

  setScrimMessage(scrimId: number, messageId: string) {
    db.prepare(`UPDATE scrims SET message_id = ? WHERE id = ?`).run(messageId, scrimId);
  },

  getScrim(id: number): Scrim | undefined {
    return db.prepare(`SELECT * FROM scrims WHERE id = ?`).get(id) as Scrim | undefined;
  },

  getOpenScrimByMessage(messageId: string): Scrim | undefined {
    return db
      .prepare(`SELECT * FROM scrims WHERE message_id = ? AND status = 'open'`)
      .get(messageId) as Scrim | undefined;
  },

  listPlayers(scrimId: number): ScrimPlayer[] {
    return db
      .prepare(`SELECT * FROM scrim_players WHERE scrim_id = ? ORDER BY joined_at ASC`)
      .all(scrimId) as ScrimPlayer[];
  },

  joinScrim(scrimId: number, userId: string, displayName: string): { ok: true } | { ok: false; reason: string } {
    const scrim = store.getScrim(scrimId);
    if (!scrim || scrim.status !== 'open') return { ok: false, reason: '모집 마감됨' };
    const players = store.listPlayers(scrimId);
    if (players.some((p) => p.user_id === userId)) return { ok: false, reason: '이미 참가 중' };
    if (players.length >= scrim.capacity) return { ok: false, reason: '인원 가득 참' };
    db.prepare(
      `INSERT INTO scrim_players (scrim_id, user_id, display_name) VALUES (?, ?, ?)`,
    ).run(scrimId, userId, displayName);
    return { ok: true };
  },

  leaveScrim(scrimId: number, userId: string): boolean {
    const r = db
      .prepare(`DELETE FROM scrim_players WHERE scrim_id = ? AND user_id = ?`)
      .run(scrimId, userId);
    return Number(r.changes) > 0;
  },

  closeScrim(scrimId: number) {
    db.prepare(`UPDATE scrims SET status = 'closed' WHERE id = ?`).run(scrimId);
  },

  assignTeams(scrimId: number, teams: Map<string, 1 | 2>): ScrimPlayer[] {
    const upd = db.prepare(`UPDATE scrim_players SET team = ? WHERE scrim_id = ? AND user_id = ?`);
    db.exec('BEGIN');
    try {
      for (const [userId, team] of teams) {
        upd.run(team, scrimId, userId);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return store.listPlayers(scrimId);
  },

  shuffleTeams(scrimId: number): ScrimPlayer[] {
    const players = [...store.listPlayers(scrimId)];
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [players[i], players[j]] = [players[j], players[i]];
    }
    const half = Math.ceil(players.length / 2);
    const teams = new Map<string, 1 | 2>();
    players.forEach((p, i) => teams.set(p.user_id, i < half ? 1 : 2));
    return store.assignTeams(scrimId, teams);
  },

  balanceTeams(scrimId: number, guildId: string) {
    const players = store.listPlayers(scrimId);
    const rated = players.map((p) => {
      const s = store.playerStats(guildId, p.user_id);
      return {
        userId: p.user_id,
        rating: ratingFromStats(s),
        games: s.games || 0,
      };
    });
    const result = partitionBalanced(rated);
    const teams = new Map<string, 1 | 2>();
    for (const p of result.team1) teams.set(p.userId, 1);
    for (const p of result.team2) teams.set(p.userId, 2);
    const assigned = store.assignTeams(scrimId, teams);
    return { players: assigned, ...result };
  },


  linkRiot(guildId: string, userId: string, gameName: string, tagLine: string, puuid?: string) {
    db.prepare(
      `INSERT INTO riot_links (guild_id, user_id, game_name, tag_line, puuid)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(guild_id, user_id) DO UPDATE SET
         game_name = excluded.game_name,
         tag_line = excluded.tag_line,
         puuid = excluded.puuid`,
    ).run(guildId, userId, gameName, tagLine, puuid ?? null);
  },

  getRiotLink(guildId: string, userId: string) {
    return db
      .prepare(`SELECT * FROM riot_links WHERE guild_id = ? AND user_id = ?`)
      .get(guildId, userId) as
      | { guild_id: string; user_id: string; game_name: string; tag_line: string; puuid: string | null }
      | undefined;
  },

  findDiscordByRiotId(guildId: string, gameName: string, tagLine: string) {
    return db
      .prepare(
        `SELECT * FROM riot_links
         WHERE guild_id = ? AND lower(game_name) = lower(?) AND lower(tag_line) = lower(?)`,
      )
      .get(guildId, gameName, tagLine) as { user_id: string } | undefined;
  },

  saveMatch(input: {
    matchId: string;
    guildId: string;
    scrimId: number | null;
    gameMode: string;
    durationSec: number;
    wonTeam: number;
    rawJson: string;
    savedBy: string;
    players: Array<{
      puuid: string | null;
      riotId: string;
      discordUserId: string | null;
      champion: string;
      teamId: number;
      win: boolean;
      kills: number;
      deaths: number;
      assists: number;
      cs: number;
    }>;
  }): { ok: true } | { ok: false; reason: string } {
    const exists = db.prepare(`SELECT 1 FROM matches WHERE match_id = ?`).get(input.matchId);
    if (exists) return { ok: false, reason: '이미 저장된 경기코드' };

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO matches (match_id, guild_id, scrim_id, game_mode, game_duration_sec, won_team, raw_json, saved_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        input.matchId,
        input.guildId,
        input.scrimId,
        input.gameMode,
        input.durationSec,
        input.wonTeam,
        input.rawJson,
        input.savedBy,
      );

      const ins = db.prepare(
        `INSERT INTO match_players
         (match_id, puuid, riot_id, discord_user_id, champion, team_id, win, kills, deaths, assists, cs)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const p of input.players) {
        ins.run(
          input.matchId,
          p.puuid,
          p.riotId,
          p.discordUserId,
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
    return { ok: true };
  },

  playerStats(guildId: string, discordUserId: string) {
    return db
      .prepare(
        `SELECT
           COUNT(*) AS games,
           SUM(win) AS wins,
           SUM(kills) AS kills,
           SUM(deaths) AS deaths,
           SUM(assists) AS assists,
           SUM(cs) AS cs
         FROM match_players mp
         JOIN matches m ON m.match_id = mp.match_id
         WHERE m.guild_id = ? AND mp.discord_user_id = ?`,
      )
      .get(guildId, discordUserId) as {
      games: number;
      wins: number | null;
      kills: number | null;
      deaths: number | null;
      assists: number | null;
      cs: number | null;
    };
  },

  leaderboard(guildId: string, limit = 10) {
    return db
      .prepare(
        `SELECT
           mp.discord_user_id AS user_id,
           COUNT(*) AS games,
           SUM(mp.win) AS wins,
           SUM(mp.kills) AS kills,
           SUM(mp.deaths) AS deaths,
           SUM(mp.assists) AS assists
         FROM match_players mp
         JOIN matches m ON m.match_id = mp.match_id
         WHERE m.guild_id = ? AND mp.discord_user_id IS NOT NULL
         GROUP BY mp.discord_user_id
         HAVING games >= 1
         ORDER BY wins DESC, games DESC
         LIMIT ?`,
      )
      .all(guildId, limit) as Array<{
      user_id: string;
      games: number;
      wins: number;
      kills: number;
      deaths: number;
      assists: number;
    }>;
  },
};
