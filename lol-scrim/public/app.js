let players = [];
let selected = new Set();

async function api(path, opts) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const body = await res.json();
  if (!body.ok) throw new Error(body.error || '요청 실패');
  return body.data;
}

function el(id) {
  return document.getElementById(id);
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function selectedIds() {
  return [...selected];
}

function renderPlayers() {
  const list = el('playerList');
  list.innerHTML = '';
  if (!players.length) {
    list.innerHTML = '<li class="muted">플레이어 추가</li>';
    return;
  }

  for (const p of players) {
    const li = document.createElement('li');
    const games = p.stats?.games || 0;
    const wins = p.stats?.wins || 0;
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = selected.has(p.id);
    cb.onchange = () => {
      if (cb.checked) selected.add(p.id);
      else selected.delete(p.id);
    };
    label.appendChild(cb);
    label.appendChild(
      document.createTextNode(
        ` ${p.name} · ${p.rating}` +
          (games ? ` (${wins}승/${games}판)` : ' *') +
          (p.riot_id ? ` · ${p.riot_id}` : ''),
      ),
    );
    li.appendChild(label);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'leave';
    del.textContent = '삭제';
    del.onclick = async () => {
      await api(`/api/players/${p.id}`, { method: 'DELETE' });
      selected.delete(p.id);
      await refresh();
    };
    li.appendChild(del);
    list.appendChild(li);
  }
}

function renderTeams(result) {
  const t1 = el('team1');
  const t2 = el('team2');
  t1.innerHTML = '';
  t2.innerHTML = '';
  if (!result) {
    t1.innerHTML = '<li class="muted">-</li>';
    t2.innerHTML = '<li class="muted">-</li>';
    el('balanceInfo').textContent = '';
    return;
  }
  el('balanceInfo').textContent =
    `점수 블루 ${result.sum1} / 레드 ${result.sum2} · 차이 ${result.diff}` +
    ` (* = 전적없음 기본1000)`;
  for (const p of result.team1) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${escapeHtml(p.name)}</strong> <code>${p.rating}${p.games ? '' : '*'}</code>`;
    t1.appendChild(li);
  }
  for (const p of result.team2) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${escapeHtml(p.name)}</strong> <code>${p.rating}${p.games ? '' : '*'}</code>`;
    t2.appendChild(li);
  }
}

async function refresh() {
  const [plist, board, matches, health] = await Promise.all([
    api('/api/players'),
    api('/api/leaderboard'),
    api('/api/matches'),
    api('/api/health'),
  ]);
  players = plist;
  const ids = new Set(players.map((p) => p.id));
  selected = new Set([...selected].filter((id) => ids.has(id)));
  renderPlayers();

  el('riotStatus').textContent = health.riot ? 'Riot API: ON' : 'Riot API: OFF (.env)';
  el('leaderboard').innerHTML = board.length
    ? board
        .map((r, i) => {
          const wr = ((r.wins / r.games) * 100).toFixed(0);
          return `<li><strong>${i + 1}. ${escapeHtml(r.name)}</strong> — ${r.wins}승/${r.games}판 (${wr}%)</li>`;
        })
        .join('')
    : '<li class="muted">아직 없음</li>';
  el('matches').innerHTML = matches.length
    ? matches
        .map((m) => `<li><code>${escapeHtml(m.match_id)}</code> · ${escapeHtml(m.game_mode || '-')}</li>`)
        .join('')
    : '<li>아직 없음</li>';
}

el('playerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const p = await api('/api/players', {
    method: 'POST',
    body: JSON.stringify({
      name: fd.get('name'),
      riotId: fd.get('riotId') || null,
    }),
  });
  selected.add(p.id);
  e.target.reset();
  await refresh();
});

el('btnSelectAll').onclick = () => {
  selected = new Set(players.map((p) => p.id));
  renderPlayers();
};

el('btnSelectNone').onclick = () => {
  selected = new Set();
  renderPlayers();
};

el('btnBalance').onclick = async () => {
  try {
    const result = await api('/api/balance', {
      method: 'POST',
      body: JSON.stringify({ playerIds: selectedIds() }),
    });
    renderTeams(result);
  } catch (err) {
    alert(err.message);
  }
};

el('btnShuffle').onclick = async () => {
  try {
    const result = await api('/api/shuffle', {
      method: 'POST',
      body: JSON.stringify({ playerIds: selectedIds() }),
    });
    renderTeams(result);
  } catch (err) {
    alert(err.message);
  }
};

el('matchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  el('matchResult').textContent = '조회 중…';
  try {
    const data = await api('/api/matches', {
      method: 'POST',
      body: JSON.stringify({ code: fd.get('code') }),
    });
    el('matchResult').textContent = JSON.stringify(
      {
        matchId: data.matchId,
        gameMode: data.gameMode,
        players: data.players.map((p) => ({
          riotId: p.riotId,
          champ: p.champion,
          kda: `${p.kills}/${p.deaths}/${p.assists}`,
          linked: Boolean(p.playerId),
        })),
      },
      null,
      2,
    );
    await refresh();
  } catch (err) {
    el('matchResult').textContent = err.message;
  }
});

renderTeams(null);
refresh().catch((e) => {
  el('balanceInfo').textContent = e.message;
});
