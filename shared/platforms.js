// Single source of truth for platform names, URLs, badges, and UI copy.
// Used by content scripts, popup, options, and dashboard pages.

(() => {
  const PLATFORMS = {
    codeforces: {
      id: 'codeforces',
      name: 'Codeforces',
      shortCode: 'CF',
      accentHex: '#1F8ACB',
      hosts: ['codeforces.com'],
      homeUrl: 'https://codeforces.com/',
      problemsetUrl: 'https://codeforces.com/problemset',
      customTestLabel: 'Codeforces Custom Invocation',
      profileLabel: 'Codeforces Profile',
      avatarAlt: 'Codeforces avatar',
      connectPrompt: 'Connect your Codeforces API Key & Secret in Settings to see Codeforces analytics.',
      problemUrl(rawId) {
        const m = String(rawId || '').match(/^(\d+)([A-Za-z0-9]+)$/);
        if (!m) return 'https://codeforces.com/problemset';
        return `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`;
      },
      practiceTagUrl(tagParam) {
        return `https://codeforces.com/problemset?tags=${encodeURIComponent(tagParam)}&order=BY_SOLVED_DESC`;
      },
      listUrl(problemInfo) {
        if (problemInfo?.section === 'group' && problemInfo?.groupId) {
          return `https://codeforces.com/group/${problemInfo.groupId}/contest/${problemInfo.contestId}`;
        }
        if (problemInfo?.section === 'contest') return `https://codeforces.com/contest/${problemInfo.contestId}`;
        if (problemInfo?.section === 'gym') return `https://codeforces.com/gym/${problemInfo.contestId}`;
        return 'https://codeforces.com/problemset';
      },
      listLabel(problemInfo) {
        return problemInfo?.section === 'contest' || problemInfo?.section === 'group'
          ? `Contest ${problemInfo.contestId}`
          : 'Problem List';
      },
      listTitle(problemInfo) {
        return problemInfo?.section === 'contest' || problemInfo?.section === 'group'
          ? 'Open contest problem list'
          : 'Open problemset';
      },
      submissionFallbackUrl(problemInfo) {
        if (problemInfo?.section === 'group' && problemInfo?.groupId) {
          return `https://codeforces.com/group/${problemInfo.groupId}/contest/${problemInfo.contestId}/my`;
        }
        return `https://codeforces.com/${problemInfo.section}/${problemInfo.contestId}/my`;
      },
      submissionUrl(sub) {
        return `https://codeforces.com/contest/${sub.contestId}/submission/${sub.id}`;
      },
      ratingColor(r) {
        const n = Number(r);
        if (r === null || r === undefined || Number.isNaN(n) || !n) return '#7f848e';
        if (n < 1200) return '#9ca3af';
        if (n < 1400) return '#2cbb5d';
        if (n < 1600) return '#06b6d4';
        if (n < 1900) return '#61afef';
        if (n < 2100) return '#c678dd';
        if (n < 2400) return '#e5c07b';
        return '#e06c75';
      }
    },
    atcoder: {
      id: 'atcoder',
      name: 'AtCoder',
      shortCode: 'AC',
      accentHex: '#9ca3af',
      hosts: ['atcoder.jp'],
      homeUrl: 'https://atcoder.jp/',
      problemsetUrl: 'https://atcoder.jp/contests/',
      customTestLabel: 'AtCoder Custom Test',
      profileLabel: 'AtCoder Profile',
      avatarAlt: 'AtCoder avatar',
      connectPrompt: 'Connect your AtCoder handle in Settings to see AtCoder analytics.',
      problemUrl(rawId) {
        const contest = String(rawId || '').split('_')[0];
        return `https://atcoder.jp/contests/${contest}/tasks/${rawId}`;
      },
      practiceTagUrl() {
        return 'https://atcoder.jp/contests/';
      },
      listUrl(problemInfo) {
        return problemInfo?.listUrl || `https://atcoder.jp/contests/${problemInfo?.contestId}/tasks`;
      },
      listLabel(problemInfo) {
        return String(problemInfo?.contestId || 'Tasks').toUpperCase();
      },
      listTitle() {
        return 'Open contest tasks';
      },
      submissionFallbackUrl(problemInfo) {
        return `https://atcoder.jp/contests/${problemInfo.contestId}/submissions/me`;
      },
      submissionUrl(sub) {
        return `https://atcoder.jp/contests/${sub.contestId}/submissions/${sub.id}`;
      },
      ratingColor(r) {
        const n = Number(r);
        if (r === null || r === undefined || Number.isNaN(n)) return '#7f848e';
        if (n < 400) return '#9ca3af';
        if (n < 800) return '#a97142';
        if (n < 1200) return '#2cbb5d';
        if (n < 1600) return '#06b6d4';
        if (n < 2000) return '#61afef';
        if (n < 2400) return '#e5c07b';
        if (n < 2800) return '#f59e0b';
        return '#e06c75';
      }
    },
    codechef: {
      id: 'codechef',
      name: 'CodeChef',
      shortCode: 'CC',
      accentHex: '#b47c4b',
      hosts: ['codechef.com'],
      homeUrl: 'https://www.codechef.com/',
      problemsetUrl: 'https://www.codechef.com/practice',
      customTestLabel: 'CodeChef',
      profileLabel: 'CodeChef Profile',
      avatarAlt: 'CodeChef avatar',
      connectPrompt: 'Connect your CodeChef handle in Settings to see CodeChef analytics.',
      problemUrl(rawId) {
        return `https://www.codechef.com/problems/${encodeURIComponent(rawId)}`;
      },
      practiceTagUrl() {
        return 'https://www.codechef.com/practice';
      },
      listUrl() {
        return 'https://www.codechef.com/practice';
      },
      listLabel() {
        return 'Practice';
      },
      listTitle() {
        return 'Open CodeChef practice';
      },
      submissionFallbackUrl() {
        return 'https://www.codechef.com/practice';
      },
      submissionUrl() {
        return 'https://www.codechef.com/practice';
      },
      ratingColor(r) {
        const n = Number(r);
        if (r === null || r === undefined || Number.isNaN(n) || !n) return '#7f848e';
        if (n < 1400) return '#9ca3af';
        if (n < 1600) return '#2cbb5d';
        if (n < 1800) return '#61afef';
        if (n < 2000) return '#c678dd';
        if (n < 2200) return '#e5c07b';
        if (n < 2500) return '#f59e0b';
        return '#e06c75';
      }
    }
  };

  function getPlatform(id) {
    return PLATFORMS[String(id || '').toLowerCase()] || PLATFORMS.codeforces;
  }

  function detectPlatformFromHostname(hostname = '') {
    const h = String(hostname || '').toLowerCase();
    for (const p of Object.values(PLATFORMS)) {
      if (p.hosts.some((domain) => h === domain || h.endsWith(`.${domain}`))) {
        return p;
      }
    }
    return null;
  }

  function detectPlatformFromUrl(urlStr = '') {
    try {
      return detectPlatformFromHostname(new URL(urlStr).hostname);
    } catch {
      return null;
    }
  }

  function listPlatforms() {
    return Object.values(PLATFORMS);
  }

  globalThis.CFStudioPlatforms = {
    PLATFORMS,
    getPlatform,
    detectPlatformFromHostname,
    detectPlatformFromUrl,
    listPlatforms
  };
})();
