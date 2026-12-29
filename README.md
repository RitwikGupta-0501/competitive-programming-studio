<p align="center">
  <img src="assets/icons/cp-studio-logo.png" width="84" alt="CP Studio logo" />
  &nbsp;&nbsp;&nbsp;
  <img src="assets/icons/cp-studio-vim-logo.png" width="84" alt="CP Studio Vim logo" />
</p>

<h1 align="center">Competitive Programming Studio</h1>

<p align="center">
  A Manifest V3 browser extension that upgrades <strong>Codeforces</strong>, <strong>AtCoder</strong>, and <strong>CodeChef</strong> with a clean split-pane workspace, CodeMirror 6 editor, Companion Bar, and unified analytics dashboard — <strong>no local server required</strong>.
</p>

<p align="center">
  <a href="https://github.com/RitwikGupta-0501/cp-studio/releases/latest">Download Latest Release</a> ·
  <a href="PRIVACY.md">Privacy Policy</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="LICENSE">MIT License</a>
</p>

---

## Screenshots

| Dark Workspace | Light Workspace |
| :---: | :---: |
| ![CP Studio dark split-pane workspace](docs/screenshots/workspace-dark.png) | ![CP Studio light split-pane workspace](docs/screenshots/workspace-light.png) |

| Themes & Settings | Analytics Dashboard |
| :---: | :---: |
| ![CP Studio themes and settings](docs/screenshots/settings-themes.png) | ![CP Studio analytics dashboard](docs/screenshots/analytics-dashboard.png) |

---

## Features

- **Side-by-side workspace (Codeforces & AtCoder):** Problem statement on the left and a **CodeMirror 6** editor with language highlighting, CP snippets, custom templates, Copy button, and per-problem autosave on the right. Supports `contest`, `problemset`, `gym`, and `group` Codeforces problem pages.
- **Run Tests via Judge Custom Invocation:** Parses sample tests automatically and runs them against Codeforces `/data/customtest` (up to 3 in parallel) or AtCoder `custom_test`, with side-by-side diffs, **per-case run & delete**, and **persistent custom tests** saved in IndexedDB.
- **Direct Submit + Live Verdict Polling:** Respects Cloudflare Turnstile verification (never bypasses it), pre-fills AtCoder's native Submit page, and polls verdicts accurately with exact problem matching.
- **Problem Details & Navigation:** Shows rating, solved count, time/memory limits, toggleable tags, spoiler-safe Editorial link, and Prev/Next contest navigation (Codeforces & AtCoder).
- **Per-problem Timer, Notes & Bookmarks:** Persisted locally in IndexedDB, with smart submit pause/resume that never restarts on already-accepted problems.
- **Unified Analytics Dashboard:** Combined Codeforces, AtCoder, and CodeChef stats (public handle-only Codeforces sync supported; optional API key/secret for signed requests), activity heatmap cross-filtered by actual solve date, rating history, topic mastery, interactive verdict donut, platform badges, search, and pagination.
- **Companion Bar (CodeChef + optional on CF/AtCoder):** Lightweight floating timer, bookmark, solved toggle, and inline notes popover.
- **Custom Themes:** 8 built-in dark & light themes plus JSON import/export, synced across Studio, Popup, Options, and Dashboard.
- **Separate Vim Edition:** Optional standalone **`CP Studio Vim`** build with `@replit/codemirror-vim` keybindings and a distinct emerald-green icon so the standard extension stays lightweight.

---

## Installation (From GitHub Releases)

Download the archive for your browser and edition from the [Latest Release](https://github.com/RitwikGupta-0501/cp-studio/releases/latest):

| Edition | Chrome / Brave / Edge | Firefox (140+) |
| --- | --- | --- |
| **CP Studio** (Standard) | `cf-studio-chrome-v*.zip` | `cf-studio-firefox-v*.zip` |
| **CP Studio Vim** | `cf-studio-vim-chrome-v*.zip` | `cf-studio-vim-firefox-v*.zip` |

### Chrome / Brave / Edge
1. Download and unzip the `chrome` archive for your preferred edition.
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder.

### Firefox (140+)
1. Download and unzip the `firefox` archive for your preferred edition.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...** and select `manifest.json` inside the extracted folder.

---

## Development

```bash
npm install
npm run build      # Rebuilds standard content/editor.bundle.js
npm run build:vim  # Builds separate Vim edition into dist/vim/
npm run package    # Creates Chrome, Firefox, Vim, and source ZIPs in dist/releases/
npm test           # Runs Node built-in unit tests (tests/*.test.js)
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on branches, testing, and pull requests.

## Privacy & License

- **Privacy:** All user data is stored locally in your browser. See [PRIVACY.md](PRIVACY.md).
- **License:** [MIT License](LICENSE)
