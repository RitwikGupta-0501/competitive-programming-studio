// Zero-server Codeforces helper:
// - Problem metadata, handle, CSRF & sample test extraction
// - Run Tests via Codeforces Custom Invocation (/customtest)
// - Direct Submit via Codeforces submit form POST

(() => {
  const DEFAULT_LANGUAGES = [
    { id: '91', label: 'GNU G++23 14.2 (64 bit, msys2)' },
    { id: '89', label: 'GNU G++20 13.2 (64 bit, winlibs)' },
    { id: '54', label: 'GNU G++17 7.3.0' },
    { id: '70', label: 'PyPy 3.10 (7.3.15, 64bit)' },
    { id: '31', label: 'Python 3.8.10' },
    { id: '87', label: 'Java 21 64bit' },
    { id: '75', label: 'Rust 1.75.0 (2021)' },
    { id: '55', label: 'Node.js 15.8.0 (64bit)' }
  ];

  function parseProblemInfoFromUrl(urlStr = window.location.href) {
    const url = new URL(urlStr);
    const path = url.pathname;

    // /contest/1234/problem/A
    let m = path.match(/^\/contest\/(\d+)\/problem\/([A-Za-z0-9]+)/);
    if (m) {
      return {
        section: 'contest',
        contestId: m[1],
        index: m[2].toUpperCase(),
        submitUrl: `/contest/${m[1]}/submit`,
        problemKey: `${m[1]}${m[2].toUpperCase()}`
      };
    }

    // /problemset/problem/1234/A
    m = path.match(/^\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/);
    if (m) {
      return {
        section: 'problemset',
        contestId: m[1],
        index: m[2].toUpperCase(),
        submitUrl: `/problemset/submit`,
        problemKey: `${m[1]}${m[2].toUpperCase()}`
      };
    }

    // /gym/123456/problem/A
    m = path.match(/^\/gym\/(\d+)\/problem\/([A-Za-z0-9]+)/);
    if (m) {
      return {
        section: 'gym',
        contestId: m[1],
        index: m[2].toUpperCase(),
        submitUrl: `/gym/${m[1]}/submit`,
        problemKey: `${m[1]}${m[2].toUpperCase()}`
      };
    }

    return null;
  }

  function getUserHandle() {
    const profileLink = document.querySelector('#header .lang-chooser a[href^="/profile/"]');
    if (!profileLink) return null;
    const match = profileLink.getAttribute('href')?.match(/^\/profile\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function getCsrfToken(doc = document) {
    const meta = doc.querySelector('meta[name="X-Csrf-Token"]');
    if (meta?.content) return meta.content;
    const input = doc.querySelector('input[name="csrf_token"]');
    if (input?.value) return input.value;
    return null;
  }

  function extractPreText(preEl) {
    if (!preEl) return '';
    // Codeforces wraps multi-line sample inputs in <div class="test-example-line">
    const lines = preEl.querySelectorAll('.test-example-line');
    if (lines.length > 0) {
      return Array.from(lines)
        .map((div) => div.textContent.replace(/\r/g, ''))
        .join('\n')
        .trimEnd();
    }
    return preEl.innerText.replace(/\r/g, '').trimEnd();
  }

  function parseSampleTests(root = document) {
    const samples = [];
    const sampleContainer = root.querySelector('.sample-test');
    if (!sampleContainer) return samples;

    const inputs = sampleContainer.querySelectorAll('.input pre');
    const outputs = sampleContainer.querySelectorAll('.output pre');
    const count = Math.min(inputs.length, outputs.length);

    for (let i = 0; i < count; i++) {
      samples.push({
        id: `sample-${i + 1}`,
        label: `Sample ${i + 1}`,
        input: extractPreText(inputs[i]),
        expected: extractPreText(outputs[i]),
        isCustom: false
      });
    }
    return samples;
  }

  function parseDomDetails(root = document) {
    const titleEl = root.querySelector('.problem-statement .header .title');
    const timeEl = root.querySelector('.problem-statement .header .time-limit');
    const memEl = root.querySelector('.problem-statement .header .memory-limit');
    const solvedEl = root.querySelector('.sidebar a[href*="status"]');

    const stripLabel = (el) => {
      if (!el) return '';
      const clone = el.cloneNode(true);
      clone.querySelector('.property-title')?.remove();
      return clone.textContent.trim();
    };

    const tagEls = root.querySelectorAll('.tag-box');
    const domTags = [];
    let domRating = null;
    for (const el of tagEls) {
      const text = el.textContent.trim();
      const ratingMatch = text.match(/^\*(\d+)$/);
      if (ratingMatch) {
        domRating = Number(ratingMatch[1]);
      } else if (text) {
        domTags.push(text);
      }
    }

    return {
      title: titleEl ? titleEl.textContent.trim() : '',
      timeLimit: stripLabel(timeEl),
      memoryLimit: stripLabel(memEl),
      domTags,
      domRating,
      hasSidebarStatus: Boolean(solvedEl)
    };
  }

  function getLanguagesFromPage(doc = document) {
    const select = doc.querySelector('select[name="programTypeId"]');
    if (!select || select.options.length === 0) {
      return DEFAULT_LANGUAGES;
    }
    return Array.from(select.options).map((opt) => ({
      id: opt.value,
      label: opt.textContent.trim(),
      selected: opt.selected
    }));
  }

  function normalizeOutput(text) {
    return String(text || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .trimEnd();
  }

  function isCloudflareOrLoginPage(html, finalUrl = '', status = 200) {
    if (finalUrl.includes('/enter')) {
      return { blocked: true, reason: 'Please log in to Codeforces first.' };
    }
    const isChallengePage =
      /<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(html) ||
      /id=["'](?:cf-)?challenge-(?:running|form|stage)["']/i.test(html) ||
      ((status === 403 || status === 503) && /cloudflare/i.test(html));
    if (isChallengePage) {
      return {
        blocked: true,
        reason: 'Codeforces requested a browser check. Open the native page to complete it.'
      };
    }
    return { blocked: false, reason: null };
  }

  function collectHiddenFields(form) {
    const fields = {};
    if (!form) return fields;
    for (const input of form.querySelectorAll('input[type="hidden"][name]')) {
      fields[input.name] = input.value;
    }
    return fields;
  }

  function mergeLiveFormTokens(fd) {
    for (const fieldName of ['ftaa', 'bfaa', '_tta']) {
      if (!fd.get(fieldName)) {
        const liveInput = document.querySelector(`input[name="${fieldName}"]`);
        if (liveInput?.value) {
          fd.set(fieldName, liveInput.value);
        }
      }
    }
  }

  function appendCsrfQuery(urlStr, csrfToken) {
    const u = new URL(urlStr, 'https://codeforces.com');
    if (csrfToken && !u.searchParams.has('csrf_token')) {
      u.searchParams.set('csrf_token', csrfToken);
    }
    return u.toString();
  }

  async function runCustomTest({ sourceCode, input, programTypeId }) {
    const customTestUrl = 'https://codeforces.com/customtest';

    // 1. Fetch fresh /customtest form to get current CSRF token & hidden fields
    const getRes = await fetch(customTestUrl, {
      method: 'GET',
      credentials: 'include'
    });
    const getHtml = await getRes.text();
    const checkGet = isCloudflareOrLoginPage(getHtml, getRes.url, getRes.status);
    if (checkGet.blocked) {
      return { ok: false, fallbackUrl: customTestUrl, error: checkGet.reason };
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(getHtml, 'text/html');
    const form =
      doc.querySelector('form.customtest-form') ||
      Array.from(doc.querySelectorAll('form')).find(
        (f) => f.querySelector('select[name="programTypeId"]') || f.querySelector('textarea[name="input"]')
      );

    if (!form) {
      return {
        ok: false,
        fallbackUrl: customTestUrl,
        error: 'Could not locate Custom Invocation form. Are you logged in?'
      };
    }

    const csrfToken = getCsrfToken(doc) || getCsrfToken(document);
    if (!csrfToken) {
      return {
        ok: false,
        fallbackUrl: customTestUrl,
        error: 'Missing CSRF token. Please refresh or log in to Codeforces.'
      };
    }

    // 2. Build FormData matching the exact fields on /customtest
    const fd = new FormData();
    const hidden = collectHiddenFields(form);
    for (const [k, v] of Object.entries(hidden)) {
      fd.set(k, v);
    }
    fd.set('csrf_token', csrfToken);
    if (!fd.has('action')) {
      fd.set('action', 'submit');
    }
    fd.set('programTypeId', String(programTypeId));
    fd.set('source', sourceCode);
    fd.set('input', input);
    if (!fd.has('tabSize')) {
      fd.set('tabSize', '4');
    }
    mergeLiveFormTokens(fd);

    const actionAttr = form.getAttribute('action') || '/customtest';
    const postUrl = appendCsrfQuery(actionAttr, csrfToken);

    const postRes = await fetch(postUrl, {
      method: 'POST',
      credentials: 'include',
      body: fd
    });
    const postHtml = await postRes.text();
    const checkPost = isCloudflareOrLoginPage(postHtml, postRes.url, postRes.status);
    if (checkPost.blocked) {
      return { ok: false, fallbackUrl: customTestUrl, error: checkPost.reason };
    }

    // 3. Parse output / error / verdict from response HTML
    const resDoc = parser.parseFromString(postHtml, 'text/html');
    const outputEl =
      resDoc.querySelector('textarea[name="output"]') ||
      resDoc.querySelector('#output') ||
      resDoc.querySelector('pre.output');
    const errorEl =
      resDoc.querySelector('.customtest-error') ||
      resDoc.querySelector('.error.for__source') ||
      resDoc.querySelector('.error.for__programTypeId') ||
      resDoc.querySelector('.shiftUp.error');

    const verdictEl = resDoc.querySelector('.customtest-verdict, .verdict-accepted, .verdict-rejected');
    const output = outputEl ? ('value' in outputEl ? outputEl.value : outputEl.textContent) : '';
    const errorMsg = errorEl ? errorEl.textContent.trim() : '';

    if (errorMsg && !output) {
      return {
        ok: false,
        fallbackUrl: customTestUrl,
        error: errorMsg,
        verdict: verdictEl ? verdictEl.textContent.trim() : 'Error'
      };
    }

    if (!outputEl) {
      return {
        ok: false,
        fallbackUrl: customTestUrl,
        error: 'Custom Invocation did not return an output block. You can run it directly on the Custom Test page.'
      };
    }

    return {
      ok: true,
      output: normalizeOutput(output),
      verdict: verdictEl ? verdictEl.textContent.trim() : 'Executed'
    };
  }

  async function submitSolution({ problemInfo, sourceCode, programTypeId }) {
    const fallbackUrl = `https://codeforces.com${problemInfo.submitUrl}`;

    // Prefer a submit form already on the current page (e.g., sidebar quick submit),
    // otherwise fetch the submit page.
    let form = document.querySelector('form.submit-form, form.submitForm');
    let formDoc = document;

    if (!form) {
      const getRes = await fetch(fallbackUrl, {
        method: 'GET',
        credentials: 'include'
      });
      const getHtml = await getRes.text();
      const checkGet = isCloudflareOrLoginPage(getHtml, getRes.url, getRes.status);
      if (checkGet.blocked) {
        return { ok: false, fallbackUrl, error: checkGet.reason };
      }
      const parser = new DOMParser();
      formDoc = parser.parseFromString(getHtml, 'text/html');
      form = formDoc.querySelector('form.submit-form, form.submitForm');
    }

    const csrfToken = getCsrfToken(formDoc) || getCsrfToken(document);
    if (!csrfToken) {
      return {
        ok: false,
        fallbackUrl,
        error: 'Missing CSRF token. Please log in to Codeforces and refresh.'
      };
    }

    const fd = new FormData();
    const hidden = collectHiddenFields(form);
    for (const [k, v] of Object.entries(hidden)) {
      fd.set(k, v);
    }

    fd.set('csrf_token', csrfToken);
    if (!fd.has('action')) {
      fd.set('action', 'submitSolutionFormSubmitted');
    }
    if (problemInfo.section === 'problemset') {
      fd.set('submittedProblemCode', `${problemInfo.contestId}${problemInfo.index}`);
    } else {
      fd.set('contestId', problemInfo.contestId);
      fd.set('submittedProblemIndex', problemInfo.index);
    }
    fd.set('programTypeId', String(programTypeId));
    fd.set('source', sourceCode);
    fd.set('tabSize', '4');
    mergeLiveFormTokens(fd);

    const actionAttr = form?.getAttribute('action') || problemInfo.submitUrl;
    const postUrl = appendCsrfQuery(actionAttr, csrfToken);

    const postRes = await fetch(postUrl, {
      method: 'POST',
      credentials: 'include',
      body: fd
    });
    const postHtml = await postRes.text();
    const checkPost = isCloudflareOrLoginPage(postHtml, postRes.url, postRes.status);
    if (checkPost.blocked) {
      return { ok: false, fallbackUrl, error: checkPost.reason };
    }

    // Check for inline validation errors returned by Codeforces
    const parser = new DOMParser();
    const resDoc = parser.parseFromString(postHtml, 'text/html');
    const errEl = resDoc.querySelector(
      '.error.for__source, .error.for__submittedProblemCode, .error.for__submittedProblemIndex, .error.for__programTypeId, .error.for__sourceFile, form.submit-form .error, form.submitForm .error, .shiftUp.error'
    );
    if (errEl && errEl.textContent.trim()) {
      return {
        ok: false,
        fallbackUrl,
        error: errEl.textContent.trim().replace(/\s+/g, ' ')
      };
    }

    // Codeforces redirects to /my or /status when a submission is actually accepted into the queue
    const stayedOnSubmit = /\/submit(\?|$|\/)/i.test(postRes.url);
    if (stayedOnSubmit) {
      return {
        ok: false,
        fallbackUrl,
        error: 'Codeforces did not accept the submission. Open the native Submit page to check for validation errors or browser checks.'
      };
    }

    return {
      ok: true,
      redirectUrl: postRes.url
    };
  }

  window.CFStudioRunner = {
    DEFAULT_LANGUAGES,
    parseProblemInfoFromUrl,
    getUserHandle,
    parseSampleTests,
    parseDomDetails,
    getLanguagesFromPage,
    normalizeOutput,
    runCustomTest,
    submitSolution
  };
})();
