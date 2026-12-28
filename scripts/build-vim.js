// Builds the standalone CF Studio Vim Edition extension into dist/vim/.
// Keeps the standard extension's content/editor.bundle.js completely free of Vim.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'dist', 'vim');

const COPY_ITEMS = [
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

function writeVimManifest(srcName, destName, geckoId) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, srcName), 'utf8'));
  manifest.name = 'CP Studio Vim';
  manifest.description = `${manifest.description} (Vim keybindings edition)`;
  if (manifest.action?.default_title) {
    manifest.action.default_title = 'CP Studio Vim Settings';
  }
  if (geckoId && manifest.browser_specific_settings?.gecko) {
    manifest.browser_specific_settings.gecko.id = geckoId;
  }
  fs.writeFileSync(path.join(OUT_DIR, destName), JSON.stringify(manifest, null, 2) + '\n');
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

for (const item of COPY_ITEMS) {
  const src = path.join(ROOT, item);
  if (fs.existsSync(src)) {
    copyRecursive(src, path.join(OUT_DIR, item));
  }
}

// Swap in emerald-green bracket icons for the Vim edition
for (const size of [16, 48, 128]) {
  const vimIcon = path.join(ROOT, 'assets', 'icons', `vim-icon-${size}.png`);
  if (fs.existsSync(vimIcon)) {
    fs.copyFileSync(vimIcon, path.join(OUT_DIR, 'assets', 'icons', `icon-${size}.png`));
  }
}

const esbuildBin = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');
execFileSync(
  esbuildBin,
  [
    path.join(ROOT, 'src', 'editor-entry-vim.js'),
    '--bundle',
    '--minify',
    '--format=iife',
    `--outfile=${path.join(OUT_DIR, 'content', 'editor.bundle.js')}`
  ],
  { stdio: 'inherit' }
);

writeVimManifest('manifest.json', 'manifest.json');
writeVimManifest('manifest.firefox.json', 'manifest.firefox.json', 'cf-studio-vim@local.dev');

console.log(`Built CF Studio Vim edition at ${path.relative(ROOT, OUT_DIR)}`);
