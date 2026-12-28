const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPlatforms() {
  const fullPath = path.join(__dirname, '..', 'shared/platforms.js');
  const code = fs.readFileSync(fullPath, 'utf8');
  const ctx = vm.createContext({ URL, Object, String, Number });
  ctx.globalThis = ctx;
  vm.runInContext(code, ctx, { filename: 'shared/platforms.js' });
  return ctx.CFStudioPlatforms;
}

const Platforms = loadPlatforms();

test('detectPlatformFromUrl identifies all supported platforms', () => {
  assert.equal(Platforms.detectPlatformFromUrl('https://codeforces.com/contest/1850/problem/A')?.id, 'codeforces');
  assert.equal(Platforms.detectPlatformFromUrl('https://atcoder.jp/contests/abc350/tasks/abc350_a')?.id, 'atcoder');
  assert.equal(Platforms.detectPlatformFromUrl('https://www.codechef.com/problems/TEST')?.id, 'codechef');
  assert.equal(Platforms.detectPlatformFromUrl('https://example.com/'), null);
  assert.equal(Platforms.detectPlatformFromUrl('not-a-url'), null);
});

test('problemUrl builds valid URLs per platform', () => {
  assert.equal(
    Platforms.getPlatform('codeforces').problemUrl('1850A'),
    'https://codeforces.com/problemset/problem/1850/A'
  );
  assert.equal(
    Platforms.getPlatform('atcoder').problemUrl('abc350_c'),
    'https://atcoder.jp/contests/abc350/tasks/abc350_c'
  );
  assert.equal(
    Platforms.getPlatform('codechef').problemUrl('FLOW001'),
    'https://www.codechef.com/problems/FLOW001'
  );
});

test('ratingColor applies platform-specific thresholds', () => {
  // 1500 is Specialist/Cyan on CF, Cyan on AtCoder, 2★ Green on CodeChef
  assert.equal(Platforms.getPlatform('codeforces').ratingColor(1500), '#06b6d4');
  assert.equal(Platforms.getPlatform('atcoder').ratingColor(600), '#a97142'); // Brown
  assert.equal(Platforms.getPlatform('codechef').ratingColor(1500), '#2cbb5d'); // 2★
});
