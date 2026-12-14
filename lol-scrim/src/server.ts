import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { store } from './db.js';
import { fetchMatch, formatRiotId, hasRiotKey, normalizeMatchId } from './riot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3847);

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

function ok(res: express.Response, data: unknown) {
  res.json({ ok: true, data });
}
function fail(res: express.Response, err: unknown, code = 400) {
  res.status(code).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
}

app.get('/api/health', (_req, res) => {
  ok(res, { riot: hasRiotKey() });
});

app.get('/api/players', (_req, res) => {
  const players = store.listPlayers().map((p) => {
    const s = store.playerStats(p.id);
    return { ...p, stats: s };
  });
  ok(res, players);
});

app.post('/api/players', (req, res) => {
  try {
    const name = String(req.body?.name || '');
    const riotId = req.body?.riotId != null ? String(req.body.riotId) : null;
    ok(res, store.upsertPlayer(name, riotId));
  } catch (e) {
    fail(res, e);
  }
});

app.delete('/api/players/:id', (req, res) => {
  store.deletePlayer(req.params.id!);
  ok(res, true);
});

app.get('/api/scrims', (_req, res) => ok(res, store.listScrims()));

app.post('/api/scrims', (req, res) => {
  try {
    const title = String(req.body?.title || '롤 내전');
    const capacity = Number(req.body?.capacity || 10);
    ok(res, store.createScrim(title, capacity));
  } catch (e) {
    fail(res, e);
  }
});

app.get('/api/scrims/current', (_req, res) => {
  const scrim = store.latestOpenScrim();
  if (!scrim) {
    ok(res, null);
    return;
  }
  ok(res, { scrim, roster: store.scrimRoster(scrim.id) });
});

app.get('/api/scrims/:id', (req, res) => {
  const id = Number(req.params.id);
  const scrim = store.getScrim(id);
  if (!scrim) {
    fail(res, '내전 없음', 404);
    return;
  }
  ok(res, { scrim, roster: store.scrimRoster(id) });
});

app.post('/api/scrims/:id/join', (req, res) => {
  try {
    const scrimId = Number(req.params.id);
    let playerId = req.body?.playerId as string | undefined;
    if (!playerId) {
      const name = String(req.body?.name || '');
      const riotId = req.body?.riotId != null ? String(req.body.riotId) : null;
      playerId = store.upsertPlayer(name, riotId).id;
    }
    store.joinScrim(scrimId, playerId);
    ok(res, { scrim: store.getScrim(scrimId), roster: store.scrimRoster(scrimId) });
  } catch (e) {
    fail(res, e);
  }
});

app.post('/api/scrims/:id/leave', (req, res) => {
  try {
    const scrimId = Number(req.params.id);
    store.leaveScrim(scrimId, String(req.body?.playerId || ''));
    ok(res, { scrim: store.getScrim(scrimId), roster: store.scrimRoster(scrimId) });
  } catch (e) {
    fail(res, e);
  }
});

app.post('/api/scrims/:id/balance', (req, res) => {
  try {
    const scrimId = Number(req.params.id);
    const balance = store.balanceScrim(scrimId);
    ok(res, { balance, roster: store.scrimRoster(scrimId) });
  } catch (e) {
    fail(res, e);
  }
});

app.post('/api/scrims/:id/shuffle', (req, res) => {
  try {
    const scrimId = Number(req.params.id);
    store.shuffleScrim(scrimId);
    ok(res, { roster: store.scrimRoster(scrimId) });
  } catch (e) {
    fail(res, e);
  }
});

app.post('/api/scrims/:id/close', (req, res) => {
  store.closeScrim(Number(req.params.id));
  ok(res, store.getScrim(Number(req.params.id)));
});

app.post('/api/matches', async (req, res) => {
  try {
    const code = String(req.body?.code || '');
    const scrimId = req.body?.scrimId != null ? Number(req.body.scrimId) : null;
    const matchId = normalizeMatchId(code);

    if (!hasRiotKey()) {
      fail(res, 'RIOT_API_KEY 없음. .env 설정 후 재시작');
      return;
    }

    const match = await fetchMatch(matchId);
    const winTeam = match.info.teams.find((t) => t.win)?.teamId ?? 0;
    const players = match.info.participants.map((p) => {
      const riotId = formatRiotId(p);
      const linked = store.findByRiotId(riotId);
      return {
        playerId: linked?.id ?? null,
        riotId,
        champion: p.championName,
        teamId: p.teamId,
        win: p.win,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        cs: p.totalMinionsKilled + p.neutralMinionsKilled,
      };
    });

    store.saveMatch({
      matchId: match.metadata.matchId,
      scrimId,
      gameMode: match.info.gameMode,
      durationSec: match.info.gameDuration,
      wonTeam: winTeam,
      rawJson: JSON.stringify(match),
      players,
    });

    ok(res, {
      matchId: match.metadata.matchId,
      gameMode: match.info.gameMode,
      durationSec: match.info.gameDuration,
      players,
    });
  } catch (e) {
    fail(res, e);
  }
});

app.get('/api/matches', (_req, res) => ok(res, store.listMatches()));
app.get('/api/leaderboard', (_req, res) => ok(res, store.leaderboard()));

app.listen(port, () => {
  console.log(`lol-scrim http://127.0.0.1:${port}`);
});
