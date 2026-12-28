const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadCodeChef() {
  const fullPath = path.join(__dirname, '..', 'providers/codechef.js');
  const code = fs.readFileSync(fullPath, 'utf8');
  const ctx = vm.createContext({ Date, Number, Array, JSON, Error });
  ctx.globalThis = ctx;
  vm.runInContext(code, ctx, { filename: 'providers/codechef.js' });
  return ctx.CFStudioCodeChef;
}

const CodeChef = loadCodeChef();

test('getCodeChefRank maps ratings to stars', () => {
  assert.equal(CodeChef.getCodeChefRank(null), 'Unrated');
  assert.equal(CodeChef.getCodeChefRank(1200), '1★');
  assert.equal(CodeChef.getCodeChefRank(1550), '2★');
  assert.equal(CodeChef.getCodeChefRank(1700), '3★');
  assert.equal(CodeChef.getCodeChefRank(1950), '4★');
  assert.equal(CodeChef.getCodeChefRank(2150), '5★');
  assert.equal(CodeChef.getCodeChefRank(2400), '6★');
  assert.equal(CodeChef.getCodeChefRank(2600), '7★');
});

test('parseProfileHtml extracts rating, maxRating, solvedCount, and rating history', () => {
  const html = `
    <html>
      <body>
        <div class="rating-number">1742</div>
        <small>(Highest Rating 1810)</small>
        <h5>Total Problems Solved: 215</h5>
        <script>
          var all_rating = [{"code":"START100","name":"Starters 100","rank":"420","rating":"1742"}];
        </script>
      </body>
    </html>
  `;
  const parsed = CodeChef.parseProfileHtml(html, 'alice');
  assert.equal(parsed.platform, 'codechef');
  assert.equal(parsed.handle, 'alice');
  assert.equal(parsed.userInfo.rating, 1742);
  assert.equal(parsed.userInfo.maxRating, 1810);
  assert.equal(parsed.userInfo.rank, '3★');
  assert.equal(parsed.solvedCount, 215);
  assert.equal(parsed.ratingHistory.length, 1);
  assert.equal(parsed.ratingHistory[0].contestName, 'Starters 100');
  assert.equal(parsed.ratingHistory[0].newRating, 1742);
});

test('parseProfileHtml throws clear error on Cloudflare challenge', () => {
  assert.throws(
    () => CodeChef.parseProfileHtml('<title>Just a moment...</title>', 'alice'),
    /browser check/i
  );
});
