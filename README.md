# CF Studio — Better Codeforces UI

A Manifest V3 browser extension that upgrades Codeforces problem pages with a clean split-pane workspace — **no local server required**.

## Features

- **Side-by-side workspace**: Problem statement on the left (resizable) and a line-numbered editor with Tab/auto-indent and per-problem autosave on the right.
- **Run Tests via Codeforces Custom Invocation**: Automatically parses sample test cases and runs them using your logged-in session against `https://codeforces.com/customtest` (exact same compilers and environment as the judge). Also supports adding custom tests.
- **Direct Submit + Live Verdict**: Submits directly using your Codeforces session and polls `codeforces.com/api/user.status` to show live verdict updates (`TESTING`, `ACCEPTED`, `WRONG ANSWER`, runtime, and memory).
- **Problem Details**: Shows problem ID, color-coded rating, solved count, time/memory limits, and toggleable tags (cached from `codeforces.com/api/problemset.problems`).
- **Timer**: Per-problem stopwatch persisted in `chrome.storage.local`.
- **Clean UI + Theme Toggle**: Switch between Dark/Light themes or toggle back to the original Codeforces UI anytime.

## Load Unpacked (Chrome / Brave / Edge)

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select this folder (`cf-studio`)
4. Visit any problem page on `https://codeforces.com/problemset/problem/...` or `https://codeforces.com/contest/.../problem/...`

## Notes

- You must be logged in to Codeforces for **Run Tests** and **Submit** to work.
- If Codeforces triggers a browser check (Cloudflare) or changes a form layout, the extension shows a fallback link to open the native Custom Test / Submit page directly.
- No build step is required. To upgrade the `<textarea>` editor to **CodeMirror 6** later, add a small bundler (e.g., Vite/esbuild) and swap out the editor mount inside `content/content.js`.
