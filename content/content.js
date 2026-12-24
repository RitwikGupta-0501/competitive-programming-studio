(() => {
  if (document.getElementById('cf-studio-root')) return;

  const runner = window.CFStudioRunner;
  const highlighter = window.CFStudioHighlighter;
  const templatesApi = window.CFStudioTemplates;
  const autocompleteApi = window.CFStudioAutocomplete;
  if (!runner) return;

  const problemInfo = runner.parseProblemInfoFromUrl();
  if (!problemInfo) return;

  const statementEl = document.querySelector('.problem-statement');
  if (!statementEl) return;

  const STORAGE_SETTINGS_KEY = 'cfStudioSettings';
  const draftKey = `cfStudioDraft:${problemInfo.problemKey}`;
  const timerKey = `cfStudioTimer:${problemInfo.problemKey}`;

  const DEFAULT_SETTINGS = {
    enabled: true,
    theme: 'dark',
    defaultLanguageId: '91',
    showTags: false,
    layout: 'problem-left',
    problemPaneWidth: 46,
    fontSize: 13.5,
    tabSize: 4,
    customTemplates: {}
  };

  let settings = { ...DEFAULT_SETTINGS };
  let samples = runner.parseSampleTests(statementEl);
  let testResults = {};
  let timerState = { elapsedSec: 0, running: false, lastStartedAt: null };
  let timerIntervalId = null;
  let draftByLang = {};
  let dirtyByLang = {};
  let currentLangKey = null;
  let autocomplete = null;
  let originalParent = statementEl.parentElement;
  let originalNextSibling = statementEl.nextSibling;
  const statementTitleEl = statementEl.querySelector('.header .title');
  const originalStatementTitle = statementTitleEl ? statementTitleEl.textContent : '';
  let isStudioActive = false;
  let activeBottomTab = 'tests';
  let selectedTestId = samples[0]?.id || null;
  let isRunningTests = false;
  let isSubmitting = false;
  let pollTimeoutId = null;

  // DOM references
  let root, topbar, timerWidget, timerClockBtn, timerControls, timerDisplay, timerToggleBtn;
  let tagsContainer, tagsToggleBtn;
  let ratingBadge, solvedBadge, editorTextarea, highlightCodeEl, highlightPreEl, gutterEl, langSelect;
  let runBtn, submitBtn, themeToggleBtn, bottomBody, statusBanner, splitLeft, splitRight, divider;
  let timerExpanded = false;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function createCodeforcesLogo() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '22',
      height: '22',
      'aria-hidden': 'true',
      class: 'cfs-cf-logo'
    });
    // Classic 3-bar Codeforces logo (yellow, blue, red)
    svg.appendChild(createSvgEl('rect', { x: '2', y: '8', width: '5', height: '14', rx: '1.4', fill: '#F4C10F' }));
    svg.appendChild(createSvgEl('rect', { x: '9.5', y: '2', width: '5', height: '20', rx: '1.4', fill: '#1F8ACB' }));
    svg.appendChild(createSvgEl('rect', { x: '17', y: '11', width: '5', height: '11', rx: '1.4', fill: '#D92B2B' }));
    return svg;
  }

  function createSunIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '13',
      height: '13',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'cfs-toggle-icon cfs-icon-sun'
    });
    svg.appendChild(createSvgEl('circle', { cx: '12', cy: '12', r: '4' }));
    const rays = [
      ['12', '2', '12', '4'], ['12', '20', '12', '22'],
      ['4.93', '4.93', '6.34', '6.34'], ['17.66', '17.66', '19.07', '19.07'],
      ['2', '12', '4', '12'], ['20', '12', '22', '12'],
      ['4.93', '19.07', '6.34', '17.66'], ['17.66', '6.34', '19.07', '4.93']
    ];
    for (const [x1, y1, x2, y2] of rays) {
      svg.appendChild(createSvgEl('line', { x1, y1, x2, y2 }));
    }
    return svg;
  }

  function createMoonIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '13',
      height: '13',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'cfs-toggle-icon cfs-icon-moon'
    });
    svg.appendChild(
      createSvgEl('path', { d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' })
    );
    return svg;
  }

  function createStarIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '12',
      height: '12',
      fill: '#f5c542',
      stroke: '#d4a017',
      'stroke-width': '1',
      'aria-hidden': 'true',
      class: 'cfs-gold-star'
    });
    svg.appendChild(
      createSvgEl('polygon', {
        points: '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2'
      })
    );
    return svg;
  }

  function createClockIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '14',
      height: '14',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('circle', { cx: '12', cy: '12', r: '9' }));
    svg.appendChild(createSvgEl('polyline', { points: '12 7 12 12 15 14' }));
    return svg;
  }

  function createPauseIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '12',
      height: '12',
      fill: 'currentColor',
      'aria-hidden': 'true',
      class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }));
    svg.appendChild(createSvgEl('rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }));
    return svg;
  }

  function createResetIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '12',
      height: '12',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2.2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }));
    svg.appendChild(createSvgEl('polyline', { points: '3 3 3 8 8 8' }));
    return svg;
  }

  function setRatingBadge(rating) {
    if (!ratingBadge) return;
    ratingBadge.replaceChildren(
      createStarIcon(),
      createEl('span', '', rating ? String(rating) : '—')
    );
    ratingBadge.className = `cfs-meta-pill cfs-rating-pill ${ratingClass(rating)}`;
  }

  function createGearIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '14',
      height: '14',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('circle', { cx: '12', cy: '12', r: '3' }));
    svg.appendChild(
      createSvgEl('path', {
        d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'
      })
    );
    return svg;
  }

  function createPlayIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '13',
      height: '13',
      fill: 'currentColor',
      'aria-hidden': 'true',
      class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('polygon', { points: '6 4 20 12 6 20 6 4' }));
    return svg;
  }

  function createSubmitIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '13',
      height: '13',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2.2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('path', { d: 'M12 16V4' }));
    svg.appendChild(createSvgEl('path', { d: 'm7 9 5-5 5 5' }));
    svg.appendChild(createSvgEl('path', { d: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2' }));
    return svg;
  }

  function setBtnLabel(btn, label, iconFactory) {
    btn.replaceChildren();
    if (iconFactory) btn.appendChild(iconFactory());
    btn.appendChild(createEl('span', '', label));
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function formatDuration(totalSec) {
    const sec = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function ratingClass(rating) {
    if (!rating) return 'cf-rate-unrated';
    if (rating < 1200) return 'cf-rate-newbie';
    if (rating < 1400) return 'cf-rate-pupil';
    if (rating < 1600) return 'cf-rate-specialist';
    if (rating < 1900) return 'cf-rate-expert';
    if (rating < 2100) return 'cf-rate-cm';
    if (rating < 2400) return 'cf-rate-master';
    return 'cf-rate-gm';
  }

  function resolveLangKey(langId, langLabel = '') {
    if (highlighter?.detectLanguage) {
      return highlighter.detectLanguage(langId, langLabel);
    }
    const id = String(langId);
    const l = String(langLabel).toLowerCase();
    if (l.includes('python') || l.includes('pypy') || ['70', '31', '41', '40'].includes(id)) return 'python';
    if ((l.includes('java') && !l.includes('javascript')) || ['87', '60', '36'].includes(id)) return 'java';
    if (l.includes('rust') || ['75', '49'].includes(id)) return 'rust';
    if (l.includes('node') || l.includes('javascript') || ['55', '34'].includes(id)) return 'js';
    return 'cpp';
  }

  function getStarterTemplate(langId, langLabel = '') {
    const key = resolveLangKey(langId, langLabel);
    const custom = settings.customTemplates?.[key];
    if (typeof custom === 'string' && custom.length > 0) {
      return custom;
    }
    if (templatesApi?.STANDARD_TEMPLATES?.[key]) {
      return templatesApi.STANDARD_TEMPLATES[key];
    }
    return '';
  }

  const LEGACY_TEMPLATES = [
    `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    \n    return 0;\n}`,
    `import sys\n\ndef solve():\n    data = sys.stdin.read().strip().split()\n    if not data:\n        return\n    \n\nif __name__ == "__main__":\n    solve()`,
    `import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n        \n    }\n}`,
    `use std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n    \n}`,
    `'use strict';\nconst fs = require('fs');\n\nfunction solve() {\n    const data = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\n    if (!data.length || data[0] === '') return;\n    \n}\n\nsolve();`
  ];

  function isStarterTemplate(code) {
    const trimmed = String(code || '').trim();
    if (!trimmed) return true;
    const langs = ['cpp', 'python', 'java', 'rust', 'js'];
    const matchesCurrent = langs.some((k) => {
      const std = templatesApi?.STANDARD_TEMPLATES?.[k] || '';
      const cust = settings.customTemplates?.[k] || '';
      return std.trim() === trimmed || (cust && cust.trim() === trimmed);
    });
    if (matchesCurrent) return true;
    return LEGACY_TEMPLATES.some((tpl) => tpl.trim() === trimmed);
  }

  async function loadInitialState() {
    const stored = await chrome.storage.local.get([STORAGE_SETTINGS_KEY, draftKey, timerKey]);
    settings = {
      ...DEFAULT_SETTINGS,
      ...(stored[STORAGE_SETTINGS_KEY] || {}),
      customTemplates: { ...(stored[STORAGE_SETTINGS_KEY]?.customTemplates || {}) }
    };
    if (stored[timerKey]) {
      timerState = { ...timerState, ...stored[timerKey] };
      if (timerState.running && timerState.lastStartedAt) {
        timerState.elapsedSec += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
        timerState.lastStartedAt = Date.now();
      }
    }
    const draft = stored[draftKey] || null;
    if (draft?.byLang && typeof draft.byLang === 'object') {
      const savedDirty = draft.dirtyByLang || {};
      for (const [k, code] of Object.entries(draft.byLang)) {
        // Ignore empty or untouched starter/legacy templates so language switching always uses current templates
        const hasEdits = savedDirty[k] === true || (code && !isStarterTemplate(code));
        if (hasEdits) {
          draftByLang[k] = code;
          dirtyByLang[k] = true;
        }
      }
    } else if (draft?.code !== undefined) {
      // Backwards compatibility with older single-draft format
      const legacyKey = resolveLangKey(draft.languageId || settings.defaultLanguageId);
      const looksLikeCpp = /#include\s*</.test(draft.code);
      if ((!looksLikeCpp || legacyKey === 'cpp') && !isStarterTemplate(draft.code)) {
        draftByLang[legacyKey] = draft.code;
        dirtyByLang[legacyKey] = true;
      }
    }
    return draft;
  }

  async function saveSettings(partial) {
    settings = { ...settings, ...partial };
    await chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: settings });
  }

  async function saveDraft(markDirty = false) {
    if (!editorTextarea || !langSelect) return;
    const selectedOpt = langSelect.options?.[langSelect.selectedIndex];
    const key = currentLangKey || resolveLangKey(langSelect.value, selectedOpt?.textContent || '');
    if (markDirty) {
      draftByLang[key] = editorTextarea.value;
      dirtyByLang[key] = true;
    }
    await chrome.storage.local.set({
      [draftKey]: {
        code: editorTextarea.value,
        languageId: langSelect.value,
        byLang: draftByLang,
        dirtyByLang,
        updatedAt: Date.now()
      }
    });
  }

  async function saveTimer() {
    await chrome.storage.local.set({ [timerKey]: timerState });
  }

  function updateEditorHighlight() {
    if (!editorTextarea || !highlightCodeEl) return;
    const code = editorTextarea.value;
    if (highlighter) {
      const selectedOpt = langSelect?.options?.[langSelect.selectedIndex];
      const frag = highlighter.highlight(code, langSelect?.value || '', selectedOpt?.textContent || '');
      highlightCodeEl.replaceChildren(frag);
    } else {
      highlightCodeEl.textContent = code.endsWith('\n') || code.length === 0 ? `${code} ` : code;
    }
    if (highlightPreEl) {
      highlightPreEl.scrollTop = editorTextarea.scrollTop;
      highlightPreEl.scrollLeft = editorTextarea.scrollLeft;
    }
  }

  function updateLineNumbers() {
    if (!editorTextarea || !gutterEl) return;
    const count = editorTextarea.value.split('\n').length;
    const lines = [];
    for (let i = 1; i <= count; i++) lines.push(i);
    gutterEl.textContent = lines.join('\n');
    gutterEl.scrollTop = editorTextarea.scrollTop;
  }

  function syncEditorViews() {
    updateLineNumbers();
    updateEditorHighlight();
  }

  function renderTimer() {
    if (!timerDisplay || !timerToggleBtn || !timerWidget) return;
    let total = timerState.elapsedSec;
    if (timerState.running && timerState.lastStartedAt) {
      total += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
    }
    timerDisplay.textContent = formatDuration(total);
    timerToggleBtn.replaceChildren(timerState.running ? createPauseIcon() : createPlayIcon());
    timerToggleBtn.title = timerState.running ? 'Pause timer' : 'Start timer';
    timerToggleBtn.setAttribute('aria-label', timerState.running ? 'Pause timer' : 'Start timer');
    timerToggleBtn.classList.toggle('is-running', timerState.running);
    timerWidget.classList.toggle('is-running', timerState.running);
    timerWidget.classList.toggle('is-expanded', timerExpanded);
    if (timerControls) timerControls.hidden = !timerExpanded;
    if (timerClockBtn) {
      timerClockBtn.setAttribute('aria-expanded', String(timerExpanded));
    }
  }

  function startTimerTicker() {
    stopTimerTicker();
    if (timerState.running) {
      timerIntervalId = setInterval(renderTimer, 1000);
    }
  }

  function stopTimerTicker() {
    if (timerIntervalId) {
      clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
  }

  function showBanner(text, variant = 'info', linkUrl = null, linkText = null) {
    if (!statusBanner) return;
    statusBanner.replaceChildren();
    statusBanner.className = `cfs-banner cfs-banner-${variant}`;
    statusBanner.hidden = false;

    statusBanner.appendChild(createEl('span', 'cfs-banner-text', text));
    if (linkUrl) {
      const a = createEl('a', 'cfs-banner-link', linkText || 'Open page');
      a.href = linkUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      statusBanner.appendChild(a);
    }
    const closeBtn = createEl('button', 'cfs-banner-close', '×');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => {
      statusBanner.hidden = true;
    });
    statusBanner.appendChild(closeBtn);
  }

  function applyPreferences() {
    if (!root) return;
    const fontSize = Math.min(22, Math.max(11, Number(settings.fontSize) || 13.5));
    const tabSize = Number(settings.tabSize) === 2 ? 2 : 4;
    root.style.setProperty('--editor-font-size', `${fontSize}px`);
    root.style.setProperty('--editor-tab-size', String(tabSize));

    const paneEl = root.querySelector('.cfs-split-pane');
    if (paneEl) {
      paneEl.classList.toggle('is-editor-left', settings.layout === 'editor-left');
    }
    if (splitLeft && splitRight) {
      const pct = Math.min(68, Math.max(32, Number(settings.problemPaneWidth) || 46));
      splitLeft.style.flexBasis = `${pct}%`;
      splitRight.style.flexBasis = `${100 - pct}%`;
    }
  }

  function applyTheme() {
    if (!root) return;
    const isLight = settings.theme === 'light';
    root.dataset.theme = isLight ? 'light' : 'dark';
    if (themeToggleBtn) {
      themeToggleBtn.setAttribute('aria-checked', String(isLight));
      themeToggleBtn.classList.toggle('is-light', isLight);
      themeToggleBtn.title = isLight ? 'Switch to One Dark theme' : 'Switch to One Light theme';
    }
    applyPreferences();
  }

  function buildUI(domDetails, draft) {
    root = createEl('div', 'cf-studio-root');
    root.id = 'cf-studio-root';
    root.dataset.theme = settings.theme;

    // --- Top bar ---
    topbar = createEl('header', 'cfs-topbar');

    const titleGroup = createEl('div', 'cfs-title-group');

    const logoLink = createEl('a', 'cfs-logo-link');
    logoLink.href = 'https://codeforces.com/';
    logoLink.title = 'Codeforces';
    logoLink.appendChild(createCodeforcesLogo());
    titleGroup.appendChild(logoLink);

    titleGroup.appendChild(createEl('span', 'cfs-topbar-sep'));

    const rawTitle = domDetails.title.replace(/^[A-Za-z0-9]+\.\s*/, '').trim() || `Problem ${problemInfo.index}`;
    const fullProblemTitle = `${problemInfo.problemKey}. ${rawTitle}`;
    titleGroup.appendChild(createEl('span', 'cfs-problem-title', fullProblemTitle));
    root.dataset.fullTitle = fullProblemTitle;

    ratingBadge = createEl('span', `cfs-meta-pill cfs-rating-pill ${ratingClass(domDetails.domRating)}`);
    setRatingBadge(domDetails.domRating);
    titleGroup.appendChild(ratingBadge);

    solvedBadge = createEl('span', 'cfs-meta-pill cfs-solved-pill', 'Solved By: —');
    titleGroup.appendChild(solvedBadge);

    if (domDetails.timeLimit) {
      titleGroup.appendChild(createEl('span', 'cfs-meta-pill', domDetails.timeLimit));
    }
    if (domDetails.memoryLimit) {
      titleGroup.appendChild(createEl('span', 'cfs-meta-pill', domDetails.memoryLimit));
    }

    tagsToggleBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn', settings.showTags ? 'Hide tags' : 'Tags');
    tagsToggleBtn.type = 'button';
    tagsToggleBtn.addEventListener('click', async () => {
      const next = !settings.showTags;
      await saveSettings({ showTags: next });
      tagsContainer.hidden = !next;
      tagsToggleBtn.textContent = next ? 'Hide tags' : 'Tags';
    });
    titleGroup.appendChild(tagsToggleBtn);

    tagsContainer = createEl('div', 'cfs-tags-row');
    tagsContainer.hidden = !settings.showTags;
    renderTags(domDetails.domTags);

    const actionsGroup = createEl('div', 'cfs-topbar-actions');

    // Expandable LeetCode-style clock timer widget
    timerWidget = createEl('div', 'cfs-timer-widget');
    timerClockBtn = createEl('button', 'cfs-timer-clock-btn');
    timerClockBtn.type = 'button';
    timerClockBtn.title = 'Timer';
    timerClockBtn.setAttribute('aria-label', 'Toggle timer controls');
    timerClockBtn.setAttribute('aria-expanded', 'false');
    timerClockBtn.appendChild(createClockIcon());
    timerClockBtn.appendChild(createEl('span', 'cfs-timer-dot'));
    timerClockBtn.addEventListener('click', () => {
      timerExpanded = !timerExpanded;
      renderTimer();
    });

    timerControls = createEl('div', 'cfs-timer-controls');
    timerControls.hidden = true;

    timerToggleBtn = createEl('button', 'cfs-timer-icon-btn');
    timerToggleBtn.type = 'button';
    timerToggleBtn.addEventListener('click', async () => {
      if (timerState.running) {
        timerState.elapsedSec += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
        timerState.running = false;
        timerState.lastStartedAt = null;
        stopTimerTicker();
      } else {
        timerState.running = true;
        timerState.lastStartedAt = Date.now();
        startTimerTicker();
      }
      renderTimer();
      await saveTimer();
    });

    timerDisplay = createEl('span', 'cfs-timer-display', '00:00');

    const timerResetBtn = createEl('button', 'cfs-timer-icon-btn');
    timerResetBtn.type = 'button';
    timerResetBtn.title = 'Reset timer';
    timerResetBtn.setAttribute('aria-label', 'Reset timer');
    timerResetBtn.appendChild(createResetIcon());
    timerResetBtn.addEventListener('click', async () => {
      timerState = { elapsedSec: 0, running: false, lastStartedAt: null };
      stopTimerTicker();
      renderTimer();
      await saveTimer();
    });

    timerControls.append(timerToggleBtn, timerDisplay, timerResetBtn);
    timerWidget.append(timerClockBtn, timerControls);
    actionsGroup.appendChild(timerWidget);

    themeToggleBtn = createEl('button', 'cfs-theme-toggle');
    themeToggleBtn.type = 'button';
    themeToggleBtn.setAttribute('role', 'switch');
    themeToggleBtn.setAttribute('aria-label', 'Toggle light and dark theme');
    themeToggleBtn.append(createSunIcon(), createMoonIcon(), createEl('span', 'cfs-toggle-thumb'));
    themeToggleBtn.addEventListener('click', async () => {
      const next = settings.theme === 'dark' ? 'light' : 'dark';
      await saveSettings({ theme: next });
      applyTheme();
    });
    actionsGroup.appendChild(themeToggleBtn);
    applyTheme();

    const settingsBtn = createEl('button', 'cfs-icon-btn');
    settingsBtn.type = 'button';
    settingsBtn.title = 'CF Studio Settings & Templates';
    settingsBtn.setAttribute('aria-label', 'Open CF Studio Settings');
    settingsBtn.appendChild(createGearIcon());
    settingsBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
    });
    actionsGroup.appendChild(settingsBtn);

    const restoreBtn = createEl('button', 'cfs-ghost-btn', 'Original UI');
    restoreBtn.type = 'button';
    restoreBtn.addEventListener('click', async () => {
      await saveSettings({ enabled: false });
      deactivateStudio();
    });
    actionsGroup.appendChild(restoreBtn);

    topbar.append(titleGroup, actionsGroup);

    // Optional banner for errors / fallbacks
    statusBanner = createEl('div', 'cfs-banner');
    statusBanner.hidden = true;

    // --- Split pane ---
    const splitPane = createEl('div', 'cfs-split-pane');

    splitLeft = createEl('section', 'cfs-pane-left');
    splitLeft.appendChild(tagsContainer);

    divider = createEl('div', 'cfs-divider');
    divider.title = 'Drag to resize panes';

    splitRight = createEl('section', 'cfs-pane-right');

    // Editor toolbar
    const editorToolbar = createEl('div', 'cfs-editor-toolbar');
    const languages = runner.getLanguagesFromPage(document);
    langSelect = createEl('select', 'cfs-lang-select');
    for (const lang of languages) {
      const opt = createEl('option', '', lang.label);
      opt.value = lang.id;
      langSelect.appendChild(opt);
    }

    const desiredLang = draft?.languageId || settings.defaultLanguageId;
    if (Array.from(langSelect.options).some((o) => o.value === String(desiredLang))) {
      langSelect.value = String(desiredLang);
    }

    const getSelectedLangLabel = () => langSelect.options?.[langSelect.selectedIndex]?.textContent || '';
    currentLangKey = resolveLangKey(langSelect.value, getSelectedLangLabel());

    langSelect.addEventListener('change', async () => {
      // Only persist the previous buffer if the user actually modified it
      if (currentLangKey && editorTextarea && dirtyByLang[currentLangKey]) {
        draftByLang[currentLangKey] = editorTextarea.value;
      }

      const nextLabel = getSelectedLangLabel();
      const nextKey = resolveLangKey(langSelect.value, nextLabel);
      currentLangKey = nextKey;

      if (editorTextarea) {
        if (dirtyByLang[nextKey] && draftByLang[nextKey] !== undefined) {
          editorTextarea.value = draftByLang[nextKey];
        } else {
          editorTextarea.value = getStarterTemplate(langSelect.value, nextLabel);
        }
        editorTextarea.scrollTop = 0;
        editorTextarea.scrollLeft = 0;
        autocomplete?.hide();
        syncEditorViews();
      }

      await saveSettings({ defaultLanguageId: langSelect.value });
      await saveDraft(false);
    });

    const btnGroup = createEl('div', 'cfs-btn-group');
    runBtn = createEl('button', 'cfs-btn cfs-btn-run');
    runBtn.type = 'button';
    setBtnLabel(runBtn, 'Run Tests', createPlayIcon);
    runBtn.addEventListener('click', handleRunTests);

    submitBtn = createEl('button', 'cfs-btn cfs-btn-submit');
    submitBtn.type = 'button';
    setBtnLabel(submitBtn, 'Submit', createSubmitIcon);
    submitBtn.addEventListener('click', handleSubmit);

    const toolbarLeft = createEl('div', 'cfs-toolbar-left');
    toolbarLeft.appendChild(langSelect);

    const resetTemplateBtn = createEl('button', 'cfs-icon-btn');
    resetTemplateBtn.type = 'button';
    resetTemplateBtn.title = 'Reset editor to language template';
    resetTemplateBtn.setAttribute('aria-label', 'Reset editor to language template');
    resetTemplateBtn.appendChild(createResetIcon());
    resetTemplateBtn.addEventListener('click', async () => {
      if (!editorTextarea) return;
      const label = getSelectedLangLabel();
      delete draftByLang[currentLangKey];
      delete dirtyByLang[currentLangKey];
      editorTextarea.value = getStarterTemplate(langSelect.value, label);
      editorTextarea.scrollTop = 0;
      editorTextarea.scrollLeft = 0;
      autocomplete?.hide();
      syncEditorViews();
      await saveDraft(false);
    });
    toolbarLeft.appendChild(resetTemplateBtn);

    btnGroup.append(runBtn, submitBtn);
    editorToolbar.append(toolbarLeft, btnGroup);

    // Code editor (syntax-highlighted backdrop + transparent textarea)
    const editorWrap = createEl('div', 'cfs-editor-wrap');
    gutterEl = createEl('pre', 'cfs-editor-gutter', '1');

    const editorStack = createEl('div', 'cfs-editor-stack');
    highlightPreEl = createEl('pre', 'cfs-editor-highlight');
    highlightPreEl.setAttribute('aria-hidden', 'true');
    highlightCodeEl = createEl('code', 'cfs-editor-code');
    highlightPreEl.appendChild(highlightCodeEl);

    editorTextarea = createEl('textarea', 'cfs-editor-textarea');
    editorTextarea.spellcheck = false;
    editorTextarea.autocapitalize = 'off';
    editorTextarea.autocomplete = 'off';
    editorTextarea.setAttribute('wrap', 'off');
    editorTextarea.placeholder = 'Write your solution here...';
    const initialSaved = draftByLang[currentLangKey];
    editorTextarea.value =
      initialSaved !== undefined
        ? initialSaved
        : getStarterTemplate(langSelect.value, getSelectedLangLabel());

    let draftSaveTimeout = null;
    editorTextarea.addEventListener('input', () => {
      syncEditorViews();
      clearTimeout(draftSaveTimeout);
      draftSaveTimeout = setTimeout(() => saveDraft(true), 250);
    });

    editorTextarea.addEventListener('scroll', () => {
      gutterEl.scrollTop = editorTextarea.scrollTop;
      highlightPreEl.scrollTop = editorTextarea.scrollTop;
      highlightPreEl.scrollLeft = editorTextarea.scrollLeft;
    });

    editorTextarea.addEventListener('keydown', (e) => {
      if (autocomplete?.handleKeyDown(e)) {
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const spaces = ' '.repeat(Number(settings.tabSize) === 2 ? 2 : 4);
        const start = editorTextarea.selectionStart;
        const end = editorTextarea.selectionEnd;
        const val = editorTextarea.value;
        editorTextarea.value = `${val.slice(0, start)}${spaces}${val.slice(end)}`;
        editorTextarea.selectionStart = editorTextarea.selectionEnd = start + spaces.length;
        syncEditorViews();
        saveDraft(true);
      } else if (e.key === 'Enter') {
        const spaces = ' '.repeat(Number(settings.tabSize) === 2 ? 2 : 4);
        const start = editorTextarea.selectionStart;
        const val = editorTextarea.value;
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const line = val.slice(lineStart, start);
        const indent = (line.match(/^\s*/) || [''])[0];
        const extra = /[\{\:\(]\s*$/.test(line) ? spaces : '';
        if (indent || extra) {
          e.preventDefault();
          const end = editorTextarea.selectionEnd;
          const insertion = `\n${indent}${extra}`;
          editorTextarea.value = `${val.slice(0, start)}${insertion}${val.slice(end)}`;
          editorTextarea.selectionStart = editorTextarea.selectionEnd = start + insertion.length;
          syncEditorViews();
          saveDraft(true);
        }
      }
    });

    editorStack.append(highlightPreEl, editorTextarea);
    if (autocompleteApi?.attach) {
      autocomplete = autocompleteApi.attach({
        textarea: editorTextarea,
        container: editorStack,
        getLangKey: () => currentLangKey || resolveLangKey(langSelect.value, getSelectedLangLabel()),
        onApply: () => {
          syncEditorViews();
          saveDraft(true);
        }
      });
    }
    editorWrap.append(gutterEl, editorStack);

    // Bottom panel (Test cases / Submission)
    const bottomPanel = createEl('div', 'cfs-bottom-panel');
    const tabBar = createEl('div', 'cfs-tab-bar');

    const testsTabBtn = createEl('button', 'cfs-tab-btn is-active', `Test Cases (${samples.length})`);
    testsTabBtn.type = 'button';
    const subTabBtn = createEl('button', 'cfs-tab-btn', 'Submission');
    subTabBtn.type = 'button';

    const addCaseBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn cfs-add-case-btn', '+ Custom Test');
    addCaseBtn.type = 'button';
    addCaseBtn.addEventListener('click', () => {
      const idx = samples.length + 1;
      const newCase = {
        id: `custom-${Date.now()}`,
        label: `Custom ${idx}`,
        input: '',
        expected: '',
        isCustom: true
      };
      samples.push(newCase);
      selectedTestId = newCase.id;
      testsTabBtn.textContent = `Test Cases (${samples.length})`;
      activeBottomTab = 'tests';
      testsTabBtn.classList.add('is-active');
      subTabBtn.classList.remove('is-active');
      renderBottomPanel();
    });

    testsTabBtn.addEventListener('click', () => {
      activeBottomTab = 'tests';
      testsTabBtn.classList.add('is-active');
      subTabBtn.classList.remove('is-active');
      renderBottomPanel();
    });

    subTabBtn.addEventListener('click', () => {
      activeBottomTab = 'submission';
      subTabBtn.classList.add('is-active');
      testsTabBtn.classList.remove('is-active');
      renderBottomPanel();
    });

    tabBar.append(testsTabBtn, subTabBtn, addCaseBtn);
    bottomBody = createEl('div', 'cfs-bottom-body');
    bottomPanel.append(tabBar, bottomBody);

    splitRight.append(editorToolbar, editorWrap, bottomPanel);
    splitPane.append(splitLeft, divider, splitRight);
    root.append(topbar, statusBanner, splitPane);

    setupDividerDrag(splitPane);
    applyPreferences();
    syncEditorViews();
    renderTimer();
    startTimerTicker();
    renderBottomPanel();
  }

  function renderTags(tags) {
    if (!tagsContainer) return;
    tagsContainer.replaceChildren();
    if (!tags || tags.length === 0) {
      tagsContainer.appendChild(createEl('span', 'cfs-tag-empty', 'No public tags available'));
      return;
    }
    for (const tag of tags) {
      tagsContainer.appendChild(createEl('span', 'cfs-tag-chip', tag));
    }
  }

  function setupDividerDrag(splitPane) {
    let dragging = false;
    divider.addEventListener('mousedown', (e) => {
      dragging = true;
      e.preventDefault();
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const rect = splitPane.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(72, Math.max(28, pct));
      splitLeft.style.flexBasis = `${clamped}%`;
      splitRight.style.flexBasis = `${100 - clamped}%`;
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    });
  }

  let lastSubmissionState = null;

  function renderBottomPanel() {
    if (!bottomBody) return;
    bottomBody.replaceChildren();

    if (activeBottomTab === 'submission') {
      renderSubmissionTab();
      return;
    }

    if (samples.length === 0) {
      bottomBody.appendChild(
        createEl('p', 'cfs-muted', 'No sample tests detected. Click "+ Custom Test" to add one.')
      );
      return;
    }

    const pills = createEl('div', 'cfs-case-pills');
    for (const tc of samples) {
      const result = testResults[tc.id];
      const pill = createEl('button', 'cfs-case-pill', tc.label);
      pill.type = 'button';
      if (tc.id === selectedTestId) pill.classList.add('is-selected');
      if (result?.status === 'pass') pill.classList.add('is-pass');
      if (result?.status === 'fail' || result?.status === 'error') pill.classList.add('is-fail');
      if (result?.status === 'running') pill.classList.add('is-running');
      pill.addEventListener('click', () => {
        selectedTestId = tc.id;
        renderBottomPanel();
      });
      pills.appendChild(pill);
    }
    bottomBody.appendChild(pills);

    const active = samples.find((s) => s.id === selectedTestId) || samples[0];
    if (!active) return;

    const result = testResults[active.id];
    const grid = createEl('div', 'cfs-case-grid');

    const inputCol = createEl('div', 'cfs-io-col');
    inputCol.appendChild(createEl('label', 'cfs-io-label', 'Input'));
    const inputArea = createEl('textarea', 'cfs-io-box');
    inputArea.value = active.input;
    inputArea.addEventListener('input', () => {
      active.input = inputArea.value;
    });
    inputCol.appendChild(inputArea);

    const expectedCol = createEl('div', 'cfs-io-col');
    expectedCol.appendChild(createEl('label', 'cfs-io-label', 'Expected Output'));
    const expectedArea = createEl('textarea', 'cfs-io-box');
    expectedArea.value = active.expected;
    expectedArea.placeholder = '(optional for custom tests)';
    expectedArea.addEventListener('input', () => {
      active.expected = expectedArea.value;
    });
    expectedCol.appendChild(expectedArea);

    grid.append(inputCol, expectedCol);
    bottomBody.appendChild(grid);

    if (result) {
      const outWrap = createEl('div', 'cfs-result-wrap');
      const header = createEl('div', 'cfs-result-header');
      const statusText =
        result.status === 'running'
          ? 'Running on Codeforces Custom Invocation...'
          : result.status === 'pass'
            ? 'PASSED'
            : result.status === 'fail'
              ? 'WRONG OUTPUT'
              : result.status === 'done'
                ? 'EXECUTED'
                : 'ERROR';
      header.appendChild(createEl('span', `cfs-status-badge cfs-status-${result.status}`, statusText));
      if (result.verdict) {
        header.appendChild(createEl('span', 'cfs-muted', result.verdict));
      }
      outWrap.appendChild(header);

      const outPre = createEl('pre', 'cfs-io-output', result.output || result.error || '');
      outWrap.appendChild(outPre);

      if (result.fallbackUrl) {
        const a = createEl('a', 'cfs-inline-link', 'Open Codeforces Custom Test ↗');
        a.href = result.fallbackUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        outWrap.appendChild(a);
      }

      bottomBody.appendChild(outWrap);
    }
  }

  function renderSubmissionTab() {
    if (!lastSubmissionState) {
      bottomBody.appendChild(
        createEl(
          'p',
          'cfs-muted',
          'Click "Submit" to send your solution directly using your logged-in Codeforces session.'
        )
      );
      return;
    }

    const card = createEl('div', 'cfs-sub-card');
    card.appendChild(
      createEl(
        'span',
        `cfs-status-badge cfs-status-${lastSubmissionState.kind}`,
        lastSubmissionState.title
      )
    );
    if (lastSubmissionState.detail) {
      card.appendChild(createEl('p', 'cfs-sub-detail', lastSubmissionState.detail));
    }
    if (lastSubmissionState.meta) {
      card.appendChild(createEl('p', 'cfs-muted', lastSubmissionState.meta));
    }
    if (lastSubmissionState.url) {
      const a = createEl('a', 'cfs-inline-link', lastSubmissionState.linkLabel || 'View on Codeforces ↗');
      a.href = lastSubmissionState.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      card.appendChild(a);
    }
    bottomBody.appendChild(card);
  }

  async function handleRunTests() {
    if (isRunningTests) return;
    const code = editorTextarea.value.trim();
    if (!code) {
      showBanner('Write some code before running tests.', 'warn');
      return;
    }
    if (samples.length === 0) {
      showBanner('Add at least one test case first.', 'warn');
      return;
    }

    isRunningTests = true;
    runBtn.disabled = true;
    setBtnLabel(runBtn, 'Running...', createPlayIcon);
    activeBottomTab = 'tests';
    statusBanner.hidden = true;

    const programTypeId = langSelect.value;

    for (const tc of samples) {
      testResults[tc.id] = { status: 'running', output: '' };
      selectedTestId = tc.id;
      renderBottomPanel();

      const res = await runner.runCustomTest({
        sourceCode: editorTextarea.value,
        input: tc.input,
        programTypeId
      });

      if (!res.ok) {
        testResults[tc.id] = {
          status: 'error',
          error: res.error,
          verdict: res.verdict,
          fallbackUrl: res.fallbackUrl
        };
        showBanner(res.error, 'error', res.fallbackUrl, 'Open Custom Test');
        renderBottomPanel();
        break;
      }

      const expectedNorm = runner.normalizeOutput(tc.expected);
      if (tc.expected.trim() === '') {
        testResults[tc.id] = { status: 'done', output: res.output, verdict: res.verdict };
      } else if (res.output === expectedNorm) {
        testResults[tc.id] = { status: 'pass', output: res.output, verdict: res.verdict };
      } else {
        testResults[tc.id] = { status: 'fail', output: res.output, verdict: res.verdict };
      }
      renderBottomPanel();
    }

    isRunningTests = false;
    runBtn.disabled = false;
    setBtnLabel(runBtn, 'Run Tests', createPlayIcon);
  }

  async function handleSubmit() {
    if (isSubmitting) return;
    const code = editorTextarea.value.trim();
    if (!code) {
      showBanner('Write some code before submitting.', 'warn');
      return;
    }

    isSubmitting = true;
    submitBtn.disabled = true;
    setBtnLabel(submitBtn, 'Submitting...', createSubmitIcon);
    activeBottomTab = 'submission';
    lastSubmissionState = {
      kind: 'running',
      title: 'SUBMITTING',
      detail: 'Sending solution to Codeforces...'
    };
    renderBottomPanel();

    const res = await runner.submitSolution({
      problemInfo,
      sourceCode: editorTextarea.value,
      programTypeId: langSelect.value
    });

    isSubmitting = false;
    submitBtn.disabled = false;
    setBtnLabel(submitBtn, 'Submit', createSubmitIcon);

    if (!res.ok) {
      lastSubmissionState = {
        kind: 'error',
        title: 'SUBMIT FAILED',
        detail: res.error,
        url: res.fallbackUrl,
        linkLabel: 'Open native Submit page ↗'
      };
      showBanner(res.error, 'error', res.fallbackUrl, 'Open Submit page');
      renderBottomPanel();
      return;
    }

    const handle = runner.getUserHandle();
    lastSubmissionState = {
      kind: 'running',
      title: 'IN QUEUE',
      detail: handle
        ? 'Submitted! Polling Codeforces API for verdict...'
        : 'Submitted! Open your submissions page to view the verdict.',
      url: res.redirectUrl || `https://codeforces.com/${problemInfo.section}/${problemInfo.contestId}/my`,
      linkLabel: 'View submissions ↗'
    };
    renderBottomPanel();

    if (handle) {
      pollVerdict(handle, 0);
    }
  }

  async function pollVerdict(handle, attempt) {
    clearTimeout(pollTimeoutId);
    if (attempt > 25) return;

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_LATEST_SUBMISSION',
        handle,
        contestId: problemInfo.contestId,
        index: problemInfo.index
      });

      const sub = response?.submission;
      if (sub) {
        const verdict = sub.verdict || 'TESTING';
        const passed = sub.passedTestCount ?? 0;
        const timeMs = sub.timeConsumedMillis ?? 0;
        const memKb = Math.round((sub.memoryConsumedBytes ?? 0) / 1024);

        const isDone = verdict !== 'TESTING';
        const kind =
          verdict === 'OK'
            ? 'pass'
            : verdict === 'TESTING'
              ? 'running'
              : 'fail';

        lastSubmissionState = {
          kind,
          title: verdict === 'OK' ? 'ACCEPTED' : verdict.replace(/_/g, ' '),
          detail:
            verdict === 'TESTING'
              ? `Running... (passed ${passed} tests)`
              : `Passed tests: ${passed}`,
          meta: `${timeMs} ms · ${memKb} KB`,
          url: `https://codeforces.com/contest/${sub.contestId}/submission/${sub.id}`,
          linkLabel: `Submission #${sub.id} ↗`
        };

        if (activeBottomTab === 'submission') {
          renderBottomPanel();
        }
        if (isDone) return;
      }
    } catch {
      // Keep polling briefly on transient network errors
    }

    pollTimeoutId = setTimeout(() => pollVerdict(handle, attempt + 1), 2000);
  }

  async function fetchAndRenderProblemStats() {
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'GET_PROBLEM_STATS',
        contestId: problemInfo.contestId,
        index: problemInfo.index
      });
      const stats = res?.stats;
      if (!stats) return;

      if (stats.rating && ratingBadge) {
        setRatingBadge(stats.rating);
      }
      if (typeof stats.solvedCount === 'number' && solvedBadge) {
        solvedBadge.textContent = `Solved By: ${stats.solvedCount.toLocaleString()}`;
      }
      if (Array.isArray(stats.tags) && stats.tags.length > 0) {
        renderTags(stats.tags);
      }
    } catch {
      // Keep DOM fallback values silently
    }
  }

  function activateStudio() {
    if (isStudioActive) return;
    isStudioActive = true;
    document.body.classList.add('cf-studio-active');
    if (statementTitleEl && root.dataset.fullTitle) {
      statementTitleEl.textContent = root.dataset.fullTitle;
    }
    splitLeft.appendChild(statementEl);
    document.body.appendChild(root);
    // Remove floating restore pill if present
    document.getElementById('cf-studio-restore-pill')?.remove();
    // Request MathJax re-typeset if needed (already rendered inline so usually intact)
  }

  function deactivateStudio() {
    if (!isStudioActive) return;
    isStudioActive = false;
    stopTimerTicker();
    clearTimeout(pollTimeoutId);
    document.body.classList.remove('cf-studio-active');
    if (statementTitleEl && originalStatementTitle) {
      statementTitleEl.textContent = originalStatementTitle;
    }
    if (originalParent) {
      if (originalNextSibling) {
        originalParent.insertBefore(statementEl, originalNextSibling);
      } else {
        originalParent.appendChild(statementEl);
      }
    }
    root.remove();
    injectFloatingOpenPill();
  }

  function injectFloatingOpenPill() {
    if (document.getElementById('cf-studio-restore-pill')) return;
    const pill = createEl('button', 'cfs-floating-pill', 'Open CF Studio');
    pill.id = 'cf-studio-restore-pill';
    pill.type = 'button';
    pill.addEventListener('click', async () => {
      await saveSettings({ enabled: true });
      activateStudio();
      startTimerTicker();
    });
    document.body.appendChild(pill);
  }

  // React to popup & settings page changes live
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STORAGE_SETTINGS_KEY]) return;
    const next = changes[STORAGE_SETTINGS_KEY].newValue || {};
    settings = {
      ...DEFAULT_SETTINGS,
      ...next,
      customTemplates: { ...(next.customTemplates || {}) }
    };
    applyTheme();
    if (settings.enabled && !isStudioActive) {
      activateStudio();
    } else if (!settings.enabled && isStudioActive) {
      deactivateStudio();
    }
  });

  (async () => {
    const draft = await loadInitialState();
    const domDetails = runner.parseDomDetails(statementEl);
    buildUI(domDetails, draft);

    if (settings.enabled) {
      activateStudio();
    } else {
      injectFloatingOpenPill();
    }

    fetchAndRenderProblemStats();
  })();
})();
