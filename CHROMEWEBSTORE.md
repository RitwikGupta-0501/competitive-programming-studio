# Chrome Web Store Listing — CP Studio

**Last Updated:** 2026-12-28  
**Version:** 0.2.0

## Store Copy

- **Name:** CP Studio — Competitive Programming UI
- **Short Description:** Split-pane editor, sample test runner, timer, notes, Companion Bar, and unified analytics for Codeforces, AtCoder, and CodeChef.
- **Long Description:**  
  Upgrade your browser-based competitive programming workflow without installing a local server. CP Studio turns Codeforces (`contest`, `problemset`, `gym`, `group`) and AtCoder problem pages into a clean, resizable split-pane workspace with syntax highlighting, snippets, custom templates, per-problem autosave, and persistent custom test cases. Run samples directly via each judge's custom test tool with side-by-side diffs, track solve time and notes, and review unified progress across Codeforces, AtCoder, and CodeChef in the built-in analytics dashboard. CodeChef pages get a lightweight floating Companion Bar for quick timing, bookmarking, and notes.

## Permissions Justification

| Permission | Reason |
|---|---|
| `storage` | Saves user preferences, theme selection, editor options, and connected platform handles. |
| `unlimitedStorage` | Stores problem notes, code drafts, custom test cases, custom themes, and cached problem metadata locally without hitting small quota limits. |
| `tabs` | Reads the active tab's hostname when opening the extension popup so it displays the current judge platform badge. |

## Host Permissions Justification

| Host | Reason |
|---|---|
| `https://codeforces.com/*` | Injects the split-pane workspace on problem pages, runs sample tests via Custom Invocation, fetches public problem/submission stats, and submits using the user's logged-in session. |
| `https://atcoder.jp/*` | Injects the workspace on task pages, runs Custom Tests, fetches task navigation lists and rating history, and pre-fills the native Submit page. |
| `https://kenkoooo.com/*` | Fetches public AtCoder submission history and problem difficulty estimates from the AtCoder Problems API. |
| `https://www.codechef.com/*` | Injects the floating Companion Bar on problem pages and reads public profile rating/solved counts when the user connects their handle. |

## Privacy & Data Use

- **All user data is stored locally** in the browser (IndexedDB / `chrome.storage`). No third-party analytics, ads, or external developer servers are used.
- Codeforces API Key & Secret are **optional** (public endpoints work with handle only) and never leave the browser except when signing requests directly to `https://codeforces.com/api/`.

## Version History

- **0.2.0 (2026-12-28):** Added shared utils & unit tests, fixed false-positive CF verdict matching, fixed popup custom themes, fixed AtCoder newest-3000 submission caching, fixed CodeChef solved count merge, fixed dashboard platform-specific rating colors & time tracking, added dashboard search/pagination & `solvedAt` heatmap filtering, added persistent custom tests with per-case run/delete, added CF group support & AtCoder Prev/Next navigation, added Copy Code & Editorial links, generated 16/48/128 PNG icons, split Chrome & Firefox manifests.
- **0.1.0:** Initial release.

## Pre-Publish Checklist

- [x] `manifest_version: 3` with Chrome-clean `background.service_worker`
- [x] Real 16×16, 48×48, and 128×128 PNG icons wired in `manifest.json`
- [ ] At least 1 screenshot at `1280×800` or `640×400`
- [ ] Live privacy policy URL matching data use disclosure
- [ ] Exclude `.git/`, `node_modules/`, `tests/`, `manifest.firefox.json`, and `CHROMEWEBSTORE.md` from the Chrome Web Store ZIP
