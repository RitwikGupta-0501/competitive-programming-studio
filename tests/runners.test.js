const test = require('node:test');
const assert = require('node:assert/strict');
const { deepEqual: deepEq } = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadRunner(relPath, globalName, url = 'https://codeforces.com/') {
  const utilsCode = fs.readFileSync(path.join(__dirname, '..', 'shared/utils.js'), 'utf8');
  const fullPath = path.join(__dirname, '..', relPath);
  const code = fs.readFileSync(fullPath, 'utf8');
  const ctx = vm.createContext({
    URL,
    String,
    Array,
    Math,
    Number,
    document: {},
    window: { location: { href: url } }
  });
  ctx.globalThis = ctx;
  ctx.window.CFStudioUtils = undefined;
  vm.runInContext(utilsCode, ctx, { filename: 'shared/utils.js' });
  ctx.window.CFStudioUtils = ctx.CFStudioUtils;
  vm.runInContext(code, ctx, { filename: relPath });
  return ctx.window[globalName];
}

const cfRunner = loadRunner('content/cf-runner.js', 'CFStudioRunner');
const acRunner = loadRunner('content/atcoder-runner.js', 'CFStudioAtCoderRunner', 'https://atcoder.jp/');

test('cfRunner.parseProblemInfoFromUrl supports contest, problemset, gym, and group', () => {
  deepEq(
    cfRunner.parseProblemInfoFromUrl('https://codeforces.com/contest/1850/problem/a'),
    {
      section: 'contest',
      contestId: '1850',
      index: 'A',
      submitUrl: '/contest/1850/submit',
      problemKey: '1850A'
    }
  );
  deepEq(
    cfRunner.parseProblemInfoFromUrl('https://codeforces.com/problemset/problem/1900/B1'),
    {
      section: 'problemset',
      contestId: '1900',
      index: 'B1',
      submitUrl: '/problemset/submit',
      problemKey: '1900B1'
    }
  );
  deepEq(
    cfRunner.parseProblemInfoFromUrl('https://codeforces.com/gym/104500/problem/C'),
    {
      section: 'gym',
      contestId: '104500',
      index: 'C',
      submitUrl: '/gym/104500/submit',
      problemKey: '104500C'
    }
  );
  deepEq(
    cfRunner.parseProblemInfoFromUrl('https://codeforces.com/group/abc123/contest/555555/problem/d'),
    {
      section: 'group',
      groupId: 'abc123',
      contestId: '555555',
      index: 'D',
      submitUrl: '/group/abc123/contest/555555/submit',
      problemKey: '555555D'
    }
  );
  assert.equal(cfRunner.parseProblemInfoFromUrl('https://codeforces.com/contests'), null);
});

test('acRunner.parseProblemInfoFromUrl parses AtCoder task URLs', () => {
  deepEq(
    acRunner.parseProblemInfoFromUrl('https://atcoder.jp/contests/abc350/tasks/abc350_c'),
    {
      section: 'contest',
      platform: 'atcoder',
      contestId: 'abc350',
      index: 'C',
      submitUrl: '/contests/abc350/submit',
      customTestUrl: '/contests/abc350/custom_test',
      listUrl: 'https://atcoder.jp/contests/abc350/tasks',
      problemKey: 'abc350_c'
    }
  );
});

test('runners normalize output consistently', () => {
  assert.equal(cfRunner.normalizeOutput('yes  \r\nno\n\n'), 'yes\nno');
  assert.equal(acRunner.normalizeOutput('yes  \r\nno\n\n'), 'yes\nno');
});
