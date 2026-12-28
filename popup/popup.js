const STORAGE_SETTINGS_KEY = 'cfStudioSettings';
const prefsStorage = chrome.storage?.sync || chrome.storage.local;

const DEFAULT_SETTINGS = {
  enabled: true,
  theme: 'dark',
  defaultLanguageId: '91',
  showTags: false
};

document.addEventListener('DOMContentLoaded', async () => {
  const toggleEnabled = document.getElementById('toggle-enabled');
  const toggleTags = document.getElementById('toggle-tags');
  const selectTheme = document.getElementById('select-theme');
  const themeSwatches = document.getElementById('theme-swatches');
  const selectLang = document.getElementById('select-lang');
  const btnOpenDashboard = document.getElementById('btn-open-dashboard');
  const btnOpenSettings = document.getElementById('btn-open-settings');
  const btnRefreshCache = document.getElementById('btn-refresh-cache');
  const statusMsg = document.getElementById('status-msg');
  const subtitleEl = document.getElementById('popup-subtitle');
  const platformBadge = document.getElementById('platform-badge');
  const platformDot = document.getElementById('platform-dot');

  const themesApi = window.CFStudioThemes;

  // Dynamically reflect the currently open tab's platform
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const detected = window.CFStudioPlatforms?.detectPlatformFromUrl(tab?.url || '');
    if (detected) {
      if (subtitleEl) subtitleEl.textContent = `Active on ${detected.name}`;
      if (platformBadge) {
        platformBadge.textContent = detected.shortCode;
        platformBadge.hidden = false;
      }
      if (platformDot && detected.accentHex) {
        platformDot.style.background = detected.accentHex;
      }
    }
  } catch {
    // keep default multi-platform subtitle
  }

  btnOpenDashboard.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
  });

  btnOpenSettings.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
  });

  let raw = {};
  try {
    const syncRes = await prefsStorage.get(STORAGE_SETTINGS_KEY);
    raw = syncRes[STORAGE_SETTINGS_KEY] || {};
  } catch {
    // fallback
  }
  if (Object.keys(raw).length === 0) {
    const localRes = await chrome.storage.local.get(STORAGE_SETTINGS_KEY);
    raw = localRes[STORAGE_SETTINGS_KEY] || {};
  }

  let customThemes = [];
  try {
    const themeRes = await chrome.runtime.sendMessage({ type: 'DB_GET_CUSTOM_THEMES' });
    customThemes = themeRes?.ok && Array.isArray(themeRes.themes) ? themeRes.themes : [];
  } catch {
    customThemes = [];
  }

  let settings = { ...DEFAULT_SETTINGS, ...raw };

  function applyActiveTheme(themeId) {
    if (!themesApi) return;
    const resolved = themesApi.resolveTheme(themeId, customThemes);
    themesApi.applyThemeToElement(document.documentElement, resolved, 'studio');
    if (themeSwatches) {
      for (const btn of themeSwatches.querySelectorAll('.swatch-btn')) {
        btn.classList.toggle('is-active', btn.dataset.themeId === resolved.id);
      }
    }
  }

  function populateThemes() {
    if (!themesApi) return;
    const allThemes = [...themesApi.BUILTIN_THEMES, ...customThemes];
    selectTheme.innerHTML = '';
    for (const t of allThemes) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.builtin ? t.name : `${t.name} (Custom)`;
      selectTheme.appendChild(opt);
    }
    if (themeSwatches) {
      themeSwatches.innerHTML = '';
      for (const t of themesApi.BUILTIN_THEMES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn';
        btn.dataset.themeId = t.id;
        btn.title = t.name;
        btn.setAttribute('aria-label', `Switch theme to ${t.name}`);
        btn.style.background = t.colors.bg;
        const dot = document.createElement('span');
        dot.className = 'swatch-accent';
        dot.style.background = t.colors.accent;
        btn.appendChild(dot);
        btn.addEventListener('click', () => {
          selectTheme.value = t.id;
          applyActiveTheme(t.id);
          save({ theme: t.id });
        });
        themeSwatches.appendChild(btn);
      }
    }
  }

  populateThemes();
  toggleEnabled.checked = settings.enabled;
  toggleTags.checked = settings.showTags;
  selectTheme.value = settings.theme;
  selectLang.value = String(settings.defaultLanguageId);
  applyActiveTheme(settings.theme);

  async function save(partial) {
    settings = { ...settings, ...partial };
    const { customTemplates: _ignored, ...smallPrefs } = settings;
    try {
      await prefsStorage.set({ [STORAGE_SETTINGS_KEY]: smallPrefs });
    } catch {
      await chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: smallPrefs });
    }
  }

  toggleEnabled.addEventListener('change', () => save({ enabled: toggleEnabled.checked }));
  toggleTags.addEventListener('change', () => save({ showTags: toggleTags.checked }));
  selectTheme.addEventListener('change', () => {
    applyActiveTheme(selectTheme.value);
    save({ theme: selectTheme.value });
  });
  selectLang.addEventListener('change', () => save({ defaultLanguageId: selectLang.value }));

  btnRefreshCache.addEventListener('click', async () => {
    btnRefreshCache.disabled = true;
    statusMsg.textContent = 'Clearing cache...';
    try {
      await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
      statusMsg.textContent = 'Cache cleared.';
    } catch (err) {
      statusMsg.textContent = err?.message || 'Failed to clear cache.';
    } finally {
      btnRefreshCache.disabled = false;
    }
  });
});
