let currentScrimId = null;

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

function renderRoster(roster, balance) {
  const t1 = el('team1');
  const t2 = el('team2');
  const u = el('unassigned');
  t1.innerHTML = '';
  t2.innerHTML = '';
  u.innerHTML = '';

  const ratingMap = new Map();
  if (balance) {
    for (const p of [...balance.team1, ...balance.team2]) ratingMap.set(p.id, p);
    el('balanceInfo').textContent =
      `점수 블루 ${balance.sum1} / 레드 ${balance.sum2} · 차이 ${balance.diff}` +
      ` (* = 전적없음 기본1000)`;
  } else {
    el('balanceInfo').textContent = '';
  }

  for (const p of roster) {
    const li = document.createElement('li');
    const r = ratingMap.get(p.player_id);
    const score = r ? ` <code>${r.rating}${r.games ? '' : '*'}</code>` : '';
    li.innerHTML = `<strong>${escapeHtml(p.name)}</strong>${score}` +
      (p.riot_id ? ` <span class="muted">${escapeHtml(p.riot_id)}</span>` : '');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'leave';
    btn.textContent = '빼기';
    btn.onclick = () => leavePlayer(p.player_id);
    li.appendChild(btn);

    if (p.team === 1) t1.appendChild(li);
    else if (p.team === 2) t2.appendChild(li);
    else u.appendChild(li);
  }

  if (!t1.children.length) t1.innerHTML = '<li class="muted">-</li>';
  if (!t2.children.length) t2.innerHTML = '<li class="muted">-</li>';
  if (!u.children.length) u.innerHTML = '<li class="muted">-</li>';
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function loadCurrent(balance) {
  const data = await api('/api/scrims/current');
  if (!data) {
    currentScrimId = null;
    el('scrimMeta').textContent = '열린 내전 없음 — 새 내전 만들기';
    renderRoster([], null);
    return;
  }
  currentScrimId = data.scrim.id;
  el('scrimMeta').textContent =
    `#${data.scrim.id} · ${data.scrim.title} · ${data.roster.length}/${data.scrim.capacity} · ${data.scrim.status}`;
  renderRoster(data.roster, balance || null);
}

async function loadSide() {
  const [board, matches, health] = await Promise.all([
    api('/api/leaderboard'),
    api('/api/matches'),
    api('/api/health'),
  ]);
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
        .map(
          (m) =>
            `<li><code>${escapeHtml(m.match_id)}</code> · ${escapeHtml(m.game_mode || '-')}` +
            (m.scrim_id ? ` · 내전#${m.scrim_id}` : '') +
            `</li>`,
        )
        .join('')
    : '<li>아직 없음</li>';
}

async function leavePlayer(playerId) {
  if (!currentScrimId) return;
  await api(`/api/scrims/${currentScrimId}/leave`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
  await loadCurrent();
}

el('createForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  await api('/api/scrims', {
    method: 'POST',
    body: JSON.stringify({
      title: fd.get('title') || '롤 내전',
      capacity: Number(fd.get('capacity') || 10),
    }),
  });
  e.target.reset();
  e.target.capacity.value = 10;
  await loadCurrent();
});

el('joinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentScrimId) {
    alert('먼저 새 내전 만들기');
    return;
  }
  const fd = new FormData(e.target);
  await api(`/api/scrims/${currentScrimId}/join`, {
    method: 'POST',
    body: JSON.stringify({
      name: fd.get('name'),
      riotId: fd.get('riotId') || null,
    }),
  });
  e.target.reset();
  await loadCurrent();
});

el('btnBalance').onclick = async () => {
  if (!currentScrimId) return;
  const data = await api(`/api/scrims/${currentScrimId}/balance`, { method: 'POST', body: '{}' });
  await loadCurrent(data.balance);
};

el('btnShuffle').onclick = async () => {
  if (!currentScrimId) return;
  await api(`/api/scrims/${currentScrimId}/shuffle`, { method: 'POST', body: '{}' });
  await loadCurrent();
};

el('btnClose').onclick = async () => {
  if (!currentScrimId) return;
  await api(`/api/scrims/${currentScrimId}/close`, { method: 'POST', body: '{}' });
  await loadCurrent();
};

el('btnRefresh').onclick = async () => {
  await Promise.all([loadCurrent(), loadSide()]);
};

el('matchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  el('matchResult').textContent = '조회 중…';
  try {
    const data = await api('/api/matches', {
      method: 'POST',
      body: JSON.stringify({
        code: fd.get('code'),
        scrimId: currentScrimId,
      }),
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
    await Promise.all([loadCurrent(), loadSide()]);
  } catch (err) {
    el('matchResult').textContent = err.message;
  }
});

loadCurrent().then(loadSide).catch((e) => {
  el('scrimMeta').textContent = e.message;
});
