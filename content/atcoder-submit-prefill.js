// CP Studio — Optional one-shot pre-fill helper for AtCoder's native Submit page.
// Never interacts with, hides, or modifies Cloudflare Turnstile — the user completes
// verification and presses Submit directly on AtCoder's page.

(() => {
  const PENDING_KEY = 'cfStudioPendingAtCoderSubmit';
  const MAX_AGE_MS = 3 * 60 * 1000;

  async function run() {
    let pending = null;
    try {
      const res = await chrome.storage.local.get(PENDING_KEY);
      pending = res[PENDING_KEY] || null;
    } catch {
      return;
    }
    if (!pending || typeof pending !== 'object') return;
    if (Date.now() - (pending.createdAt || 0) > MAX_AGE_MS) {
      chrome.storage.local.remove(PENDING_KEY).catch(() => {});
      return;
    }

    const m = window.location.pathname.match(/^\/contests\/([^/]+)\/submit/);
    if (!m || m[1] !== pending.contestId) return;

    // Consume immediately so a manual refresh won't overwrite edits
    chrome.storage.local.remove(PENDING_KEY).catch(() => {});

    // 1. Select task if present
    const taskSelect = document.querySelector('select[name="data.TaskScreenName"]');
    if (taskSelect && pending.taskScreenName) {
      const hasTask = Array.from(taskSelect.options).some((o) => o.value === pending.taskScreenName);
      if (hasTask) {
        taskSelect.value = pending.taskScreenName;
        taskSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    // 2. Select language if present
    const langSelect = document.querySelector('select[name="data.LanguageId"]');
    if (langSelect && pending.languageId) {
      const hasLang = Array.from(langSelect.options).some((o) => o.value === String(pending.languageId));
      if (hasLang) {
        langSelect.value = String(pending.languageId);
        langSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    // 3. Populate source code (switch to plain textarea if Ace editor is hiding it)
    const plainTextarea = document.querySelector('textarea[name="sourceCode"], #plain-textarea');
    const toggleBtn = document.querySelector('.btn-toggle-editor');
    if (plainTextarea && typeof pending.sourceCode === 'string') {
      const isHidden =
        plainTextarea.offsetParent === null ||
        window.getComputedStyle(plainTextarea).display === 'none';
      if (isHidden && toggleBtn) {
        toggleBtn.click();
      }
      plainTextarea.value = pending.sourceCode;
      plainTextarea.dispatchEvent(new Event('input', { bubbles: true }));
      plainTextarea.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // 4. Show a subtle non-intrusive status banner above the form (never touching Turnstile)
    const form = document.querySelector('form.form-horizontal, form[action*="/submit"]');
    if (form && !document.getElementById('cfs-ac-prefill-note')) {
      const note = document.createElement('div');
      note.id = 'cfs-ac-prefill-note';
      note.textContent =
        'CP Studio pre-filled your code and language. Complete verification below and click Submit.';
      note.style.cssText =
        'margin:0 0 12px;padding:8px 12px;border-radius:6px;background:rgba(44,187,93,0.12);border:1px solid rgba(44,187,93,0.38);color:#1f6f3b;font-size:13px;font-weight:500;';
      form.parentElement?.insertBefore(note, form);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
})();
