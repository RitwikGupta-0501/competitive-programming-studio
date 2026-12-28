(() => {
  if (document.getElementById('cf-studio-root')) return;

  const platformsApi = window.CFStudioPlatforms;
  const detectedPlatform = platformsApi?.detectPlatformFromHostname(window.location.hostname);
  const PLATFORM = detectedPlatform?.id || (window.location.hostname.endsWith('atcoder.jp') ? 'atcoder' : 'codeforces');
  const platformMeta = platformsApi?.getPlatform(PLATFORM) || null;
  const isAtCoder = PLATFORM === 'atcoder';
  const PLATFORM_NAME = platformMeta?.name || (isAtCoder ? 'AtCoder' : 'Codeforces');
  const PLATFORM_SHORT = platformMeta?.shortCode || (isAtCoder ? 'AC' : 'CF');
  const CUSTOM_TEST_LABEL = platformMeta?.customTestLabel || `${PLATFORM_NAME} Custom Test`;
  const runner = isAtCoder ? window.CFStudioAtCoderRunner : window.CFStudioRunner;
  const templatesApi = window.CFStudioTemplates;
  const codeMirrorApi = window.CFStudioCodeMirror;
  if (!runner) return;

  const problemInfo = runner.parseProblemInfoFromUrl();
  if (!problemInfo) return;

  const statementEl = isAtCoder
    ? document.querySelector('#task-statement')
    : document.querySelector('.problem-statement');
  if (!statementEl) return;

  const STORAGE_SETTINGS_KEY = 'cfStudioSettings';
  const namespacedKey = `${PLATFORM}:${problemInfo.problemKey}`;
  const draftKey = `cfStudioDraft:${namespacedKey}`;
  const timerKey = `cfStudioTimer:${namespacedKey}`;
  const prefsStorage = chrome.storage?.sync || chrome.storage.local;

  async function readPrefs() {
    try {
      const res = await prefsStorage.get([STORAGE_SETTINGS_KEY]);
      if (res[STORAGE_SETTINGS_KEY]) return res[STORAGE_SETTINGS_KEY];
    } catch {
      // Fallback to local
    }
    const localRes = await chrome.storage.local.get([STORAGE_SETTINGS_KEY]);
    return localRes[STORAGE_SETTINGS_KEY] || {};
  }

  async function writePrefs(nextPrefs) {
    // Strip customTemplates before writing to chrome.storage.sync (8KB/item limit)
    const { customTemplates: _ignored, ...smallPrefs } = nextPrefs;
    try {
      await prefsStorage.set({ [STORAGE_SETTINGS_KEY]: smallPrefs });
    } catch {
      await chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: smallPrefs });
    }
  }

  const DEFAULT_SETTINGS = {
    enabled: true,
    theme: 'dark',
    defaultLanguageId: '91',
    defaultLanguageByPlatform: {},
    showTags: false,
    layout: 'problem-left',
    problemPaneWidth: 46,
    fontSize: 13.5,
    tabSize: 4,
    statementFont: 'sans',
    editorAutocomplete: true,
    editorCloseBrackets: true,
    editorBracketMatching: true,
    editorLineNumbers: true,
    editorActiveLine: true,
    editorCodeFolding: true,
    editorLineWrap: false,
    keybindRun: 'Ctrl+Enter',
    keybindSubmit: 'Ctrl+Shift+Enter',
    customTemplates: {}
  };

  let settings = { ...DEFAULT_SETTINGS };
  let customThemes = [];
  const themesApi = window.CFStudioThemes;
  let samples = runner.parseSampleTests(statementEl);
  let testResults = {};
  let timerState = { elapsedSec: 0, running: false, lastStartedAt: null, pausedForSubmit: false };
  let timerIntervalId = null;

  function pauseTimerForSubmit() {
    if (!timerState.running) return;
    if (timerState.lastStartedAt) {
      timerState.elapsedSec += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
    }
    timerState.running = false;
    timerState.lastStartedAt = null;
    timerState.pausedForSubmit = true;
    stopTimerTicker();
    renderTimer();
    saveTimer().catch(() => {});
  }

  function resumeTimerIfPausedForSubmit() {
    if (!timerState.pausedForSubmit || userProblemStatus === 'solved') return;
    timerState.pausedForSubmit = false;
    timerState.running = true;
    timerState.lastStartedAt = Date.now();
    startTimerTicker();
    renderTimer();
    saveTimer().catch(() => {});
  }

  function commitTimerOnAccepted() {
    if (timerState.running && timerState.lastStartedAt) {
      timerState.elapsedSec += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
    }
    timerState.running = false;
    timerState.lastStartedAt = null;
    timerState.pausedForSubmit = false;
    stopTimerTicker();
    renderTimer();
    saveTimer().catch(() => {});
  }
  let draftByLang = {};
  let dirtyByLang = {};
  let currentLangKey = null;
  let codeEditor = null;
  let problemNoteText = '';
  let isBookmarked = false;
  let userProblemStatus = 'unknown';
  let cachedDraft = null;
  let isStudioBuilt = false;
  let hasFetchedData = false;
  let originalParent = statementEl.parentElement;
  let originalNextSibling = statementEl.nextSibling;
  const statementTitleEl = statementEl.querySelector('.header .title');
  const originalStatementTitle = statementTitleEl ? statementTitleEl.textContent : '';
  const quickSubmitForm = !isAtCoder
    ? document.querySelector('form.submit-form, form.submitForm') ||
      Array.from(document.querySelectorAll('form')).find(
        (f) => f.querySelector('input[type="file"][name="sourceFile"]') && f.querySelector('select[name="programTypeId"]')
      ) ||
      null
    : Array.from(document.querySelectorAll('form')).find(
        (f) =>
          f.querySelector('select[name="data.LanguageId"]') &&
          (f.querySelector('textarea[name="sourceCode"]') || f.querySelector('#plain-textarea') || f.querySelector('#editor'))
      ) ||
      document.querySelector('form.form-horizontal[action*="/submit"]') ||
      null;
  const quickSubmitParent = quickSubmitForm ? quickSubmitForm.parentElement : null;
  const quickSubmitNextSibling = quickSubmitForm ? quickSubmitForm.nextSibling : null;
  let isQuickSubmitMounted = false;
  let problemSubmissions = [];
  let hiddenCfRows = [];
  let submitOverlayBar = null;
  let submitBackdrop = null;
  let isDockingSubmit = false;
  let dockedSlotEl = null;
  let turnstileWatchInterval = null;

  function hasTurnstileToken(form) {
    if (!form) return false;
    const tokenInputs = form.querySelectorAll(
      'input[name="cf-turnstile-response"], input[name="turnstileToken"]'
    );
    for (const inp of tokenInputs) {
      if (typeof inp.value === 'string' && inp.value.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function triggerNativeSubmit(form) {
    if (!form) return false;
    const btn = form.querySelector('input[type="submit"], button[type="submit"], #submit, .submit');
    if (btn) {
      btn.click();
      return true;
    }
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit();
      return true;
    }
    return false;
  }

  function ensurePopoverBackdrop() {
    if (!submitBackdrop) {
      submitBackdrop = createEl('div', 'cfs-submit-popover-backdrop');
      submitBackdrop.hidden = true;
      submitBackdrop.addEventListener('click', () => {
        closeInPlaceQuickSubmit();
      });
      document.body.appendChild(submitBackdrop);
    }
    return submitBackdrop;
  }

  function positionDockedQuickSubmit() {
    if (!isDockingSubmit || !quickSubmitForm || !submitBtn) {
      document.body.classList.remove('cf-studio-submit-docked', 'cf-studio-submit-popover');
      document.querySelectorAll('.cfs-spotlight-submit').forEach((el) => {
        el.classList.remove('cfs-spotlight-submit');
        el.style.top = '';
        el.style.left = '';
        el.style.width = '';
        el.style.height = '';
        el.style.maxHeight = '';
        el.style.transform = '';
      });
      if (submitBackdrop) submitBackdrop.hidden = true;
      return;
    }

    const box = (isAtCoder ? quickSubmitForm : quickSubmitForm.closest('.sidebox')) || quickSubmitForm;
    box.classList.add('cfs-spotlight-submit');
    document.body.dataset.cfsSubmitTheme = isLightTheme(settings.theme) ? 'light' : 'dark';
    document.body.classList.remove('cf-studio-submit-docked');
    document.body.classList.add('cf-studio-submit-popover');

    const btnRect = submitBtn.getBoundingClientRect();
    const popWidth = 340;
    const rawLeft = btnRect.left + btnRect.width / 2 - popWidth / 2;
    const left = Math.max(12, Math.min(window.innerWidth - popWidth - 12, Math.round(rawLeft)));
    const top = Math.round(btnRect.bottom + 8);

    box.style.setProperty('top', `${top}px`, 'important');
    box.style.setProperty('left', `${left}px`, 'important');
    box.style.setProperty('width', `${popWidth}px`, 'important');
    box.style.setProperty('height', 'auto', 'important');
    box.style.setProperty('max-height', `${Math.max(220, window.innerHeight - top - 16)}px`, 'important');
    box.style.setProperty('transform', 'none', 'important');
    markQuickSubmitActionRow();
  }

  function markQuickSubmitActionRow() {
    if (!quickSubmitForm) return;
    quickSubmitForm
      .querySelectorAll('.cfs-submit-action-row, .cfs-submit-btn-cell, .cfs-turnstile-cell')
      .forEach((el) => {
        el.classList.remove('cfs-submit-action-row', 'cfs-submit-btn-cell', 'cfs-turnstile-cell');
      });

    const submitEl = quickSubmitForm.querySelector('input[type="submit"], button[type="submit"], .submit');
    const turnstileEl = quickSubmitForm.querySelector(
      '.cf-turnstile, [class*="turnstile"], iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile"], [data-sitekey]'
    );
    if (!submitEl || !turnstileEl) return;

    // Walk up from turnstileEl to find the lowest common ancestor with submitEl (without moving any DOM node)
    let row = turnstileEl.parentElement;
    while (row && row !== quickSubmitForm && !row.contains(submitEl)) {
      row = row.parentElement;
    }
    if (!row) row = quickSubmitForm;

    row.classList.add('cfs-submit-action-row');

    // Mark the direct children of `row` that hold Turnstile and Submit
    let tCell = turnstileEl;
    while (tCell.parentElement && tCell.parentElement !== row) {
      tCell = tCell.parentElement;
    }
    let sCell = submitEl;
    while (sCell.parentElement && sCell.parentElement !== row) {
      sCell = sCell.parentElement;
    }
    if (tCell && tCell !== sCell) {
      tCell.classList.add('cfs-turnstile-cell');
      sCell.classList.add('cfs-submit-btn-cell');
    }
  }

  function stopTurnstileWatcher() {
    if (turnstileWatchInterval) {
      clearInterval(turnstileWatchInterval);
      turnstileWatchInterval = null;
    }
  }

  function startTurnstileWatcher() {
    stopTurnstileWatcher();
    turnstileWatchInterval = setInterval(() => {
      if (!isDockingSubmit || !quickSubmitForm) {
        stopTurnstileWatcher();
        return;
      }
      if (hasTurnstileToken(quickSubmitForm)) {
        stopTurnstileWatcher();
        closeInPlaceQuickSubmit({ resumeTimer: false });
        handleSubmit();
      }
    }, 250);
  }

  function openInPlaceQuickSubmit() {
    if (!quickSubmitForm) return false;
    syncQuickSubmitForm();
    isDockingSubmit = true;
    ensurePopoverBackdrop().hidden = false;
    requestAnimationFrame(() => {
      positionDockedQuickSubmit();
      setTimeout(positionDockedQuickSubmit, 60);
    });
    startTurnstileWatcher();
    return true;
  }

  function closeInPlaceQuickSubmit(opts = {}) {
    const resumeTimer = opts.resumeTimer !== false;
    stopTurnstileWatcher();
    isDockingSubmit = false;
    document.body.classList.remove('cf-studio-submit-open', 'cf-studio-submit-docked', 'cf-studio-submit-popover');
    document.querySelectorAll('.cfs-spotlight-submit').forEach((el) => {
      el.classList.remove('cfs-spotlight-submit');
      el.style.top = '';
      el.style.left = '';
      el.style.width = '';
      el.style.height = '';
      el.style.maxHeight = '';
      el.style.transform = '';
    });
    if (submitOverlayBar) submitOverlayBar.hidden = true;
    if (submitBackdrop) submitBackdrop.hidden = true;
    if (resumeTimer) resumeTimerIfPausedForSubmit();
  }

  window.addEventListener('resize', () => {
    if (isDockingSubmit) positionDockedQuickSubmit();
  });

  function hideRawQuickSubmitFields() {
    if (!quickSubmitForm) return;
    hiddenCfRows = [];
    // Hide only the redundant language / file-upload / native submit inputs,
    // NEVER hiding any row/container that holds the Turnstile widget or an iframe.
    const selectors = isAtCoder
      ? [
          'select[name="data.TaskScreenName"]',
          'select[name="data.LanguageId"]',
          'textarea[name="sourceCode"]',
          '#plain-textarea',
          '#editor',
          '.btn-toggle-editor'
        ]
      : [
          'select[name="programTypeId"]',
          'input[type="file"][name="sourceFile"]'
        ];
    for (const sel of selectors) {
      const el = quickSubmitForm.querySelector(sel);
      if (!el) continue;
      const row = el.closest('.form-group') || el.closest('tr') || el.closest('.field') || el;
      const containsTurnstile =
        row !== el &&
        Boolean(row.querySelector('.cf-turnstile, [class*="turnstile"], iframe, [data-sitekey]'));
      const target = containsTurnstile ? el : row;
      if (target && !hiddenCfRows.includes(target)) {
        target.classList.add('cfs-hidden-cf-row');
        hiddenCfRows.push(target);
      }
    }
  }

  function unhideRawQuickSubmitFields() {
    for (const row of hiddenCfRows) {
      row.classList.remove('cfs-hidden-cf-row');
    }
    hiddenCfRows = [];
  }
  let isStudioActive = false;
  let activeBottomTab = 'tests';
  let selectedTestId = samples[0]?.id || null;
  let isRunningTests = false;
  let isSubmitting = false;
  let pollTimeoutId = null;

  // DOM references
  let root, topbar, timerWidget, timerClockBtn, timerControls, timerDisplay, timerToggleBtn;
  let tagsContainer, tagsToggleBtn;
  let ratingBadge, solvedBadge, userStatusBadge, bookmarkBtn, langSelect;
  let runBtn, submitBtn, themeToggleBtn, bottomBody, statusBanner, splitLeft, splitRight, divider;
  let collapsePaneBtn, isProblemPaneCollapsed = false;
  let prevNavBtn, nextNavBtn, streakCountEl, avatarBtn, jumpToNotesFn, jumpToSubmissionFn;
  let hDivider, bottomPanelEl, inlineTestError = null;
  let timerExpanded = false;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function createAtCoderLogo() {
    const img = document.createElement('img');
    const isLight = isLightTheme(settings.theme);
    img.src = chrome.runtime.getURL(isLight ? 'assets/atcoder-logo.png' : 'assets/atcoder-logo-dark.png');
    img.alt = 'AtCoder';
    img.width = 26;
    img.height = 26;
    img.className = 'cfs-atcoder-logo';
    img.decoding = 'async';
    return img;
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

  function createBookmarkIcon(filled = false) {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '14',
      height: '14',
      fill: filled ? 'currentColor' : 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('path', { d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }));
    return svg;
  }

  function createChartIcon() {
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
    svg.appendChild(createSvgEl('line', { x1: '18', y1: '20', x2: '18', y2: '10' }));
    svg.appendChild(createSvgEl('line', { x1: '12', y1: '20', x2: '12', y2: '4' }));
    svg.appendChild(createSvgEl('line', { x1: '6', y1: '20', x2: '6', y2: '14' }));
    return svg;
  }

  function renderUserStatusBadge() {
    if (!userStatusBadge) return;
    if (userProblemStatus === 'solved') {
      userStatusBadge.textContent = 'Solved ✓';
      userStatusBadge.className = 'cfs-meta-pill cfs-user-status-pill is-solved';
      userStatusBadge.hidden = false;
    } else if (userProblemStatus === 'attempted') {
      userStatusBadge.textContent = 'Attempted';
      userStatusBadge.className = 'cfs-meta-pill cfs-user-status-pill is-attempted';
      userStatusBadge.hidden = false;
    } else {
      userStatusBadge.hidden = true;
    }
  }

  function renderBookmarkButton() {
    if (!bookmarkBtn) return;
    bookmarkBtn.replaceChildren(createBookmarkIcon(isBookmarked));
    bookmarkBtn.classList.toggle('is-bookmarked', isBookmarked);
    bookmarkBtn.title = isBookmarked ? 'Remove bookmark' : 'Bookmark problem';
    bookmarkBtn.setAttribute('aria-pressed', String(isBookmarked));
  }

  function createListIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24', width: '14', height: '14', fill: 'none',
      stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'aria-hidden': 'true', class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('line', { x1: '8', y1: '6', x2: '21', y2: '6' }));
    svg.appendChild(createSvgEl('line', { x1: '8', y1: '12', x2: '21', y2: '12' }));
    svg.appendChild(createSvgEl('line', { x1: '8', y1: '18', x2: '21', y2: '18' }));
    svg.appendChild(createSvgEl('circle', { cx: '4', cy: '6', r: '1', fill: 'currentColor' }));
    svg.appendChild(createSvgEl('circle', { cx: '4', cy: '12', r: '1', fill: 'currentColor' }));
    svg.appendChild(createSvgEl('circle', { cx: '4', cy: '18', r: '1', fill: 'currentColor' }));
    return svg;
  }

  function createChevronIcon(dir = 'left') {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24', width: '14', height: '14', fill: 'none',
      stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'aria-hidden': 'true', class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('polyline', { points: dir === 'left' ? '15 18 9 12 15 6' : '9 18 15 12 9 6' }));
    return svg;
  }

  function createNoteIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24', width: '14', height: '14', fill: 'none',
      stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'aria-hidden': 'true', class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }));
    svg.appendChild(createSvgEl('polyline', { points: '14 2 14 8 20 8' }));
    svg.appendChild(createSvgEl('line', { x1: '8', y1: '13', x2: '16', y2: '13' }));
    svg.appendChild(createSvgEl('line', { x1: '8', y1: '17', x2: '12', y2: '17' }));
    return svg;
  }

  function createFlameIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24', width: '14', height: '14', fill: '#f59e0b',
      'aria-hidden': 'true', class: 'cfs-flame-icon'
    });
    svg.appendChild(createSvgEl('path', { d: 'M12 2c.5 3.5 3 5.5 4.5 7.5A6.5 6.5 0 1 1 5.5 14c0-2.5 1.5-4.8 3-6.5.2 1.8 1 2.8 1.5 3C10.5 7.5 11.2 4.8 12 2z' }));
    return svg;
  }

  function createExitIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24', width: '14', height: '14', fill: 'none',
      stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'aria-hidden': 'true', class: 'cfs-btn-icon'
    });
    svg.appendChild(createSvgEl('path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }));
    svg.appendChild(createSvgEl('polyline', { points: '16 17 21 12 16 7' }));
    svg.appendChild(createSvgEl('line', { x1: '21', y1: '12', x2: '9', y2: '12' }));
    return svg;
  }

  function createUserOutlineIcon() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '13',
      height: '13',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl('path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }));
    svg.appendChild(createSvgEl('circle', { cx: '12', cy: '7', r: '4' }));
    return svg;
  }

  function renderAvatarButton(siteHandle) {
    if (!avatarBtn) return;
    avatarBtn.replaceChildren();
    const isLoggedIn = Boolean(siteHandle);
    avatarBtn.classList.toggle('is-logged-in', isLoggedIn);
    avatarBtn.classList.toggle('is-logged-out', !isLoggedIn);

    if (isLoggedIn) {
      avatarBtn.appendChild(createEl('span', 'cfs-avatar-initial', siteHandle[0].toUpperCase()));
      avatarBtn.title = `${siteHandle} (logged in on ${PLATFORM_NAME}) — Open Analytics Dashboard`;
      avatarBtn.setAttribute('aria-label', `${siteHandle}, logged in on ${PLATFORM_NAME}. Open Analytics Dashboard`);
    } else {
      avatarBtn.appendChild(createUserOutlineIcon());
      avatarBtn.title = `Not logged in on ${PLATFORM_NAME} — Open Analytics Dashboard`;
      avatarBtn.setAttribute('aria-label', `Not logged in on ${PLATFORM_NAME}. Open Analytics Dashboard`);
    }

    avatarBtn.appendChild(createEl('span', 'cfs-avatar-status-dot'));
  }

  function createSidebarToggleIcon() {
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
    svg.appendChild(createSvgEl('rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' }));
    svg.appendChild(createSvgEl('line', { x1: '9', y1: '3', x2: '9', y2: '21' }));
    return svg;
  }

  function toggleProblemPane() {
    isProblemPaneCollapsed = !isProblemPaneCollapsed;
    const paneEl = root?.querySelector('.cfs-split-pane');
    if (paneEl) paneEl.classList.toggle('is-left-collapsed', isProblemPaneCollapsed);
    if (collapsePaneBtn) {
      collapsePaneBtn.setAttribute('aria-pressed', String(isProblemPaneCollapsed));
      collapsePaneBtn.classList.toggle('is-active', isProblemPaneCollapsed);
      collapsePaneBtn.title = isProblemPaneCollapsed
        ? 'Show problem statement (Ctrl+B)'
        : 'Collapse problem statement (Ctrl+B)';
    }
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
    if (iconFactory) {
      const slot = createEl('span', 'cfs-btn-icon-slot');
      const idle = createEl('span', 'cfs-btn-icon-idle');
      idle.appendChild(iconFactory());
      const spinner = createEl('span', 'cfs-btn-spinner');
      spinner.setAttribute('aria-hidden', 'true');
      slot.append(idle, spinner);
      btn.appendChild(slot);
    }
    btn.appendChild(createEl('span', 'cfs-btn-label', label));
  }

  function setBtnLoading(btn, isLoading) {
    if (!btn) return;
    btn.disabled = Boolean(isLoading);
    btn.classList.toggle('is-loading', Boolean(isLoading));
    btn.setAttribute('aria-busy', String(Boolean(isLoading)));
  }

  function flashBtnResult(btn, kind) {
    if (!btn) return;
    btn.classList.remove('is-flash-pass', 'is-flash-fail');
    void btn.offsetWidth;
    btn.classList.add(kind === 'pass' ? 'is-flash-pass' : 'is-flash-fail');
    setTimeout(() => {
      btn.classList.remove('is-flash-pass', 'is-flash-fail');
    }, 360);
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
    const rawPrefs = await readPrefs();
    let templates = {};
    let draft = null;
    let timer = null;

    try {
      const [tplRes, draftRes, timerRes, themeRes, customTestsRes] = await Promise.all([
        chrome.runtime.sendMessage({ type: 'DB_GET_TEMPLATES' }),
        chrome.runtime.sendMessage({ type: 'DB_GET_DRAFT', platform: PLATFORM, problemId: problemInfo.problemKey }),
        chrome.runtime.sendMessage({ type: 'DB_GET_TIMER', platform: PLATFORM, problemId: problemInfo.problemKey }),
        chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_THEMES' }),
        chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_TESTS', platform: PLATFORM, problemId: problemInfo.problemKey })
      ]);
      if (tplRes?.ok && tplRes.templates) templates = tplRes.templates;
      if (draftRes?.ok && draftRes.draft) draft = draftRes.draft;
      if (timerRes?.ok && timerRes.timer) timer = timerRes.timer;
      if (themeRes?.ok && Array.isArray(themeRes.themes)) customThemes = themeRes.themes;
      if (customTestsRes?.ok && Array.isArray(customTestsRes.tests) && customTestsRes.tests.length > 0) {
        samples = [...samples, ...customTestsRes.tests];
      }
    } catch {
      // Fallback to legacy local keys if background is unavailable
      const fallback = await chrome.storage.local.get([draftKey, timerKey]);
      draft = fallback[draftKey] || null;
      timer = fallback[timerKey] || null;
    }

    settings = {
      ...DEFAULT_SETTINGS,
      ...rawPrefs,
      customTemplates: { ...(rawPrefs.customTemplates || {}), ...templates }
    };

    if (timer) {
      timerState = { ...timerState, ...timer };
      if (timerState.running && timerState.lastStartedAt) {
        timerState.elapsedSec += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
        timerState.lastStartedAt = Date.now();
      }
      // Wait for fetchUserProblemTracking() before auto-resuming a paused timer so we don't restart on AC problems
    }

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
    await writePrefs(settings);
  }

  function getEditorValue() {
    return codeEditor ? codeEditor.getValue() : '';
  }

  function setEditorValue(text) {
    if (codeEditor) codeEditor.setValue(text);
  }

  async function saveDraft(markDirty = false) {
    if (!codeEditor || !langSelect) return;
    const val = getEditorValue();
    const selectedOpt = langSelect.options?.[langSelect.selectedIndex];
    const key = currentLangKey || resolveLangKey(langSelect.value, selectedOpt?.textContent || '');
    if (markDirty) {
      draftByLang[key] = val;
      dirtyByLang[key] = true;
    }
    const payload = {
      code: val,
      languageId: langSelect.value,
      byLang: draftByLang,
      dirtyByLang,
      updatedAt: Date.now()
    };
    try {
      await chrome.runtime.sendMessage({
        type: 'DB_SAVE_DRAFT',
        platform: PLATFORM,
        problemId: problemInfo.problemKey,
        draft: payload
      });
    } catch {
      await chrome.storage.local.set({ [draftKey]: payload });
    }
  }

  async function saveTimer() {
    try {
      await chrome.runtime.sendMessage({
        type: 'DB_SAVE_TIMER',
        platform: PLATFORM,
        problemId: problemInfo.problemKey,
        timer: timerState
      });
    } catch {
      await chrome.storage.local.set({ [timerKey]: timerState });
    }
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
    root.dataset.statementFont = settings.statementFont === 'serif' ? 'serif' : 'sans';

    const paneEl = root.querySelector('.cfs-split-pane');
    if (paneEl) {
      paneEl.classList.toggle('is-editor-left', settings.layout === 'editor-left');
    }
    if (splitLeft && splitRight) {
      const pct = Math.min(68, Math.max(32, Number(settings.problemPaneWidth) || 46));
      splitLeft.style.flexBasis = `${pct}%`;
      splitRight.style.flexBasis = `${100 - pct}%`;
    }
    if (codeEditor) {
      const themeObj = themesApi ? themesApi.resolveTheme(settings.theme, customThemes) : null;
      const customTheme = themeObj && themesApi ? themesApi.toEditorThemePalette(themeObj) : null;
      codeEditor.updateOptions({ ...settings, customTheme });
    }
    if (bottomPanelEl && settings.bottomPanelHeight) {
      bottomPanelEl.style.flexBasis = `${Math.max(110, Number(settings.bottomPanelHeight) || 230)}px`;
    }
  }

  function isLightTheme(themeId) {
    return themesApi ? themesApi.isLightTheme(themeId, customThemes) : themeId === 'light';
  }

  function applyTheme() {
    if (!root) return;
    const themeObj = themesApi ? themesApi.resolveTheme(settings.theme, customThemes) : null;
    const isLight = themeObj ? themeObj.mode === 'light' : settings.theme === 'light';
    if (themesApi && themeObj) {
      themesApi.applyThemeToElement(root, themeObj, 'studio');
    } else {
      root.dataset.theme = settings.theme || 'dark';
      root.dataset.themeMode = isLight ? 'light' : 'dark';
    }
    document.body.dataset.cfsSubmitTheme = isLight ? 'light' : 'dark';
    const acLogo = root.querySelector('.cfs-atcoder-logo');
    if (acLogo && acLogo.tagName === 'IMG') {
      acLogo.src = chrome.runtime.getURL(isLight ? 'assets/atcoder-logo.png' : 'assets/atcoder-logo-dark.png');
    }
    if (themeToggleBtn) {
      themeToggleBtn.setAttribute('aria-checked', String(isLight));
      themeToggleBtn.classList.toggle('is-light', isLight);
      themeToggleBtn.title = isLight ? 'Switch to dark theme' : 'Switch to light theme';
    }
    applyPreferences();
  }

  function buildUI(domDetails, draft) {
    root = createEl('div', 'cf-studio-root');
    root.id = 'cf-studio-root';
    root.dataset.theme = settings.theme;

    // --- Top bar (3-zone LeetCode-style layout) ---
    topbar = createEl('header', 'cfs-topbar');

    // LEFT: Logo + Problem List / Prev / Next / Random nav pill
    const topLeft = createEl('div', 'cfs-topbar-left');

    const homeUrl =
      platformMeta?.homeUrl || (isAtCoder ? 'https://atcoder.jp/' : 'https://codeforces.com/');
    const logoLink = createEl('a', 'cfs-logo-link');
    logoLink.href = homeUrl;
    logoLink.title = PLATFORM_NAME;
    logoLink.setAttribute('aria-label', PLATFORM_NAME);
    logoLink.appendChild(isAtCoder ? createAtCoderLogo() : createCodeforcesLogo());
    logoLink.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.assign(homeUrl);
    });
    topLeft.appendChild(logoLink);

    topLeft.appendChild(createEl('span', 'cfs-topbar-sep'));

    const navPill = createEl('div', 'cfs-nav-pill');
    const fallbackListUrl = isAtCoder
      ? problemInfo.listUrl || `https://atcoder.jp/contests/${problemInfo.contestId}/tasks`
      : problemInfo.section === 'group' && problemInfo.groupId
        ? `https://codeforces.com/group/${problemInfo.groupId}/contest/${problemInfo.contestId}`
        : problemInfo.section === 'contest'
          ? `https://codeforces.com/contest/${problemInfo.contestId}`
          : problemInfo.section === 'gym'
            ? `https://codeforces.com/gym/${problemInfo.contestId}`
            : 'https://codeforces.com/problemset';
    const listUrl = platformMeta?.listUrl(problemInfo) || fallbackListUrl;

    const listLink = createEl('a', 'cfs-nav-list-btn');
    listLink.href = listUrl;
    listLink.title = platformMeta?.listTitle(problemInfo) || 'Open problem list';
    listLink.append(
      createListIcon(),
      createEl('span', '', platformMeta?.listLabel(problemInfo) || 'Problem List')
    );
    listLink.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.assign(listUrl);
    });
    navPill.appendChild(listLink);

    prevNavBtn = createEl('button', 'cfs-nav-icon-btn');
    prevNavBtn.type = 'button';
    prevNavBtn.title = 'Previous problem';
    prevNavBtn.setAttribute('aria-label', 'Previous problem');
    prevNavBtn.disabled = true;
    prevNavBtn.appendChild(createChevronIcon('left'));
    navPill.appendChild(prevNavBtn);

    nextNavBtn = createEl('button', 'cfs-nav-icon-btn');
    nextNavBtn.type = 'button';
    nextNavBtn.title = 'Next problem';
    nextNavBtn.setAttribute('aria-label', 'Next problem');
    nextNavBtn.disabled = true;
    nextNavBtn.appendChild(createChevronIcon('right'));
    navPill.appendChild(nextNavBtn);

    topLeft.appendChild(navPill);

    // CENTER: Run | Submit pill + Notes shortcut
    const topCenter = createEl('div', 'cfs-topbar-center');

    const btnGroup = createEl('div', 'cfs-btn-group');
    runBtn = createEl('button', 'cfs-btn cfs-btn-run');
    runBtn.type = 'button';
    runBtn.title = `Run sample tests (${settings.keybindRun || DEFAULT_SETTINGS.keybindRun})`;
    runBtn.setAttribute('aria-label', 'Run Tests');
    setBtnLabel(runBtn, 'Run', createPlayIcon);
    runBtn.addEventListener('click', handleRunTests);

    submitBtn = createEl('button', 'cfs-btn cfs-btn-submit');
    submitBtn.type = 'button';
    submitBtn.title = `Submit solution (${settings.keybindSubmit || DEFAULT_SETTINGS.keybindSubmit})`;
    setBtnLabel(submitBtn, 'Submit', createSubmitIcon);
    submitBtn.addEventListener('click', handleSubmit);

    btnGroup.append(runBtn, submitBtn);
    topCenter.appendChild(btnGroup);

    const notesShortcutBtn = createEl('button', 'cfs-icon-btn cfs-center-icon-btn');
    notesShortcutBtn.type = 'button';
    notesShortcutBtn.title = 'Open Notes tab';
    notesShortcutBtn.setAttribute('aria-label', 'Open Notes tab');
    notesShortcutBtn.appendChild(createNoteIcon());
    notesShortcutBtn.addEventListener('click', () => {
      if (jumpToNotesFn) jumpToNotesFn();
    });
    topCenter.appendChild(notesShortcutBtn);

    // RIGHT: Streak, Timer, Bookmark, Theme, Avatar (Dashboard), Original UI, Settings (last)
    const actionsGroup = createEl('div', 'cfs-topbar-actions');

    const streakPill = createEl('button', 'cfs-streak-pill');
    streakPill.type = 'button';
    streakPill.title = 'Current daily streak — click to open Analytics Dashboard';
    const flameIcon = createFlameIcon();
    flameIcon.classList.add('cfs-flame-icon');
    streakPill.appendChild(flameIcon);
    streakCountEl = createEl('span', 'cfs-streak-count', '0');
    streakPill.appendChild(streakCountEl);
    streakPill.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    });
    actionsGroup.appendChild(streakPill);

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
      timerState = { elapsedSec: 0, running: false, lastStartedAt: null, pausedForSubmit: false };
      stopTimerTicker();
      renderTimer();
      await saveTimer();
    });

    timerControls.append(timerToggleBtn, timerDisplay, timerResetBtn);
    timerWidget.append(timerClockBtn, timerControls);
    actionsGroup.appendChild(timerWidget);

    bookmarkBtn = createEl('button', 'cfs-icon-btn');
    bookmarkBtn.type = 'button';
    renderBookmarkButton();
    bookmarkBtn.addEventListener('click', async () => {
      isBookmarked = !isBookmarked;
      renderBookmarkButton();
      bookmarkBtn.classList.remove('is-popping');
      void bookmarkBtn.offsetWidth;
      bookmarkBtn.classList.add('is-popping');
      try {
        await chrome.runtime.sendMessage({
          type: 'DB_SET_BOOKMARK',
          platform: PLATFORM,
          problemId: problemInfo.problemKey,
          bookmarked: isBookmarked,
          status: userProblemStatus === 'unknown' ? 'unsolved' : userProblemStatus
        });
      } catch {
        // ignore
      }
    });
    actionsGroup.appendChild(bookmarkBtn);

    themeToggleBtn = createEl('button', 'cfs-theme-toggle');
    themeToggleBtn.type = 'button';
    themeToggleBtn.setAttribute('role', 'switch');
    themeToggleBtn.setAttribute('aria-label', 'Toggle light and dark theme');
    themeToggleBtn.append(createSunIcon(), createMoonIcon(), createEl('span', 'cfs-toggle-thumb'));
    themeToggleBtn.addEventListener('click', () => {
      const activeObj = themesApi ? themesApi.resolveTheme(settings.theme, customThemes) : null;
      const current = activeObj?.id || settings.theme || 'dark';
      const currentlyLight = isLightTheme(current);
      const next = currentlyLight
        ? (settings.lastDarkTheme && !isLightTheme(settings.lastDarkTheme) ? settings.lastDarkTheme : 'dark')
        : (settings.lastLightTheme && isLightTheme(settings.lastLightTheme) ? settings.lastLightTheme : 'light');
      const patch = currentlyLight
        ? { theme: next, lastLightTheme: current }
        : { theme: next, lastDarkTheme: current };
      settings = { ...settings, ...patch };
      applyTheme();
      saveSettings(patch).catch(() => {});
    });
    actionsGroup.appendChild(themeToggleBtn);
    applyTheme();

    const siteHandle = runner.getUserHandle();
    avatarBtn = createEl('button', 'cfs-avatar-btn');
    avatarBtn.type = 'button';
    renderAvatarButton(siteHandle);
    avatarBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    });
    actionsGroup.appendChild(avatarBtn);

    const restoreBtn = createEl('button', 'cfs-icon-btn');
    restoreBtn.type = 'button';
    restoreBtn.title = `Switch back to original ${PLATFORM_NAME} UI`;
    restoreBtn.setAttribute('aria-label', `Switch back to original ${PLATFORM_NAME} UI`);
    restoreBtn.appendChild(createExitIcon());
    restoreBtn.addEventListener('click', async () => {
      await saveSettings({ enabled: false });
      deactivateStudio();
    });
    actionsGroup.appendChild(restoreBtn);

    const settingsBtn = createEl('button', 'cfs-icon-btn');
    settingsBtn.type = 'button';
    settingsBtn.title = 'CP Studio Settings & Templates';
    settingsBtn.setAttribute('aria-label', 'Open CP Studio Settings');
    settingsBtn.appendChild(createGearIcon());
    settingsBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
    });
    actionsGroup.appendChild(settingsBtn);

    topbar.append(topLeft, topCenter, actionsGroup);

    // Problem title & metadata bar inside Left Pane (clean LeetCode style)
    const rawTitle = isAtCoder
      ? domDetails.title || problemInfo.problemKey
      : domDetails.title.replace(/^[A-Za-z0-9]+\.\s*/, '').trim() || `Problem ${problemInfo.index}`;
    const fullProblemTitle = isAtCoder ? rawTitle : `${problemInfo.problemKey}. ${rawTitle}`;
    root.dataset.fullTitle = fullProblemTitle;

    const metaHeader = createEl('div', 'cfs-problem-meta-header');
    const metaTitleRow = createEl('div', 'cfs-meta-title-row');
    metaTitleRow.appendChild(createEl('h1', 'cfs-pane-title', fullProblemTitle));
    userStatusBadge = createEl('span', 'cfs-meta-pill cfs-user-status-pill');
    userStatusBadge.hidden = true;
    metaTitleRow.appendChild(userStatusBadge);

    collapsePaneBtn = createEl('button', 'cfs-icon-btn cfs-collapse-pane-btn');
    collapsePaneBtn.type = 'button';
    collapsePaneBtn.title = 'Collapse problem statement (Ctrl+B)';
    collapsePaneBtn.setAttribute('aria-label', 'Collapse problem statement');
    collapsePaneBtn.setAttribute('aria-pressed', 'false');
    collapsePaneBtn.appendChild(createSidebarToggleIcon());
    collapsePaneBtn.addEventListener('click', toggleProblemPane);
    metaTitleRow.appendChild(collapsePaneBtn);

    metaHeader.appendChild(metaTitleRow);

    const metaPillsRow = createEl('div', 'cfs-meta-pills-row');
    ratingBadge = createEl('span', `cfs-meta-pill cfs-rating-pill ${ratingClass(domDetails.domRating)}`);
    setRatingBadge(domDetails.domRating);
    metaPillsRow.appendChild(ratingBadge);

    solvedBadge = createEl('span', 'cfs-meta-pill cfs-solved-pill', 'Solved By: —');
    metaPillsRow.appendChild(solvedBadge);

    if (domDetails.timeLimit) {
      metaPillsRow.appendChild(createEl('span', 'cfs-meta-pill', domDetails.timeLimit));
    }
    if (domDetails.memoryLimit) {
      metaPillsRow.appendChild(createEl('span', 'cfs-meta-pill', domDetails.memoryLimit));
    }

    const tagsAccordion = createEl('div', 'cfs-tags-accordion');
    if (settings.showTags) tagsAccordion.classList.add('is-open');
    const tagsInner = createEl('div', 'cfs-tags-inner');

    tagsToggleBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn', settings.showTags ? 'Hide tags' : 'Tags');
    tagsToggleBtn.type = 'button';
    tagsToggleBtn.addEventListener('click', async () => {
      const next = !settings.showTags;
      await saveSettings({ showTags: next });
      tagsAccordion.classList.toggle('is-open', next);
      tagsToggleBtn.textContent = next ? 'Hide tags' : 'Tags';
    });
    metaPillsRow.appendChild(tagsToggleBtn);

    const editorialUrl = isAtCoder
      ? `https://atcoder.jp/contests/${encodeURIComponent(problemInfo.contestId)}/editorial`
      : problemInfo.section === 'contest' || problemInfo.section === 'problemset'
        ? `https://codeforces.com/contest/${encodeURIComponent(problemInfo.contestId)}/editorial`
        : null;
    if (editorialUrl) {
      const edLink = createEl('a', 'cfs-ghost-btn cfs-small-btn cfs-editorial-link', 'Editorial ↗');
      edLink.href = editorialUrl;
      edLink.target = '_blank';
      edLink.rel = 'noopener noreferrer';
      edLink.title = 'Open contest editorial (spoilers)';
      metaPillsRow.appendChild(edLink);
    }
    metaHeader.appendChild(metaPillsRow);

    tagsContainer = createEl('div', 'cfs-tags-row');
    renderTags(domDetails.domTags);
    tagsInner.appendChild(tagsContainer);
    tagsAccordion.appendChild(tagsInner);
    metaHeader.appendChild(tagsAccordion);

    // Optional banner for errors / fallbacks
    statusBanner = createEl('div', 'cfs-banner');
    statusBanner.hidden = true;

    // --- Split pane ---
    const splitPane = createEl('div', 'cfs-split-pane');

    splitLeft = createEl('section', 'cfs-pane-left');
    splitLeft.appendChild(metaHeader);

    divider = createEl('div', 'cfs-divider');
    divider.title = 'Drag to resize panes';

    splitRight = createEl('section', 'cfs-pane-right');

    // Editor toolbar
    const editorToolbar = createEl('div', 'cfs-editor-toolbar');
    const populateLangOptions = (langs) => {
      langSelect.replaceChildren();
      for (const lang of langs) {
        const opt = createEl('option', '', lang.label);
        opt.value = lang.id;
        langSelect.appendChild(opt);
      }
    };

    const pickPreferredLanguage = (langs, preferredId) => {
      if (preferredId && langs.some((l) => String(l.id) === String(preferredId))) {
        return String(preferredId);
      }
      // On AtCoder, if no exact ID match (e.g. contest uses newer 6xxx IDs), prefer the language matching the saved key
      const targetKey = resolveLangKey(preferredId || '', '');
      const keyMatch = langs.find((l) => resolveLangKey(l.id, l.label) === targetKey);
      if (keyMatch) return String(keyMatch.id);
      const pageSelected = langs.find((l) => l.selected);
      return pageSelected ? String(pageSelected.id) : String(langs[0]?.id || '');
    };

    const languages = runner.getLanguagesFromPage(document);
    langSelect = createEl('select', 'cfs-lang-select');
    populateLangOptions(languages);

    const savedPlatformLang = settings.defaultLanguageByPlatform?.[PLATFORM];
    const desiredLang = draft?.languageId || savedPlatformLang || (!isAtCoder ? settings.defaultLanguageId : '');
    const pickedInitial = pickPreferredLanguage(languages, desiredLang);
    if (pickedInitial) langSelect.value = pickedInitial;

    const getSelectedLangLabel = () => langSelect.options?.[langSelect.selectedIndex]?.textContent || '';
    currentLangKey = resolveLangKey(langSelect.value, getSelectedLangLabel());

    if (isAtCoder && typeof runner.fetchLanguagesFromSubmitPage === 'function') {
      runner.fetchLanguagesFromSubmitPage(problemInfo.contestId).then((liveLangs) => {
        if (!liveLangs || liveLangs.length === 0 || !langSelect) return;
        const prevKey = currentLangKey;
        const prevVal = langSelect.value;
        populateLangOptions(liveLangs);
        const preferred =
          draft?.languageId ||
          settings.defaultLanguageByPlatform?.[PLATFORM] ||
          prevVal;
        let nextVal = pickPreferredLanguage(liveLangs, preferred);
        if (!liveLangs.some((l) => String(l.id) === nextVal)) {
          const sameKey = liveLangs.find((l) => resolveLangKey(l.id, l.label) === prevKey);
          nextVal = sameKey ? String(sameKey.id) : String(liveLangs[0].id);
        }
        langSelect.value = nextVal;
        const nextLabel = getSelectedLangLabel();
        const nextKey = resolveLangKey(nextVal, nextLabel);
        if (nextKey !== prevKey) {
          currentLangKey = nextKey;
          if (codeEditor && !dirtyByLang[nextKey]) {
            const themeObj = themesApi ? themesApi.resolveTheme(settings.theme, customThemes) : null;
            const customTheme = themeObj && themesApi ? themesApi.toEditorThemePalette(themeObj) : null;
            codeEditor.setLanguage(nextKey, { ...settings, customTheme });
            setEditorValue(getStarterTemplate(nextVal, nextLabel));
          }
        }
      }).catch(() => {});
    }

    langSelect.addEventListener('change', async () => {
      // Only persist the previous buffer if the user actually modified it
      if (currentLangKey && codeEditor && dirtyByLang[currentLangKey]) {
        draftByLang[currentLangKey] = getEditorValue();
      }

      const nextLabel = getSelectedLangLabel();
      const nextKey = resolveLangKey(langSelect.value, nextLabel);
      currentLangKey = nextKey;

      if (codeEditor) {
        const nextDoc =
          dirtyByLang[nextKey] && draftByLang[nextKey] !== undefined
            ? draftByLang[nextKey]
            : getStarterTemplate(langSelect.value, nextLabel);
        codeEditor.setLanguage(nextKey, settings);
        setEditorValue(nextDoc);
      }

      const nextByPlatform = {
        ...(settings.defaultLanguageByPlatform || {}),
        [PLATFORM]: langSelect.value
      };
      const patch = isAtCoder
        ? { defaultLanguageByPlatform: nextByPlatform }
        : { defaultLanguageId: langSelect.value, defaultLanguageByPlatform: nextByPlatform };
      await saveSettings(patch);
      await saveDraft(false);
    });

    const toolbarLeft = createEl('div', 'cfs-toolbar-left');

    const expandPaneBtn = createEl('button', 'cfs-icon-btn cfs-expand-pane-btn');
    expandPaneBtn.type = 'button';
    expandPaneBtn.title = 'Show problem statement (Ctrl+B)';
    expandPaneBtn.setAttribute('aria-label', 'Show problem statement');
    expandPaneBtn.appendChild(createSidebarToggleIcon());
    expandPaneBtn.addEventListener('click', toggleProblemPane);
    toolbarLeft.appendChild(expandPaneBtn);

    toolbarLeft.appendChild(langSelect);

    const resetTemplateBtn = createEl('button', 'cfs-icon-btn');
    resetTemplateBtn.type = 'button';
    resetTemplateBtn.title = 'Reset editor to language template';
    resetTemplateBtn.setAttribute('aria-label', 'Reset editor to language template');
    resetTemplateBtn.appendChild(createResetIcon());
    resetTemplateBtn.addEventListener('click', async () => {
      if (!codeEditor) return;
      const label = getSelectedLangLabel();
      delete draftByLang[currentLangKey];
      delete dirtyByLang[currentLangKey];
      setEditorValue(getStarterTemplate(langSelect.value, label));
      await saveDraft(false);
    });
    toolbarLeft.appendChild(resetTemplateBtn);

    const copyCodeBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn', 'Copy');
    copyCodeBtn.type = 'button';
    copyCodeBtn.title = 'Copy editor code to clipboard';
    copyCodeBtn.addEventListener('click', () => {
      const code = getEditorValue();
      navigator.clipboard?.writeText(code).then(() => {
        copyCodeBtn.textContent = 'Copied!';
        setTimeout(() => { copyCodeBtn.textContent = 'Copy'; }, 1200);
      }).catch(() => {});
    });
    toolbarLeft.appendChild(copyCodeBtn);

    editorToolbar.appendChild(toolbarLeft);

    // CodeMirror 6 editor mount
    const editorWrap = createEl('div', 'cfs-editor-wrap cfs-cm-host');
    const initialDoc =
      dirtyByLang[currentLangKey] && draftByLang[currentLangKey] !== undefined
        ? draftByLang[currentLangKey]
        : getStarterTemplate(langSelect.value, getSelectedLangLabel());

    let draftSaveTimeout = null;
    if (codeMirrorApi?.createCodeEditor) {
      const initThemeObj = themesApi ? themesApi.resolveTheme(settings.theme, customThemes) : null;
      const initCustomTheme = initThemeObj && themesApi ? themesApi.toEditorThemePalette(initThemeObj) : null;
      codeEditor = codeMirrorApi.createCodeEditor({
        parent: editorWrap,
        initialDoc,
        langKey: currentLangKey,
        options: { ...settings, customTheme: initCustomTheme },
        onChange: () => {
          clearTimeout(draftSaveTimeout);
          draftSaveTimeout = setTimeout(() => saveDraft(true), 250);
        }
      });
    } else {
      editorWrap.appendChild(
        createEl('p', 'cfs-muted', 'Editor bundle failed to load. Rebuild with npm run build.')
      );
    }

    // Bottom panel (Test cases / Submission / Notes)
    const bottomPanel = createEl('div', 'cfs-bottom-panel');
    bottomPanelEl = bottomPanel;
    hDivider = createEl('div', 'cfs-h-divider');
    hDivider.title = 'Drag to resize test cases panel';
    const tabBar = createEl('div', 'cfs-tab-bar');
    const tabIndicator = createEl('span', 'cfs-tab-indicator');

    const testsTabBtn = createEl('button', 'cfs-tab-btn is-active', `Test Cases (${samples.length})`);
    testsTabBtn.type = 'button';
    const subTabBtn = createEl('button', 'cfs-tab-btn', 'Submission');
    subTabBtn.type = 'button';
    const notesTabBtn = createEl('button', 'cfs-tab-btn', 'Notes');
    notesTabBtn.type = 'button';

    function updateTabIndicator() {
      const activeBtn =
        activeBottomTab === 'submission'
          ? subTabBtn
          : activeBottomTab === 'notes'
            ? notesTabBtn
            : testsTabBtn;
      if (!activeBtn || !tabIndicator) return;
      tabIndicator.style.width = `${activeBtn.offsetWidth}px`;
      tabIndicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    }

    function setBottomTab(tab) {
      activeBottomTab = tab;
      testsTabBtn.classList.toggle('is-active', tab === 'tests');
      subTabBtn.classList.toggle('is-active', tab === 'submission');
      notesTabBtn.classList.toggle('is-active', tab === 'notes');
      updateTabIndicator();
      if (tab !== 'submission' && isDockingSubmit) {
        closeInPlaceQuickSubmit();
      }
      renderBottomPanel();
      if (tab === 'submission' && isDockingSubmit) {
        requestAnimationFrame(positionDockedQuickSubmit);
      }
    }
    jumpToNotesFn = () => setBottomTab('notes');
    jumpToSubmissionFn = () => setBottomTab('submission');
    window.addEventListener('resize', updateTabIndicator);

    let saveCustomTestsTimer = null;
    function persistCustomTests() {
      clearTimeout(saveCustomTestsTimer);
      saveCustomTestsTimer = setTimeout(() => {
        const customOnly = samples.filter((s) => s.isCustom);
        chrome.runtime.sendMessage({
          type: 'DB_SAVE_CUSTOM_TESTS',
          platform: PLATFORM,
          problemId: problemInfo.problemKey,
          tests: customOnly
        }).catch(() => {});
      }, 250);
    }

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
      persistCustomTests();
      setBottomTab('tests');
    });

    testsTabBtn.addEventListener('click', () => setBottomTab('tests'));
    subTabBtn.addEventListener('click', () => setBottomTab('submission'));
    notesTabBtn.addEventListener('click', () => setBottomTab('notes'));

    tabBar.append(tabIndicator, testsTabBtn, subTabBtn, notesTabBtn, addCaseBtn);
    requestAnimationFrame(updateTabIndicator);
    bottomBody = createEl('div', 'cfs-bottom-body');
    bottomPanel.append(tabBar, bottomBody);

    splitRight.append(editorToolbar, editorWrap, hDivider, bottomPanel);
    splitPane.append(splitLeft, divider, splitRight);
    root.append(topbar, statusBanner, splitPane);

    // Fix native example Copy buttons inside moved problem statements (CF .input-output-copier & AC .btn-copy)
    // so clicking Copy copies the actual <pre> content instead of the button text "Copy".
    statementEl.addEventListener(
      'click',
      (e) => {
        const copyBtn = e.target.closest?.('.input-output-copier, .btn-copy');
        if (!copyBtn) return;

        let pre = null;
        const targetSel = copyBtn.getAttribute('data-target');
        if (targetSel) {
          try {
            pre = document.querySelector(targetSel) || statementEl.querySelector(targetSel);
          } catch {
            pre = null;
          }
        }
        if (!pre) {
          const box = copyBtn.closest('.input, .output, section, .part, .div-btn-copy')?.parentElement;
          pre =
            copyBtn.closest('.input, .output')?.querySelector('pre') ||
            copyBtn.closest('section, .part')?.querySelector('pre') ||
            box?.querySelector('pre') ||
            null;
        }
        if (!pre) return;

        e.preventDefault();
        e.stopPropagation();

        // Preserve line breaks for Codeforces' multi-line <div class="test-example-line"> markup
        const lineDivs = pre.querySelectorAll('.test-example-line');
        let text = '';
        if (lineDivs.length > 0) {
          text = Array.from(lineDivs)
            .map((d) => (d.textContent || '').replace(/\r/g, ''))
            .join('\n');
        } else {
          const clone = pre.cloneNode(true);
          clone.querySelectorAll('.btn-copy, .input-output-copier').forEach((n) => n.remove());
          clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
          text = (clone.textContent || '').replace(/\r/g, '').replace(/\n+$/, '');
        }

        navigator.clipboard?.writeText(text).then(() => {
          const orig = copyBtn.dataset.origLabel || copyBtn.textContent;
          copyBtn.dataset.origLabel = orig;
          copyBtn.textContent = 'Copied!';
          setTimeout(() => {
            if (copyBtn.dataset.origLabel) copyBtn.textContent = copyBtn.dataset.origLabel;
          }, 1200);
        }).catch(() => {});
      },
      true
    );

    setupDividerDrag(splitPane);
    setupHorizontalDividerDrag(splitRight, bottomPanel);
    applyPreferences();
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

  function setupHorizontalDividerDrag(rightPane, bottomPanel) {
    let dragging = false;
    hDivider.addEventListener('mousedown', (e) => {
      dragging = true;
      hDivider.classList.add('is-dragging');
      bottomPanel.classList.add('is-dragging');
      e.preventDefault();
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const rect = rightPane.getBoundingClientRect();
      const rawHeight = rect.bottom - e.clientY;
      const maxHeight = Math.max(160, Math.floor(rect.height * 0.72));
      const clamped = Math.min(maxHeight, Math.max(110, Math.round(rawHeight)));
      bottomPanel.style.flexBasis = `${clamped}px`;
      if (isDockingSubmit) positionDockedQuickSubmit();
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      hDivider.classList.remove('is-dragging');
      bottomPanel.classList.remove('is-dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const h = Math.round(bottomPanel.getBoundingClientRect().height);
      if (h >= 110) {
        saveSettings({ bottomPanelHeight: h }).catch(() => {});
      }
    });
  }

  function setupDividerDrag(splitPane) {
    let dragging = false;
    divider.addEventListener('mousedown', (e) => {
      dragging = true;
      divider.classList.add('is-dragging');
      splitPane.classList.add('is-dragging');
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
      if (isDockingSubmit) positionDockedQuickSubmit();
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      divider.classList.remove('is-dragging');
      splitPane.classList.remove('is-dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const pct = Math.min(68, Math.max(32, Math.round(parseFloat(splitLeft.style.flexBasis) || 46)));
      saveSettings({ problemPaneWidth: pct }).catch(() => {});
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

    if (activeBottomTab === 'notes') {
      renderNotesTab();
      return;
    }

    if (inlineTestError) {
      const errBox = createEl('div', 'cfs-inline-test-error');
      errBox.appendChild(createEl('span', '', inlineTestError));
      bottomBody.appendChild(errBox);
    }

    if (samples.length === 0) {
      bottomBody.appendChild(
        createEl('p', 'cfs-muted', 'No sample tests detected. Click "+ Custom Test" to add one.')
      );
      return;
    }

    const pills = createEl('div', 'cfs-case-pills');
    let passCount = 0;
    let failCount = 0;
    let errCount = 0;
    for (const tc of samples) {
      const result = testResults[tc.id];
      const pill = createEl('button', 'cfs-case-pill', tc.label);
      pill.type = 'button';
      if (tc.id === selectedTestId) pill.classList.add('is-selected');
      if (result?.status === 'pass') { pill.classList.add('is-pass'); passCount += 1; }
      if (result?.status === 'fail') { pill.classList.add('is-fail'); failCount += 1; }
      if (result?.status === 'error') { pill.classList.add('is-fail'); errCount += 1; }
      if (result?.status === 'running') pill.classList.add('is-running');
      pill.addEventListener('click', () => {
        selectedTestId = tc.id;
        renderBottomPanel();
      });
      pills.appendChild(pill);
    }

    const totalCompleted = passCount + failCount + errCount;
    if (totalCompleted > 0) {
      const summaryRow = createEl('div', 'cfs-test-summary');
      const allPassed = passCount === samples.length && failCount === 0 && errCount === 0;
      const badgeClass = allPassed ? 'cfs-status-pass' : failCount > 0 || errCount > 0 ? 'cfs-status-fail' : 'cfs-status-done';
      const parts = [`${passCount} / ${samples.length} Passed`];
      if (failCount > 0) parts.push(`${failCount} Wrong Output`);
      if (errCount > 0) parts.push(`${errCount} Error`);
      summaryRow.appendChild(createEl('span', `cfs-status-badge ${badgeClass}`, parts.join(' · ')));
      bottomBody.appendChild(summaryRow);
    }

    bottomBody.appendChild(pills);

    const active = samples.find((s) => s.id === selectedTestId) || samples[0];
    if (!active) return;

    const caseActions = createEl('div', 'cfs-case-actions');
    const runSingleBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn cfs-run-case-btn');
    runSingleBtn.type = 'button';
    runSingleBtn.disabled = isRunningTests;
    runSingleBtn.append(createPlayIcon(), createEl('span', '', 'Run Case'));
    runSingleBtn.addEventListener('click', () => handleRunTests(active));
    caseActions.appendChild(runSingleBtn);

    if (active.isCustom) {
      const delCaseBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn', 'Delete');
      delCaseBtn.type = 'button';
      delCaseBtn.addEventListener('click', () => {
        samples = samples.filter((s) => s.id !== active.id);
        delete testResults[active.id];
        selectedTestId = samples[0]?.id || null;
        const tabBtn = root?.querySelector('.cfs-tab-btn');
        if (tabBtn) tabBtn.textContent = `Test Cases (${samples.length})`;
        chrome.runtime.sendMessage({
          type: 'DB_SAVE_CUSTOM_TESTS',
          platform: PLATFORM,
          problemId: problemInfo.problemKey,
          tests: samples.filter((s) => s.isCustom)
        }).catch(() => {});
        renderBottomPanel();
      });
      caseActions.appendChild(delCaseBtn);
    }
    bottomBody.appendChild(caseActions);

    const result = testResults[active.id];
    const grid = createEl('div', 'cfs-case-grid');

    const inputCol = createEl('div', 'cfs-io-col');
    inputCol.appendChild(createEl('label', 'cfs-io-label', 'Input'));
    const inputArea = createEl('textarea', 'cfs-io-box');
    inputArea.value = active.input;
    inputArea.addEventListener('input', () => {
      active.input = inputArea.value;
      if (active.isCustom) {
        chrome.runtime.sendMessage({
          type: 'DB_SAVE_CUSTOM_TESTS',
          platform: PLATFORM,
          problemId: problemInfo.problemKey,
          tests: samples.filter((s) => s.isCustom)
        }).catch(() => {});
      }
    });
    inputCol.appendChild(inputArea);

    const expectedCol = createEl('div', 'cfs-io-col');
    expectedCol.appendChild(createEl('label', 'cfs-io-label', 'Expected Output'));
    const expectedArea = createEl('textarea', 'cfs-io-box');
    expectedArea.value = active.expected;
    expectedArea.placeholder = '(optional for custom tests)';
    expectedArea.addEventListener('input', () => {
      active.expected = expectedArea.value;
      if (active.isCustom) {
        chrome.runtime.sendMessage({
          type: 'DB_SAVE_CUSTOM_TESTS',
          platform: PLATFORM,
          problemId: problemInfo.problemKey,
          tests: samples.filter((s) => s.isCustom)
        }).catch(() => {});
      }
    });
    expectedCol.appendChild(expectedArea);

    grid.append(inputCol, expectedCol);
    bottomBody.appendChild(grid);

    if (result) {
      const outWrap = createEl('div', 'cfs-result-wrap');
      const header = createEl('div', 'cfs-result-header');
      const statusText =
        result.status === 'running'
          ? `Running on ${CUSTOM_TEST_LABEL}...`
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

      if (result.status === 'fail' && active.expected.trim() !== '') {
        outWrap.appendChild(renderSideBySideDiff(active.expected, result.output || ''));
      } else {
        const outPre = createEl('pre', 'cfs-io-output', result.output || result.error || '');
        outWrap.appendChild(outPre);
      }

      if (result.fallbackUrl) {
        const a = createEl('a', 'cfs-inline-link', `Open ${PLATFORM_NAME} Custom Test ↗`);
        a.href = result.fallbackUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        outWrap.appendChild(a);
      }

      bottomBody.appendChild(outWrap);
    }
  }

  function renderSideBySideDiff(expectedRaw, actualRaw) {
    const expLines = runner.normalizeOutput(expectedRaw).split('\n');
    const actLines = runner.normalizeOutput(actualRaw).split('\n');
    const maxLen = Math.max(expLines.length, actLines.length);

    const diffGrid = createEl('div', 'cfs-diff-grid');
    const expCol = createEl('div', 'cfs-diff-col');
    expCol.appendChild(createEl('div', 'cfs-diff-head', 'Expected'));
    const actCol = createEl('div', 'cfs-diff-col');
    actCol.appendChild(createEl('div', 'cfs-diff-head', 'Actual'));

    for (let i = 0; i < maxLen; i++) {
      const eLine = expLines[i];
      const aLine = actLines[i];
      const same = eLine === aLine;

      const eRow = createEl('div', `cfs-diff-line ${same ? 'is-match' : 'is-exp'}`);
      eRow.appendChild(createEl('span', 'cfs-diff-num', String(i + 1)));
      eRow.appendChild(createEl('span', 'cfs-diff-text', eLine ?? ''));
      expCol.appendChild(eRow);

      const aRow = createEl('div', `cfs-diff-line ${same ? 'is-match' : 'is-act'}`);
      aRow.appendChild(createEl('span', 'cfs-diff-num', String(i + 1)));
      aRow.appendChild(createEl('span', 'cfs-diff-text', aLine ?? ''));
      actCol.appendChild(aRow);
    }

    diffGrid.append(expCol, actCol);
    return diffGrid;
  }

  let noteSaveTimeout = null;

  function renderNotesTab() {
    const wrap = createEl('div', 'cfs-notes-wrap');
    const area = createEl('textarea', 'cfs-notes-textarea');
    area.placeholder = 'Write approach ideas, edge cases, complexity notes, or mistakes to remember...';
    area.value = problemNoteText;

    const hint = createEl('span', 'cfs-muted cfs-notes-status', 'Saved locally in CP Studio');

    area.addEventListener('input', () => {
      problemNoteText = area.value;
      hint.textContent = 'Saving...';
      clearTimeout(noteSaveTimeout);
      noteSaveTimeout = setTimeout(async () => {
        try {
          await chrome.runtime.sendMessage({
            type: 'DB_SAVE_NOTE',
            platform: PLATFORM,
            problemId: problemInfo.problemKey,
            text: problemNoteText
          });
          hint.textContent = 'Saved';
        } catch {
          hint.textContent = 'Failed to save note';
        }
      }, 300);
    });

    wrap.append(area, hint);
    bottomBody.appendChild(wrap);
  }

  function getFileNameForLang(langKey) {
    if (langKey === 'cpp') return 'solution.cpp';
    if (langKey === 'python') return 'solution.py';
    if (langKey === 'java') return 'Main.java';
    if (langKey === 'rust') return 'solution.rs';
    if (langKey === 'js') return 'solution.js';
    return 'solution.txt';
  }

  function restoreQuickSubmitForm() {
    if (!quickSubmitForm || !quickSubmitParent) return;
    unhideRawQuickSubmitFields();
    if (quickSubmitNextSibling) {
      quickSubmitParent.insertBefore(quickSubmitForm, quickSubmitNextSibling);
    } else {
      quickSubmitParent.appendChild(quickSubmitForm);
    }
    isQuickSubmitMounted = false;
  }

  function syncQuickSubmitForm() {
    if (!quickSubmitForm) return false;
    const rawCode = getEditorValue();

    if (isAtCoder) {
      const acTaskSelect = quickSubmitForm.querySelector('select[name="data.TaskScreenName"]');
      if (acTaskSelect && problemInfo.problemKey) {
        if (Array.from(acTaskSelect.options).some((o) => o.value === problemInfo.problemKey)) {
          acTaskSelect.value = problemInfo.problemKey;
          acTaskSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }

      const acLangSelect = quickSubmitForm.querySelector('select[name="data.LanguageId"]');
      if (acLangSelect && langSelect?.value) {
        if (Array.from(acLangSelect.options).some((o) => o.value === String(langSelect.value))) {
          acLangSelect.value = String(langSelect.value);
          acLangSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }

      const plainTextarea = quickSubmitForm.querySelector('textarea[name="sourceCode"], #plain-textarea');
      const toggleBtn = quickSubmitForm.querySelector('.btn-toggle-editor');
      if (plainTextarea) {
        const isHidden =
          plainTextarea.offsetParent === null ||
          window.getComputedStyle(plainTextarea).display === 'none';
        if (isHidden && toggleBtn) {
          toggleBtn.click();
        }
        plainTextarea.value = rawCode;
        plainTextarea.dispatchEvent(new Event('input', { bubbles: true }));
        plainTextarea.dispatchEvent(new Event('change', { bubbles: true }));
      }

      hideRawQuickSubmitFields();
      isQuickSubmitMounted = true;
      return true;
    }

    const fileName = getFileNameForLang(currentLangKey);

    const cfLangSelect = quickSubmitForm.querySelector('select[name="programTypeId"]');
    if (cfLangSelect && langSelect?.value) {
      cfLangSelect.value = langSelect.value;
      cfLangSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const fileInput = quickSubmitForm.querySelector('input[type="file"][name="sourceFile"]');
    if (fileInput) {
      try {
        const dt = new DataTransfer();
        dt.items.add(new File([rawCode], fileName, { type: 'text/plain' }));
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      } catch {
        // leave file input untouched if DataTransfer fails
      }
    }

    hideRawQuickSubmitFields();
    isQuickSubmitMounted = true;
    return true;
  }

  function renderSubmissionTab() {
    dockedSlotEl = null;

    if (lastSubmissionState) {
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
        const a = createEl('a', 'cfs-inline-link', lastSubmissionState.linkLabel || `View on ${PLATFORM_NAME} ↗`);
        a.href = lastSubmissionState.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        card.appendChild(a);
      }
      bottomBody.appendChild(card);
    }

    if (problemSubmissions.length > 0) {
      const listWrap = createEl('div', 'cfs-sub-history');
      listWrap.appendChild(createEl('div', 'cfs-sub-history-title', 'Your Submissions'));
      for (const sub of problemSubmissions) {
        const row = createEl('div', 'cfs-sub-row');
        const verdict = sub.verdict || 'TESTING';
        const kind = verdict === 'OK' ? 'pass' : verdict === 'TESTING' ? 'running' : 'fail';
        row.appendChild(
          createEl('span', `cfs-status-badge cfs-status-${kind}`, verdict === 'OK' ? 'AC' : verdict.replace(/_/g, ' '))
        );
        row.appendChild(createEl('span', 'cfs-sub-lang', sub.language || ''));
        if (sub.creationTimeSeconds) {
          row.appendChild(createEl('span', 'cfs-muted', new Date(sub.creationTimeSeconds * 1000).toLocaleDateString()));
        }
        const subId = String(sub.id || '').split(':')[1] || sub.id;
        const a = createEl('a', 'cfs-inline-link cfs-sub-link', `#${subId} ↗`);
        a.href = platformMeta?.submissionUrl({ contestId: sub.contestId, id: subId }) || '#';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        row.appendChild(a);
        listWrap.appendChild(row);
      }
      bottomBody.appendChild(listWrap);
      return;
    }

    if (!lastSubmissionState) {
      bottomBody.appendChild(
        createEl(
          'p',
          'cfs-muted',
          `No submissions recorded for this problem yet. Click "Submit" to send your solution on ${PLATFORM_NAME}.`
        )
      );
    }
  }

  async function handleRunTests(onlyCase = null) {
    if (isRunningTests) return;
    const rawCode = getEditorValue();
    const code = rawCode.trim();
    if (!code) {
      inlineTestError = 'Write some code before running tests.';
      activeBottomTab = 'tests';
      renderBottomPanel();
      return;
    }
    const targetCases = onlyCase && onlyCase.id ? [onlyCase] : samples;
    if (targetCases.length === 0) {
      inlineTestError = 'Add at least one test case first.';
      activeBottomTab = 'tests';
      renderBottomPanel();
      return;
    }

    inlineTestError = null;
    isRunningTests = true;
    setBtnLoading(runBtn, true);
    activeBottomTab = 'tests';
    statusBanner.hidden = true;

    const programTypeId = langSelect.value;

    const runOneCase = async (tc) => {
      testResults[tc.id] = { status: 'running', output: '' };
      renderBottomPanel();

      const res = await runner.runCustomTest({
        sourceCode: rawCode,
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
        selectedTestId = tc.id;
        renderBottomPanel();
        return false;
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
      return true;
    };

    if (!isAtCoder && targetCases.length > 1) {
      // Codeforces supports concurrent customTestSubmitIds — run up to 3 in parallel with a small stagger
      selectedTestId = targetCases[0].id;
      const queue = targetCases.slice();
      const concurrency = Math.min(3, queue.length);
      const workers = Array.from({ length: concurrency }, async (_, wIdx) => {
        if (wIdx > 0) await new Promise((r) => setTimeout(r, wIdx * 150));
        while (queue.length > 0) {
          const tc = queue.shift();
          if (!tc) break;
          await runOneCase(tc);
        }
      });
      await Promise.all(workers);
    } else {
      // AtCoder custom_test shares one slot per user, so run sequentially
      for (const tc of targetCases) {
        selectedTestId = tc.id;
        const ok = await runOneCase(tc);
        if (!ok) break;
      }
    }

    isRunningTests = false;
    setBtnLoading(runBtn, false);
    const hasRunErrorOrFail = targetCases.some((tc) => {
      const st = testResults[tc.id]?.status;
      return st === 'fail' || st === 'error';
    });
    const hasAnyPass = targetCases.some((tc) => {
      const st = testResults[tc.id]?.status;
      return st === 'pass' || st === 'done';
    });
    if (hasRunErrorOrFail) {
      flashBtnResult(runBtn, 'fail');
    } else if (hasAnyPass) {
      flashBtnResult(runBtn, 'pass');
    }
  }

  async function handleSubmit() {
    if (isSubmitting) return;
    const rawCode = getEditorValue();
    const code = rawCode.trim();
    if (!code) {
      activeBottomTab = 'submission';
      lastSubmissionState = {
        kind: 'error',
        title: 'EMPTY CODE',
        detail: 'Write some code before submitting.'
      };
      renderBottomPanel();
      return;
    }

    // If popover is already open and Turnstile isn't completed yet, toggle it closed
    if (isDockingSubmit && quickSubmitForm && !hasTurnstileToken(quickSubmitForm)) {
      closeInPlaceQuickSubmit();
      return;
    }

    // Auto-pause timer while submitting; commit on Accepted, resume if back on problem
    pauseTimerForSubmit();

    // If the native form is mounted in the page (Codeforces Quick Submit or AtCoder in-page submit):
    // 1. Sync latest code & language into the unmoved form.
    // 2. If Turnstile is already completed, click the native Submit button immediately (1-click submit!).
    // 3. Otherwise, expand a compact popover directly below the top-bar Submit button showing Turnstile + Submit.
    if (quickSubmitForm) {
      navigator.clipboard?.writeText(rawCode).catch(() => {});
      syncQuickSubmitForm();
      if (hasTurnstileToken(quickSubmitForm)) {
        isSubmitting = true;
        setBtnLoading(submitBtn, true);
        activeBottomTab = 'submission';
        lastSubmissionState = {
          kind: 'running',
          title: 'SUBMITTING',
          detail: `Sending verified solution to ${PLATFORM_NAME}...`
        };
        renderBottomPanel();
        if (triggerNativeSubmit(quickSubmitForm)) {
          // Reset loading state after a short safety timeout in case the native page doesn't navigate
          setTimeout(() => {
            if (isSubmitting) {
              isSubmitting = false;
              setBtnLoading(submitBtn, false);
            }
          }, 8000);
          return;
        }
        isSubmitting = false;
        setBtnLoading(submitBtn, false);
      }
      if (submitBtn) {
        submitBtn.classList.remove('is-popping');
        void submitBtn.offsetWidth;
        submitBtn.classList.add('is-popping');
      }
      if (openInPlaceQuickSubmit()) {
        return;
      }
    }

    if (!isAtCoder) {
      navigator.clipboard?.writeText(rawCode).catch(() => {});
      activeBottomTab = 'submission';
      lastSubmissionState = {
        kind: 'running',
        title: 'VERIFICATION REQUIRED',
        detail: `${PLATFORM_NAME} requires a Turnstile check to submit. Your code has been copied to the clipboard — complete the check and press Submit on the native page.`,
        url: `${platformMeta?.homeUrl || 'https://codeforces.com/'}${problemInfo.submitUrl.replace(/^\//, '')}`,
        linkLabel: `Open ${PLATFORM_NAME} Submit Page ↗`
      };
      renderBottomPanel();
      if (runner.getUserHandle()) {
        pollVerdict(runner.getUserHandle(), 0);
      }
      return;
    }

    // AtCoder fallback when no inline submit form is present on the task page
    if (isAtCoder) {
      navigator.clipboard?.writeText(rawCode).catch(() => {});
      const submitUrl = `https://atcoder.jp/contests/${encodeURIComponent(problemInfo.contestId)}/submit?taskScreenName=${encodeURIComponent(problemInfo.problemKey)}`;
      try {
        await chrome.storage.local.set({
          cfStudioPendingAtCoderSubmit: {
            contestId: problemInfo.contestId,
            taskScreenName: problemInfo.problemKey,
            languageId: langSelect.value,
            sourceCode: rawCode,
            createdAt: Date.now()
          }
        });
      } catch {
        // clipboard still has the code
      }

      window.open(submitUrl, '_blank', 'noopener');

      activeBottomTab = 'submission';
      lastSubmissionState = {
        kind: 'running',
        title: 'VERIFICATION REQUIRED',
        detail:
          'AtCoder requires a Turnstile check to submit. Your code and language have been pre-filled (and copied to clipboard) on the native Submit page — complete verification there and press Submit.',
        url: submitUrl,
        linkLabel: 'Open AtCoder Submit Page ↗'
      };
      renderBottomPanel();

      if (runner.getUserHandle() && typeof runner.fetchLatestSubmission === 'function') {
        const prevSub = await runner.fetchLatestSubmission({ problemInfo });
        pollAtCoderVerdict(prevSub?.id || null, 0);
      }
      return;
    }
  }

  async function pollAtCoderVerdict(prevId, attempt) {
    clearTimeout(pollTimeoutId);
    if (attempt > 60) return;

    const delays = [1000, 1200, 1500, 2000, 2500];
    const sub = await runner.fetchLatestSubmission({ problemInfo });
    if (sub && sub.id !== prevId) {
      const verdict = sub.verdict || 'WJ';
      const isAc = verdict === 'AC';
      const isDone = !sub.isJudging;

      lastSubmissionState = {
        kind: isAc ? 'pass' : sub.isJudging ? 'running' : 'fail',
        title: isAc ? 'ACCEPTED' : sub.isJudging ? 'JUDGING' : verdict,
        detail: sub.isJudging
          ? `Running... (${sub.statusText || verdict})`
          : `Verdict: ${sub.statusText || verdict}`,
        meta: [sub.time, sub.memory].filter(Boolean).join(' · '),
        url: sub.url,
        linkLabel: `Submission #${sub.id} ↗`
      };

      if (activeBottomTab === 'submission') {
        renderBottomPanel();
      }

      if (isDone) {
        if (isAc) {
          userProblemStatus = 'solved';
          renderUserStatusBadge();
          commitTimerOnAccepted();
          chrome.runtime.sendMessage({
            type: 'DB_SET_BOOKMARK',
            platform: PLATFORM,
            problemId: problemInfo.problemKey,
            status: 'solved',
            bookmarked: isBookmarked
          }).catch(() => {});
          chrome.runtime.sendMessage({
            type: 'GET_PROBLEM_USER_STATUS',
            platform: PLATFORM,
            problemId: problemInfo.problemKey,
            forceRefresh: true
          }).then((fresh) => {
            if (fresh?.ok && streakCountEl && typeof fresh.streak === 'number') {
              streakCountEl.textContent = String(fresh.streak);
            }
          }).catch(() => {});
        } else if (userProblemStatus !== 'solved') {
          userProblemStatus = 'attempted';
          renderUserStatusBadge();
          resumeTimerIfPausedForSubmit();
        }
        return;
      }
    }

    const waitMs = delays[Math.min(attempt, delays.length - 1)];
    pollTimeoutId = setTimeout(() => pollAtCoderVerdict(prevId, attempt + 1), waitMs);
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
          url: platformMeta?.submissionUrl(sub) || '#',
          linkLabel: `Submission #${sub.id} ↗`
        };

        if (activeBottomTab === 'submission') {
          renderBottomPanel();
        }
        if (isDone) {
          if (verdict === 'OK') {
            userProblemStatus = 'solved';
            renderUserStatusBadge();
            commitTimerOnAccepted();
            chrome.runtime.sendMessage({
              type: 'DB_SET_BOOKMARK',
              platform: PLATFORM,
              problemId: problemInfo.problemKey,
              status: 'solved',
              bookmarked: isBookmarked
            }).catch(() => {});
            chrome.runtime.sendMessage({
              type: 'GET_PROBLEM_USER_STATUS',
              platform: PLATFORM,
              problemId: problemInfo.problemKey,
              forceRefresh: true
            }).then((fresh) => {
              if (fresh?.ok && streakCountEl && typeof fresh.streak === 'number') {
                streakCountEl.textContent = String(fresh.streak);
              }
            }).catch(() => {});
          } else if (userProblemStatus !== 'solved') {
            userProblemStatus = 'attempted';
            renderUserStatusBadge();
            resumeTimerIfPausedForSubmit();
          }
          return;
        }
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

  function ensureStudioBuilt() {
    if (isStudioBuilt && root) return;
    isStudioBuilt = true;
    const domDetails = runner.parseDomDetails(statementEl);
    buildUI(domDetails, cachedDraft);
    if (!hasFetchedData) {
      hasFetchedData = true;
      if (!isAtCoder) {
        fetchAndRenderProblemStats();
      }
      fetchUserProblemTracking();
    }
  }

  function activateStudio() {
    if (isStudioActive) return;
    ensureStudioBuilt();
    isStudioActive = true;
    document.body.classList.add('cf-studio-active');
    if (statementTitleEl && root.dataset.fullTitle) {
      statementTitleEl.textContent = root.dataset.fullTitle;
    }
    splitLeft.appendChild(statementEl);
    document.body.appendChild(root);
    // Remove floating restore pill if present
    document.getElementById('cf-studio-restore-pill')?.remove();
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
    closeInPlaceQuickSubmit();
    restoreQuickSubmitForm();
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
    const pill = createEl('button', 'cfs-floating-pill', 'Open CP Studio');
    pill.id = 'cf-studio-restore-pill';
    pill.type = 'button';
    pill.addEventListener('click', async () => {
      const nextModes = { ...(settings.siteModes || DEFAULT_SETTINGS.siteModes), [PLATFORM]: 'studio' };
      await saveSettings({ enabled: true, siteModes: nextModes });
      activateStudio();
      startTimerTicker();
    });
    document.body.appendChild(pill);
  }

  function matchesKeybind(e, binding) {
    if (!binding || typeof binding !== 'string') return false;
    const parts = binding.split('+').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return false;
    let needCtrl = false;
    let needAlt = false;
    let needShift = false;
    let mainKey = '';
    for (const part of parts) {
      const lower = part.toLowerCase();
      if (lower === 'ctrl' || lower === 'cmd' || lower === 'meta') needCtrl = true;
      else if (lower === 'alt' || lower === 'option') needAlt = true;
      else if (lower === 'shift') needShift = true;
      else mainKey = lower;
    }
    if (!mainKey) return false;
    const eventKey = e.key === ' ' ? 'space' : (e.key || '').toLowerCase();
    const hasCtrl = Boolean(e.ctrlKey || e.metaKey);
    return (
      hasCtrl === needCtrl &&
      Boolean(e.altKey) === needAlt &&
      Boolean(e.shiftKey) === needShift &&
      eventKey === mainKey
    );
  }

  function refreshActionTooltips() {
    if (runBtn) {
      runBtn.title = `Run sample tests (${settings.keybindRun || DEFAULT_SETTINGS.keybindRun})`;
    }
    if (submitBtn) {
      submitBtn.title = `Submit solution (${settings.keybindSubmit || DEFAULT_SETTINGS.keybindSubmit})`;
    }
  }

  // Keyboard shortcuts: configurable Run/Submit + Ctrl/Cmd+B (Toggle problem pane) + Esc (close submit spotlight)
  window.addEventListener('keydown', (e) => {
    if (!isStudioActive) return;
    if (
      e.key === 'Escape' &&
      (isDockingSubmit ||
        document.body.classList.contains('cf-studio-submit-open') ||
        document.body.classList.contains('cf-studio-submit-popover'))
    ) {
      closeInPlaceQuickSubmit();
      return;
    }
    if (matchesKeybind(e, settings.keybindSubmit || DEFAULT_SETTINGS.keybindSubmit)) {
      e.preventDefault();
      handleSubmit();
      return;
    }
    if (matchesKeybind(e, settings.keybindRun || DEFAULT_SETTINGS.keybindRun)) {
      e.preventDefault();
      handleRunTests();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'b' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggleProblemPane();
    }
  });

  // React to popup & settings page changes live (sync or local)
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if ((area !== 'sync' && area !== 'local') || !changes[STORAGE_SETTINGS_KEY]) return;
    const next = changes[STORAGE_SETTINGS_KEY].newValue || {};
    settings = {
      ...DEFAULT_SETTINGS,
      ...next,
      customTemplates: { ...(settings.customTemplates || {}) }
    };
    if (typeof next.theme === 'string' && next.theme.startsWith('custom:')) {
      try {
        const res = await chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_THEMES' });
        if (res?.ok && Array.isArray(res.themes)) customThemes = res.themes;
      } catch {
        // ignore
      }
    }
    applyTheme();
    refreshActionTooltips();
    const nextSiteMode = settings.siteModes?.[PLATFORM] || (settings.enabled ? 'studio' : 'off');
    const shouldBeActive = Boolean(settings.enabled) && nextSiteMode === 'studio';
    if (shouldBeActive && !isStudioActive) {
      activateStudio();
    } else if (!shouldBeActive && isStudioActive) {
      deactivateStudio();
    }
  });

  (async () => {
    cachedDraft = await loadInitialState();
    const siteMode = settings.siteModes?.[PLATFORM] || (settings.enabled ? 'studio' : 'off');

    const detectedHandle = runner.getUserHandle();
    if (detectedHandle && !isAtCoder) {
      chrome.runtime.sendMessage({ type: 'SET_DETECTED_HANDLE', handle: detectedHandle }).catch(() => {});
    }

    if (siteMode === 'off' || !settings.enabled) {
      injectFloatingOpenPill();
      return;
    }

    if (siteMode === 'companion' && window.CFStudioCompanion?.mount) {
      await window.CFStudioCompanion.mount({
        platform: PLATFORM,
        problemId: problemInfo.problemKey,
        badge: PLATFORM_SHORT,
        theme: settings.theme || 'dark'
      });
      return;
    }

    activateStudio();
  })();

  async function fetchUserProblemTracking() {
    try {
      const [statusRes, noteRes, bmRes, navRes, subsRes] = await Promise.all([
        chrome.runtime.sendMessage({
          type: 'GET_PROBLEM_USER_STATUS',
          platform: PLATFORM,
          problemId: problemInfo.problemKey
        }),
        chrome.runtime.sendMessage({
          type: 'DB_GET_NOTE',
          platform: PLATFORM,
          problemId: problemInfo.problemKey
        }),
        chrome.runtime.sendMessage({
          type: 'DB_GET_BOOKMARK',
          platform: PLATFORM,
          problemId: problemInfo.problemKey
        }),
        chrome.runtime.sendMessage({
          type: 'GET_PROBLEM_NAV',
          platform: PLATFORM,
          problemId: problemInfo.problemKey,
          contestId: problemInfo.contestId,
          index: problemInfo.index,
          section: problemInfo.section
        }),
        chrome.runtime.sendMessage({
          type: 'GET_PROBLEM_SUBMISSIONS',
          platform: PLATFORM,
          problemId: problemInfo.problemKey
        })
      ]);

      if (subsRes?.ok && Array.isArray(subsRes.submissions)) {
        problemSubmissions = subsRes.submissions;
        if (activeBottomTab === 'submission') renderBottomPanel();
      }

      if (navRes?.ok) {
        if (prevNavBtn && navRes.prevUrl) {
          prevNavBtn.disabled = false;
          prevNavBtn.addEventListener('click', () => { window.location.href = navRes.prevUrl; });
        }
        if (nextNavBtn && navRes.nextUrl) {
          nextNavBtn.disabled = false;
          nextNavBtn.addEventListener('click', () => { window.location.href = navRes.nextUrl; });
        }
      }

      if (bmRes?.ok && bmRes.bookmark) {
        isBookmarked = Boolean(bmRes.bookmark.bookmarked);
        if (bmRes.bookmark.status === 'solved' || bmRes.bookmark.status === 'attempted') {
          userProblemStatus = bmRes.bookmark.status;
        }
        renderBookmarkButton();
      }
      if (statusRes?.ok) {
        if (statusRes.status && statusRes.status !== 'unknown') {
          if (statusRes.status === 'solved' || userProblemStatus !== 'solved') {
            userProblemStatus = statusRes.status;
          }
        }
        if (streakCountEl && typeof statusRes.streak === 'number') {
          streakCountEl.textContent = String(statusRes.streak);
        }
        // Keep the profile icon reflecting live login status on THIS website
        renderAvatarButton(runner.getUserHandle());
      }
      renderUserStatusBadge();

      if (userProblemStatus === 'solved' && (timerState.running || timerState.pausedForSubmit)) {
        commitTimerOnAccepted();
      } else if (timerState.pausedForSubmit && userProblemStatus !== 'solved') {
        resumeTimerIfPausedForSubmit();
      }

      if (noteRes?.ok && noteRes.note) {
        problemNoteText = noteRes.note.text || '';
        if (activeBottomTab === 'notes') renderBottomPanel();
      }
    } catch {
      // ignore tracking errors silently
    }
  }
})();
