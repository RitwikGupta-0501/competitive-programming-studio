(() => {
  if (document.getElementById('cf-studio-root')) return;

  const runner = window.CFStudioRunner;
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
    showTags: false
  };

  let settings = { ...DEFAULT_SETTINGS };
  let samples = runner.parseSampleTests(statementEl);
  let testResults = {};
  let timerState = { elapsedSec: 0, running: false, lastStartedAt: null };
  let timerIntervalId = null;
  let originalParent = statementEl.parentElement;
  let originalNextSibling = statementEl.nextSibling;
  let isStudioActive = false;
  let activeBottomTab = 'tests';
  let selectedTestId = samples[0]?.id || null;
  let isRunningTests = false;
  let isSubmitting = false;
  let pollTimeoutId = null;

  // DOM references
  let root, topbar, timerDisplay, timerToggleBtn, tagsContainer, tagsToggleBtn;
  let ratingBadge, solvedBadge, editorTextarea, gutterEl, langSelect;
  let runBtn, submitBtn, bottomBody, statusBanner, splitLeft, splitRight, divider;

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

  function getStarterTemplate(langId) {
    const id = String(langId);
    if (['91', '89', '54', '73', '61', '50', '42'].includes(id)) {
      return `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    \n    return 0;\n}\n`;
    }
    if (['70', '31', '41', '40'].includes(id)) {
      return `import sys\n\ndef solve():\n    data = sys.stdin.read().strip().split()\n    if not data:\n        return\n    \n\nif __name__ == "__main__":\n    solve()\n`;
    }
    if (['87', '60', '36'].includes(id)) {
      return `import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n        \n    }\n}\n`;
    }
    return '';
  }

  async function loadInitialState() {
    const stored = await chrome.storage.local.get([STORAGE_SETTINGS_KEY, draftKey, timerKey]);
    settings = { ...DEFAULT_SETTINGS, ...(stored[STORAGE_SETTINGS_KEY] || {}) };
    if (stored[timerKey]) {
      timerState = { ...timerState, ...stored[timerKey] };
      if (timerState.running && timerState.lastStartedAt) {
        timerState.elapsedSec += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
        timerState.lastStartedAt = Date.now();
      }
    }
    return stored[draftKey] || null;
  }

  async function saveSettings(partial) {
    settings = { ...settings, ...partial };
    await chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: settings });
  }

  async function saveDraft() {
    if (!editorTextarea || !langSelect) return;
    await chrome.storage.local.set({
      [draftKey]: {
        code: editorTextarea.value,
        languageId: langSelect.value,
        updatedAt: Date.now()
      }
    });
  }

  async function saveTimer() {
    await chrome.storage.local.set({ [timerKey]: timerState });
  }

  function updateLineNumbers() {
    if (!editorTextarea || !gutterEl) return;
    const count = editorTextarea.value.split('\n').length;
    const lines = [];
    for (let i = 1; i <= count; i++) lines.push(i);
    gutterEl.textContent = lines.join('\n');
    gutterEl.scrollTop = editorTextarea.scrollTop;
  }

  function renderTimer() {
    if (!timerDisplay || !timerToggleBtn) return;
    let total = timerState.elapsedSec;
    if (timerState.running && timerState.lastStartedAt) {
      total += Math.floor((Date.now() - timerState.lastStartedAt) / 1000);
    }
    timerDisplay.textContent = formatDuration(total);
    timerToggleBtn.textContent = timerState.running ? 'Pause' : 'Start';
    timerToggleBtn.classList.toggle('is-running', timerState.running);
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

  function applyTheme() {
    if (!root) return;
    root.dataset.theme = settings.theme === 'light' ? 'light' : 'dark';
  }

  function buildUI(domDetails, draft) {
    root = createEl('div', 'cf-studio-root');
    root.id = 'cf-studio-root';
    root.dataset.theme = settings.theme;

    // --- Top bar ---
    topbar = createEl('header', 'cfs-topbar');

    const titleGroup = createEl('div', 'cfs-title-group');
    titleGroup.appendChild(createEl('span', 'cfs-id-badge', problemInfo.problemKey));

    const titleText = domDetails.title.replace(/^[A-Z0-9]+\.\s*/, '') || `Problem ${problemInfo.index}`;
    titleGroup.appendChild(createEl('span', 'cfs-problem-title', titleText));

    ratingBadge = createEl('span', `cfs-meta-pill ${ratingClass(domDetails.domRating)}`);
    ratingBadge.textContent = domDetails.domRating ? `★ ${domDetails.domRating}` : '★ —';
    titleGroup.appendChild(ratingBadge);

    solvedBadge = createEl('span', 'cfs-meta-pill cfs-solved-pill', 'Solved: —');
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

    // Timer widget
    const timerBox = createEl('div', 'cfs-timer-box');
    timerDisplay = createEl('span', 'cfs-timer-display', '00:00');
    timerToggleBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn', 'Start');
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

    const timerResetBtn = createEl('button', 'cfs-ghost-btn cfs-small-btn', '↺');
    timerResetBtn.type = 'button';
    timerResetBtn.title = 'Reset timer';
    timerResetBtn.addEventListener('click', async () => {
      timerState = { elapsedSec: 0, running: false, lastStartedAt: null };
      stopTimerTicker();
      renderTimer();
      await saveTimer();
    });

    timerBox.append(timerDisplay, timerToggleBtn, timerResetBtn);
    actionsGroup.appendChild(timerBox);

    const themeBtn = createEl('button', 'cfs-ghost-btn', settings.theme === 'dark' ? 'Light' : 'Dark');
    themeBtn.type = 'button';
    themeBtn.addEventListener('click', async () => {
      const next = settings.theme === 'dark' ? 'light' : 'dark';
      await saveSettings({ theme: next });
      themeBtn.textContent = next === 'dark' ? 'Light' : 'Dark';
      applyTheme();
    });
    actionsGroup.appendChild(themeBtn);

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

    langSelect.addEventListener('change', async () => {
      await saveSettings({ defaultLanguageId: langSelect.value });
      await saveDraft();
    });

    const btnGroup = createEl('div', 'cfs-btn-group');
    runBtn = createEl('button', 'cfs-btn cfs-btn-run', 'Run Tests');
    runBtn.type = 'button';
    runBtn.addEventListener('click', handleRunTests);

    submitBtn = createEl('button', 'cfs-btn cfs-btn-submit', 'Submit');
    submitBtn.type = 'button';
    submitBtn.addEventListener('click', handleSubmit);

    btnGroup.append(runBtn, submitBtn);
    editorToolbar.append(langSelect, btnGroup);

    // Code editor
    const editorWrap = createEl('div', 'cfs-editor-wrap');
    gutterEl = createEl('pre', 'cfs-editor-gutter', '1');
    editorTextarea = createEl('textarea', 'cfs-editor-textarea');
    editorTextarea.spellcheck = false;
    editorTextarea.autocapitalize = 'off';
    editorTextarea.autocomplete = 'off';
    editorTextarea.setAttribute('wrap', 'off');
    editorTextarea.placeholder = 'Write your solution here...';
    editorTextarea.value = draft?.code ?? getStarterTemplate(langSelect.value);

    let draftSaveTimeout = null;
    editorTextarea.addEventListener('input', () => {
      updateLineNumbers();
      clearTimeout(draftSaveTimeout);
      draftSaveTimeout = setTimeout(saveDraft, 250);
    });

    editorTextarea.addEventListener('scroll', () => {
      gutterEl.scrollTop = editorTextarea.scrollTop;
    });

    editorTextarea.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = editorTextarea.selectionStart;
        const end = editorTextarea.selectionEnd;
        const val = editorTextarea.value;
        editorTextarea.value = `${val.slice(0, start)}    ${val.slice(end)}`;
        editorTextarea.selectionStart = editorTextarea.selectionEnd = start + 4;
        updateLineNumbers();
        saveDraft();
      } else if (e.key === 'Enter') {
        const start = editorTextarea.selectionStart;
        const val = editorTextarea.value;
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const line = val.slice(lineStart, start);
        const indent = (line.match(/^\s*/) || [''])[0];
        const extra = /[\{\:\(]\s*$/.test(line) ? '    ' : '';
        if (indent || extra) {
          e.preventDefault();
          const end = editorTextarea.selectionEnd;
          const insertion = `\n${indent}${extra}`;
          editorTextarea.value = `${val.slice(0, start)}${insertion}${val.slice(end)}`;
          editorTextarea.selectionStart = editorTextarea.selectionEnd = start + insertion.length;
          updateLineNumbers();
        }
      }
    });

    editorWrap.append(gutterEl, editorTextarea);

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
    updateLineNumbers();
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
    runBtn.textContent = 'Running...';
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
    runBtn.textContent = 'Run Tests';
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
    submitBtn.textContent = 'Submitting...';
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
    submitBtn.textContent = 'Submit';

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
        ratingBadge.textContent = `★ ${stats.rating}`;
        ratingBadge.className = `cfs-meta-pill ${ratingClass(stats.rating)}`;
      }
      if (typeof stats.solvedCount === 'number' && solvedBadge) {
        solvedBadge.textContent = `Solved: ${stats.solvedCount.toLocaleString()}`;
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

  // React to popup setting changes live
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STORAGE_SETTINGS_KEY]) return;
    const next = changes[STORAGE_SETTINGS_KEY].newValue || {};
    settings = { ...DEFAULT_SETTINGS, ...next };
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
