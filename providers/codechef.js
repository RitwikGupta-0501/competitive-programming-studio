// CodeChef public profile parser (zero-server).
// Note: CodeChef has no official public REST API for all-time submissions, so this
// parses rating/rank/solved count from the public profile HTML when accessible,
// and degrades gracefully if a browser check blocks background fetching.

(() => {
  function getCodeChefRank(rating) {
    const r = Number(rating);
    if (!r || Number.isNaN(r)) return 'Unrated';
    if (r < 1400) return '1★';
    if (r < 1600) return '2★';
    if (r < 1800) return '3★';
    if (r < 2000) return '4★';
    if (r < 2200) return '5★';
    if (r < 2500) return '6★';
    return '7★';
  }

  function parseProfileHtml(html, handle) {
    if (/cf-browser-verification|challenges\.cloudflare\.com|Just a moment\.\.\./i.test(html)) {
      throw new Error('CodeChef requested a browser check. Visit your profile page to sync.');
    }

    // Current rating
    const ratingMatch = html.match(/class="rating-number"[^>]*>\s*(\d+)/i);
    const rating = ratingMatch ? Number(ratingMatch[1]) : null;

    // Max rating: "(Highest Rating 1234)"
    const maxMatch = html.match(/Highest Rating\s*(\d+)/i);
    const maxRating = maxMatch ? Number(maxMatch[1]) : rating;

    // Total problems solved: "Total Problems Solved: 123"
    const solvedMatch = html.match(/Total Problems Solved:\s*(\d+)/i);
    const solvedCount = solvedMatch ? Number(solvedMatch[1]) : 0;

    // Try extracting rating history array embedded in script (if present)
    let ratingHistory = [];
    const histMatch = html.match(/var\s+all_rating\s*=\s*(\[[\s\S]*?\]);/);
    if (histMatch) {
      try {
        const parsed = JSON.parse(histMatch[1]);
        if (Array.isArray(parsed)) {
          ratingHistory = parsed
            .map((h) => ({
              contestName: h.name || h.code || 'CodeChef Contest',
              rank: h.rank ? Number(h.rank) : null,
              newRating: h.rating ? Number(h.rating) : null
            }))
            .filter((h) => typeof h.newRating === 'number' && !Number.isNaN(h.newRating));
        }
      } catch {
        // ignore JSON parse issues if markup changed
      }
    }

    return {
      platform: 'codechef',
      handle,
      userInfo: {
        handle,
        rank: getCodeChefRank(rating),
        rating,
        maxRating
      },
      ratingHistory,
      totalSubmissions: 0,
      solvedCount,
      attemptedCount: 0,
      solvedProblemIds: [],
      attemptedProblemIds: [],
      verdicts: {},
      languages: {},
      solvedByRating: {},
      solvedByTag: {},
      attemptsByTag: {},
      dailyActivity: {},
      currentStreak: 0,
      longestStreak: 0,
      avgContestTimeByRating: {},
      avgContestTimeByTopic: {},
      updatedAt: Date.now()
    };
  }

  async function fetchCodeChefAnalytics(handle) {
    const url = `https://www.codechef.com/users/${encodeURIComponent(handle)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`CodeChef profile returned HTTP ${res.status}`);
    }
    const html = await res.text();
    return parseProfileHtml(html, handle);
  }

  globalThis.CFStudioCodeChef = {
    getCodeChefRank,
    parseProfileHtml,
    fetchCodeChefAnalytics
  };
})();
