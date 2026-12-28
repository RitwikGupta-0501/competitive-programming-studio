const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadBackgroundWithMocks(fetchImpl) {
  const utilsCode = fs.readFileSync(path.join(__dirname, '..', 'shared/utils.js'), 'utf8');
  const acCode = fs.readFileSync(path.join(__dirname, '..', 'providers/atcoder.js'), 'utf8');
  const bgCode = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');

  const store = new Map();
  const fakeDB = {
    USER_STORES: [],
    CACHE_STORES: [],
    makeProblemKey: (p, id) => `${p}:${id}`,
    get: async () => null,
    getAll: async () => [],
    getAllByIndex: async () => [],
    put: async () => {},
    bulkPut: async () => 0,
    del: async () => {},
    count: async () => 0,
    clearCache: async () => {}
  };

  const ctx = vm.createContext({
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Set,
    Map,
    JSON,
    Promise,
    Error,
    RegExp,
    Uint8Array,
    TextEncoder,
    encodeURIComponent,
    crypto: {
      getRandomValues: (arr) => arr.fill(1),
      subtle: { digest: async () => new ArrayBuffer(64) }
    },
    chrome: {
      runtime: {
        onInstalled: { addListener: () => {} },
        onMessage: { addListener: () => {} },
        getURL: (p) => p
      },
      storage: {
        local: {
          get: async (keys) => {
            const out = {};
            for (const k of Array.isArray(keys) ? keys : [keys]) {
              if (store.has(k)) out[k] = store.get(k);
            }
            return out;
          },
          set: async (obj) => {
            for (const [k, v] of Object.entries(obj)) store.set(k, v);
          },
          remove: async (keys) => {
            for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
          }
        }
      }
    },
    fetch: fetchImpl || (async () => ({ ok: false, status: 500, json: async () => ({}) }))
  });
  ctx.globalThis = ctx;
  ctx.CFStudioDB = fakeDB;

  vm.runInContext(utilsCode, ctx, { filename: 'shared/utils.js' });
  vm.runInContext(acCode, ctx, { filename: 'providers/atcoder.js' });
  vm.runInContext(bgCode, ctx, { filename: 'background.js' });
  return ctx;
}

test('fetchLatestSubmission returns null when target problem is not in recent results', async () => {
  const ctx = loadBackgroundWithMocks(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: 'OK',
      result: [
        { id: 999, verdict: 'OK', problem: { contestId: 1111, index: 'A' } }
      ]
    })
  }));

  const sub = await ctx.fetchLatestSubmission('tourist', '1850', 'B');
  assert.equal(sub, null);
});

test('fetchLatestSubmission returns matching submission when present', async () => {
  const ctx = loadBackgroundWithMocks(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: 'OK',
      result: [
        { id: 1001, verdict: 'WRONG_ANSWER', problem: { contestId: 1111, index: 'A' } },
        { id: 1002, verdict: 'OK', problem: { contestId: 1850, index: 'B' } }
      ]
    })
  }));

  const sub = await ctx.fetchLatestSubmission('tourist', '1850', 'b');
  assert.equal(sub?.id, 1002);
  assert.equal(sub?.verdict, 'OK');
});

test('mergeAnalytics preserves CodeChef solvedCount without per-problem IDs', () => {
  const ctx = loadBackgroundWithMocks();
  const merged = ctx.mergeAnalytics({
    codeforces: {
      platform: 'codeforces',
      handle: 'alice',
      totalSubmissions: 10,
      solvedCount: 2,
      solvedProblemIds: ['codeforces:1850A', 'codeforces:1850B'],
      solvedAtById: { 'codeforces:1850A': 1700000000 },
      attemptedProblemIds: ['codeforces:1850C'],
      verdicts: { OK: 2 },
      languages: { 'GNU G++20': 10 },
      solvedByRating: { '800': 2 },
      solvedByTag: { math: 2 },
      attemptsByTag: { math: { attempts: 3, accepted: 2 } },
      dailyActivity: { '2026-12-28': 2 },
      updatedAt: 100
    },
    codechef: {
      platform: 'codechef',
      handle: 'alice_cc',
      totalSubmissions: 0,
      solvedCount: 45,
      solvedProblemIds: [],
      attemptedProblemIds: [],
      verdicts: {},
      languages: {},
      solvedByRating: {},
      solvedByTag: {},
      attemptsByTag: {},
      dailyActivity: {},
      updatedAt: 200
    }
  });

  assert.equal(merged.solvedCount, 47);
  assert.equal(merged.solvedAtById['codeforces:1850A'], 1700000000);
});

test('AtCoder fetchAtCoderAnalytics keeps the newest 3,000 submissions', async () => {
  const rawSubs = [];
  for (let i = 1; i <= 3005; i++) {
    rawSubs.push({
      id: i,
      problem_id: `abc${i}_a`,
      contest_id: `abc${i}`,
      result: 'AC',
      language: 'C++',
      epoch_second: 1700000000 + i
    });
  }

  const ctx = loadBackgroundWithMocks(async (url) => {
    if (String(url).includes('submissions')) {
      return { ok: true, json: async () => rawSubs };
    }
    if (String(url).includes('problem-models')) {
      return { ok: true, json: async () => ({}) };
    }
    return { ok: true, json: async () => [] };
  });

  const { subRecords } = await ctx.CFStudioAtCoder.fetchAtCoderAnalytics('alice');
  assert.equal(subRecords.length, 3000);
  assert.equal(subRecords[0].id, 'atcoder:3005');
  assert.equal(subRecords[subRecords.length - 1].id, 'atcoder:6');
});
