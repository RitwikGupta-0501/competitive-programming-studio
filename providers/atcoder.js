// AtCoder Problems API provider (zero-server, read-only public data).
// Normalizes AtCoder submissions & difficulty estimates into CF Studio's shared analytics shape.

(() => {
  const API_BASE = 'https://kenkoooo.com/atcoder';

  function mapAtCoderVerdict(result) {
    if (result === 'AC') return 'OK';
    if (result === 'WA') return 'WRONG_ANSWER';
    if (result === 'TLE') return 'TIME_LIMIT_EXCEEDED';
    if (result === 'MLE') return 'MEMORY_LIMIT_EXCEEDED';
    if (result === 'RE') return 'RUNTIME_ERROR';
    if (result === 'CE') return 'COMPILATION_ERROR';
    return result || 'OTHER';
  }

  function bucketDifficulty(diff) {
    if (typeof diff !== 'number' || Number.isNaN(diff)) return null;
    if (diff < 0) return 0;
    return Math.floor(diff / 400) * 400;
  }

  function toLocalDateKey(unixSeconds) {
    const d = new Date(unixSeconds * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function computeStreaks(dailyActivity) {
    const days = Object.keys(dailyActivity).sort();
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

    const today = new Date();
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

  function getAtCoderRank(rating) {
    if (rating === null || rating === undefined) return 'Unrated';
    if (rating < 400) return 'Gray';
    if (rating < 800) return 'Brown';
    if (rating < 1200) return 'Green';
    if (rating < 1600) return 'Cyan';
    if (rating < 2000) return 'Blue';
    if (rating < 2400) return 'Yellow';
    if (rating < 2800) return 'Orange';
    return 'Red';
  }

  async function fetchAtCoderAnalytics(handle) {
    const encoded = encodeURIComponent(handle);
    const [subsRes, modelsRes, historyRes] = await Promise.all([
      fetch(`${API_BASE}/atcoder-api/v3/user/submissions?user=${encoded}&from_second=0`),
      fetch(`${API_BASE}/resources/problem-models.json`).catch(() => null),
      fetch(`https://atcoder.jp/users/${encoded}/history/json`).catch(() => null)
    ]);

    if (!subsRes.ok) {
      throw new Error(`AtCoder Problems API returned HTTP ${subsRes.status}`);
    }

    const rawSubs = await subsRes.json();
    if (!Array.isArray(rawSubs)) {
      throw new Error('Unexpected response from AtCoder Problems API.');
    }

    const models = modelsRes && modelsRes.ok ? await modelsRes.json().catch(() => ({})) : {};
    const rawHistory = historyRes && historyRes.ok ? await historyRes.json().catch(() => []) : [];
    const ratingHistory = Array.isArray(rawHistory)
      ? rawHistory
          .filter((h) => h.IsRated)
          .map((h) => ({
            contestName: h.ContestName || 'AtCoder Contest',
            rank: h.Place ?? null,
            newRating: h.NewRating ?? null,
            oldRating: h.OldRating ?? null
          }))
          .filter((h) => typeof h.newRating === 'number')
      : [];
    const latestRating = ratingHistory.length > 0 ? ratingHistory[ratingHistory.length - 1].newRating : null;
    const maxRating = ratingHistory.length > 0 ? Math.max(...ratingHistory.map((h) => h.newRating)) : null;

    const solvedSet = new Set();
    const seenSet = new Set();
    const verdicts = {};
    const languages = {};
    const solvedByRating = {};
    const dailySolvedSets = {};

    const subRecords = [];
    for (const sub of rawSubs) {
      if (!sub.problem_id) continue;
      const key = `atcoder:${sub.problem_id}`;
      const verdict = mapAtCoderVerdict(sub.result);
      const model = models[sub.problem_id];
      const difficulty = typeof model?.difficulty === 'number' ? Math.round(model.difficulty) : null;
      const bucket = bucketDifficulty(difficulty);

      seenSet.add(key);
      verdicts[verdict] = (verdicts[verdict] || 0) + 1;
      if (sub.language) {
        languages[sub.language] = (languages[sub.language] || 0) + 1;
      }

      if (verdict === 'OK') {
        if (!solvedSet.has(key)) {
          solvedSet.add(key);
          const rb = bucket !== null ? String(bucket) : 'unrated';
          solvedByRating[rb] = (solvedByRating[rb] || 0) + 1;
        }
        if (sub.epoch_second) {
          const dayKey = toLocalDateKey(sub.epoch_second);
          if (!dailySolvedSets[dayKey]) dailySolvedSets[dayKey] = new Set();
          dailySolvedSets[dayKey].add(key);
        }
      }

      if (subRecords.length < 3000) {
        subRecords.push({
          id: `atcoder:${sub.id}`,
          platform: 'atcoder',
          problemKey: key,
          contestId: sub.contest_id || null,
          index: sub.problem_id,
          name: sub.problem_id,
          rating: difficulty,
          tags: [],
          verdict,
          language: sub.language || '',
          creationTimeSeconds: sub.epoch_second || 0,
          relativeTimeSeconds: null,
          participantType: ''
        });
      }
    }

    const dailyActivity = {};
    for (const [day, set] of Object.entries(dailySolvedSets)) {
      dailyActivity[day] = set.size;
    }

    const { currentStreak, longestStreak } = computeStreaks(dailyActivity);
    const attemptedProblemIds = Array.from(seenSet).filter((k) => !solvedSet.has(k));

    return {
      analytics: {
        platform: 'atcoder',
        handle,
        userInfo: {
          handle,
          rank: getAtCoderRank(latestRating),
          rating: latestRating,
          maxRating
        },
        ratingHistory,
        totalSubmissions: rawSubs.length,
        solvedCount: solvedSet.size,
        attemptedCount: attemptedProblemIds.length,
        solvedProblemIds: Array.from(solvedSet),
        attemptedProblemIds,
        verdicts,
        languages,
        solvedByRating,
        solvedByTag: {},
        attemptsByTag: {},
        dailyActivity,
        currentStreak,
        longestStreak,
        avgContestTimeByRating: {},
        avgContestTimeByTopic: {},
        updatedAt: Date.now()
      },
      subRecords
    };
  }

  globalThis.CFStudioAtCoder = {
    fetchAtCoderAnalytics
  };
})();
