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

app.get('/api/health', (_req, res) => ok(res, { riot: hasRiotKey() }));

app.get('/api/players', (_req, res) => ok(res, store.playersWithStats()));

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

app.post('/api/balance', (req, res) => {
  try {
    const ids = (req.body?.playerIds as string[]) || [];
    ok(res, store.balance(ids));
  } catch (e) {
    fail(res, e);
  }
});

app.post('/api/shuffle', (req, res) => {
  try {
    const ids = (req.body?.playerIds as string[]) || [];
    ok(res, store.shuffle(ids));
  } catch (e) {
    fail(res, e);
  }
});

app.post('/api/matches', async (req, res) => {
  try {
    const code = String(req.body?.code || '');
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
app.get('/api/matches/:id', (req, res) => {
  const detail = store.matchDetail(req.params.id!);
  if (!detail) {
    fail(res, '경기 없음', 404);
    return;
  }
  ok(res, detail);
});
app.get('/api/leaderboard', (_req, res) => ok(res, store.leaderboard()));

app.listen(port, () => {
  console.log(`lol-scrim http://127.0.0.1:${port}`);
});
