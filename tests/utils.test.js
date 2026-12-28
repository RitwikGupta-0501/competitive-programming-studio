const test = require('node:test');
const assert = require('node:assert/strict');
const { deepEqual: deepEq } = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadScript(relPath, sandbox = {}) {
  const fullPath = path.join(__dirname, '..', relPath);
  const code = fs.readFileSync(fullPath, 'utf8');
  const ctx = vm.createContext({ globalThis: undefined, Date, Math, Object, Array, String, Number, ...sandbox });
  ctx.globalThis = ctx;
  vm.runInContext(code, ctx, { filename: relPath });
  return ctx;
}

const { CFStudioUtils } = loadScript('shared/utils.js');

test('toLocalDateKey formats YYYY-MM-DD in local time', () => {
  const d = new Date(2026, 0, 5, 12, 0, 0);
  const key = CFStudioUtils.toLocalDateKey(Math.floor(d.getTime() / 1000));
  assert.equal(key, '2026-01-05');
});

test('computeStreaks returns zeros for empty activity', () => {
  deepEq(CFStudioUtils.computeStreaks({}, Date.now()), {
    currentStreak: 0,
    longestStreak: 0
  });
});

test('computeStreaks counts active streak ending today or yesterday', () => {
  const now = new Date(2026, 11, 28, 15, 0, 0).getTime();
  const activeToday = {
    '2026-12-26': 1,
    '2026-12-27': 2,
    '2026-12-28': 1
  };
  deepEq(CFStudioUtils.computeStreaks(activeToday, now), {
    currentStreak: 3,
    longestStreak: 3
  });

  const activeYesterday = {
    '2026-12-25': 1,
    '2026-12-26': 1,
    '2026-12-27': 1
  };
  deepEq(CFStudioUtils.computeStreaks(activeYesterday, now), {
    currentStreak: 3,
    longestStreak: 3
  });

  const broken = {
    '2026-12-20': 1,
    '2026-12-21': 1,
    '2026-12-22': 1,
    '2026-12-23': 1,
    '2026-12-25': 1
  };
  deepEq(CFStudioUtils.computeStreaks(broken, now), {
    currentStreak: 0,
    longestStreak: 4
  });
});

test('computeStreaks ignores zero-count entries', () => {
  const now = new Date(2026, 11, 28, 15, 0, 0).getTime();
  deepEq(
    CFStudioUtils.computeStreaks({ '2026-12-28': 0, '2026-12-27': 0 }, now),
    { currentStreak: 0, longestStreak: 0 }
  );
});

test('splitProblemKey handles missing colons and colons in problemId', () => {
  deepEq(CFStudioUtils.splitProblemKey('codeforces:1850A'), {
    platform: 'codeforces',
    rawId: '1850A'
  });
  deepEq(CFStudioUtils.splitProblemKey('atcoder:abc350:a'), {
    platform: 'atcoder',
    rawId: 'abc350:a'
  });
  deepEq(CFStudioUtils.splitProblemKey('1850A'), {
    platform: 'codeforces',
    rawId: '1850A'
  });
});

test('normalizeOutput strips CR and trailing whitespace per line and end', () => {
  assert.equal(CFStudioUtils.normalizeOutput('1 2   \r\n3 4\t \r\n\r\n'), '1 2\n3 4');
  assert.equal(CFStudioUtils.normalizeOutput(''), '');
});
