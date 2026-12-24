const STORAGE_SETTINGS_KEY = 'cfStudioSettings';

const DEFAULT_SETTINGS = {
  enabled: true,
  theme: 'dark',
  defaultLanguageId: '91',
  showTags: false,
  layout: 'problem-left',
  problemPaneWidth: 46,
  fontSize: 13.5,
  tabSize: 4,
  editorAutocomplete: true,
  editorCloseBrackets: true,
  editorBracketMatching: true,
  editorLineNumbers: true,
  editorActiveLine: true,
  editorCodeFolding: true,
  editorLineWrap: false,
  customTemplates: {}
};

document.addEventListener('DOMContentLoaded', async () => {
  const { STANDARD_TEMPLATES, TEMPLATE_LANG_LABELS } = window.CFStudioTemplates;
  const langKeys = Object.keys(STANDARD_TEMPLATES);

  const elEnabled = document.getElementById('opt-enabled');
  const elShowTags = document.getElementById('opt-show-tags');
  const elTheme = document.getElementById('opt-theme');
  const elFontSize = document.getElementById('opt-font-size');
  const elTabSize = document.getElementById('opt-tab-size');
  const elLayout = document.getElementById('opt-layout');
  const elPaneWidth = document.getElementById('opt-pane-width');
  const elPaneWidthVal = document.getElementById('opt-pane-width-val');
  const elDefaultLang = document.getElementById('opt-default-lang');
  const elClearCache = document.getElementById('btn-clear-cache');
  const elEdAutocomplete = document.getElementById('opt-ed-autocomplete');
  const elEdCloseBrackets = document.getElementById('opt-ed-close-brackets');
  const elEdBracketMatch = document.getElementById('opt-ed-bracket-match');
  const elEdLineNumbers = document.getElementById('opt-ed-line-numbers');
  const elEdActiveLine = document.getElementById('opt-ed-active-line');
  const elEdFolding = document.getElementById('opt-ed-folding');
  const elEdLineWrap = document.getElementById('opt-ed-line-wrap');
  const elTabs = document.getElementById('template-tabs');
  const elTemplateEditor = document.getElementById('template-editor');
  const elSaveTemplate = document.getElementById('btn-save-template');
  const elResetTemplate = document.getElementById('btn-reset-template');
  const elToast = document.getElementById('save-toast');

  const stored = await chrome.storage.local.get(STORAGE_SETTINGS_KEY);
  let settings = {
    ...DEFAULT_SETTINGS,
    ...(stored[STORAGE_SETTINGS_KEY] || {}),
    customTemplates: { ...(stored[STORAGE_SETTINGS_KEY]?.customTemplates || {}) }
  };

  let activeTemplateLang = 'cpp';
  let toastTimeout = null;

  function showToast(msg = 'Saved') {
    elToast.textContent = msg;
    elToast.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      elToast.hidden = true;
    }, 1800);
  }

  function applyTheme(theme) {
    document.body.dataset.theme = theme === 'light' ? 'light' : 'dark';
  }

  async function save(partial, msg = 'Saved') {
    settings = { ...settings, ...partial };
    await chrome.storage.local.set({ [STORAGE_SETTINGS_KEY]: settings });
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
  applyTheme(settings.theme);
  elEnabled.checked = settings.enabled;
  elShowTags.checked = settings.showTags;
  elTheme.value = settings.theme;
  elFontSize.value = String(settings.fontSize);
  elTabSize.value = String(settings.tabSize);
  elLayout.value = settings.layout;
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

  renderTabs();
  elTemplateEditor.value = getEffectiveTemplate(activeTemplateLang);

  // Event listeners
  elEnabled.addEventListener('change', () => save({ enabled: elEnabled.checked }));
  elShowTags.addEventListener('change', () => save({ showTags: elShowTags.checked }));
  elTheme.addEventListener('change', () => save({ theme: elTheme.value }));
  elFontSize.addEventListener('change', () => {
    const val = Math.min(22, Math.max(11, Number(elFontSize.value) || 13.5));
    elFontSize.value = String(val);
    save({ fontSize: val });
  });
  elTabSize.addEventListener('change', () => save({ tabSize: Number(elTabSize.value) || 4 }));
  elLayout.addEventListener('change', () => save({ layout: elLayout.value }));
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
    const nextTemplates = {
      ...(settings.customTemplates || {}),
      [activeTemplateLang]: elTemplateEditor.value
    };
    await save({ customTemplates: nextTemplates }, `${TEMPLATE_LANG_LABELS[activeTemplateLang]} template saved`);
  });

  elResetTemplate.addEventListener('click', async () => {
    const nextTemplates = { ...(settings.customTemplates || {}) };
    delete nextTemplates[activeTemplateLang];
    elTemplateEditor.value = STANDARD_TEMPLATES[activeTemplateLang] || '';
    await save({ customTemplates: nextTemplates }, `Reset to standard ${TEMPLATE_LANG_LABELS[activeTemplateLang]} template`);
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
