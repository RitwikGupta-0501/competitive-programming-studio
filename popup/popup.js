const STORAGE_SETTINGS_KEY = 'cfStudioSettings';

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
  const btnOpenSettings = document.getElementById('btn-open-settings');
  const btnRefreshCache = document.getElementById('btn-refresh-cache');
  const statusMsg = document.getElementById('status-msg');

  btnOpenSettings.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  const stored = await chrome.storage.local.get(STORAGE_SETTINGS_KEY);
  let settings = { ...DEFAULT_SETTINGS, ...(stored[STORAGE_SETTINGS_KEY] || {}) };

  toggleEnabled.checked = settings.enabled;
  toggleTags.checked = settings.showTags;
  selectTheme.value = settings.theme;
  selectLang.value = String(settings.defaultLanguageId);

  async function save(partial) {
    settings = { ...settings, ...partial };
    await chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: settings });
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
