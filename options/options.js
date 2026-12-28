const STORAGE_SETTINGS_KEY = 'cfStudioSettings';
const prefsStorage = chrome.storage?.sync || chrome.storage.local;

async function readPrefs() {
  try {
    const res = await prefsStorage.get([STORAGE_SETTINGS_KEY]);
    if (res[STORAGE_SETTINGS_KEY]) return res[STORAGE_SETTINGS_KEY];
  } catch {
    // fallback
  }
  const localRes = await chrome.storage.local.get([STORAGE_SETTINGS_KEY]);
  return localRes[STORAGE_SETTINGS_KEY] || {};
}

async function writePrefs(nextPrefs) {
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
  siteModes: {
    codeforces: 'studio',
    atcoder: 'studio',
    codechef: 'companion'
  },
  customTemplates: {}
};

document.addEventListener('DOMContentLoaded', async () => {
  const { STANDARD_TEMPLATES, TEMPLATE_LANG_LABELS } = window.CFStudioTemplates;
  const langKeys = Object.keys(STANDARD_TEMPLATES);

  const elEnabled = document.getElementById('opt-enabled');
  const elShowTags = document.getElementById('opt-show-tags');
  const elStatementFont = document.getElementById('opt-statement-font');
  const elThemeCardsGrid = document.getElementById('theme-cards-grid');
  const elSettingsNav = document.getElementById('settings-nav');
  const elImportThemeBtn = document.getElementById('btn-import-theme');
  const elExportThemeBtn = document.getElementById('btn-export-theme');
  const elImportThemeFile = document.getElementById('input-import-theme');
  const elThemeMsg = document.getElementById('theme-msg');
  const elCustomThemesList = document.getElementById('custom-themes-list');
  const elFontSize = document.getElementById('opt-font-size');
  const elTabSize = document.getElementById('opt-tab-size');
  const elLayout = document.getElementById('opt-layout');
  const elCfKey = document.getElementById('opt-cf-key');
  const elCfSecret = document.getElementById('opt-cf-secret');
  const elCfConnect = document.getElementById('btn-cf-connect');
  const elCfDisconnect = document.getElementById('btn-cf-disconnect');
  const elCfAuthBadge = document.getElementById('cf-auth-badge');
  const elCfAuthMsg = document.getElementById('cf-auth-msg');
  const elAcHandle = document.getElementById('opt-ac-handle');
  const elAcConnect = document.getElementById('btn-ac-connect');
  const elAcDisconnect = document.getElementById('btn-ac-disconnect');
  const elAcAuthBadge = document.getElementById('ac-auth-badge');
  const elAcAuthMsg = document.getElementById('ac-auth-msg');
  const elCcHandle = document.getElementById('opt-cc-handle');
  const elCcConnect = document.getElementById('btn-cc-connect');
  const elCcDisconnect = document.getElementById('btn-cc-disconnect');
  const elCcAuthBadge = document.getElementById('cc-auth-badge');
  const elCcAuthMsg = document.getElementById('cc-auth-msg');
  const elModeCf = document.getElementById('opt-mode-cf');
  const elModeAc = document.getElementById('opt-mode-ac');
  const elModeCc = document.getElementById('opt-mode-cc');
  const elPaneWidth = document.getElementById('opt-pane-width');
  const elPaneWidthVal = document.getElementById('opt-pane-width-val');
  const elDefaultLang = document.getElementById('opt-default-lang');
  const elClearCache = document.getElementById('btn-clear-cache');
  const elExportData = document.getElementById('btn-export-data');
  const elImportData = document.getElementById('btn-import-data');
  const elImportFile = document.getElementById('input-import-file');
  const elEdAutocomplete = document.getElementById('opt-ed-autocomplete');
  const elEdCloseBrackets = document.getElementById('opt-ed-close-brackets');
  const elEdBracketMatch = document.getElementById('opt-ed-bracket-match');
  const elEdLineNumbers = document.getElementById('opt-ed-line-numbers');
  const elEdActiveLine = document.getElementById('opt-ed-active-line');
  const elEdFolding = document.getElementById('opt-ed-folding');
  const elEdLineWrap = document.getElementById('opt-ed-line-wrap');
  const elKeybindRun = document.getElementById('opt-keybind-run');
  const elKeybindSubmit = document.getElementById('opt-keybind-submit');
  const elResetKeybinds = document.getElementById('btn-reset-keybinds');
  const elKeybindMsg = document.getElementById('keybind-msg');
  const elTabs = document.getElementById('template-tabs');
  const elTemplateEditor = document.getElementById('template-editor');
  const elSaveTemplate = document.getElementById('btn-save-template');
  const elResetTemplate = document.getElementById('btn-reset-template');
  const elToast = document.getElementById('save-toast');

  const rawPrefs = await readPrefs();
  let dbTemplates = {};
  let customThemes = [];
  try {
    const [tplRes, themeRes] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'DB_GET_TEMPLATES' }),
      chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_THEMES' })
    ]);
    if (tplRes?.ok && tplRes.templates) dbTemplates = tplRes.templates;
    if (themeRes?.ok && Array.isArray(themeRes.themes)) customThemes = themeRes.themes;
  } catch {
    // ignore
  }
  let settings = {
    ...DEFAULT_SETTINGS,
    ...rawPrefs,
    customTemplates: { ...(rawPrefs.customTemplates || {}), ...dbTemplates }
  };

  let activeTemplateLang = 'cpp';
  let toastTimeout = null;
  let lastImportedThemeId = null;

  function showToast(msg = 'Saved') {
    elToast.textContent = msg;
    elToast.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      elToast.hidden = true;
    }, 1800);
  }

  const themesApi = window.CFStudioThemes;
  const isLightTheme = (t) => themesApi ? themesApi.isLightTheme(t, customThemes) : t === 'light';

  function applyTheme(theme) {
    if (themesApi) {
      themesApi.applyThemeToElement(document.body, themesApi.resolveTheme(theme, customThemes), 'studio');
    } else {
      document.body.dataset.theme = theme || 'dark';
    }
  }

  function renderThemeSelect() {
    renderThemeCards();
  }

  function renderThemeCards() {
    if (!themesApi || !elThemeCardsGrid) return;
    elThemeCardsGrid.replaceChildren();
    const activeId = themesApi.resolveTheme(settings.theme, customThemes).id;
    for (const t of [...themesApi.BUILTIN_THEMES, ...customThemes]) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `theme-card${t.id === activeId ? ' is-active' : ''}`;
      card.dataset.themeId = t.id;

      const preview = document.createElement('div');
      preview.className = 'theme-preview';
      preview.style.background = t.colors?.bg || '#282c34';

      const gutter = document.createElement('div');
      gutter.className = 'theme-preview-gutter';
      gutter.style.background = t.colors?.surface || '#21252b';

      const body = document.createElement('div');
      body.className = 'theme-preview-body';
      const lineSpecs = [
        ['68%', t.syntax?.keyword || t.colors?.accent || '#c678dd'],
        ['88%', t.syntax?.fn || t.colors?.accent || '#61afef'],
        ['52%', t.syntax?.str || t.colors?.green || '#98c379']
      ];
      for (const [w, color] of lineSpecs) {
        const line = document.createElement('div');
        line.className = 'theme-preview-line';
        line.style.width = w;
        line.style.background = color;
        body.appendChild(line);
      }
      preview.append(gutter, body);

      const meta = document.createElement('div');
      meta.className = 'theme-card-meta';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'theme-card-name';
      nameSpan.textContent = t.name;
      const modeSpan = document.createElement('span');
      modeSpan.className = 'theme-card-mode';
      modeSpan.textContent = t.mode;
      meta.append(nameSpan, modeSpan);

      card.append(preview, meta);
      card.addEventListener('click', async () => {
        await save({ theme: t.id });
        renderThemeCards();
        renderCustomThemesList();
      });
      elThemeCardsGrid.appendChild(card);
    }
  }

  // Sidebar navigation with hash deep-linking
  if (elSettingsNav) {
    const panels = Array.from(document.querySelectorAll('.settings-panels .panel'));
    const navButtons = Array.from(elSettingsNav.querySelectorAll('.nav-item'));
    const activateSection = (sectionId) => {
      const target = panels.some((p) => p.dataset.panel === sectionId) ? sectionId : 'appearance';
      for (const btn of navButtons) {
        btn.classList.toggle('is-active', btn.dataset.section === target);
      }
      for (const p of panels) {
        p.hidden = p.dataset.panel !== target;
      }
    };
    elSettingsNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item');
      if (!btn) return;
      const section = btn.dataset.section;
      activateSection(section);
      history.replaceState(null, '', `#${section}`);
    });
    const initialHash = window.location.hash.replace(/^#/, '');
    activateSection(initialHash || 'appearance');
  }

  function downloadThemeJson(themeObj) {
    if (!themesApi || !themeObj) return;
    const payload = themesApi.toExportableJson(themeObj);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${payload.id || 'theme'}.theme.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderCustomThemesList() {
    if (!elCustomThemesList) return;
    elCustomThemesList.replaceChildren();
    if (customThemes.length === 0) {
      elCustomThemesList.hidden = true;
      return;
    }
    elCustomThemesList.hidden = false;
    for (const t of customThemes) {
      const row = document.createElement('div');
      row.className = 'custom-theme-item';
      if (settings.theme === t.id) row.classList.add('is-active');
      if (lastImportedThemeId === t.id) row.classList.add('is-just-imported');

      const info = document.createElement('div');
      info.className = 'custom-theme-info';

      const swatches = document.createElement('div');
      swatches.className = 'custom-theme-swatches';
      for (const color of [t.colors?.bg, t.colors?.surface, t.colors?.accent, t.syntax?.keyword]) {
        if (!color) continue;
        const dot = document.createElement('span');
        dot.className = 'custom-theme-swatch';
        dot.style.background = color;
        swatches.appendChild(dot);
      }

      const nameEl = document.createElement('span');
      nameEl.className = 'custom-theme-name';
      nameEl.textContent = t.name;

      const modeEl = document.createElement('span');
      modeEl.className = 'custom-theme-mode';
      modeEl.textContent = t.mode;

      info.append(swatches, nameEl, modeEl);

      const btns = document.createElement('div');
      btns.className = 'custom-theme-btns';

      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'btn btn-secondary btn-xs';
      applyBtn.textContent = settings.theme === t.id ? 'Active' : 'Apply';
      applyBtn.addEventListener('click', async () => {
        await save({ theme: t.id }, `Theme: ${t.name}`);
        renderThemeSelect();
        renderCustomThemesList();
      });

      const expBtn = document.createElement('button');
      expBtn.type = 'button';
      expBtn.className = 'btn btn-secondary btn-xs';
      expBtn.textContent = 'Export';
      expBtn.addEventListener('click', () => {
        downloadThemeJson(t);
        showToast(`Exported ${t.name}`);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-secondary btn-xs';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        await chrome.runtime.sendMessage({ type: 'DB_DELETE_CUSTOM_THEME', id: t.id });
        customThemes = customThemes.filter((x) => x.id !== t.id);
        if (settings.theme === t.id) {
          await save({ theme: t.mode === 'light' ? 'light' : 'dark' }, `Deleted ${t.name}`);
        } else {
          showToast(`Deleted ${t.name}`);
        }
        renderThemeSelect();
        renderCustomThemesList();
      });

      btns.append(applyBtn, expBtn, delBtn);
      row.append(info, btns);
      elCustomThemesList.appendChild(row);
    }
  }

  async function save(partial, msg = 'Saved') {
    if (partial.theme) {
      if (isLightTheme(partial.theme)) partial.lastLightTheme = partial.theme;
      else partial.lastDarkTheme = partial.theme;
    }
    settings = { ...settings, ...partial };
    await writePrefs(settings);
    if (partial.theme) applyTheme(partial.theme);
    showToast(msg);
  }

  function getEffectiveTemplate(langKey) {
    const custom = settings.customTemplates?.[langKey];
    if (typeof custom === 'string' && custom.length > 0) return custom;
    return STANDARD_TEMPLATES[langKey] || '';
  }

  function renderTabs() {
    elTabs.replaceChildren();
    for (const key of langKeys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab-btn';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(key === activeTemplateLang));
      btn.textContent = TEMPLATE_LANG_LABELS[key] || key;
      if (key === activeTemplateLang) btn.classList.add('is-active');
      btn.addEventListener('click', () => {
        activeTemplateLang = key;
        renderTabs();
        elTemplateEditor.value = getEffectiveTemplate(key);
      });
      elTabs.appendChild(btn);
    }
  }

  // Hydrate controls
  renderThemeSelect();
  renderCustomThemesList();
  applyTheme(settings.theme);
  elEnabled.checked = settings.enabled;
  elShowTags.checked = settings.showTags;
  elFontSize.value = String(settings.fontSize);
  elTabSize.value = String(settings.tabSize);
  elLayout.value = settings.layout;
  const modes = settings.siteModes || DEFAULT_SETTINGS.siteModes;
  elModeCf.value = modes.codeforces || 'studio';
  elModeAc.value = modes.atcoder || 'studio';
  elModeCc.value = modes.codechef || 'companion';

  function saveSiteMode(site, mode) {
    const nextModes = {
      ...(settings.siteModes || DEFAULT_SETTINGS.siteModes),
      [site]: mode
    };
    save({ siteModes: nextModes });
  }
  elModeCf.addEventListener('change', () => saveSiteMode('codeforces', elModeCf.value));
  elModeAc.addEventListener('change', () => saveSiteMode('atcoder', elModeAc.value));
  elModeCc.addEventListener('change', () => saveSiteMode('codechef', elModeCc.value));

  async function refreshCfAuthStatus() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_CF_AUTH_STATUS' });
      if (res?.ok && res.configured) {
        elCfAuthBadge.textContent = res.handle
          ? `Connected (${res.handle})`
          : `Saved (${res.apiKeyPreview})`;
        elCfAuthBadge.classList.add('is-connected');
        elCfDisconnect.hidden = false;
        elCfKey.placeholder = `Saved: ${res.apiKeyPreview}`;
        elCfSecret.placeholder = '••••••••••••';
      } else {
        elCfAuthBadge.textContent = 'Not connected';
        elCfAuthBadge.classList.remove('is-connected');
        elCfDisconnect.hidden = true;
        elCfKey.placeholder = 'Paste your Codeforces API key';
        elCfSecret.placeholder = 'Paste your Codeforces API secret';
      }
    } catch {
      // ignore
    }
  }
  await refreshCfAuthStatus();
  elPaneWidth.value = String(settings.problemPaneWidth);
  elPaneWidthVal.textContent = `${settings.problemPaneWidth}%`;
  elDefaultLang.value = String(settings.defaultLanguageId);
  elEdAutocomplete.checked = settings.editorAutocomplete !== false;
  elEdCloseBrackets.checked = settings.editorCloseBrackets !== false;
  elEdBracketMatch.checked = settings.editorBracketMatching !== false;
  elEdLineNumbers.checked = settings.editorLineNumbers !== false;
  elEdActiveLine.checked = settings.editorActiveLine !== false;
  elEdFolding.checked = settings.editorCodeFolding !== false;
  elEdLineWrap.checked = Boolean(settings.editorLineWrap);

  function normalizeKeyName(key) {
    if (!key) return '';
    if (key === ' ') return 'Space';
    if (key.length === 1) return key.toUpperCase();
    return key;
  }

  function formatKeyEvent(e) {
    const k = normalizeKeyName(e.key);
    if (!k || k === 'Control' || k === 'Shift' || k === 'Alt' || k === 'Meta') return null;
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    parts.push(k);
    return parts.join('+');
  }

  function renderKeybinds() {
    elKeybindRun.textContent = settings.keybindRun || DEFAULT_SETTINGS.keybindRun;
    elKeybindSubmit.textContent = settings.keybindSubmit || DEFAULT_SETTINGS.keybindSubmit;
  }
  renderKeybinds();

  let activeRecorder = null;
  function stopRecording() {
    if (!activeRecorder) return;
    activeRecorder.btn.classList.remove('is-recording');
    activeRecorder = null;
    renderKeybinds();
  }

  function startRecording(key, btn) {
    if (activeRecorder && activeRecorder.btn === btn) {
      stopRecording();
      return;
    }
    stopRecording();
    activeRecorder = { key, btn };
    btn.classList.add('is-recording');
    btn.textContent = 'Press keys...';
    elKeybindMsg.hidden = true;
  }

  elKeybindRun.addEventListener('click', () => startRecording('keybindRun', elKeybindRun));
  elKeybindSubmit.addEventListener('click', () => startRecording('keybindSubmit', elKeybindSubmit));

  elResetKeybinds.addEventListener('click', () => {
    stopRecording();
    elKeybindMsg.hidden = true;
    save({
      keybindRun: DEFAULT_SETTINGS.keybindRun,
      keybindSubmit: DEFAULT_SETTINGS.keybindSubmit
    }, 'Shortcuts reset');
    renderKeybinds();
  });

  window.addEventListener('keydown', (e) => {
    if (!activeRecorder) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      stopRecording();
      return;
    }
    const combo = formatKeyEvent(e);
    if (!combo) return;
    const { key } = activeRecorder;
    const otherKey = key === 'keybindRun' ? 'keybindSubmit' : 'keybindRun';
    const otherVal = settings[otherKey] || DEFAULT_SETTINGS[otherKey];
    if (combo === otherVal) {
      elKeybindMsg.textContent = `"${combo}" is already assigned to the other action.`;
      elKeybindMsg.hidden = false;
      stopRecording();
      return;
    }
    elKeybindMsg.hidden = true;
    stopRecording();
    save({ [key]: combo }, `Shortcut saved: ${combo}`);
    renderKeybinds();
  }, true);

  renderTabs();
  elTemplateEditor.value = getEffectiveTemplate(activeTemplateLang);

  // Event listeners
  elEnabled.addEventListener('change', () => save({ enabled: elEnabled.checked }));
  elShowTags.addEventListener('change', () => save({ showTags: elShowTags.checked }));
  if (elStatementFont) {
    elStatementFont.value = settings.statementFont === 'serif' ? 'serif' : 'sans';
    elStatementFont.addEventListener('change', () => {
      save({ statementFont: elStatementFont.value === 'serif' ? 'serif' : 'sans' });
    });
  }

  elExportThemeBtn.addEventListener('click', () => {
    if (!themesApi) return;
    const activeObj = themesApi.resolveTheme(settings.theme, customThemes);
    downloadThemeJson(activeObj);
    showToast(`Exported ${activeObj.name}`);
  });

  elImportThemeBtn.addEventListener('click', () => {
    elImportThemeFile.value = '';
    elImportThemeFile.click();
  });

  elImportThemeFile.addEventListener('change', async () => {
    const file = elImportThemeFile.files?.[0];
    if (!file || !themesApi) return;
    elThemeMsg.hidden = true;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = themesApi.validateAndNormalizeTheme(parsed);
      if (!res.ok) {
        elThemeMsg.textContent = res.error;
        elThemeMsg.hidden = false;
        return;
      }
      const saveRes = await chrome.runtime.sendMessage({ type: 'DB_SAVE_CUSTOM_THEME', theme: res.theme });
      if (!saveRes?.ok) throw new Error(saveRes?.error || 'Failed to save theme.');
      customThemes = [...customThemes.filter((t) => t.id !== res.theme.id), res.theme];
      lastImportedThemeId = res.theme.id;
      await save({ theme: res.theme.id }, `Imported "${res.theme.name}"`);
      renderThemeSelect();
      renderCustomThemesList();
      setTimeout(() => { lastImportedThemeId = null; }, 500);
    } catch (err) {
      elThemeMsg.textContent = err?.message || 'Invalid theme JSON file.';
      elThemeMsg.hidden = false;
    }
  });
  elFontSize.addEventListener('change', () => {
    const val = Math.min(22, Math.max(11, Number(elFontSize.value) || 13.5));
    elFontSize.value = String(val);
    save({ fontSize: val });
  });
  elTabSize.addEventListener('change', () => save({ tabSize: Number(elTabSize.value) || 4 }));
  elLayout.addEventListener('change', () => save({ layout: elLayout.value }));

  elCfConnect.addEventListener('click', async () => {
    const apiKey = elCfKey.value.trim();
    const apiSecret = elCfSecret.value.trim();
    if (!apiKey || !apiSecret) {
      elCfAuthMsg.textContent = 'Enter both API Key and API Secret.';
      return;
    }
    elCfConnect.disabled = true;
    elCfAuthMsg.textContent = 'Verifying...';
    try {
      const res = await chrome.runtime.sendMessage({ type: 'SAVE_CF_AUTH', apiKey, apiSecret });
      if (!res?.ok) {
        elCfAuthMsg.textContent = res?.error || 'Verification failed.';
        return;
      }
      elCfKey.value = '';
      elCfSecret.value = '';
      elCfAuthMsg.textContent = res.message || 'Connected!';
      await refreshCfAuthStatus();
      showToast('API token saved');
    } catch (err) {
      elCfAuthMsg.textContent = err?.message || 'Failed to save API credentials.';
    } finally {
      elCfConnect.disabled = false;
    }
  });

  elCfDisconnect.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_CF_AUTH' });
    elCfAuthMsg.textContent = 'Disconnected.';
    await refreshCfAuthStatus();
    showToast('Disconnected');
  });

  async function refreshAtCoderStatus() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_ATCODER_STATUS' });
      if (res?.ok && res.handle) {
        elAcAuthBadge.textContent = `Connected (${res.handle})`;
        elAcAuthBadge.classList.add('is-connected');
        elAcDisconnect.hidden = false;
        elAcHandle.value = res.handle;
      } else {
        elAcAuthBadge.textContent = 'Not connected';
        elAcAuthBadge.classList.remove('is-connected');
        elAcDisconnect.hidden = true;
      }
    } catch {
      // ignore
    }
  }
  await refreshAtCoderStatus();

  elAcConnect.addEventListener('click', async () => {
    const handle = elAcHandle.value.trim();
    if (!handle) {
      elAcAuthMsg.textContent = 'Enter your AtCoder handle.';
      return;
    }
    elAcConnect.disabled = true;
    elAcAuthMsg.textContent = 'Syncing AtCoder...';
    try {
      const res = await chrome.runtime.sendMessage({ type: 'SAVE_ATCODER_HANDLE', handle });
      if (!res?.ok) {
        elAcAuthMsg.textContent = res?.error || 'Failed to sync AtCoder.';
        return;
      }
      elAcAuthMsg.textContent = res.message || 'Connected!';
      await refreshAtCoderStatus();
      showToast('AtCoder connected');
    } catch (err) {
      elAcAuthMsg.textContent = err?.message || 'AtCoder sync failed.';
    } finally {
      elAcConnect.disabled = false;
    }
  });

  elAcDisconnect.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_ATCODER_HANDLE' });
    elAcHandle.value = '';
    elAcAuthMsg.textContent = 'Disconnected.';
    await refreshAtCoderStatus();
    showToast('AtCoder disconnected');
  });

  async function refreshCodeChefStatus() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_CODECHEF_STATUS' });
      if (res?.ok && res.handle) {
        elCcAuthBadge.textContent = `Connected (${res.handle})`;
        elCcAuthBadge.classList.add('is-connected');
        elCcDisconnect.hidden = false;
        elCcHandle.value = res.handle;
      } else {
        elCcAuthBadge.textContent = 'Not connected';
        elCcAuthBadge.classList.remove('is-connected');
        elCcDisconnect.hidden = true;
      }
    } catch {
      // ignore
    }
  }
  await refreshCodeChefStatus();

  elCcConnect.addEventListener('click', async () => {
    const handle = elCcHandle.value.trim();
    if (!handle) {
      elCcAuthMsg.textContent = 'Enter your CodeChef handle.';
      return;
    }
    elCcConnect.disabled = true;
    elCcAuthMsg.textContent = 'Syncing CodeChef...';
    try {
      const res = await chrome.runtime.sendMessage({ type: 'SAVE_CODECHEF_HANDLE', handle });
      if (!res?.ok) {
        elCcAuthMsg.textContent = res?.error || 'Failed to sync CodeChef.';
        return;
      }
      elCcAuthMsg.textContent = res.message || 'Connected!';
      await refreshCodeChefStatus();
      showToast('CodeChef connected');
    } catch (err) {
      elCcAuthMsg.textContent = err?.message || 'CodeChef sync failed.';
    } finally {
      elCcConnect.disabled = false;
    }
  });

  elCcDisconnect.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_CODECHEF_HANDLE' });
    elCcHandle.value = '';
    elCcAuthMsg.textContent = 'Disconnected.';
    await refreshCodeChefStatus();
    showToast('CodeChef disconnected');
  });
  elPaneWidth.addEventListener('input', () => {
    elPaneWidthVal.textContent = `${elPaneWidth.value}%`;
  });
  elPaneWidth.addEventListener('change', () => save({ problemPaneWidth: Number(elPaneWidth.value) || 46 }));
  elDefaultLang.addEventListener('change', () => save({ defaultLanguageId: elDefaultLang.value }));
  elEdAutocomplete.addEventListener('change', () => save({ editorAutocomplete: elEdAutocomplete.checked }));
  elEdCloseBrackets.addEventListener('change', () => save({ editorCloseBrackets: elEdCloseBrackets.checked }));
  elEdBracketMatch.addEventListener('change', () => save({ editorBracketMatching: elEdBracketMatch.checked }));
  elEdLineNumbers.addEventListener('change', () => save({ editorLineNumbers: elEdLineNumbers.checked }));
  elEdActiveLine.addEventListener('change', () => save({ editorActiveLine: elEdActiveLine.checked }));
  elEdFolding.addEventListener('change', () => save({ editorCodeFolding: elEdFolding.checked }));
  elEdLineWrap.addEventListener('change', () => save({ editorLineWrap: elEdLineWrap.checked }));

  elSaveTemplate.addEventListener('click', async () => {
    const code = elTemplateEditor.value;
    settings.customTemplates = {
      ...(settings.customTemplates || {}),
      [activeTemplateLang]: code
    };
    await chrome.runtime.sendMessage({
      type: 'DB_SAVE_TEMPLATE',
      langKey: activeTemplateLang,
      code
    });
    showToast(`${TEMPLATE_LANG_LABELS[activeTemplateLang]} template saved`);
  });

  elResetTemplate.addEventListener('click', async () => {
    const nextTemplates = { ...(settings.customTemplates || {}) };
    delete nextTemplates[activeTemplateLang];
    settings.customTemplates = nextTemplates;
    elTemplateEditor.value = STANDARD_TEMPLATES[activeTemplateLang] || '';
    await chrome.runtime.sendMessage({
      type: 'DB_DELETE_TEMPLATE',
      langKey: activeTemplateLang
    });
    showToast(`Reset to standard ${TEMPLATE_LANG_LABELS[activeTemplateLang]} template`);
  });

  elExportData.addEventListener('click', async () => {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'DB_EXPORT_USER_DATA' });
      if (!res?.ok) throw new Error(res?.error || 'Export failed');
      const blob = new Blob([JSON.stringify(res.payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cf-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup exported');
    } catch {
      showToast('Export failed');
    }
  });

  elImportData.addEventListener('click', () => {
    elImportFile.value = '';
    elImportFile.click();
  });

  elImportFile.addEventListener('change', async () => {
    const file = elImportFile.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await chrome.runtime.sendMessage({ type: 'DB_IMPORT_USER_DATA', payload });
      if (!res?.ok) throw new Error(res?.error || 'Import failed');
      const [tplRes, themeRes] = await Promise.all([
        chrome.runtime.sendMessage({ type: 'DB_GET_TEMPLATES' }),
        chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_THEMES' })
      ]);
      if (tplRes?.ok) {
        settings.customTemplates = tplRes.templates || {};
        elTemplateEditor.value = getEffectiveTemplate(activeTemplateLang);
      }
      if (themeRes?.ok && Array.isArray(themeRes.themes)) {
        customThemes = themeRes.themes;
        renderThemeSelect();
        renderCustomThemesList();
        applyTheme(settings.theme);
      }
      showToast('Backup imported');
    } catch {
      showToast('Invalid backup file');
    }
  });

  elClearCache.addEventListener('click', async () => {
    elClearCache.disabled = true;
    try {
      await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
      showToast('Stats cache cleared');
    } catch {
      showToast('Failed to clear cache');
    } finally {
      elClearCache.disabled = false;
    }
  });
});
