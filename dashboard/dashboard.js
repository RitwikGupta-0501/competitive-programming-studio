const STORAGE_SETTINGS_KEY = 'cfStudioSettings';
const prefsStorage = chrome.storage?.sync || chrome.storage.local;
const SVG_NS = 'http://www.w3.org/2000/svg';
const platformsApi = window.CFStudioPlatforms;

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
  return platformsApi?.getPlatform(platform).ratingColor(r) || '#7f848e';
}

function problemUrl(platform, rawId) {
  return platformsApi?.getPlatform(platform).problemUrl(rawId) || '#';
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
  const searchInput = document.getElementById('table-search');
  const paginationEl = document.getElementById('table-pagination');
  const pageInfoEl = document.getElementById('page-info');
  const pagePrevBtn = document.getElementById('page-prev');
  const pageNextBtn = document.getElementById('page-next');
  const timeModeTabs = document.getElementById('time-mode-tabs');
  const recRatingFilter = document.getElementById('rec-rating-filter');
  const platformTabs = document.getElementById('platform-tabs');
  const brandLogoEl = document.getElementById('brand-logo');
  const activeFilterChip = document.getElementById('active-filter-chip');

  const PAGE_SIZE = 25;
  let searchQuery = '';
  let currentPage = 1;
  let activeCrossFilter = null; // { type: 'date' | 'rating' | 'tag', value: string | number }
  const expandedNoteIds = new Set();

  function updateBrandLogo(platformId) {
    if (!brandLogoEl) return;
    brandLogoEl.replaceChildren();
    if (platformId === 'atcoder') {
      const span = el('span', 'brand-logo-code', 'AC');
      span.style.color = '#9ca3af';
      brandLogoEl.appendChild(span);
      brandLogoEl.title = 'AtCoder';
      return;
    }
    if (platformId === 'codechef') {
      const span = el('span', 'brand-logo-code', 'CC');
      span.style.color = '#b47c4b';
      brandLogoEl.appendChild(span);
      brandLogoEl.title = 'CodeChef';
      return;
    }
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: 20, height: 20 });
    svg.appendChild(svgEl('rect', { x: 2, y: 8, width: 5, height: 14, rx: 1.4, fill: '#F4C10F' }));
    svg.appendChild(svgEl('rect', { x: 9.5, y: 2, width: 5, height: 20, rx: 1.4, fill: '#1F8ACB' }));
    svg.appendChild(svgEl('rect', { x: 17, y: 11, width: 5, height: 11, rx: 1.4, fill: '#D92B2B' }));
    brandLogoEl.appendChild(svg);
    brandLogoEl.title = platformId === 'all' ? 'All Platforms' : 'Codeforces';
  }

  function updateCrossFilterChip() {
    if (!activeFilterChip) return;
    if (!activeCrossFilter) {
      activeFilterChip.hidden = true;
      activeFilterChip.textContent = '';
      return;
    }
    const label =
      activeCrossFilter.type === 'date'
        ? `Date: ${activeCrossFilter.value} ×`
        : activeCrossFilter.type === 'rating'
          ? `Rating: ${activeCrossFilter.value} ×`
          : `Tag: ${activeCrossFilter.value} ×`;
    activeFilterChip.textContent = label;
    activeFilterChip.hidden = false;
  }

  function setCrossFilter(next) {
    if (
      activeCrossFilter &&
      next &&
      activeCrossFilter.type === next.type &&
      String(activeCrossFilter.value) === String(next.value)
    ) {
      activeCrossFilter = null;
    } else {
      activeCrossFilter = next;
    }
    currentPage = 1;
    updateCrossFilterChip();
    renderProblemsTable();
    if (currentAnalytics) {
      renderHeatmap(currentAnalytics.dailyActivity || {});
      renderRatingBars(currentAnalytics.solvedByRating || {});
      renderTagsList(currentAnalytics.solvedByTag || {}, currentAnalytics.attemptsByTag || {});
    }
  }

  if (activeFilterChip) {
    activeFilterChip.addEventListener('click', () => setCrossFilter(null));
  }

  let dashTabIndicator = null;
  function updatePlatformTabIndicator() {
    if (!platformTabs) return;
    if (!dashTabIndicator) {
      dashTabIndicator = document.createElement('span');
      dashTabIndicator.className = 'dash-tab-indicator';
      platformTabs.prepend(dashTabIndicator);
    }
    const activeBtn = platformTabs.querySelector('.tab-btn.is-active');
    if (!activeBtn) return;
    dashTabIndicator.style.width = `${activeBtn.offsetWidth}px`;
    dashTabIndicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
  }
  window.addEventListener('resize', updatePlatformTabIndicator);
  requestAnimationFrame(updatePlatformTabIndicator);
  platformTabs?.addEventListener('click', () => {
    requestAnimationFrame(updatePlatformTabIndicator);
  });

  let combinedPayload = { platforms: {}, merged: null, errors: {} };
  let currentAnalytics = null;
  let userData = { notes: [], bookmarks: [], timeSpent: [], problems: [] };
  let activeFilter = 'all';
  let activeTimeMode = 'rating';
  let activePlatform = 'all';

  // Sync theme
  try {
    const [syncRes, themeRes] = await Promise.all([
      prefsStorage.get(STORAGE_SETTINGS_KEY),
      chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_THEMES' }).catch(() => null)
    ]);
    const themeId = syncRes[STORAGE_SETTINGS_KEY]?.theme || 'dark';
    const customThemes = themeRes?.ok && Array.isArray(themeRes.themes) ? themeRes.themes : [];
    const themesApi = window.CFStudioThemes;
    if (themesApi) {
      themesApi.applyThemeToElement(document.body, themesApi.resolveTheme(themeId, customThemes), 'studio');
    } else {
      document.body.dataset.theme = themeId;
    }
  } catch {
    document.body.dataset.theme = 'dark';
  }

  btnSettings.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
  });

  filtersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    activeFilter = btn.dataset.filter || 'all';
    currentPage = 1;
    for (const t of filtersEl.querySelectorAll('.tab-btn')) {
      t.classList.toggle('is-active', t === btn);
    }
    renderProblemsTable();
  });

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    currentPage = 1;
    renderProblemsTable();
  });

  pagePrevBtn?.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      renderProblemsTable();
    }
  });

  pageNextBtn?.addEventListener('click', () => {
    currentPage += 1;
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
    updateBrandLogo(activePlatform);
    activeCrossFilter = null;
    currentPage = 1;
    updateCrossFilterChip();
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
      const allNames = (platformsApi?.listPlatforms() || []).map((p) => p.name).join(', ');
      const msg =
        activePlatform === 'all'
          ? `Connect ${allNames || 'a platform'} in Settings to unlock analytics.`
          : platformsApi?.getPlatform(activePlatform)?.connectPrompt ||
            'Connect this platform in Settings to unlock analytics.';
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

  function getScopedTimeSpent() {
    if (activePlatform === 'all') return userData.timeSpent;
    return userData.timeSpent.filter((t) => (t.platform || 'codeforces') === activePlatform);
  }

  function renderLocalOnlyStats() {
    const activeMeta = activePlatform !== 'all' ? platformsApi?.getPlatform(activePlatform) : null;
    const avatar = document.getElementById('profile-avatar');
    avatar.removeAttribute('src');
    avatar.hidden = true;

    const handleEl = document.getElementById('profile-handle');
    handleEl.textContent = 'Not connected';
    handleEl.style.color = '';

    const rankEl = document.getElementById('profile-rank');
    rankEl.textContent = activeMeta?.name || 'All Platforms';
    rankEl.style.color = '';

    document.getElementById('profile-meta').textContent =
      activeMeta?.connectPrompt || 'Connect a platform in Settings to sync your analytics.';

    for (const id of ['stat-rating', 'stat-max-rating', 'stat-contrib', 'stat-updated']) {
      const node = document.getElementById(id);
      node.textContent = '—';
      node.style.color = '';
    }

    const totalSec = getScopedTimeSpent().reduce((acc, t) => acc + (Number(t.elapsedSec) || 0), 0);
    document.getElementById('kpi-solved').textContent = '—';
    document.getElementById('kpi-attempted').textContent = '—';
    document.getElementById('kpi-streak').textContent = '—';
    document.getElementById('kpi-longest').textContent = '—';
    document.getElementById('kpi-time').textContent = formatDuration(totalSec);
    document.getElementById('kpi-subs').textContent = '—';

    const emptyMsg = activeMeta
      ? `Connect ${activeMeta.name} in Settings to view this chart.`
      : 'Connect a platform in Settings to view this chart.';
    const clearWithEmpty = (id, msg = emptyMsg) => {
      const c = document.getElementById(id);
      if (c) {
        c.replaceChildren(el('p', 'empty-msg', msg));
      }
    };

    clearWithEmpty('heatmap-container');
    document.getElementById('heatmap-summary').textContent = '';
    clearWithEmpty('rating-chart');
    document.getElementById('rating-summary').textContent = '';
    clearWithEmpty('rating-bars');
    clearWithEmpty('tags-list');
    clearWithEmpty('verdict-chart');
    clearWithEmpty('recommendations-list');
    renderSolveTimeBars({});
    renderProblemsTable();
  }

  function renderAll() {
    const a = currentAnalytics;
    if (!a) return;

    const u = a.userInfo || {};
    const activeMeta = a.platform && a.platform !== 'all' ? platformsApi?.getPlatform(a.platform) : null;
    const avatar = document.getElementById('profile-avatar');
    avatar.alt = activeMeta?.avatarAlt || 'Profile avatar';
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
    const cleanRank = u.rank && u.rank !== activeMeta?.name ? u.rank : 'Unrated';
    rankEl.textContent = cleanRank;
    rankEl.style.color = ratingColor(u.rating, a.platform);

    const defaultProfileLabel = activeMeta?.profileLabel || 'Combined Profile';
    document.getElementById('profile-meta').textContent = u.organization
      ? `${u.organization}${u.country ? ` · ${u.country}` : ''}`
      : u.country || defaultProfileLabel;

    const ratingEl = document.getElementById('stat-rating');
    ratingEl.textContent = u.rating ?? '—';
    ratingEl.style.color = ratingColor(u.rating, a.platform);

    const maxEl = document.getElementById('stat-max-rating');
    maxEl.textContent = u.maxRating ?? '—';
    maxEl.style.color = ratingColor(u.maxRating, a.platform);

    document.getElementById('stat-contrib').textContent =
      u.contribution !== undefined ? String(u.contribution) : '—';
    document.getElementById('stat-updated').textContent = a.updatedAt
      ? new Date(a.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '—';

    const totalSec = getScopedTimeSpent().reduce((acc, t) => acc + (Number(t.elapsedSec) || 0), 0);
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
          fill: color,
          class: `is-clickable${activeCrossFilter?.type === 'date' && activeCrossFilter.value === key ? ' is-selected' : ''}`
        });
        const title = svgEl('title');
        title.textContent = `${key}: ${count} solved (click to filter table)`;
        rect.appendChild(title);
        rect.addEventListener('click', () => setCrossFilter({ type: 'date', value: key }));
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
        fill: ratingColor(rating, currentAnalytics?.platform || 'codeforces'),
        class: `is-clickable${activeCrossFilter?.type === 'rating' && Number(activeCrossFilter.value) === rating ? ' is-selected' : ''}`
      });
      const t = svgEl('title');
      t.textContent = `${rating}: ${count} solved (click to filter table)`;
      rect.appendChild(t);
      rect.addEventListener('click', () => setCrossFilter({ type: 'rating', value: rating }));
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

      const isSelected = activeCrossFilter?.type === 'tag' && activeCrossFilter.value === tag;
      const row = el('div', `bar-row${isSelected ? ' is-selected' : ''}`);
      row.title = `Click to filter table by "${tag}"`;
      row.addEventListener('click', () => setCrossFilter({ type: 'tag', value: tag }));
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
      for (const t of getScopedTimeSpent()) {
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
    for (const t of getScopedTimeSpent()) {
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
      fill.style.background = ratingColor(item.rating, analytics.platform || 'codeforces');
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

    let selectedVerdict = null;
    const segments = [];
    const legendRows = [];

    const size = 160;
    const cx = size / 2;
    const cy = size / 2;
    const r = 58;
    const circ = 2 * Math.PI * r;

    const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, class: 'verdict-donut' });

    const centerText = svgEl('text', {
      x: cx,
      y: cy + 2,
      'text-anchor': 'middle',
      fill: 'var(--text-strong)',
      'font-size': 15,
      'font-weight': 700
    });
    const centerSub = svgEl('text', {
      x: cx,
      y: cy + 16,
      'text-anchor': 'middle',
      fill: 'var(--text-muted)',
      'font-size': 9.5
    });

    const applyVerdictSelection = () => {
      if (!selectedVerdict) {
        centerText.textContent = String(total);
        centerSub.textContent = 'total';
      } else {
        const pct = Math.round((selectedVerdict.count / total) * 100);
        centerText.textContent = String(selectedVerdict.count);
        centerSub.textContent = `${selectedVerdict.short} · ${pct}%`;
      }
      for (const { label, node } of segments) {
        const isSel = selectedVerdict?.label === label;
        node.classList.toggle('is-selected', isSel);
        node.classList.toggle('is-dimmed', Boolean(selectedVerdict && !isSel));
      }
      for (const { label, node } of legendRows) {
        const isSel = selectedVerdict?.label === label;
        node.classList.toggle('is-selected', isSel);
        node.classList.toggle('is-dimmed', Boolean(selectedVerdict && !isSel));
      }
    };

    const toggleVerdict = (g) => {
      selectedVerdict = selectedVerdict?.label === g.label ? null : g;
      applyVerdictSelection();
    };

    let offset = 0;
    for (const g of groups) {
      if (g.count <= 0) continue;
      const frac = g.count / total;
      const len = frac * circ;
      const shortMatch = g.label.match(/\(([^)]+)\)/);
      const item = { ...g, short: shortMatch ? shortMatch[1] : g.label };
      const seg = svgEl('circle', {
        cx,
        cy,
        r,
        fill: 'none',
        stroke: g.color,
        'stroke-width': 22,
        'stroke-dasharray': `${len} ${circ - len}`,
        'stroke-dashoffset': String(-offset),
        transform: `rotate(-90 ${cx} ${cy})`,
        class: 'is-clickable'
      });
      const t = svgEl('title');
      t.textContent = `${g.label}: ${g.count} (${Math.round(frac * 100)}%) — click to highlight`;
      seg.appendChild(t);
      seg.addEventListener('click', () => toggleVerdict(item));
      segments.push({ label: g.label, node: seg });
      svg.appendChild(seg);
      offset += len;
    }

    svg.append(centerText, centerSub);

    const legend = el('div', 'verdict-legend');
    for (const g of groups.filter((x) => x.count > 0)) {
      const pct = Math.round((g.count / total) * 100);
      const shortMatch = g.label.match(/\(([^)]+)\)/);
      const item = { ...g, short: shortMatch ? shortMatch[1] : g.label };
      const row = el('div', 'verdict-row');
      row.title = 'Click to highlight slice';
      const name = el('span', 'verdict-name');
      const dot = el('span', 'verdict-dot');
      dot.style.background = g.color;
      name.append(dot, el('span', '', g.label));
      row.append(name, el('span', 'bar-val', `${g.count} (${pct}%)`));
      row.addEventListener('click', () => toggleVerdict(item));
      legendRows.push({ label: g.label, node: row });
      legend.appendChild(row);
    }

    applyVerdictSelection();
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
      const recPlatform = currentAnalytics?.platform && currentAnalytics.platform !== 'all'
        ? currentAnalytics.platform
        : 'codeforces';
      link.href = platformsApi?.getPlatform(recPlatform).practiceTagUrl(tagParam) || '#';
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
    const solvedAtById = currentAnalytics?.solvedAtById || {};
    const attemptedSet = new Set(currentAnalytics?.attemptedProblemIds || []);
    const probMap = new Map(userData.problems.map((p) => [p.id, p]));
    const noteMap = new Map(userData.notes.map((n) => [n.id, n]));
    const bmMap = new Map(userData.bookmarks.map((b) => [b.id, b]));
    const timeMap = new Map(userData.timeSpent.map((t) => [t.id, t]));
    const utils = window.CFStudioUtils;

    // Exclude untouched cached problems so the table stays focused on tracked/solved/attempted problems
    const allKeys = new Set([
      ...bmMap.keys(),
      ...noteMap.keys(),
      ...timeMap.keys(),
      ...solvedSet,
      ...attemptedSet
    ]);

    const rows = Array.from(allKeys).map((id) => {
      const { platform, rawId } = utils?.splitProblemKey
        ? utils.splitProblemKey(id)
        : { platform: id.split(':')[0] || 'codeforces', rawId: id.slice(id.indexOf(':') + 1) || id };
      const prob = probMap.get(id);
      const bm = bmMap.get(id);
      const note = noteMap.get(id);
      const time = timeMap.get(id);
      const solvedAtSec = solvedAtById[id] || null;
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
        tags: Array.isArray(prob?.tags) ? prob.tags : [],
        status,
        bookmarked: Boolean(bm?.bookmarked),
        timeSec: Number(time?.elapsedSec) || 0,
        noteText: (note?.text || '').trim(),
        solvedAtSec,
        updatedAt: Math.max(
          bm?.updatedAt || 0,
          note?.updatedAt || 0,
          time?.updatedAt || 0,
          solvedAtSec ? solvedAtSec * 1000 : 0
        )
      };
    });

    const filtered = rows
      .filter((r) => {
        if (activePlatform !== 'all' && r.platform !== activePlatform) return false;
        if (activeFilter === 'bookmarked' && !r.bookmarked) return false;
        if (activeFilter === 'notes' && r.noteText.length === 0) return false;
        if (activeFilter === 'solved' && r.status !== 'solved') return false;
        if (activeFilter === 'attempted' && r.status !== 'attempted') return false;
        if (searchQuery) {
          const hay = `${r.rawId} ${r.name} ${r.noteText} ${r.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(searchQuery)) return false;
        }
        if (activeCrossFilter) {
          if (activeCrossFilter.type === 'rating') {
            return Number(r.rating) === Number(activeCrossFilter.value);
          }
          if (activeCrossFilter.type === 'tag') {
            return r.tags.includes(activeCrossFilter.value);
          }
          if (activeCrossFilter.type === 'date') {
            const targetTsMs = r.solvedAtSec ? r.solvedAtSec * 1000 : r.updatedAt;
            if (!targetTsMs) return false;
            const key = utils?.toLocalDateKey
              ? utils.toLocalDateKey(Math.floor(targetTsMs / 1000))
              : (() => {
                  const d = new Date(targetTsMs);
                  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                })();
            return key === activeCrossFilter.value;
          }
        }
        return true;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pageRows = filtered.slice(startIdx, startIdx + PAGE_SIZE);

    if (paginationEl && pageInfoEl && pagePrevBtn && pageNextBtn) {
      paginationEl.hidden = filtered.length <= PAGE_SIZE;
      pageInfoEl.textContent = `Showing ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} of ${filtered.length} (Page ${currentPage}/${totalPages})`;
      pagePrevBtn.disabled = currentPage <= 1;
      pageNextBtn.disabled = currentPage >= totalPages;
    }

    if (pageRows.length === 0) {
      const tr = el('tr');
      const td = el('td', 'empty-msg', 'No tracked problems match this filter yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const r of pageRows) {
      const hasNote = r.noteText.length > 0;
      const tr = el('tr', hasNote ? 'has-note' : '');
      if (hasNote) {
        tr.title = 'Click to expand/collapse full note';
      }

      const tdProb = el('td');
      const a = el('a', 'prob-link', `${r.bookmarked ? '★ ' : ''}${r.rawId}${r.name ? `. ${r.name}` : ''}`);
      a.href = problemUrl(r.platform, r.rawId);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.addEventListener('click', (e) => e.stopPropagation());
      tdProb.appendChild(a);

      const platMeta = platformsApi?.getPlatform(r.platform);
      const tdPlatform = el('td');
      const platPill = el('span', 'platform-pill', platMeta?.name || r.platform);
      if (platMeta?.accentHex) platPill.style.color = platMeta.accentHex;
      tdPlatform.appendChild(platPill);

      const tdRating = el('td', '', r.rating ? String(r.rating) : '—');
      if (r.rating) tdRating.style.color = ratingColor(r.rating, r.platform);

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

      tr.append(tdProb, tdPlatform, tdRating, tdStatus, tdTime, tdNote);
      tbody.appendChild(tr);

      if (hasNote) {
        const detailTr = el('tr', 'note-detail-row');
        detailTr.hidden = !expandedNoteIds.has(r.id);
        const detailTd = el('td', '', r.noteText);
        detailTd.colSpan = 6;
        detailTr.appendChild(detailTd);
        tbody.appendChild(detailTr);

        tr.addEventListener('click', () => {
          if (expandedNoteIds.has(r.id)) {
            expandedNoteIds.delete(r.id);
            detailTr.hidden = true;
          } else {
            expandedNoteIds.add(r.id);
            detailTr.hidden = false;
          }
        });
      }
    }
  }

  await loadUserData();
  await loadAnalytics(false);
});
