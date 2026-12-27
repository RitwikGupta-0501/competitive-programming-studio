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
  const selectLang = document.getElementById('select-lang');
  const btnOpenDashboard = document.getElementById('btn-open-dashboard');
  const btnOpenSettings = document.getElementById('btn-open-settings');
  const btnRefreshCache = document.getElementById('btn-refresh-cache');
  const statusMsg = document.getElementById('status-msg');
  const subtitleEl = document.getElementById('popup-subtitle');

  // Dynamically reflect the currently open tab's platform
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const detected = window.CFStudioPlatforms?.detectPlatformFromUrl(tab?.url || '');
    if (detected && subtitleEl) {
      subtitleEl.textContent = `Zero-server ${detected.name} UI`;
    }
  } catch {
    // keep default multi-platform subtitle
  }

  btnOpenDashboard.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
  });

  btnOpenSettings.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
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
  let settings = { ...DEFAULT_SETTINGS, ...raw };

  toggleEnabled.checked = settings.enabled;
  toggleTags.checked = settings.showTags;
  selectTheme.value = settings.theme;
  selectLang.value = String(settings.defaultLanguageId);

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
  selectTheme.addEventListener('change', () => save({ theme: selectTheme.value }));
  selectLang.addEventListener('change', () => save({ defaultLanguageId: selectLang.value }));

  btnRefreshCache.addEventListener('click', async () => {
    btnRefreshCache.disabled = true;
    statusMsg.textContent = 'Clearing cache...';
    try {
      await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
      statusMsg.textContent = 'Cache cleared. Next problem page will refetch stats.';
    } catch (err) {
      statusMsg.textContent = err?.message || 'Failed to clear cache.';
    } finally {
      btnRefreshCache.disabled = false;
    }
  });
});
