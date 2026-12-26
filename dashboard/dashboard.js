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

function ratingColor(r, platform = 'codeforces') {
  const n = Number(r);
  if (r === null || r === undefined || Number.isNaN(n)) return '#7f848e';
  if (platform === 'codechef') {
    if (n < 1400) return '#9ca3af';
    if (n < 1600) return '#2cbb5d';
    if (n < 1800) return '#61afef';
    if (n < 2000) return '#c678dd';
    if (n < 2200) return '#e5c07b';
    if (n < 2500) return '#f59e0b';
    return '#e06c75';
  }
  if (platform === 'atcoder') {
    if (n < 400) return '#9ca3af';
    if (n < 800) return '#a97142';
    if (n < 1200) return '#2cbb5d';
    if (n < 1600) return '#06b6d4';
    if (n < 2000) return '#61afef';
    if (n < 2400) return '#e5c07b';
    if (n < 2800) return '#f59e0b';
    return '#e06c75';
  }
  if (!n) return '#7f848e';
  if (n < 1200) return '#9ca3af';
  if (n < 1400) return '#2cbb5d';
  if (n < 1600) return '#06b6d4';
  if (n < 1900) return '#61afef';
  if (n < 2100) return '#c678dd';
  if (n < 2400) return '#e5c07b';
  return '#e06c75';
}

function problemUrl(platform, rawId) {
  if (platform === 'codechef') {
    return `https://www.codechef.com/problems/${encodeURIComponent(rawId)}`;
  }
  if (platform === 'atcoder') {
    const contest = String(rawId || '').split('_')[0];
    return `https://atcoder.jp/contests/${contest}/tasks/${rawId}`;
  }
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
  const btnSync = document.getElementById('btn-sync');
  const btnSettings = document.getElementById('btn-open-settings');
  const filtersEl = document.getElementById('table-filters');
  const timeModeTabs = document.getElementById('time-mode-tabs');
  const recRatingFilter = document.getElementById('rec-rating-filter');
  const platformTabs = document.getElementById('platform-tabs');

  let combinedPayload = { platforms: {}, merged: null, errors: {} };
  let currentAnalytics = null;
  let userData = { notes: [], bookmarks: [], timeSpent: [], problems: [] };
  let activeFilter = 'all';
  let activeTimeMode = 'rating';
  let activePlatform = 'all';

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

  timeModeTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    activeTimeMode = btn.dataset.mode || 'rating';
    for (const t of timeModeTabs.querySelectorAll('.tab-btn')) {
      t.classList.toggle('is-active', t === btn);
    }
    if (currentAnalytics) {
      renderSolveTimeBars(currentAnalytics);
    }
  });

  platformTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    activePlatform = btn.dataset.platform || 'all';
    for (const t of platformTabs.querySelectorAll('.tab-btn')) {
      t.classList.toggle('is-active', t === btn);
    }
    selectPlatformView();
  });

  recRatingFilter.addEventListener('change', () => {
    if (currentAnalytics) {
      renderRecommendations(currentAnalytics.attemptsByTag || {});
    }
  });

  btnSync.addEventListener('click', async () => {
    await loadAnalytics(true);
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

  function selectPlatformView() {
    if (activePlatform === 'all') {
      currentAnalytics = combinedPayload.merged || null;
    } else {
      currentAnalytics = combinedPayload.platforms?.[activePlatform] || null;
    }
    if (currentAnalytics) {
      showBanner(
        activePlatform === 'all'
          ? Object.values(combinedPayload.errors || {}).join(' · ')
          : combinedPayload.errors?.[activePlatform] || ''
      );
      renderAll();
    } else {
      const msg =
        activePlatform === 'codechef'
          ? 'Connect your CodeChef handle in Settings to see CodeChef analytics.'
          : activePlatform === 'atcoder'
            ? 'Connect your AtCoder handle in Settings to see AtCoder analytics.'
            : activePlatform === 'codeforces'
              ? 'Connect your Codeforces API Key & Secret in Settings to see Codeforces analytics.'
              : 'Connect Codeforces, AtCoder, or CodeChef in Settings to unlock analytics.';
      showBanner(msg);
      renderLocalOnlyStats();
    }
  }

  async function loadAnalytics(forceRefresh = false) {
    btnSync.disabled = true;
    btnSync.classList.add('is-spinning');
    showBanner('');

    try {
      const res = await chrome.runtime.sendMessage({
        type: 'GET_COMBINED_ANALYTICS',
        forceRefresh
      });

      if (!res?.ok) {
        showBanner(res?.error || 'Could not load analytics.');
        renderLocalOnlyStats();
        return;
      }

      combinedPayload = {
        platforms: res.platforms || {},
        merged: res.merged || null,
        errors: res.errors || {}
      };
      selectPlatformView();
    } catch (err) {
      showBanner(err?.message || 'Failed to sync analytics.');
      renderLocalOnlyStats();
    } finally {
      btnSync.disabled = false;
      btnSync.classList.remove('is-spinning');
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
    handleEl.style.color = ratingColor(u.rating, a.platform);

    const rankEl = document.getElementById('profile-rank');
    const cleanRank = u.rank && u.rank !== 'AtCoder' ? u.rank : 'Unrated';
    rankEl.textContent = cleanRank;
    rankEl.style.color = ratingColor(u.rating, a.platform);

    const defaultProfileLabel =
      a.platform === 'codechef'
        ? 'CodeChef Profile'
        : a.platform === 'atcoder'
          ? 'AtCoder Profile'
          : a.platform === 'all'
            ? 'Combined Profile'
            : 'Codeforces Profile';
    document.getElementById('profile-meta').textContent = u.organization
      ? `${u.organization}${u.country ? ` · ${u.country}` : ''}`
      : u.country || defaultProfileLabel;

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
    renderSolveTimeBars(a);
    renderVerdictChart(a.verdicts || {});
    renderRecommendations(a.attemptsByTag || {});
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

  function renderSolveTimeBars(analytics) {
    const container = document.getElementById('time-bars');
    container.replaceChildren();

    const probMap = new Map(userData.problems.map((p) => [p.id, p]));

    if (activeTimeMode === 'topic') {
      const contestByTopic = analytics.avgContestTimeByTopic || {};
      const practiceByTopic = {};
      for (const t of userData.timeSpent) {
        if (!t.elapsedSec || t.elapsedSec < 10) continue;
        const prob = probMap.get(t.id);
        for (const tag of prob?.tags || []) {
          if (!practiceByTopic[tag]) practiceByTopic[tag] = [];
          practiceByTopic[tag].push(t.elapsedSec);
        }
      }

      const allTags = Array.from(
        new Set([...Object.keys(contestByTopic), ...Object.keys(practiceByTopic)])
      );
      if (allTags.length === 0) {
        container.appendChild(
          el('p', 'empty-msg', 'No topic solve time data yet. Use the timer or sync rated contests.')
        );
        return;
      }

      const items = allTags
        .map((tag) => {
          const pList = practiceByTopic[tag];
          const avgSec = pList?.length
            ? Math.round(pList.reduce((a, b) => a + b, 0) / pList.length)
            : contestByTopic[tag];
          return { label: `${tag} (${pList?.length ? 'timer' : 'contest'})`, avgSec };
        })
        .sort((a, b) => b.avgSec - a.avgSec)
        .slice(0, 16);

      const maxSec = Math.max(...items.map((x) => x.avgSec), 60);
      for (const item of items) {
        const row = el('div', 'bar-row');
        row.appendChild(el('span', 'bar-label', item.label));
        const track = el('div', 'bar-track');
        const fill = el('div', 'bar-fill');
        fill.style.width = `${Math.max(4, (item.avgSec / maxSec) * 100)}%`;
        fill.style.background = 'var(--purple)';
        track.appendChild(fill);
        row.appendChild(track);
        row.appendChild(el('span', 'bar-val', formatDuration(item.avgSec)));
        container.appendChild(row);
      }
      return;
    }

    const avgContestTimeByRating = analytics.avgContestTimeByRating || {};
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

  function renderVerdictChart(verdicts) {
    const container = document.getElementById('verdict-chart');
    container.replaceChildren();

    const groups = [
      { label: 'Accepted (AC)', count: verdicts.OK || 0, color: '#2cbb5d' },
      { label: 'Wrong Answer (WA)', count: verdicts.WRONG_ANSWER || 0, color: '#e06c75' },
      { label: 'Time Limit (TLE)', count: verdicts.TIME_LIMIT_EXCEEDED || 0, color: '#e5c07b' },
      { label: 'Memory Limit (MLE)', count: verdicts.MEMORY_LIMIT_EXCEEDED || 0, color: '#c678dd' },
      { label: 'Runtime Error (RE)', count: verdicts.RUNTIME_ERROR || 0, color: '#d19a66' },
      { label: 'Compile Error (CE)', count: verdicts.COMPILATION_ERROR || 0, color: '#56b6c2' }
    ];

    const knownKeys = new Set([
      'OK', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED',
      'RUNTIME_ERROR', 'COMPILATION_ERROR'
    ]);
    let otherCount = 0;
    for (const [k, v] of Object.entries(verdicts)) {
      if (!knownKeys.has(k)) otherCount += v;
    }
    if (otherCount > 0) {
      groups.push({ label: 'Other', count: otherCount, color: '#7f848e' });
    }

    const total = groups.reduce((acc, g) => acc + g.count, 0);
    if (total === 0) {
      container.appendChild(el('p', 'empty-msg', 'No submission verdicts yet.'));
      return;
    }

    const size = 160;
    const cx = size / 2;
    const cy = size / 2;
    const r = 58;
    const circ = 2 * Math.PI * r;

    const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, class: 'verdict-donut' });
    let offset = 0;
    for (const g of groups) {
      if (g.count <= 0) continue;
      const frac = g.count / total;
      const len = frac * circ;
      const seg = svgEl('circle', {
        cx,
        cy,
        r,
        fill: 'none',
        stroke: g.color,
        'stroke-width': 22,
        'stroke-dasharray': `${len} ${circ - len}`,
        'stroke-dashoffset': String(-offset),
        transform: `rotate(-90 ${cx} ${cy})`
      });
      const t = svgEl('title');
      t.textContent = `${g.label}: ${g.count} (${Math.round(frac * 100)}%)`;
      seg.appendChild(t);
      svg.appendChild(seg);
      offset += len;
    }

    const centerText = svgEl('text', {
      x: cx,
      y: cy + 5,
      'text-anchor': 'middle',
      fill: 'var(--text-strong)',
      'font-size': 15,
      'font-weight': 700
    });
    centerText.textContent = String(total);
    svg.appendChild(centerText);

    const legend = el('div', 'verdict-legend');
    for (const g of groups.filter((x) => x.count > 0)) {
      const pct = Math.round((g.count / total) * 100);
      const row = el('div', 'verdict-row');
      const name = el('span', 'verdict-name');
      const dot = el('span', 'verdict-dot');
      dot.style.background = g.color;
      name.append(dot, el('span', '', g.label));
      row.append(name, el('span', 'bar-val', `${g.count} (${pct}%)`));
      legend.appendChild(row);
    }

    container.append(svg, legend);
  }

  function renderRecommendations(attemptsByTag) {
    const container = document.getElementById('recommendations-list');
    container.replaceChildren();

    const ratingRange = recRatingFilter.value;
    const weakTags = Object.entries(attemptsByTag)
      .filter(([, s]) => s.attempts >= 3)
      .map(([tag, s]) => ({
        tag,
        attempts: s.attempts,
        accepted: s.accepted,
        acRate: Math.round((s.accepted / s.attempts) * 100)
      }))
      .sort((a, b) => a.acRate - b.acRate || b.attempts - a.attempts)
      .slice(0, 6);

    if (weakTags.length === 0) {
      container.appendChild(
        el('p', 'empty-msg', 'Need at least 3 attempts in a topic to suggest weak areas.')
      );
      return;
    }

    for (const item of weakTags) {
      const card = el('div', 'rec-item');
      const meta = el('div', 'rec-meta');
      meta.appendChild(el('span', 'rec-tag', item.tag));
      meta.appendChild(
        el('span', 'rec-sub', `${item.acRate}% AC (${item.accepted} / ${item.attempts} submissions)`)
      );

      const tagParam = ratingRange ? `${item.tag},${ratingRange}` : item.tag;
      const link = el('a', 'rec-link', 'Practice ↗');
      link.href = `https://codeforces.com/problemset?tags=${encodeURIComponent(tagParam)}&order=BY_SOLVED_DESC`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';

      card.append(meta, link);
      container.appendChild(card);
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
      a.href = problemUrl(r.platform, r.rawId);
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
  await loadAnalytics(false);
});
