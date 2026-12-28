// Shared pure helpers used across background service worker, providers,
// content scripts, and dashboard (plus Node unit tests).

(() => {
  function toLocalDateKey(unixSeconds) {
    const d = new Date(unixSeconds * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function computeStreaks(dailyActivity = {}, nowMs = Date.now()) {
    const days = Object.keys(dailyActivity)
      .filter((k) => dailyActivity[k] > 0)
      .sort();
    if (days.length === 0) return { currentStreak: 0, longestStreak: 0 };

    let longest = 1;
    let run = 1;
    for (let i = 1; i < days.length; i++) {
      const prev = new Date(`${days[i - 1]}T00:00:00`).getTime();
      const curr = new Date(`${days[i]}T00:00:00`).getTime();
      const diffDays = Math.round((curr - prev) / 86400000);
      if (diffDays === 1) {
        run += 1;
        if (run > longest) longest = run;
      } else if (diffDays > 1) {
        run = 1;
      }
    }

    const today = new Date(nowMs);
    today.setHours(0, 0, 0, 0);
    const todayKey = toLocalDateKey(Math.floor(today.getTime() / 1000));
    const yesterdayKey = toLocalDateKey(Math.floor((today.getTime() - 86400000) / 1000));

    let current = 0;
    let cursor = dailyActivity[todayKey]
      ? new Date(today.getTime())
      : dailyActivity[yesterdayKey]
        ? new Date(today.getTime() - 86400000)
        : null;

    while (cursor) {
      const k = toLocalDateKey(Math.floor(cursor.getTime() / 1000));
      if (dailyActivity[k]) {
        current += 1;
        cursor = new Date(cursor.getTime() - 86400000);
      } else {
        break;
      }
    }

    return { currentStreak: current, longestStreak: longest };
  }

  function splitProblemKey(key) {
    const str = String(key || '');
    const idx = str.indexOf(':');
    if (idx === -1) return { platform: 'codeforces', rawId: str };
    return {
      platform: str.slice(0, idx) || 'codeforces',
      rawId: str.slice(idx + 1)
    };
  }

  function normalizeOutput(text) {
    return String(text || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .trimEnd();
  }

  globalThis.CFStudioUtils = {
    toLocalDateKey,
    computeStreaks,
    splitProblemKey,
    normalizeOutput
  };
})();
