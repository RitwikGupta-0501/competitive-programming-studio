# Contributing to CP Studio

Thank you for your interest in contributing to **CP Studio**!

## Getting Started

1. Fork the repository and clone your fork locally.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the extension bundles:
   ```bash
   npm run build      # Standard edition (content/editor.bundle.js)
   npm run build:vim  # Vim edition (dist/vim/)
   ```
4. Load unpacked in your browser:
   - **Chrome / Edge / Brave:** Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the repo root (or `dist/vim/` for Vim).
   - **Firefox (140+):** Run `npm run package`, then load `dist/firefox/manifest.json` (or `dist/vim-firefox/manifest.json`) in `about:debugging#/runtime/this-firefox`.

## Running Tests & Packaging

Before opening a pull request, make sure tests and builds pass:

```bash
npm test          # Runs Node built-in unit tests (tests/*.test.js)
npm run build     # Verifies standard CodeMirror bundle
npm run build:vim # Verifies Vim edition bundle
```

## Making Changes

- Create a feature or fix branch from `main` (e.g., `fix/verdict-matching` or `feat/atcoder-nav`).
- Keep commits focused and use clear commit messages (e.g., `fix:`, `feat:`, `chore:`, `docs:`).
- Do **not** modify `cfStudio*` storage keys or IndexedDB store names without a backwards-compatible migration, since existing users store drafts, notes, and timers locally.
- Add or update unit tests in `tests/` for pure logic, parsers, and background handlers.
- Never add code that bypasses CAPTCHAs, Cloudflare Turnstile, or judge access controls.

## Pull Requests

- Describe what changed, why, and how you tested it (include screenshots for UI changes).
- Make sure `npm test` and both `build` / `build:vim` pass.

## Reporting Bugs & Feature Requests

Open an issue on [GitHub Issues](https://github.com/RitwikGupta-0501/cp-studio/issues) with:
- Browser and version (Chrome, Firefox, Edge, etc.)
- Edition (`CP Studio` or `CP Studio Vim`)
- Steps to reproduce and any console errors (from the page DevTools or extension service worker).

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
