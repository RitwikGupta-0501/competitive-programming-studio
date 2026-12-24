const PROBLEM_CACHE_KEY = 'cfStudioProblemStats';
const PROBLEM_CACHE_TS_KEY = 'cfStudioProblemStatsTs';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      if (message?.type === 'GET_PROBLEM_STATS') {
        const key = `${message.contestId}${message.index}`;
        const stats = await getProblemStats(key, Boolean(message.forceRefresh));
        sendResponse({ ok: true, stats });
        return;
      }

      if (message?.type === 'CLEAR_CACHE') {
        await chrome.storage.local.remove([PROBLEM_CACHE_KEY, PROBLEM_CACHE_TS_KEY]);
        sendResponse({ ok: true });
        return;
      }

      if (message?.type === 'OPEN_OPTIONS') {
        await chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
        return;
      }

      if (message?.type === 'GET_LATEST_SUBMISSION') {
        const data = await fetchLatestSubmission(message.handle, message.contestId, message.index);
        sendResponse({ ok: true, submission: data });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type' });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true; // keep channel open for async response
});

async function getProblemStats(problemKey, forceRefresh = false) {
  const stored = await chrome.storage.local.get([PROBLEM_CACHE_KEY, PROBLEM_CACHE_TS_KEY]);
  const cache = stored[PROBLEM_CACHE_KEY];
  const ts = stored[PROBLEM_CACHE_TS_KEY] || 0;
  const isFresh = cache && Date.now() - ts < CACHE_TTL_MS;

  if (isFresh && !forceRefresh) {
    return cache[problemKey] || null;
  }

  const res = await fetch('https://codeforces.com/api/problemset.problems');
  if (!res.ok) {
    if (cache) return cache[problemKey] || null;
    throw new Error(`Codeforces API returned HTTP ${res.status}`);
  }

  const json = await res.json();
  if (json.status !== 'OK' || !json.result) {
    if (cache) return cache[problemKey] || null;
    throw new Error(json.comment || 'Invalid Codeforces API response');
  }

  const statsMap = {};
  const { problems = [], problemStatistics = [] } = json.result;

  for (const p of problems) {
    const id = `${p.contestId}${p.index}`;
    statsMap[id] = {
      name: p.name || '',
      rating: p.rating ?? null,
      tags: Array.isArray(p.tags) ? p.tags : [],
      solvedCount: null
    };
  }

  for (const s of problemStatistics) {
    const id = `${s.contestId}${s.index}`;
    if (!statsMap[id]) {
      statsMap[id] = { name: '', rating: null, tags: [], solvedCount: s.solvedCount ?? null };
    } else {
      statsMap[id].solvedCount = s.solvedCount ?? null;
    }
  }

  // Note: chrome.storage.local can store the ~2MB map cleanly (quota is 10MB)
  try {
    await chrome.storage.local.set({
      [PROBLEM_CACHE_KEY]: statsMap,
      [PROBLEM_CACHE_TS_KEY]: Date.now()
    });
  } catch {
    // If quota is tight, still return the requested item without failing
  }

  return statsMap[problemKey] || null;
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
