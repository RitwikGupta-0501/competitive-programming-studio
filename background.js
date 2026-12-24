if (typeof importScripts === 'function' && !globalThis.CFStudioDB) {
  importScripts('db.js');
}

const DB = globalThis.CFStudioDB;
const PROBLEM_CACHE_TS_KEY = 'cfStudioProblemStatsTs';
const MIGRATION_FLAG_KEY = 'cfStudioMigratedToIDB_v1';
const LEGACY_SETTINGS_KEY = 'cfStudioSettings';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

chrome.runtime.onInstalled.addListener(() => {
  ensureMigrated().catch(() => {});
});

async function ensureMigrated() {
  const stored = await chrome.storage.local.get([MIGRATION_FLAG_KEY]);
  if (stored[MIGRATION_FLAG_KEY]) return;

  const allLocal = await chrome.storage.local.get(null);
  const drafts = [];
  const timers = [];
  const templates = [];

  for (const [key, value] of Object.entries(allLocal)) {
    if (key.startsWith('cfStudioDraft:') && value && typeof value === 'object') {
      const problemId = key.slice('cfStudioDraft:'.length);
      const id = DB.makeProblemKey('codeforces', problemId);
      drafts.push({
        id,
        platform: 'codeforces',
        problemId,
        code: value.code || '',
        languageId: value.languageId || '91',
        byLang: value.byLang || {},
        dirtyByLang: value.dirtyByLang || {},
        updatedAt: value.updatedAt || Date.now()
      });
    } else if (key.startsWith('cfStudioTimer:') && value && typeof value === 'object') {
      const problemId = key.slice('cfStudioTimer:'.length);
      const id = DB.makeProblemKey('codeforces', problemId);
      timers.push({
        id,
        platform: 'codeforces',
        problemId,
        elapsedSec: Number(value.elapsedSec) || 0,
        running: Boolean(value.running),
        lastStartedAt: value.lastStartedAt || null,
        updatedAt: Date.now()
      });
    }
  }

  // Copy customTemplates out of chrome.storage settings into IndexedDB
  const legacySettings = allLocal[LEGACY_SETTINGS_KEY];
  if (legacySettings?.customTemplates && typeof legacySettings.customTemplates === 'object') {
    for (const [langKey, code] of Object.entries(legacySettings.customTemplates)) {
      if (typeof code === 'string' && code.length > 0) {
        templates.push({ langKey, code, updatedAt: Date.now() });
      }
    }
  }

  if (drafts.length > 0) await DB.bulkPut('drafts', drafts);
  if (timers.length > 0) await DB.bulkPut('timeSpent', timers);
  if (templates.length > 0) await DB.bulkPut('templates', templates);

  await chrome.storage.local.set({ [MIGRATION_FLAG_KEY]: true });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      await ensureMigrated();

      const type = message?.type;

      if (type === 'OPEN_OPTIONS') {
        await chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
        return;
      }

      if (type === 'GET_PROBLEM_STATS') {
        const problemId = `${message.contestId}${message.index}`;
        const stats = await getProblemStats(problemId, Boolean(message.forceRefresh));
        sendResponse({ ok: true, stats });
        return;
      }

      if (type === 'CLEAR_CACHE') {
        await DB.clearCache();
        await chrome.storage.local.remove([PROBLEM_CACHE_TS_KEY, 'cfStudioProblemStats']);
        sendResponse({ ok: true });
        return;
      }

      if (type === 'GET_LATEST_SUBMISSION') {
        const data = await fetchLatestSubmission(message.handle, message.contestId, message.index);
        sendResponse({ ok: true, submission: data });
        return;
      }

      // --- User Data (IndexedDB, namespaced keys like "codeforces:1850A") ---
      if (type === 'DB_GET_DRAFT') {
        const key = DB.makeProblemKey(message.platform, message.problemId);
        const draft = await DB.get('drafts', key);
        sendResponse({ ok: true, draft });
        return;
      }

      if (type === 'DB_SAVE_DRAFT') {
        const platform = message.platform || 'codeforces';
        const problemId = String(message.problemId || '');
        const key = DB.makeProblemKey(platform, problemId);
        const record = {
          id: key,
          platform,
          problemId,
          code: message.draft?.code ?? '',
          languageId: String(message.draft?.languageId ?? '91'),
          byLang: message.draft?.byLang || {},
          dirtyByLang: message.draft?.dirtyByLang || {},
          updatedAt: Date.now()
        };
        await DB.put('drafts', record);
        sendResponse({ ok: true, draft: record });
        return;
      }

      if (type === 'DB_GET_TIMER') {
        const key = DB.makeProblemKey(message.platform, message.problemId);
        const timer = await DB.get('timeSpent', key);
        sendResponse({ ok: true, timer });
        return;
      }

      if (type === 'DB_SAVE_TIMER') {
        const platform = message.platform || 'codeforces';
        const problemId = String(message.problemId || '');
        const key = DB.makeProblemKey(platform, problemId);
        const record = {
          id: key,
          platform,
          problemId,
          elapsedSec: Number(message.timer?.elapsedSec) || 0,
          running: Boolean(message.timer?.running),
          lastStartedAt: message.timer?.lastStartedAt || null,
          updatedAt: Date.now()
        };
        await DB.put('timeSpent', record);
        sendResponse({ ok: true, timer: record });
        return;
      }

      if (type === 'DB_GET_NOTE') {
        const key = DB.makeProblemKey(message.platform, message.problemId);
        const note = await DB.get('notes', key);
        sendResponse({ ok: true, note });
        return;
      }

      if (type === 'DB_SAVE_NOTE') {
        const platform = message.platform || 'codeforces';
        const problemId = String(message.problemId || '');
        const key = DB.makeProblemKey(platform, problemId);
        const record = {
          id: key,
          platform,
          problemId,
          text: String(message.text ?? ''),
          updatedAt: Date.now()
        };
        await DB.put('notes', record);
        sendResponse({ ok: true, note: record });
        return;
      }

      if (type === 'DB_GET_BOOKMARK') {
        const key = DB.makeProblemKey(message.platform, message.problemId);
        const bookmark = await DB.get('bookmarks', key);
        sendResponse({ ok: true, bookmark });
        return;
      }

      if (type === 'DB_SET_BOOKMARK') {
        const platform = message.platform || 'codeforces';
        const problemId = String(message.problemId || '');
        const key = DB.makeProblemKey(platform, problemId);
        const existing = (await DB.get('bookmarks', key)) || {};
        const record = {
          id: key,
          platform,
          problemId,
          status: message.status ?? existing.status ?? 'unsolved',
          bookmarked: message.bookmarked ?? existing.bookmarked ?? false,
          updatedAt: Date.now()
        };
        await DB.put('bookmarks', record);
        sendResponse({ ok: true, bookmark: record });
        return;
      }

      if (type === 'DB_GET_TEMPLATES') {
        const rows = await DB.getAll('templates');
        const map = {};
        for (const r of rows) {
          if (r?.langKey && typeof r.code === 'string') {
            map[r.langKey] = r.code;
          }
        }
        sendResponse({ ok: true, templates: map });
        return;
      }

      if (type === 'DB_SAVE_TEMPLATE') {
        const langKey = String(message.langKey || '');
        if (!langKey) throw new Error('Missing template langKey');
        await DB.put('templates', {
          langKey,
          code: String(message.code ?? ''),
          updatedAt: Date.now()
        });
        sendResponse({ ok: true });
        return;
      }

      if (type === 'DB_DELETE_TEMPLATE') {
        const langKey = String(message.langKey || '');
        if (!langKey) throw new Error('Missing template langKey');
        await DB.del('templates', langKey);
        sendResponse({ ok: true });
        return;
      }

      if (type === 'DB_EXPORT_USER_DATA') {
        const payload = await DB.exportUserData();
        sendResponse({ ok: true, payload });
        return;
      }

      if (type === 'DB_IMPORT_USER_DATA') {
        const counts = await DB.importUserData(message.payload);
        sendResponse({ ok: true, counts });
        return;
      }

      if (type === 'DB_STATS_SUMMARY') {
        const summary = {};
        for (const s of [...DB.USER_STORES, ...DB.CACHE_STORES]) {
          summary[s] = await DB.count(s);
        }
        sendResponse({ ok: true, summary });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type' });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true; // keep channel open for async response
});

async function getProblemStats(problemId, forceRefresh = false) {
  const key = DB.makeProblemKey('codeforces', problemId);
  const stored = await chrome.storage.local.get([PROBLEM_CACHE_TS_KEY]);
  const ts = stored[PROBLEM_CACHE_TS_KEY] || 0;
  const cachedCount = await DB.count('problems');
  const isFresh = cachedCount > 0 && Date.now() - ts < CACHE_TTL_MS;

  if (isFresh && !forceRefresh) {
    return DB.get('problems', key);
  }

  const res = await fetch('https://codeforces.com/api/problemset.problems');
  if (!res.ok) {
    const existing = await DB.get('problems', key);
    if (existing) return existing;
    throw new Error(`Codeforces API returned HTTP ${res.status}`);
  }

  const json = await res.json();
  if (json.status !== 'OK' || !json.result) {
    const existing = await DB.get('problems', key);
    if (existing) return existing;
    throw new Error(json.comment || 'Invalid Codeforces API response');
  }

  const recordsMap = new Map();
  const { problems = [], problemStatistics = [] } = json.result;

  for (const p of problems) {
    const rawId = `${p.contestId}${p.index}`;
    const namespaced = DB.makeProblemKey('codeforces', rawId);
    recordsMap.set(namespaced, {
      id: namespaced,
      platform: 'codeforces',
      problemId: rawId,
      name: p.name || '',
      rating: p.rating ?? null,
      tags: Array.isArray(p.tags) ? p.tags : [],
      solvedCount: null
    });
  }

  for (const s of problemStatistics) {
    const rawId = `${s.contestId}${s.index}`;
    const namespaced = DB.makeProblemKey('codeforces', rawId);
    const existing = recordsMap.get(namespaced);
    if (existing) {
      existing.solvedCount = s.solvedCount ?? null;
    } else {
      recordsMap.set(namespaced, {
        id: namespaced,
        platform: 'codeforces',
        problemId: rawId,
        name: '',
        rating: null,
        tags: [],
        solvedCount: s.solvedCount ?? null
      });
    }
  }

  await DB.bulkPut('problems', Array.from(recordsMap.values()));
  await chrome.storage.local.set({ [PROBLEM_CACHE_TS_KEY]: Date.now() });

  return recordsMap.get(key) || null;
}

async function fetchLatestSubmission(handle, contestId, index) {
  if (!handle) throw new Error('Could not detect Codeforces handle.');
  const url = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=10`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} while polling user.status`);
  const json = await res.json();
  if (json.status !== 'OK' || !Array.isArray(json.result)) {
    throw new Error(json.comment || 'Failed to read submissions');
  }

  const targetContest = String(contestId);
  const targetIndex = String(index).toUpperCase();

  const match = json.result.find((sub) => {
    const p = sub.problem || {};
    return String(p.contestId) === targetContest && String(p.index).toUpperCase() === targetIndex;
  });

  return match || json.result[0] || null;
}
