const STORAGE_SETTINGS_KEY = 'cfStudioSettings';
const prefsStorage = chrome.storage?.sync || chrome.storage.local;
const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function ratingColor(r) {
  const n = Number(r);
  if (!n) return '#7f848e';
  if (n < 1200) return '#9ca3af';
  if (n < 1400) return '#2cbb5d';
  if (n < 1600) return '#06b6d4';
  if (n < 1900) return '#61afef';
  if (n < 2100) return '#c678dd';
  if (n < 2400) return '#e5c07b';
  return '#e06c75';
}

function problemUrl(rawId) {
  const m = String(rawId || '').match(/^(\d+)([A-Za-z0-9]+)$/);
  if (!m) return 'https://codeforces.com/problemset';
  return `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`;
}

function showBanner(text) {
  const b = document.getElementById('status-banner');
  if (!text) {
    b.hidden = true;
    return;
  }
  b.textContent = text;
  b.hidden = false;
}

document.addEventListener('DOMContentLoaded', async () => {
  const handleForm = document.getElementById('handle-form');
  const handleInput = document.getElementById('handle-input');
  const btnSync = document.getElementById('btn-sync');
  const btnSettings = document.getElementById('btn-open-settings');
  const filtersEl = document.getElementById('table-filters');

  let currentAnalytics = null;
  let userData = { notes: [], bookmarks: [], timeSpent: [], problems: [] };
  let activeFilter = 'all';

  // Sync theme
  try {
    const syncRes = await prefsStorage.get(STORAGE_SETTINGS_KEY);
    const theme = syncRes[STORAGE_SETTINGS_KEY]?.theme || 'dark';
    document.body.dataset.theme = theme === 'light' ? 'light' : 'dark';
  } catch {
    document.body.dataset.theme = 'dark';
  }

  btnSettings.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  filtersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    activeFilter = btn.dataset.filter || 'all';
    for (const t of filtersEl.querySelectorAll('.tab-btn')) {
      t.classList.toggle('is-active', t === btn);
    }
    renderProblemsTable();
  });

  handleForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const h = handleInput.value.trim();
    if (!h) return;
    await loadAnalytics(h, true);
  });

  async function loadUserData() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'DB_GET_DASHBOARD_USER_DATA' });
      if (res?.ok) {
        userData = {
          notes: res.notes || [],
          bookmarks: res.bookmarks || [],
          timeSpent: res.timeSpent || [],
          problems: res.problems || []
        };
      }
    } catch {
      // ignore
    }
  }

  async function loadAnalytics(explicitHandle = '', forceRefresh = false) {
    btnSync.disabled = true;
    btnSync.textContent = 'Syncing...';
    showBanner('');

    try {
      const res = await chrome.runtime.sendMessage({
        type: forceRefresh ? 'SYNC_CF_PROFILE' : 'GET_CF_ANALYTICS',
        handle: explicitHandle || undefined,
        forceRefresh
      });

      if (!res?.ok) {
        showBanner(res?.error || 'Could not load Codeforces analytics.');
        renderLocalOnlyStats();
        return;
      }

      currentAnalytics = res.analytics;
      handleInput.value = currentAnalytics.handle || explicitHandle;
      renderAll();
    } catch (err) {
      showBanner(err?.message || 'Failed to sync profile.');
      renderLocalOnlyStats();
    } finally {
      btnSync.disabled = false;
      btnSync.textContent = 'Sync';
    }
  }

  function renderLocalOnlyStats() {
    const totalSec = userData.timeSpent.reduce((acc, t) => acc + (Number(t.elapsedSec) || 0), 0);
    document.getElementById('kpi-time').textContent = formatDuration(totalSec);
    renderProblemsTable();
  }

  function renderAll() {
    const a = currentAnalytics;
    if (!a) return;

    const u = a.userInfo || {};
    const avatar = document.getElementById('profile-avatar');
    if (u.titlePhoto) {
      avatar.src = u.titlePhoto;
      avatar.hidden = false;
    } else {
      avatar.hidden = true;
    }

    const handleEl = document.getElementById('profile-handle');
    handleEl.textContent = a.handle || '—';
    handleEl.style.color = ratingColor(u.rating);

    const rankEl = document.getElementById('profile-rank');
    rankEl.textContent = u.rank || 'Unrated';
    rankEl.style.color = ratingColor(u.rating);

    document.getElementById('profile-meta').textContent = u.organization
      ? `${u.organization}${u.country ? ` · ${u.country}` : ''}`
      : u.country || 'Codeforces Profile';

    const ratingEl = document.getElementById('stat-rating');
    ratingEl.textContent = u.rating ?? '—';
    ratingEl.style.color = ratingColor(u.rating);

    const maxEl = document.getElementById('stat-max-rating');
    maxEl.textContent = u.maxRating ?? '—';
    maxEl.style.color = ratingColor(u.maxRating);

    document.getElementById('stat-contrib').textContent =
      u.contribution !== undefined ? String(u.contribution) : '—';
    document.getElementById('stat-updated').textContent = a.updatedAt
      ? new Date(a.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '—';

    const totalSec = userData.timeSpent.reduce((acc, t) => acc + (Number(t.elapsedSec) || 0), 0);
    document.getElementById('kpi-solved').textContent = String(a.solvedCount ?? 0);
    document.getElementById('kpi-attempted').textContent = String(a.attemptedCount ?? 0);
    document.getElementById('kpi-streak').textContent = `${a.currentStreak ?? 0}d`;
    document.getElementById('kpi-longest').textContent = `${a.longestStreak ?? 0}d`;
    document.getElementById('kpi-time').textContent = formatDuration(totalSec);
    document.getElementById('kpi-subs').textContent = String(a.totalSubmissions ?? 0);

    renderHeatmap(a.dailyActivity || {});
    renderRatingChart(a.ratingHistory || []);
    renderRatingBars(a.solvedByRating || {});
    renderTagsList(a.solvedByTag || {}, a.attemptsByTag || {});
    renderSolveTimeBars(a.avgContestTimeByRating || {});
    renderProblemsTable();
  }

  function renderHeatmap(activity) {
    const container = document.getElementById('heatmap-container');
    container.replaceChildren();

    const cell = 12;
    const gap = 3;
    const weeks = 53;
    const width = weeks * (cell + gap) + 8;
    const height = 7 * (cell + gap) + 8;

    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width, height });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today.getTime());
    start.setDate(start.getDate() - 364 - start.getDay());

    let totalYear = 0;
    for (let w = 0; w < weeks; w++) {
      for (let d = 0; d < 7; d++) {
        const cur = new Date(start.getTime());
        cur.setDate(start.getDate() + w * 7 + d);
        if (cur > today) continue;

        const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
        const count = activity[key] || 0;
        totalYear += count;

        const color =
          count === 0
            ? 'var(--heat-0)'
            : count === 1
              ? 'var(--heat-1)'
              : count <= 3
                ? 'var(--heat-2)'
                : count <= 6
                  ? 'var(--heat-3)'
                  : 'var(--heat-4)';

        const rect = svgEl('rect', {
          x: 4 + w * (cell + gap),
          y: 4 + d * (cell + gap),
          width: cell,
          height: cell,
          rx: 2.5,
          fill: color
        });
        const title = svgEl('title');
        title.textContent = `${key}: ${count} solved`;
        rect.appendChild(title);
        svg.appendChild(rect);
      }
    }

    container.appendChild(svg);
    document.getElementById('heatmap-summary').textContent = `${totalYear} solves in the past year`;
  }

  function renderRatingChart(history) {
    const container = document.getElementById('rating-chart');
    const summary = document.getElementById('rating-summary');
    container.replaceChildren();

    if (!history || history.length === 0) {
      summary.textContent = '';
      container.appendChild(el('p', 'empty-msg', 'No rated contests yet.'));
      return;
    }

    const W = 520;
    const H = 200;
    const padL = 42;
    const padR = 14;
    const padT = 16;
    const padB = 26;

    const ratings = history.map((h) => h.newRating);
    const minR = Math.floor((Math.min(...ratings) - 100) / 100) * 100;
    const maxR = Math.ceil((Math.max(...ratings) + 100) / 100) * 100;
    const rangeR = Math.max(100, maxR - minR);

    const xOf = (i) =>
      history.length === 1
        ? padL + (W - padL - padR) / 2
        : padL + (i / (history.length - 1)) * (W - padL - padR);
    const yOf = (r) => padT + ((maxR - r) / rangeR) * (H - padT - padB);

    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}` });

    // Horizontal grid lines
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const val = Math.round(minR + (rangeR * i) / steps);
      const y = yOf(val);
      svg.appendChild(
        svgEl('line', {
          x1: padL,
          y1: y,
          x2: W - padR,
          y2: y,
          stroke: 'var(--border)',
          'stroke-width': 1,
          'stroke-dasharray': i === 0 ? '' : '3 3'
        })
      );
      const lbl = svgEl('text', {
        x: padL - 6,
        y: y + 4,
        'text-anchor': 'end',
        fill: 'var(--text-muted)',
        'font-size': 10
      });
      lbl.textContent = String(val);
      svg.appendChild(lbl);
    }

    // Line path
    const pathD = history
      .map((h, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(h.newRating).toFixed(1)}`)
      .join(' ');
    svg.appendChild(
      svgEl('path', {
        d: pathD,
        fill: 'none',
        stroke: 'var(--accent)',
        'stroke-width': 2,
        'stroke-linejoin': 'round'
      })
    );

    // Contest points
    history.forEach((h, i) => {
      const c = svgEl('circle', {
        cx: xOf(i).toFixed(1),
        cy: yOf(h.newRating).toFixed(1),
        r: history.length > 50 ? 2 : 3.2,
        fill: ratingColor(h.newRating),
        stroke: 'var(--surface)',
        'stroke-width': 1
      });
      const t = svgEl('title');
      t.textContent = `${h.contestName}: ${h.newRating} (rank #${h.rank})`;
      c.appendChild(t);
      svg.appendChild(c);
    });

    container.appendChild(svg);
    summary.textContent = `${history.length} contests`;
  }

  function renderRatingBars(byRating) {
    const container = document.getElementById('rating-bars');
    container.replaceChildren();

    const entries = Object.entries(byRating)
      .filter(([k]) => k !== 'unrated')
      .map(([k, v]) => [Number(k), v])
      .sort((a, b) => a[0] - b[0]);

    if (entries.length === 0) {
      container.appendChild(el('p', 'empty-msg', 'No rated solved problems yet.'));
      return;
    }

    const W = 520;
    const H = 200;
    const padL = 30;
    const padR = 10;
    const padT = 16;
    const padB = 34;

    const maxV = Math.max(...entries.map(([, v]) => v), 1);
    const barW = Math.max(8, (W - padL - padR) / entries.length - 4);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}` });

    entries.forEach(([rating, count], i) => {
      const x = padL + i * ((W - padL - padR) / entries.length) + 2;
      const barH = ((count / maxV) * (H - padT - padB));
      const y = H - padB - barH;

      const rect = svgEl('rect', {
        x: x.toFixed(1),
        y: y.toFixed(1),
        width: barW.toFixed(1),
        height: Math.max(2, barH).toFixed(1),
        rx: 3,
        fill: ratingColor(rating)
      });
      const t = svgEl('title');
      t.textContent = `${rating}: ${count} solved`;
      rect.appendChild(t);
      svg.appendChild(rect);

      if (entries.length <= 16 || i % 2 === 0) {
        const lbl = svgEl('text', {
          x: (x + barW / 2).toFixed(1),
          y: H - padB + 14,
          'text-anchor': 'middle',
          fill: 'var(--text-muted)',
          'font-size': 9.5
        });
        lbl.textContent = String(rating);
        svg.appendChild(lbl);
      }
    });

    container.appendChild(svg);
  }

  function renderTagsList(solvedByTag, attemptsByTag) {
    const container = document.getElementById('tags-list');
    container.replaceChildren();

    const entries = Object.entries(solvedByTag).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      container.appendChild(el('p', 'empty-msg', 'No topic stats yet.'));
      return;
    }

    const max = entries[0][1];
    for (const [tag, count] of entries.slice(0, 18)) {
      const att = attemptsByTag[tag];
      const acPct = att?.attempts ? Math.round((att.accepted / att.attempts) * 100) : null;

      const row = el('div', 'bar-row');
      row.appendChild(el('span', 'bar-label', tag));

      const track = el('div', 'bar-track');
      const fill = el('div', 'bar-fill');
      fill.style.width = `${Math.max(4, (count / max) * 100)}%`;
      track.appendChild(fill);
      row.appendChild(track);

      row.appendChild(el('span', 'bar-val', acPct !== null ? `${count} · ${acPct}%` : `${count}`));
      container.appendChild(row);
    }
  }

  function renderSolveTimeBars(avgContestTimeByRating) {
    const container = document.getElementById('time-bars');
    container.replaceChildren();

    // Merge local practice timer averages by rating from cached problem metadata
    const probMap = new Map(userData.problems.map((p) => [p.id, p]));
    const practiceBuckets = {};
    for (const t of userData.timeSpent) {
      if (!t.elapsedSec || t.elapsedSec < 10) continue;
      const prob = probMap.get(t.id);
      if (!prob?.rating) continue;
      const rb = String(prob.rating);
      if (!practiceBuckets[rb]) practiceBuckets[rb] = [];
      practiceBuckets[rb].push(t.elapsedSec);
    }

    const allRatings = Array.from(
      new Set([...Object.keys(avgContestTimeByRating), ...Object.keys(practiceBuckets)])
    )
      .map(Number)
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b);

    if (allRatings.length === 0) {
      container.appendChild(
        el('p', 'empty-msg', 'Use the timer on problems or sync rated contest submissions to see solve times.')
      );
      return;
    }

    const items = allRatings.map((r) => {
      const k = String(r);
      const pList = practiceBuckets[k];
      const avgSec = pList?.length
        ? Math.round(pList.reduce((a, b) => a + b, 0) / pList.length)
        : avgContestTimeByRating[k];
      const source = pList?.length ? 'timer' : 'contest';
      return { rating: r, avgSec, source };
    });

    const maxSec = Math.max(...items.map((x) => x.avgSec), 60);
    for (const item of items) {
      const row = el('div', 'bar-row');
      row.appendChild(el('span', 'bar-label', `${item.rating} (${item.source})`));

      const track = el('div', 'bar-track');
      const fill = el('div', 'bar-fill');
      fill.style.width = `${Math.max(4, (item.avgSec / maxSec) * 100)}%`;
      fill.style.background = ratingColor(item.rating);
      track.appendChild(fill);
      row.appendChild(track);

      row.appendChild(el('span', 'bar-val', formatDuration(item.avgSec)));
      container.appendChild(row);
    }
  }

  function renderProblemsTable() {
    const tbody = document.getElementById('problems-tbody');
    tbody.replaceChildren();

    const solvedSet = new Set(currentAnalytics?.solvedProblemIds || []);
    const attemptedSet = new Set(currentAnalytics?.attemptedProblemIds || []);
    const probMap = new Map(userData.problems.map((p) => [p.id, p]));
    const noteMap = new Map(userData.notes.map((n) => [n.id, n]));
    const bmMap = new Map(userData.bookmarks.map((b) => [b.id, b]));
    const timeMap = new Map(userData.timeSpent.map((t) => [t.id, t]));

    const allKeys = new Set([
      ...bmMap.keys(),
      ...noteMap.keys(),
      ...timeMap.keys()
    ]);

    const rows = Array.from(allKeys).map((id) => {
      const [platform, rawId] = id.split(':');
      const prob = probMap.get(id);
      const bm = bmMap.get(id);
      const note = noteMap.get(id);
      const time = timeMap.get(id);
      const status = solvedSet.has(id) || bm?.status === 'solved'
        ? 'solved'
        : attemptedSet.has(id) || bm?.status === 'attempted'
          ? 'attempted'
          : 'unsolved';

      return {
        id,
        platform: platform || 'codeforces',
        rawId: rawId || id,
        name: prob?.name || '',
        rating: prob?.rating ?? null,
        status,
        bookmarked: Boolean(bm?.bookmarked),
        timeSec: Number(time?.elapsedSec) || 0,
        noteText: (note?.text || '').trim(),
        updatedAt: Math.max(bm?.updatedAt || 0, note?.updatedAt || 0, time?.updatedAt || 0)
      };
    });

    const filtered = rows
      .filter((r) => {
        if (activeFilter === 'bookmarked') return r.bookmarked;
        if (activeFilter === 'notes') return r.noteText.length > 0;
        if (activeFilter === 'solved') return r.status === 'solved';
        if (activeFilter === 'attempted') return r.status === 'attempted';
        return true;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    if (filtered.length === 0) {
      const tr = el('tr');
      const td = el('td', 'empty-msg', 'No tracked problems match this filter yet.');
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const r of filtered.slice(0, 100)) {
      const tr = el('tr');

      const tdProb = el('td');
      const a = el('a', 'prob-link', `${r.bookmarked ? '★ ' : ''}${r.rawId}${r.name ? `. ${r.name}` : ''}`);
      a.href = problemUrl(r.rawId);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      tdProb.appendChild(a);

      const tdRating = el('td', '', r.rating ? String(r.rating) : '—');
      if (r.rating) tdRating.style.color = ratingColor(r.rating);

      const tdStatus = el('td');
      tdStatus.appendChild(
        el(
          'span',
          `status-pill status-${r.status}`,
          r.status === 'solved' ? 'Solved' : r.status === 'attempted' ? 'Attempted' : 'Unsolved'
        )
      );

      const tdTime = el('td', '', r.timeSec > 0 ? formatDuration(r.timeSec) : '—');
      const tdNote = el('td', 'note-preview', r.noteText || '—');

      tr.append(tdProb, tdRating, tdStatus, tdTime, tdNote);
      tbody.appendChild(tr);
    }
  }

  await loadUserData();
  await loadAnalytics('', false);
});
