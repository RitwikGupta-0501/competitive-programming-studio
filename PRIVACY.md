# Privacy Policy — CP Studio

**Last updated:** December 28, 2026  
**Applies to:** CP Studio — Competitive Programming UI and CP Studio Vim — Competitive Programming UI (Chrome & Firefox extensions)

## Summary

CP Studio is a **local-first, zero-server** browser extension. All of your personal data stays on your device. We do **not** collect, sell, rent, track, or transmit your data to any developer-owned or third-party analytics server.

## Data Stored Locally

The extension stores the following data locally in your browser (using `chrome.storage` and IndexedDB):

- **Preferences & settings:** Theme choice, editor options, layout preferences, site modes, and keyboard shortcuts.
- **User-created content:** Code drafts, problem notes, bookmarks, solve timers, custom test cases, custom code templates, and imported custom themes.
- **Platform handles & optional API credentials:** Connected Codeforces, AtCoder, and CodeChef handles, plus an optional Codeforces API Key & Secret if you choose to enter one.
- **Rebuildable cache:** Public problem metadata, rating history, and submission history fetched for display in the extension.

## Network Requests

Requests are made **directly from your browser** only to the competitive programming platforms you use:

- `https://codeforces.com/*` — Problem pages, sample test execution (Custom Invocation), submissions using your logged-in session, and public/optional-signed API calls (`user.info`, `user.rating`, `user.status`, `problemset.problems`).
- `https://atcoder.jp/*` — Task pages, Custom Tests, task lists for navigation, rating history, and native Submit page pre-fill.
- `https://kenkoooo.com/*` — Public AtCoder Problems API for submission history and problem difficulty estimates.
- `https://www.codechef.com/*` — Public profile rating, stars, and solved count.

No external tracking scripts, ads, telemetry, or intermediate servers are used.

## Permissions Used

- **`storage` / `unlimitedStorage`:** Saves your settings, drafts, notes, timers, custom tests, custom themes, and problem cache locally.
- **`tabs`:** Reads the active tab's URL hostname when opening the popup to show the current platform badge, and opens the extension's Settings/Dashboard tabs.

## Data Retention & Deletion

- **Clear cache:** Use **Clear Cache** in the popup or **Settings → Data & Cache** to delete rebuildable API cache without removing your notes or drafts.
- **Export / backup:** Export your local user data as JSON anytime from **Settings → Data & Cache**.
- **Disconnect accounts:** Remove saved handles or Codeforces API credentials anytime in **Settings → Platforms & API**.
- **Full removal:** Uninstalling the extension deletes all locally stored extension data (except anything synced by your browser's own `chrome.storage.sync`).

## Contact

If you have questions about this privacy policy, please open an issue in the extension's GitHub repository.
