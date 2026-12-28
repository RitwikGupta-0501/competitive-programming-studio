// Lightweight floating Companion Bar for CodeChef (and optional mode on Codeforces / AtCoder).
// Provides timer, bookmark, mark-solved toggle, inline notes popover, dashboard & settings links.

(() => {
  const STORAGE_SETTINGS_KEY = 'cfStudioSettings';
  const prefsStorage = chrome.storage?.sync || chrome.storage.local;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  function makeEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function detectCodeChefProblem() {
    const plat = window.CFStudioPlatforms?.getPlatform('codechef');
    const badge = plat?.shortCode || 'CC';
    const path = window.location.pathname;
    let m = path.match(/^\/problems\/([A-Za-z0-9_]+)/);
    if (m) return { platform: 'codechef', problemId: m[1].toUpperCase(), badge };
    m = path.match(/^\/submit\/([A-Za-z0-9_]+)/);
    if (m) return { platform: 'codechef', problemId: m[1].toUpperCase(), badge };
    m = path.match(/^\/practice\/course\/[^/]+\/[^/]+\/problems\/([A-Za-z0-9_]+)/);
    if (m) return { platform: 'codechef', problemId: m[1].toUpperCase(), badge };
    return null;
  }

  async function readSiteSettings() {
    try {
      const res = await prefsStorage.get([STORAGE_SETTINGS_KEY]);
      if (res[STORAGE_SETTINGS_KEY]) return res[STORAGE_SETTINGS_KEY];
    } catch {
      // ignore
    }
    const localRes = await chrome.storage.local.get([STORAGE_SETTINGS_KEY]);
    return localRes[STORAGE_SETTINGS_KEY] || {};
  }

  function iconPlay() {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor' });
    s.appendChild(svgEl('polygon', { points: '6 4 20 12 6 20 6 4' }));
    return s;
  }
  function iconPause() {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor' });
    s.appendChild(svgEl('rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }));
    s.appendChild(svgEl('rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }));
    return s;
  }
  function iconReset() {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.appendChild(svgEl('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }));
    s.appendChild(svgEl('polyline', { points: '3 3 3 8 8 8' }));
    return s;
  }
  function iconCheck() {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.appendChild(svgEl('polyline', { points: '20 6 9 17 4 12' }));
    return s;
  }
  function iconBookmark(filled) {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '13', height: '13', fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.appendChild(svgEl('path', { d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }));
    return s;
  }
  function iconNote() {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.appendChild(svgEl('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }));
    s.appendChild(svgEl('polyline', { points: '14 2 14 8 20 8' }));
    return s;
  }
  function iconChart() {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.appendChild(svgEl('line', { x1: '18', y1: '20', x2: '18', y2: '10' }));
    s.appendChild(svgEl('line', { x1: '12', y1: '20', x2: '12', y2: '4' }));
    s.appendChild(svgEl('line', { x1: '6', y1: '20', x2: '6', y2: '14' }));
    return s;
  }
  function iconGear() {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '3' }));
    s.appendChild(svgEl('path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }));
    return s;
  }

  let mounted = false;

  async function mount({ platform, problemId, badge, theme = 'dark' }) {
    if (mounted || document.getElementById('cf-studio-companion')) return;
    mounted = true;

    let timer = { elapsedSec: 0, running: false, lastStartedAt: null };
    let tickId = null;
    let bookmarked = false;
    let status = 'unsolved';
    let noteText = '';
    let notesOpen = false;
    let minimized = false;

    const themesApi = window.CFStudioThemes;
    const applyCompanionTheme = async (themeId) => {
      if (!themesApi) {
        root.dataset.theme = themeId || 'dark';
        return;
      }
      let list = [];
      if (typeof themeId === 'string' && themeId.startsWith('custom:')) {
        try {
          const res = await chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_THEMES' });
          if (res?.ok && Array.isArray(res.themes)) list = res.themes;
        } catch {
          // ignore
        }
      }
      themesApi.applyThemeToElement(root, themesApi.resolveTheme(themeId, list), 'companion');
    };

    const root = makeEl('div', 'cfs-comp-root');
    root.id = 'cf-studio-companion';
    applyCompanionTheme(theme);

    // Notes popover
    const notePopover = makeEl('div', 'cfs-comp-popover');
    notePopover.hidden = true;
    const noteHead = makeEl('div', 'cfs-comp-pop-head');
    noteHead.appendChild(makeEl('span', '', `Notes · ${problemId}`));
    const noteStatus = makeEl('span', 'cfs-comp-note-status', 'Saved');
    noteHead.appendChild(noteStatus);
    const noteArea = makeEl('textarea', 'cfs-comp-note-area');
    noteArea.placeholder = 'Jot down approach, edge cases, complexity...';
    let noteSaveTimer = null;
    noteArea.addEventListener('input', () => {
      noteText = noteArea.value;
      noteStatus.textContent = 'Saving...';
      clearTimeout(noteSaveTimer);
      noteSaveTimer = setTimeout(async () => {
        try {
          await chrome.runtime.sendMessage({ type: 'DB_SAVE_NOTE', platform, problemId, text: noteText });
          noteStatus.textContent = 'Saved';
        } catch {
          noteStatus.textContent = 'Error';
        }
      }, 300);
    });
    notePopover.append(noteHead, noteArea);

    // Main floating bar
    const bar = makeEl('div', 'cfs-comp-bar');

    const pillBtn = makeEl('button', 'cfs-comp-badge', `${badge} · ${problemId}`);
    pillBtn.type = 'button';
    pillBtn.title = 'Minimize / expand Companion Bar';

    const controls = makeEl('div', 'cfs-comp-controls');

    const playBtn = makeEl('button', 'cfs-comp-btn');
    playBtn.type = 'button';
    const timeEl = makeEl('span', 'cfs-comp-time', '00:00');
    const resetBtn = makeEl('button', 'cfs-comp-btn');
    resetBtn.type = 'button';
    resetBtn.title = 'Reset timer';
    resetBtn.appendChild(iconReset());

    function renderTimer() {
      let total = timer.elapsedSec;
      if (timer.running && timer.lastStartedAt) {
        total += Math.floor((Date.now() - timer.lastStartedAt) / 1000);
      }
      timeEl.textContent = formatTime(total);
      playBtn.replaceChildren(timer.running ? iconPause() : iconPlay());
      playBtn.title = timer.running ? 'Pause timer' : 'Start timer';
      playBtn.classList.toggle('is-active', timer.running);
    }

    function startTick() {
      clearInterval(tickId);
      if (timer.running) tickId = setInterval(renderTimer, 1000);
    }

    playBtn.addEventListener('click', async () => {
      if (timer.running) {
        timer.elapsedSec += Math.floor((Date.now() - timer.lastStartedAt) / 1000);
        timer.running = false;
        timer.lastStartedAt = null;
      } else {
        timer.running = true;
        timer.lastStartedAt = Date.now();
      }
      startTick();
      renderTimer();
      chrome.runtime.sendMessage({ type: 'DB_SAVE_TIMER', platform, problemId, timer }).catch(() => {});
    });

    resetBtn.addEventListener('click', async () => {
      timer = { elapsedSec: 0, running: false, lastStartedAt: null };
      clearInterval(tickId);
      renderTimer();
      chrome.runtime.sendMessage({ type: 'DB_SAVE_TIMER', platform, problemId, timer }).catch(() => {});
    });

    const solvedBtn = makeEl('button', 'cfs-comp-btn');
    solvedBtn.type = 'button';
    solvedBtn.appendChild(iconCheck());

    function renderSolved() {
      const isSolved = status === 'solved';
      solvedBtn.classList.toggle('is-solved', isSolved);
      solvedBtn.title = isSolved ? 'Marked as Solved (click to clear)' : 'Mark as Solved';
    }

    solvedBtn.addEventListener('click', () => {
      status = status === 'solved' ? 'unsolved' : 'solved';
      renderSolved();
      chrome.runtime.sendMessage({
        type: 'DB_SET_BOOKMARK',
        platform,
        problemId,
        status,
        bookmarked
      }).catch(() => {});
    });

    const bmBtn = makeEl('button', 'cfs-comp-btn');
    bmBtn.type = 'button';
    function renderBm() {
      bmBtn.replaceChildren(iconBookmark(bookmarked));
      bmBtn.classList.toggle('is-bookmarked', bookmarked);
      bmBtn.title = bookmarked ? 'Remove bookmark' : 'Bookmark problem';
    }
    bmBtn.addEventListener('click', () => {
      bookmarked = !bookmarked;
      renderBm();
      chrome.runtime.sendMessage({
        type: 'DB_SET_BOOKMARK',
        platform,
        problemId,
        status,
        bookmarked
      }).catch(() => {});
    });

    const noteBtn = makeEl('button', 'cfs-comp-btn');
    noteBtn.type = 'button';
    noteBtn.title = 'Problem Notes';
    noteBtn.appendChild(iconNote());
    noteBtn.addEventListener('click', () => {
      notesOpen = !notesOpen;
      notePopover.hidden = !notesOpen;
      noteBtn.classList.toggle('is-active', notesOpen);
    });

    const dashBtn = makeEl('button', 'cfs-comp-btn');
    dashBtn.type = 'button';
    dashBtn.title = 'Open Analytics Dashboard';
    dashBtn.appendChild(iconChart());
    dashBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' }).catch(() => {});
    });

    const gearBtn = makeEl('button', 'cfs-comp-btn');
    gearBtn.type = 'button';
    gearBtn.title = 'Settings';
    gearBtn.appendChild(iconGear());
    gearBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }).catch(() => {});
    });

    pillBtn.addEventListener('click', () => {
      minimized = !minimized;
      controls.hidden = minimized;
      if (minimized) {
        notesOpen = false;
        notePopover.hidden = true;
        noteBtn.classList.remove('is-active');
      }
    });

    controls.append(
      playBtn, timeEl, resetBtn,
      makeEl('span', 'cfs-comp-sep'),
      solvedBtn, bmBtn, noteBtn,
      makeEl('span', 'cfs-comp-sep'),
      dashBtn, gearBtn
    );
    bar.append(pillBtn, controls);
    root.append(notePopover, bar);
    document.body.appendChild(root);

    renderTimer();
    renderSolved();
    renderBm();

    // Hydrate from IndexedDB
    try {
      const [tRes, bRes, nRes] = await Promise.all([
        chrome.runtime.sendMessage({ type: 'DB_GET_TIMER', platform, problemId }),
        chrome.runtime.sendMessage({ type: 'DB_GET_BOOKMARK', platform, problemId }),
        chrome.runtime.sendMessage({ type: 'DB_GET_NOTE', platform, problemId })
      ]);
      if (tRes?.ok && tRes.timer) {
        timer = { ...timer, ...tRes.timer };
        if (timer.running && timer.lastStartedAt) {
          timer.elapsedSec += Math.floor((Date.now() - timer.lastStartedAt) / 1000);
          timer.lastStartedAt = Date.now();
        }
        startTick();
        renderTimer();
      }
      if (bRes?.ok && bRes.bookmark) {
        bookmarked = Boolean(bRes.bookmark.bookmarked);
        status = bRes.bookmark.status || 'unsolved';
        renderBm();
        renderSolved();
      }
      if (nRes?.ok && nRes.note) {
        noteText = nRes.note.text || '';
        noteArea.value = noteText;
      }
    } catch {
      // ignore
    }

    chrome.storage.onChanged.addListener((changes, area) => {
      if ((area !== 'sync' && area !== 'local') || !changes[STORAGE_SETTINGS_KEY]) return;
      const next = changes[STORAGE_SETTINGS_KEY].newValue || {};
      applyCompanionTheme(next.theme);
      const nextMode = next.siteModes?.[platform];
      if (nextMode === 'off') {
        root.hidden = true;
      } else if (nextMode === 'companion') {
        root.hidden = false;
      }
    });
  }

  window.CFStudioCompanion = { mount };

  // Auto-mount on CodeChef problem pages
  if (window.location.hostname.endsWith('codechef.com')) {
    (async () => {
      const info = detectCodeChefProblem();
      if (!info) return;
      const prefs = await readSiteSettings();
      const mode = prefs.siteModes?.codechef || 'companion';
      if (mode === 'off') return;
      await mount({ ...info, theme: prefs.theme || 'dark' });
    })();
  }
})();
