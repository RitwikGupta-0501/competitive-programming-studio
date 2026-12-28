# CP Studio — Competitive Programming UI

A Manifest V3 browser extension that upgrades **Codeforces**, **AtCoder**, and **CodeChef** with a clean split-pane workspace, CodeMirror 6 editor, Companion Bar, and unified analytics dashboard — **no local server required**.

## Features

- **Side-by-side workspace (Codeforces & AtCoder):** Problem statement on the left and a **CodeMirror 6** editor with language highlighting, CP snippets, custom templates, Copy button, and per-problem autosave on the right. Supports `contest`, `problemset`, `gym`, and `group` Codeforces problem pages.
- **Run Tests via Judge Custom Invocation:** Parses sample tests automatically and runs them against Codeforces `/data/customtest` (up to 3 in parallel) or AtCoder `custom_test`, with side-by-side diffs, **per-case run & delete**, and **persistent custom tests** saved in IndexedDB.
- **Direct Submit + Live Verdict Polling:** Respects Cloudflare Turnstile verification (never bypasses it), pre-fills AtCoder's native Submit page, and polls verdicts accurately with exact problem matching.
- **Problem Details & Navigation:** Shows rating, solved count, time/memory limits, toggleable tags, spoiler-safe Editorial link, and Prev/Next contest navigation (Codeforces & AtCoder).
- **Per-problem Timer, Notes & Bookmarks:** Persisted locally in IndexedDB, with smart submit pause/resume that never restarts on already-accepted problems.
- **Unified Analytics Dashboard:** Combined Codeforces, AtCoder, and CodeChef stats (public handle-only Codeforces sync supported; optional API key/secret for signed requests), activity heatmap cross-filtered by actual solve date, rating history, topic mastery, verdict breakdown, search, and pagination.
- **Companion Bar (CodeChef + optional on CF/AtCoder):** Lightweight floating timer, bookmark, solved toggle, and inline notes popover.
- **Custom Themes:** 8 built-in themes plus JSON import/export, synced across Studio, Popup, Options, and Dashboard.

## Development

```bash
npm install
npm run build      # Rebuilds standard content/editor.bundle.js
npm run build:vim  # Builds separate Vim Edition extension into dist/vim/
npm test           # Runs Node built-in unit tests (tests/*.test.js)
```

## Load Unpacked

### Chrome / Brave / Edge
Use [manifest.json](manifest.json) (Chrome-clean MV3 service worker manifest):
1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select this folder.

### Firefox
Use [manifest.firefox.json](manifest.firefox.json) (MV3 event-page `background.scripts` + `gecko` settings):
1. Copy `manifest.firefox.json` over `manifest.json` in a build copy (or package folder).
2. Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on...** → select `manifest.json`.

## Separate Vim Edition
Run `npm run build:vim` to produce a standalone extension in `dist/vim/` with `@replit/codemirror-vim` bundled into `dist/vim/content/editor.bundle.js` and its own name (`CP Studio Vim`) and Firefox ID (`cf-studio-vim@local.dev`), leaving the standard extension lightweight. Load `dist/vim/` unpacked in Chrome/Edge (or swap `dist/vim/manifest.firefox.json` for Firefox).
