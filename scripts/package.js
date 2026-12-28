// Builds clean, store-ready ZIP archives in dist/releases/ for:
// - Chrome Web Store (standard & Vim)
// - Firefox AMO (standard & Vim)
// - Source archive (for Firefox AMO review)

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const RELEASES = path.join(DIST, 'releases');

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const VERSION = manifest.version || '0.2.0';

const RUNTIME_ITEMS = [
  'assets',
  'background.js',
  'content',
  'dashboard',
  'db.js',
  'options',
  'popup',
  'providers',
  'shared'
];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function zipDir(dirPath, outZip, excludePrefixes = []) {
  fs.rmSync(outZip, { force: true });
  const py = [
    'import os, sys, zipfile',
    'src, out = sys.argv[1], sys.argv[2]',
    'excludes = sys.argv[3:]',
    'with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:',
    '  for root, dirs, files in os.walk(src):',
    '    rel_root = os.path.relpath(root, src)',
    '    if rel_root == ".": rel_root = ""',
    '    dirs[:] = [d for d in dirs if not any((rel_root + "/" + d if rel_root else d) == e or (rel_root + "/" + d if rel_root else d).startswith(e + "/") for e in excludes)]',
    '    for f in files:',
    '      rel = (rel_root + "/" + f if rel_root else f).replace(os.sep, "/")',
    '      if rel.endswith(".zip") or any(rel == e or rel.startswith(e + "/") for e in excludes): continue',
    '      zf.write(os.path.join(root, f), rel)'
  ].join('\n');
  execFileSync('python3', ['-c', py, dirPath, outZip, ...excludePrefixes], { stdio: 'inherit' });
}

// Ensure fresh builds
execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
execFileSync('npm', ['run', 'build:vim'], { cwd: ROOT, stdio: 'inherit' });

fs.rmSync(RELEASES, { recursive: true, force: true });
fs.mkdirSync(RELEASES, { recursive: true });

// 1. Standard Chrome staging
const chromeDir = path.join(DIST, 'chrome');
fs.rmSync(chromeDir, { recursive: true, force: true });
fs.mkdirSync(chromeDir, { recursive: true });
for (const item of RUNTIME_ITEMS) copyRecursive(path.join(ROOT, item), path.join(chromeDir, item));
fs.copyFileSync(path.join(ROOT, 'manifest.json'), path.join(chromeDir, 'manifest.json'));
zipDir(chromeDir, path.join(RELEASES, `cf-studio-chrome-v${VERSION}.zip`));

// 2. Standard Firefox staging
const firefoxDir = path.join(DIST, 'firefox');
fs.rmSync(firefoxDir, { recursive: true, force: true });
fs.mkdirSync(firefoxDir, { recursive: true });
for (const item of RUNTIME_ITEMS) copyRecursive(path.join(ROOT, item), path.join(firefoxDir, item));
fs.copyFileSync(path.join(ROOT, 'manifest.firefox.json'), path.join(firefoxDir, 'manifest.json'));
zipDir(firefoxDir, path.join(RELEASES, `cf-studio-firefox-v${VERSION}.zip`));

// 3. Vim Chrome staging (strip manifest.firefox.json from the zip)
const vimChromeDir = path.join(DIST, 'vim-chrome');
fs.rmSync(vimChromeDir, { recursive: true, force: true });
copyRecursive(path.join(DIST, 'vim'), vimChromeDir);
fs.rmSync(path.join(vimChromeDir, 'manifest.firefox.json'), { force: true });
zipDir(vimChromeDir, path.join(RELEASES, `cf-studio-vim-chrome-v${VERSION}.zip`));

// 4. Vim Firefox staging
const vimFirefoxDir = path.join(DIST, 'vim-firefox');
fs.rmSync(vimFirefoxDir, { recursive: true, force: true });
copyRecursive(path.join(DIST, 'vim'), vimFirefoxDir);
fs.copyFileSync(path.join(DIST, 'vim', 'manifest.firefox.json'), path.join(vimFirefoxDir, 'manifest.json'));
fs.rmSync(path.join(vimFirefoxDir, 'manifest.firefox.json'), { force: true });
zipDir(vimFirefoxDir, path.join(RELEASES, `cf-studio-vim-firefox-v${VERSION}.zip`));

// 5. Source archive for Firefox AMO review
const srcOut = path.join(RELEASES, `cf-studio-source-v${VERSION}.zip`);
zipDir(ROOT, srcOut, ['.git', 'node_modules', 'dist']);

console.log(`Release archives created in ${path.relative(ROOT, RELEASES)}:`);
for (const f of fs.readdirSync(RELEASES).sort()) {
  const kb = (fs.statSync(path.join(RELEASES, f)).size / 1024).toFixed(1);
  console.log(`  - ${f} (${kb} KB)`);
}
