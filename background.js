if (typeof importScripts === 'function' && !globalThis.CFStudioUtils) {
  importScripts('shared/utils.js');
}
if (typeof importScripts === 'function' && !globalThis.CFStudioDB) {
  importScripts('db.js');
}
if (typeof importScripts === 'function' && !globalThis.CFStudioAtCoder) {
  importScripts('providers/atcoder.js');
}
if (typeof importScripts === 'function' && !globalThis.CFStudioCodeChef) {
  importScripts('providers/codechef.js');
}

const Utils = globalThis.CFStudioUtils;
const DB = globalThis.CFStudioDB;
const AtCoder = globalThis.CFStudioAtCoder;
const CodeChef = globalThis.CFStudioCodeChef;
const PROBLEM_CACHE_TS_KEY = 'cfStudioProblemStatsTs';
const DETECTED_HANDLE_KEY = 'cfStudioDetectedHandle';
const CF_AUTH_KEY = 'cfStudioCfAuth';
const ATCODER_HANDLE_KEY = 'cfStudioAtCoderHandle';
const CODECHEF_HANDLE_KEY = 'cfStudioCodeChefHandle';
const MIGRATION_FLAG_KEY = 'cfStudioMigratedToIDB_v1';
const LEGACY_SETTINGS_KEY = 'cfStudioSettings';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const PROFILE_TTL_MS = 15 * 60 * 1000; // 15 minutes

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
        const url = chrome.runtime.getURL('options/options.html');
        await chrome.tabs.create({ url });
        sendResponse({ ok: true });
        return;
      }

      if (type === 'OPEN_DASHBOARD') {
        const url = chrome.runtime.getURL('dashboard/dashboard.html');
        await chrome.tabs.create({ url });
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

      if (type === 'GET_PROBLEM_SUBMISSIONS') {
        const key = DB.makeProblemKey(message.platform || 'codeforces', message.problemId);
        const all = await DB.getAllByIndex('submissions', 'problemKey', key);
        const sorted = all
          .sort((a, b) => (b.creationTimeSeconds || 0) - (a.creationTimeSeconds || 0))
          .slice(0, 15);
        sendResponse({ ok: true, submissions: sorted });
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
          pausedForSubmit: Boolean(message.timer?.pausedForSubmit),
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

      if (type === 'DB_GET_CUSTOM_THEMES') {
        const themes = await DB.getAll('themes');
        sendResponse({ ok: true, themes });
        return;
      }

      if (type === 'DB_SAVE_CUSTOM_THEME') {
        const theme = message.theme;
        if (!theme || typeof theme !== 'object' || !theme.id || !theme.name) {
          throw new Error('Invalid custom theme payload');
        }
        const record = {
          ...theme,
          id: String(theme.id),
          builtin: false,
          updatedAt: Date.now()
        };
        await DB.put('themes', record);
        sendResponse({ ok: true, theme: record });
        return;
      }

      if (type === 'DB_DELETE_CUSTOM_THEME') {
        const id = String(message.id || '');
        if (!id) throw new Error('Missing theme id');
        await DB.del('themes', id);
        sendResponse({ ok: true });
        return;
      }

      if (type === 'DB_GET_CUSTOM_TESTS') {
        const key = DB.makeProblemKey(message.platform, message.problemId);
        const row = await DB.get('customTests', key);
        sendResponse({ ok: true, tests: Array.isArray(row?.tests) ? row.tests : [] });
        return;
      }

      if (type === 'DB_SAVE_CUSTOM_TESTS') {
        const platform = message.platform || 'codeforces';
        const problemId = String(message.problemId || '');
        const key = DB.makeProblemKey(platform, problemId);
        const tests = Array.isArray(message.tests) ? message.tests : [];
        if (tests.length === 0) {
          await DB.del('customTests', key);
          sendResponse({ ok: true, tests: [] });
          return;
        }
        const record = {
          id: key,
          platform,
          problemId,
          tests,
          updatedAt: Date.now()
        };
        await DB.put('customTests', record);
        sendResponse({ ok: true, tests });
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

      if (type === 'DB_GET_DASHBOARD_USER_DATA') {
        const [notes, bookmarks, timeSpent, ratings] = await Promise.all([
          DB.getAll('notes'),
          DB.getAll('bookmarks'),
          DB.getAll('timeSpent'),
          DB.getAll('ratings')
        ]);
        const neededIds = new Set();
        for (const row of [...notes, ...bookmarks, ...timeSpent]) {
          if (row?.id) neededIds.add(row.id);
        }
        for (const r of ratings) {
          for (const id of r?.analytics?.solvedProblemIds || []) neededIds.add(id);
          for (const id of r?.analytics?.attemptedProblemIds || []) neededIds.add(id);
        }
        const problems = [];
        for (const id of neededIds) {
          const p = await DB.get('problems', id);
          if (p) problems.push(p);
        }
        sendResponse({ ok: true, notes, bookmarks, timeSpent, problems });
        return;
      }

      if (type === 'SET_DETECTED_HANDLE') {
        const handle = String(message.handle || '').trim();
        if (handle) {
          await chrome.storage.local.set({ [DETECTED_HANDLE_KEY]: handle });
        }
        sendResponse({ ok: true });
        return;
      }

      if (type === 'GET_ACTIVE_HANDLE') {
        const handle = await resolveActiveHandle(message.handle);
        sendResponse({ ok: true, handle });
        return;
      }

      if (type === 'GET_CF_AUTH_STATUS') {
        const stored = await chrome.storage.local.get([CF_AUTH_KEY, DETECTED_HANDLE_KEY]);
        const auth = stored[CF_AUTH_KEY];
        const key = auth?.apiKey || '';
        sendResponse({
          ok: true,
          configured: Boolean(key && auth?.apiSecret),
          apiKeyPreview: key ? `${key.slice(0, 4)}…${key.slice(-4)}` : '',
          handle: stored[DETECTED_HANDLE_KEY] || null
        });
        return;
      }

      if (type === 'SAVE_CF_AUTH') {
        const apiKey = String(message.apiKey || '').trim();
        const apiSecret = String(message.apiSecret || '').trim();
        if (!apiKey || !apiSecret) {
          sendResponse({ ok: false, error: 'Both API Key and API Secret are required.' });
          return;
        }
        const stored = await chrome.storage.local.get([DETECTED_HANDLE_KEY]);
        const handle = String(stored[DETECTED_HANDLE_KEY] || '').trim();
        if (!handle) {
          // Save credentials even if user hasn't visited a CF problem page yet
          await chrome.storage.local.set({ [CF_AUTH_KEY]: { apiKey, apiSecret, verifiedAt: null } });
          sendResponse({
            ok: true,
            verified: false,
            message: 'Credentials saved. Open any Codeforces page while logged in to link and verify your handle.'
          });
          return;
        }

        // Verify by making a signed user.info request for the logged-in handle
        const verifyUrl = await buildSignedCfUrl('user.info', { handles: handle }, { apiKey, apiSecret });
        const verifyRes = await fetch(verifyUrl);
        const verifyJson = await verifyRes.json().catch(() => null);
        if (!verifyRes.ok || verifyJson?.status !== 'OK') {
          sendResponse({
            ok: false,
            error: verifyJson?.comment || `API verification failed (HTTP ${verifyRes.status}). Check your Key & Secret.`
          });
          return;
        }

        await chrome.storage.local.set({
          [CF_AUTH_KEY]: { apiKey, apiSecret, verifiedAt: Date.now() }
        });
        sendResponse({
          ok: true,
          verified: true,
          handle: verifyJson.result?.[0]?.handle || handle,
          message: `Verified & connected as ${verifyJson.result?.[0]?.handle || handle}.`
        });
        return;
      }

      if (type === 'CLEAR_CF_AUTH') {
        await chrome.storage.local.remove([CF_AUTH_KEY]);
        sendResponse({ ok: true });
        return;
      }

      if (type === 'GET_ATCODER_STATUS') {
        const stored = await chrome.storage.local.get([ATCODER_HANDLE_KEY]);
        sendResponse({ ok: true, handle: stored[ATCODER_HANDLE_KEY] || null });
        return;
      }

      if (type === 'SAVE_ATCODER_HANDLE') {
        const handle = String(message.handle || '').trim();
        if (!handle) {
          sendResponse({ ok: false, error: 'AtCoder handle is required.' });
          return;
        }
        try {
          const analytics = await getOrSyncAtCoderAnalytics(handle, true);
          await chrome.storage.local.set({ [ATCODER_HANDLE_KEY]: handle });
          sendResponse({
            ok: true,
            handle,
            solvedCount: analytics.solvedCount,
            message: `Connected AtCoder (${handle}): ${analytics.solvedCount} solved.`
          });
        } catch (err) {
          sendResponse({ ok: false, error: err?.message || 'Failed to fetch AtCoder data.' });
        }
        return;
      }

      if (type === 'CLEAR_ATCODER_HANDLE') {
        await chrome.storage.local.remove([ATCODER_HANDLE_KEY]);
        sendResponse({ ok: true });
        return;
      }

      if (type === 'GET_CODECHEF_STATUS') {
        const stored = await chrome.storage.local.get([CODECHEF_HANDLE_KEY]);
        sendResponse({ ok: true, handle: stored[CODECHEF_HANDLE_KEY] || null });
        return;
      }

      if (type === 'SAVE_CODECHEF_HANDLE') {
        const handle = String(message.handle || '').trim();
        if (!handle) {
          sendResponse({ ok: false, error: 'CodeChef handle is required.' });
          return;
        }
        try {
          const analytics = await getOrSyncCodeChefAnalytics(handle, true);
          await chrome.storage.local.set({ [CODECHEF_HANDLE_KEY]: handle });
          sendResponse({
            ok: true,
            handle,
            solvedCount: analytics.solvedCount,
            message: `Connected CodeChef (${handle}): ${analytics.solvedCount} solved.`
          });
        } catch (err) {
          sendResponse({ ok: false, error: err?.message || 'Failed to fetch CodeChef profile.' });
        }
        return;
      }

      if (type === 'CLEAR_CODECHEF_HANDLE') {
        await chrome.storage.local.remove([CODECHEF_HANDLE_KEY]);
        sendResponse({ ok: true });
        return;
      }

      if (type === 'SYNC_CODECHEF_PROFILE' || type === 'GET_CODECHEF_ANALYTICS') {
        const stored = await chrome.storage.local.get([CODECHEF_HANDLE_KEY]);
        const handle = String(stored[CODECHEF_HANDLE_KEY] || '').trim();
        if (!handle) {
          sendResponse({
            ok: false,
            needsAuth: true,
            error: 'Connect your CodeChef handle in Settings to sync CodeChef analytics.'
          });
          return;
        }
        const analytics = await getOrSyncCodeChefAnalytics(
          handle,
          type === 'SYNC_CODECHEF_PROFILE' || Boolean(message.forceRefresh)
        );
        sendResponse({ ok: true, analytics });
        return;
      }

      if (type === 'SYNC_ATCODER_PROFILE' || type === 'GET_ATCODER_ANALYTICS') {
        const stored = await chrome.storage.local.get([ATCODER_HANDLE_KEY]);
        const handle = String(stored[ATCODER_HANDLE_KEY] || '').trim();
        if (!handle) {
          sendResponse({
            ok: false,
            needsAuth: true,
            error: 'Connect your AtCoder handle in Settings to sync AtCoder analytics.'
          });
          return;
        }
        const analytics = await getOrSyncAtCoderAnalytics(
          handle,
          type === 'SYNC_ATCODER_PROFILE' || Boolean(message.forceRefresh)
        );
        sendResponse({ ok: true, analytics });
        return;
      }

      if (type === 'GET_COMBINED_ANALYTICS') {
        const forceRefresh = Boolean(message.forceRefresh);
        const stored = await chrome.storage.local.get([
          CF_AUTH_KEY,
          DETECTED_HANDLE_KEY,
          ATCODER_HANDLE_KEY,
          CODECHEF_HANDLE_KEY
        ]);
        const cfAuth = stored[CF_AUTH_KEY];
        const cfHandle = String(stored[DETECTED_HANDLE_KEY] || '').trim();
        const acHandle = String(stored[ATCODER_HANDLE_KEY] || '').trim();
        const ccHandle = String(stored[CODECHEF_HANDLE_KEY] || '').trim();

        const platforms = {};
        const errors = {};

        if (cfHandle) {
          try {
            platforms.codeforces = await getOrSyncCfAnalytics(cfHandle, cfAuth, forceRefresh);
          } catch (err) {
            errors.codeforces = err?.message || 'Codeforces sync failed.';
          }
        }
        if (acHandle) {
          try {
            platforms.atcoder = await getOrSyncAtCoderAnalytics(acHandle, forceRefresh);
          } catch (err) {
            errors.atcoder = err?.message || 'AtCoder sync failed.';
          }
        }
        if (ccHandle) {
          try {
            platforms.codechef = await getOrSyncCodeChefAnalytics(ccHandle, forceRefresh);
          } catch (err) {
            errors.codechef = err?.message || 'CodeChef sync failed.';
          }
        }

        const merged = mergeAnalytics(platforms);
        sendResponse({ ok: true, platforms, merged, errors });
        return;
      }

      if (type === 'SYNC_CF_PROFILE' || type === 'GET_CF_ANALYTICS') {
        const stored = await chrome.storage.local.get([CF_AUTH_KEY, DETECTED_HANDLE_KEY]);
        const auth = stored[CF_AUTH_KEY] || null;
        const handle = String(stored[DETECTED_HANDLE_KEY] || '').trim();

        if (!handle) {
          sendResponse({
            ok: false,
            needsLogin: true,
            error: 'Open any Codeforces problem page while logged in so CF Studio can link your account.'
          });
          return;
        }

        const analytics = await getOrSyncCfAnalytics(
          handle,
          auth,
          type === 'SYNC_CF_PROFILE' || Boolean(message.forceRefresh)
        );
        sendResponse({ ok: true, analytics });
        return;
      }

      if (type === 'GET_PROBLEM_USER_STATUS') {
        const platform = message.platform === 'atcoder' ? 'atcoder' : 'codeforces';
        const key = DB.makeProblemKey(platform, message.problemId);
        let handle = null;
        let cached = null;
        if (platform === 'atcoder') {
          const acStored = await chrome.storage.local.get([ATCODER_HANDLE_KEY]);
          handle = String(acStored[ATCODER_HANDLE_KEY] || '').trim() || null;
          if (handle) {
            cached = await DB.get('ratings', `atcoder:${handle.toLowerCase()}`);
            const stale = !cached?.fetchedAt || Date.now() - cached.fetchedAt > 2 * 60 * 1000;
            if (stale || message.forceRefresh) {
              try {
                const fresh = await getOrSyncAtCoderAnalytics(handle, true);
                cached = { analytics: fresh, fetchedAt: Date.now() };
              } catch {
                // fall back to cached if API fails
              }
            }
          }
        } else {
          handle = await resolveActiveHandle(message.handle);
          if (handle) {
            const cfStored = await chrome.storage.local.get([CF_AUTH_KEY]);
            const auth = cfStored[CF_AUTH_KEY];
            cached = await DB.get('ratings', `codeforces:${handle.toLowerCase()}`);
            const stale = !cached?.fetchedAt || Date.now() - cached.fetchedAt > 2 * 60 * 1000;
            if (stale || message.forceRefresh) {
              try {
                const fresh = await getOrSyncCfAnalytics(handle, auth, true);
                cached = { analytics: fresh, fetchedAt: Date.now() };
              } catch {
                // fall back to cached if API fails
              }
            }
          }
        }
        if (!handle) {
          sendResponse({ ok: true, status: 'unknown' });
          return;
        }
        const solvedSet = new Set(cached?.analytics?.solvedProblemIds || []);
        const attemptedSet = new Set(cached?.analytics?.attemptedProblemIds || []);
        const status = solvedSet.has(key)
          ? 'solved'
          : attemptedSet.has(key)
            ? 'attempted'
            : 'unsolved';
        sendResponse({
          ok: true,
          status,
          streak: cached?.analytics?.currentStreak ?? null,
          handle: cached?.analytics?.handle || handle,
          avatar: cached?.analytics?.userInfo?.titlePhoto || null
        });
        return;
      }

      if (type === 'GET_PROBLEM_NAV') {
        const platform = message.platform === 'atcoder' ? 'atcoder' : 'codeforces';
        const contestId = String(message.contestId || '');
        if (platform === 'atcoder') {
          const problemKey = String(message.problemId || '');
          const nav = await getAtCoderProblemNav(contestId, problemKey);
          sendResponse({ ok: true, ...nav });
          return;
        }
        const currentIndex = String(message.index || '').toUpperCase();
        const section = message.section === 'contest' ? 'contest' : 'problemset';
        const allCf = await DB.getAllByIndex('problems', 'platform', 'codeforces');

        // Same-contest prev/next sorted by index (A, B, C, ...)
        const sameContest = allCf
          .filter((p) => String(p.problemId || '').startsWith(contestId) && /^\d+[A-Za-z]/.test(p.problemId))
          .map((p) => ({
            ...p,
            idx: String(p.problemId).slice(contestId.length).toUpperCase()
          }))
          .filter((p) => p.idx.length > 0 && /^\d+$/.test(String(p.problemId).slice(0, contestId.length)))
          .sort((a, b) => a.idx.localeCompare(b.idx));

        const pos = sameContest.findIndex((p) => p.idx === currentIndex);
        const makeUrl = (cId, idx) =>
          section === 'contest'
            ? `https://codeforces.com/contest/${cId}/problem/${idx}`
            : `https://codeforces.com/problemset/problem/${cId}/${idx}`;

        const prevUrl = pos > 0 ? makeUrl(contestId, sameContest[pos - 1].idx) : null;
        const nextUrl = pos >= 0 && pos < sameContest.length - 1 ? makeUrl(contestId, sameContest[pos + 1].idx) : null;

        sendResponse({ ok: true, prevUrl, nextUrl });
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

  return match || null;
}

async function getAtCoderProblemNav(contestId, currentTaskId) {
  if (!contestId || !currentTaskId) return { prevUrl: null, nextUrl: null };
  try {
    const res = await fetch(`https://atcoder.jp/contests/${encodeURIComponent(contestId)}/tasks`, {
      credentials: 'include'
    });
    if (!res.ok) return { prevUrl: null, nextUrl: null };
    const html = await res.text();
    const re = new RegExp(`/contests/${contestId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/tasks/([a-zA-Z0-9_]+)`, 'g');
    const seen = new Set();
    const tasks = [];
    let m;
    while ((m = re.exec(html)) !== null) {
      const taskId = m[1];
      if (!seen.has(taskId)) {
        seen.add(taskId);
        tasks.push(taskId);
      }
    }
    const pos = tasks.indexOf(currentTaskId);
    const makeUrl = (id) => `https://atcoder.jp/contests/${contestId}/tasks/${id}`;
    return {
      prevUrl: pos > 0 ? makeUrl(tasks[pos - 1]) : null,
      nextUrl: pos >= 0 && pos < tasks.length - 1 ? makeUrl(tasks[pos + 1]) : null
    };
  } catch {
    return { prevUrl: null, nextUrl: null };
  }
}

async function resolveActiveHandle(explicitHandle) {
  const direct = String(explicitHandle || '').trim();
  if (direct) return direct;
  const localRes = await chrome.storage.local.get([DETECTED_HANDLE_KEY]);
  return String(localRes[DETECTED_HANDLE_KEY] || '').trim() || null;
}

async function sha512Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-512', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomSixChars() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

async function buildSignedCfUrl(method, params, auth) {
  const allParams = {
    ...params,
    apiKey: auth.apiKey,
    time: String(Math.floor(Date.now() / 1000))
  };
  const sortedEntries = Object.entries(allParams).sort(([ak, av], [bk, bv]) => {
    if (ak !== bk) return ak < bk ? -1 : 1;
    return String(av) < String(bv) ? -1 : String(av) > String(bv) ? 1 : 0;
  });
  const query = sortedEntries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const rand = randomSixChars();
  const toSign = `${rand}/${method}?${query}#${auth.apiSecret}`;
  const hash = await sha512Hex(toSign);
  return `https://codeforces.com/api/${method}?${query}&apiSig=${rand}${hash}`;
}

function toLocalDateKey(unixSeconds) {
  if (Utils?.toLocalDateKey) return Utils.toLocalDateKey(unixSeconds);
  const d = new Date(unixSeconds * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeStreaks(dailyActivity) {
  if (Utils?.computeStreaks) return Utils.computeStreaks(dailyActivity);
  return { currentStreak: 0, longestStreak: 0 };
}

function aggregateCfAnalytics({ handle, userInfo, ratingHistory, submissions }) {
  const solvedSet = new Set();
  const seenSet = new Set();
  const solvedMeta = new Map();
  const verdicts = {};
  const languages = {};
  const solvedByRating = {};
  const solvedByTag = {};
  const attemptsByTag = {};
  const dailySolvedSets = {};
  const contestTimeBuckets = {};
  const contestTimeByTopic = {};

  for (const sub of submissions) {
    const p = sub.problem || {};
    if (!p.contestId || !p.index) continue;
    const rawId = `${p.contestId}${String(p.index).toUpperCase()}`;
    const key = DB.makeProblemKey('codeforces', rawId);
    const verdict = sub.verdict || 'TESTING';

    seenSet.add(key);
    verdicts[verdict] = (verdicts[verdict] || 0) + 1;
    if (sub.programmingLanguage) {
      languages[sub.programmingLanguage] = (languages[sub.programmingLanguage] || 0) + 1;
    }

    const tags = Array.isArray(p.tags) ? p.tags : [];
    for (const tag of tags) {
      if (!attemptsByTag[tag]) attemptsByTag[tag] = { attempts: 0, accepted: 0 };
      attemptsByTag[tag].attempts += 1;
      if (verdict === 'OK') attemptsByTag[tag].accepted += 1;
    }

    if (verdict === 'OK') {
      if (!solvedSet.has(key)) {
        solvedSet.add(key);
        solvedMeta.set(key, {
          id: key,
          problemId: rawId,
          name: p.name || '',
          rating: p.rating ?? null,
          tags,
          solvedAt: sub.creationTimeSeconds || null
        });

        const rBucket = p.rating ? String(p.rating) : 'unrated';
        solvedByRating[rBucket] = (solvedByRating[rBucket] || 0) + 1;

        for (const tag of tags) {
          solvedByTag[tag] = (solvedByTag[tag] || 0) + 1;
        }
      }

      if (sub.creationTimeSeconds) {
        if (!solvedMeta.has(key) || !solvedMeta.get(key).solvedAt || sub.creationTimeSeconds > solvedMeta.get(key).solvedAt) {
          if (solvedMeta.has(key)) solvedMeta.get(key).solvedAt = sub.creationTimeSeconds;
        }
        const dayKey = toLocalDateKey(sub.creationTimeSeconds);
        if (!dailySolvedSets[dayKey]) dailySolvedSets[dayKey] = new Set();
        dailySolvedSets[dayKey].add(key);
      }

      if (
        sub.author?.participantType === 'CONTESTANT' &&
        typeof sub.relativeTimeSeconds === 'number' &&
        sub.relativeTimeSeconds > 0 &&
        sub.relativeTimeSeconds < 21600
      ) {
        if (p.rating) {
          const rb = String(p.rating);
          if (!contestTimeBuckets[rb]) contestTimeBuckets[rb] = [];
          contestTimeBuckets[rb].push(sub.relativeTimeSeconds);
        }
        for (const tag of tags) {
          if (!contestTimeByTopic[tag]) contestTimeByTopic[tag] = [];
          contestTimeByTopic[tag].push(sub.relativeTimeSeconds);
        }
      }
    }
  }

  const dailyActivity = {};
  for (const [day, set] of Object.entries(dailySolvedSets)) {
    dailyActivity[day] = set.size;
  }

  const { currentStreak, longestStreak } = computeStreaks(dailyActivity);

  const avgContestTimeByRating = {};
  for (const [rb, times] of Object.entries(contestTimeBuckets)) {
    const sum = times.reduce((a, b) => a + b, 0);
    avgContestTimeByRating[rb] = Math.round(sum / times.length);
  }

  const avgContestTimeByTopic = {};
  for (const [tag, times] of Object.entries(contestTimeByTopic)) {
    const sum = times.reduce((a, b) => a + b, 0);
    avgContestTimeByTopic[tag] = Math.round(sum / times.length);
  }

  const attemptedProblemIds = Array.from(seenSet).filter((k) => !solvedSet.has(k));
  const solvedAtById = {};
  for (const [k, meta] of solvedMeta.entries()) {
    if (meta?.solvedAt) solvedAtById[k] = meta.solvedAt;
  }

  return {
    platform: 'codeforces',
    handle,
    userInfo: userInfo || null,
    ratingHistory: Array.isArray(ratingHistory) ? ratingHistory : [],
    totalSubmissions: submissions.length,
    solvedCount: solvedSet.size,
    attemptedCount: attemptedProblemIds.length,
    solvedProblemIds: Array.from(solvedSet),
    solvedAtById,
    attemptedProblemIds,
    verdicts,
    languages,
    solvedByRating,
    solvedByTag,
    attemptsByTag,
    dailyActivity,
    currentStreak,
    longestStreak,
    avgContestTimeByRating,
    avgContestTimeByTopic,
    updatedAt: Date.now()
  };
}

async function getOrSyncCfAnalytics(handle, auth, forceRefresh = false) {
  const cacheId = `codeforces:${handle.toLowerCase()}`;
  const existing = await DB.get('ratings', cacheId);
  const isFresh = existing?.fetchedAt && Date.now() - existing.fetchedAt < PROFILE_TTL_MS;

  if (existing?.analytics && isFresh && !forceRefresh) {
    return existing.analytics;
  }

  const hasAuth = Boolean(auth?.apiKey && auth?.apiSecret);
  const buildCfUrl = async (method, params) => {
    if (hasAuth) return buildSignedCfUrl(method, params, auth);
    const qs = Object.entries(params)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    return `https://codeforces.com/api/${method}?${qs}`;
  };

  const [infoUrl, ratingUrl, statusUrl] = await Promise.all([
    buildCfUrl('user.info', { handles: handle }),
    buildCfUrl('user.rating', { handle }),
    buildCfUrl('user.status', { handle, from: '1', count: '10000' })
  ]);

  const [infoRes, ratingRes, statusRes] = await Promise.all([
    fetch(infoUrl),
    fetch(ratingUrl),
    fetch(statusUrl)
  ]);

  if (!infoRes.ok || !statusRes.ok) {
    if (existing?.analytics) return existing.analytics;
    throw new Error(`Codeforces API error (info: ${infoRes.status}, status: ${statusRes.status})`);
  }

  const [infoJson, ratingJson, statusJson] = await Promise.all([
    infoRes.json(),
    ratingRes.ok ? ratingRes.json() : Promise.resolve({ status: 'OK', result: [] }),
    statusRes.json()
  ]);

  if (infoJson.status !== 'OK' || !Array.isArray(infoJson.result) || infoJson.result.length === 0) {
    throw new Error(infoJson.comment || `User "${handle}" not found on Codeforces.`);
  }
  if (statusJson.status !== 'OK' || !Array.isArray(statusJson.result)) {
    throw new Error(statusJson.comment || 'Failed to load Codeforces submissions.');
  }

  const userInfo = infoJson.result[0];
  const ratingHistory = ratingJson.status === 'OK' ? ratingJson.result : [];
  const rawSubs = statusJson.result;

  const analytics = aggregateCfAnalytics({
    handle: userInfo.handle || handle,
    userInfo,
    ratingHistory,
    submissions: rawSubs
  });

  // Persist normalized submissions (rebuildable cache)
  const subRecords = rawSubs.slice(0, 5000).map((sub) => {
    const p = sub.problem || {};
    const rawId = p.contestId && p.index ? `${p.contestId}${String(p.index).toUpperCase()}` : '';
    return {
      id: `codeforces:${sub.id}`,
      platform: 'codeforces',
      problemKey: rawId ? DB.makeProblemKey('codeforces', rawId) : '',
      contestId: p.contestId ?? null,
      index: p.index ?? null,
      name: p.name || '',
      rating: p.rating ?? null,
      tags: Array.isArray(p.tags) ? p.tags : [],
      verdict: sub.verdict || 'TESTING',
      language: sub.programmingLanguage || '',
      creationTimeSeconds: sub.creationTimeSeconds || 0,
      relativeTimeSeconds: sub.relativeTimeSeconds ?? null,
      participantType: sub.author?.participantType || ''
    };
  });

  await DB.bulkPut('submissions', subRecords);
  await DB.put('ratings', {
    id: cacheId,
    platform: 'codeforces',
    handle: userInfo.handle || handle,
    analytics,
    fetchedAt: Date.now()
  });

  return analytics;
}

async function getOrSyncAtCoderAnalytics(handle, forceRefresh = false) {
  const cacheId = `atcoder:${handle.toLowerCase()}`;
  const existing = await DB.get('ratings', cacheId);
  const isFresh = existing?.fetchedAt && Date.now() - existing.fetchedAt < PROFILE_TTL_MS;

  if (existing?.analytics && isFresh && !forceRefresh) {
    return existing.analytics;
  }

  if (!AtCoder?.fetchAtCoderAnalytics) {
    throw new Error('AtCoder provider module failed to load.');
  }

  const { analytics, subRecords } = await AtCoder.fetchAtCoderAnalytics(handle);
  if (subRecords.length > 0) {
    await DB.bulkPut('submissions', subRecords);
  }
  await DB.put('ratings', {
    id: cacheId,
    platform: 'atcoder',
    handle,
    analytics,
    fetchedAt: Date.now()
  });

  return analytics;
}

async function getOrSyncCodeChefAnalytics(handle, forceRefresh = false) {
  const cacheId = `codechef:${handle.toLowerCase()}`;
  const existing = await DB.get('ratings', cacheId);
  const isFresh = existing?.fetchedAt && Date.now() - existing.fetchedAt < PROFILE_TTL_MS;

  if (existing?.analytics && isFresh && !forceRefresh) {
    return existing.analytics;
  }

  if (!CodeChef?.fetchCodeChefAnalytics) {
    throw new Error('CodeChef provider module failed to load.');
  }

  const analytics = await CodeChef.fetchCodeChefAnalytics(handle);
  await DB.put('ratings', {
    id: cacheId,
    platform: 'codechef',
    handle,
    analytics,
    fetchedAt: Date.now()
  });
  return analytics;
}

function mergeAnalytics(platformsMap) {
  const list = Object.values(platformsMap).filter(Boolean);
  if (list.length === 0) return null;

  const solvedProblemIds = [];
  const solvedAtById = {};
  const attemptedProblemIds = [];
  const verdicts = {};
  const languages = {};
  const solvedByRating = {};
  const solvedByTag = {};
  const attemptsByTag = {};
  const dailyActivity = {};
  let totalSubmissions = 0;
  let extraSolvedCount = 0;

  for (const a of list) {
    totalSubmissions += a.totalSubmissions || 0;
    const ids = a.solvedProblemIds || [];
    if (ids.length > 0) {
      solvedProblemIds.push(...ids);
    } else if (a.solvedCount > 0) {
      // Platforms like CodeChef only expose total solved count without per-problem IDs
      extraSolvedCount += a.solvedCount;
    }
    if (a.solvedAtById && typeof a.solvedAtById === 'object') {
      Object.assign(solvedAtById, a.solvedAtById);
    }
    attemptedProblemIds.push(...(a.attemptedProblemIds || []));

    for (const [k, v] of Object.entries(a.verdicts || {})) {
      verdicts[k] = (verdicts[k] || 0) + v;
    }
    for (const [k, v] of Object.entries(a.languages || {})) {
      languages[k] = (languages[k] || 0) + v;
    }
    for (const [k, v] of Object.entries(a.solvedByRating || {})) {
      solvedByRating[k] = (solvedByRating[k] || 0) + v;
    }
    for (const [k, v] of Object.entries(a.solvedByTag || {})) {
      solvedByTag[k] = (solvedByTag[k] || 0) + v;
    }
    for (const [k, v] of Object.entries(a.attemptsByTag || {})) {
      if (!attemptsByTag[k]) attemptsByTag[k] = { attempts: 0, accepted: 0 };
      attemptsByTag[k].attempts += v.attempts || 0;
      attemptsByTag[k].accepted += v.accepted || 0;
    }
    for (const [day, count] of Object.entries(a.dailyActivity || {})) {
      dailyActivity[day] = (dailyActivity[day] || 0) + count;
    }
  }

  const { currentStreak, longestStreak } = computeStreaks(dailyActivity);
  const cf = platformsMap.codeforces || null;

  return {
    platform: 'all',
    handle: cf?.handle || list[0]?.handle || '—',
    userInfo: cf?.userInfo || list[0]?.userInfo || null,
    ratingHistory: cf?.ratingHistory || [],
    totalSubmissions,
    solvedCount: solvedProblemIds.length + extraSolvedCount,
    attemptedCount: attemptedProblemIds.length,
    solvedProblemIds,
    solvedAtById,
    attemptedProblemIds,
    verdicts,
    languages,
    solvedByRating,
    solvedByTag,
    attemptsByTag,
    dailyActivity,
    currentStreak,
    longestStreak,
    avgContestTimeByRating: cf?.avgContestTimeByRating || {},
    avgContestTimeByTopic: cf?.avgContestTimeByTopic || {},
    updatedAt: Math.max(...list.map((x) => x.updatedAt || 0))
  };
}
