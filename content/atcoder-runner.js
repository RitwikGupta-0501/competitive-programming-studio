// Zero-server AtCoder helper matching the CFStudioRunner interface:
// - Problem metadata, handle, CSRF & sample test extraction from #task-statement
// - Run Tests via AtCoder Custom Test (/contests/<id>/custom_test)
// - Direct Submit via AtCoder submit form POST

(() => {
  const DEFAULT_LANGUAGES = [
    { id: '5028', label: 'C++ 23 (gcc 12.2)' },
    { id: '5001', label: 'C++ 20 (gcc 12.2)' },
    { id: '5055', label: 'Python (CPython 3.11.4)' },
    { id: '5078', label: 'Python (PyPy 3.10-v7.3.12)' },
    { id: '5005', label: 'Java (OpenJDK 17)' },
    { id: '5054', label: 'Rust (rustc 1.70.0)' },
    { id: '5009', label: 'JavaScript (Node.js 18.16.1)' }
  ];

  function parseProblemInfoFromUrl(urlStr = window.location.href) {
    const url = new URL(urlStr);
    const m = url.pathname.match(/^\/contests\/([^/]+)\/tasks\/([^/?#]+)/);
    if (!m) return null;
    const contestId = m[1];
    const taskId = m[2];
    const idxMatch = taskId.match(/_([a-zA-Z0-9]+)$/);
    return {
      section: 'contest',
      platform: 'atcoder',
      contestId,
      index: idxMatch ? idxMatch[1].toUpperCase() : taskId,
      submitUrl: `/contests/${contestId}/submit`,
      customTestUrl: `/contests/${contestId}/custom_test`,
      listUrl: `https://atcoder.jp/contests/${contestId}/tasks`,
      problemKey: taskId
    };
  }

  function getUserHandle() {
    const link = document.querySelector('#navbar-collapse a[href^="/users/"]');
    if (!link) return null;
    const m = link.getAttribute('href')?.match(/^\/users\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function getCsrfToken(doc = document) {
    const input = doc.querySelector('input[name="csrf_token"]');
    if (input?.value) return input.value;
    const meta = doc.querySelector('meta[name="csrf-token"]');
    if (meta?.content) return meta.content;
    return null;
  }

  function parseSampleTests(root = document) {
    const container =
      root.querySelector?.('.lang-en') ||
      root.querySelector?.('#task-statement .lang-en') ||
      root;

    const inputs = [];
    const outputs = [];
    const sections = container.querySelectorAll('section');

    for (const sec of sections) {
      const h3 = sec.querySelector('h3');
      const pre = sec.querySelector('pre');
      if (!h3 || !pre) continue;
      const heading = h3.textContent.trim().toLowerCase();
      const text = pre.textContent.replace(/\r/g, '').trimEnd();

      if (heading.includes('sample input') || heading.includes('入力例')) {
        inputs.push(text);
      } else if (heading.includes('sample output') || heading.includes('出力例')) {
        outputs.push(text);
      }
    }

    const samples = [];
    const count = Math.min(inputs.length, outputs.length);
    for (let i = 0; i < count; i++) {
      samples.push({
        id: `sample-${i + 1}`,
        label: `Sample ${i + 1}`,
        input: inputs[i],
        expected: outputs[i],
        isCustom: false
      });
    }
    return samples;
  }

  function parseDomDetails() {
    const h2 = document.querySelector('.col-sm-12 span.h2');
    let title = '';
    if (h2) {
      const clone = h2.cloneNode(true);
      clone.querySelectorAll('a, button').forEach((n) => n.remove());
      title = clone.textContent.trim();
    }

    let timeLimit = '';
    let memoryLimit = '';
    const paras = document.querySelectorAll('#main-container p');
    for (const p of paras) {
      const t = p.textContent;
      if (/Time Limit:/i.test(t) || /実行時間制限:/i.test(t)) {
        const tm = t.match(/Time Limit:\s*([^/]+)/i) || t.match(/実行時間制限:\s*([^/]+)/);
        const mm = t.match(/Memory Limit:\s*([^\n]+)/i) || t.match(/メモリ制限:\s*([^\n]+)/);
        if (tm) timeLimit = tm[1].trim();
        if (mm) memoryLimit = mm[1].trim();
        break;
      }
    }

    return {
      title,
      timeLimit,
      memoryLimit,
      domTags: [],
      domRating: null,
      hasSidebarStatus: false
    };
  }

  function getLanguagesFromPage(doc = document) {
    const select = doc.querySelector('select[name="data.LanguageId"]');
    if (!select || select.options.length === 0) return DEFAULT_LANGUAGES;
    return Array.from(select.options)
      .filter((opt) => opt.value)
      .map((opt) => ({
        id: opt.value,
        label: opt.textContent.trim(),
        selected: opt.selected
      }));
  }

  async function fetchLanguagesFromSubmitPage(contestId) {
    if (!contestId) return null;
    const cacheKey = `cfStudioAcLangs:${contestId}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }

    try {
      const res = await fetch(`https://atcoder.jp/contests/${contestId}/submit`, {
        credentials: 'include'
      });
      if (!res.ok || res.url.includes('/login')) return null;
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const select = doc.querySelector('select[name="data.LanguageId"]');
      if (!select || select.options.length === 0) return null;
      const langs = Array.from(select.options)
        .filter((opt) => opt.value)
        .map((opt) => ({
          id: opt.value,
          label: opt.textContent.trim(),
          selected: opt.selected
        }));
      if (langs.length > 0) {
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify(langs));
        } catch {
          // ignore quota errors
        }
        return langs;
      }
    } catch {
      // ignore network errors
    }
    return null;
  }

  function normalizeOutput(text) {
    if (window.CFStudioUtils?.normalizeOutput) return window.CFStudioUtils.normalizeOutput(text);
    return String(text || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .trimEnd();
  }

  async function runCustomTest({ sourceCode, input, programTypeId }) {
    const info = parseProblemInfoFromUrl();
    const fallbackUrl = info
      ? `https://atcoder.jp${info.customTestUrl}`
      : 'https://atcoder.jp/';

    if (!info) {
      return { ok: false, fallbackUrl, error: 'Could not determine AtCoder contest URL.' };
    }

    const csrfToken = getCsrfToken(document);
    if (!csrfToken) {
      return {
        ok: false,
        fallbackUrl,
        error: 'Log in to AtCoder to run Custom Tests.'
      };
    }

    try {
      // Snapshot previous Custom Test result so back-to-back sample runs don't read stale output
      let prevId = null;
      let prevTs = null;
      try {
        const prevRes = await fetch(
          `https://atcoder.jp/contests/${info.contestId}/custom_test/json?reload=true`,
          { credentials: 'include' }
        );
        if (prevRes.ok) {
          const prevJson = await prevRes.json().catch(() => null);
          prevId = prevJson?.Result?.Id ?? null;
          prevTs = prevJson?.Result?.TimeStamp ?? null;
        }
      } catch {
        // ignore snapshot failure
      }

      const submitBody = new URLSearchParams({
        'data.LanguageId': String(programTypeId),
        sourceCode,
        input,
        csrf_token: csrfToken
      });

      const postRes = await fetch(`https://atcoder.jp/contests/${info.contestId}/custom_test/submit/json`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: submitBody.toString()
      });

      if (!postRes.ok) {
        return {
          ok: false,
          fallbackUrl,
          error: `AtCoder Custom Test returned HTTP ${postRes.status}. Open the native page to run.`
        };
      }

      const postText = (await postRes.text()).trim();
      if (postText && postText !== '""' && postText !== '{}') {
        // AtCoder returns an empty JSON string or "{}" on success; non-empty text may be an error message
        let maybeErr = '';
        try {
          const parsed = JSON.parse(postText);
          if (typeof parsed === 'string' && parsed.trim()) maybeErr = parsed.trim();
        } catch {
          // non-JSON response
        }
        if (maybeErr) {
          return { ok: false, fallbackUrl, error: maybeErr };
        }
      }

      // Adaptive polling strictly for Status === 3 and a fresh Result
      const delays = [350, 450, 550, 700, 900];
      for (let i = 0; i < 32; i++) {
        const waitMs = delays[Math.min(i, delays.length - 1)];
        await new Promise((r) => setTimeout(r, waitMs));
        const pollRes = await fetch(
          `https://atcoder.jp/contests/${info.contestId}/custom_test/json?reload=true`,
          { credentials: 'include' }
        );
        if (!pollRes.ok) continue;
        const json = await pollRes.json().catch(() => null);
        if (!json || !json.Result) continue;

        const status = json.Result.Status;
        const curId = json.Result.Id ?? null;
        const curTs = json.Result.TimeStamp ?? null;
        const isStale =
          (prevId !== null && curId !== null && curId === prevId) ||
          (prevId === null && prevTs !== null && curTs !== null && curTs === prevTs);

        if (status === 3 && !isStale) {
          const stderr = json.Stderr || '';
          const stdout = json.Stdout || '';
          if (stderr && !stdout) {
            return {
              ok: false,
              fallbackUrl,
              error: stderr.trim(),
              verdict: `Exit ${json.Result.ExitCode ?? 'err'}`
            };
          }
          const timeMs = json.Result.TimeConsumption;
          return {
            ok: true,
            output: normalizeOutput(stdout),
            verdict: typeof timeMs === 'number' ? `${timeMs} ms` : 'Executed'
          };
        }
      }

      return {
        ok: false,
        fallbackUrl,
        error: 'Custom Test timed out while waiting for AtCoder.'
      };
    } catch (err) {
      return {
        ok: false,
        fallbackUrl,
        error: err?.message || 'Failed to reach AtCoder Custom Test.'
      };
    }
  }

  async function submitSolution({ problemInfo, sourceCode, programTypeId }) {
    const fallbackUrl = `https://atcoder.jp${problemInfo.submitUrl}`;
    const csrfToken = getCsrfToken(document);
    if (!csrfToken) {
      return { ok: false, fallbackUrl, error: 'Log in to AtCoder first to submit.' };
    }

    const fd = new URLSearchParams({
      'data.TaskScreenName': problemInfo.problemKey,
      'data.LanguageId': String(programTypeId),
      sourceCode,
      csrf_token: csrfToken
    });

    try {
      const res = await fetch(fallbackUrl, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: fd.toString()
      });

      if (res.url.includes('/login')) {
        return { ok: false, fallbackUrl, error: 'Please log in to AtCoder first.' };
      }
      if (!res.ok) {
        return { ok: false, fallbackUrl, error: `Submit returned HTTP ${res.status}.` };
      }

      // AtCoder redirects to /submissions/me on success; HTTP 200 with .alert-danger means validation failed
      if (!res.url.includes('/submissions/me')) {
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const alertEl = doc.querySelector('.alert-danger');
        if (alertEl?.textContent?.trim()) {
          return {
            ok: false,
            fallbackUrl,
            error: alertEl.textContent.trim().replace(/\s+/g, ' ')
          };
        }
      }

      return {
        ok: true,
        redirectUrl: `https://atcoder.jp/contests/${problemInfo.contestId}/submissions/me`
      };
    } catch (err) {
      return { ok: false, fallbackUrl, error: err?.message || 'Failed to submit to AtCoder.' };
    }
  }

  async function fetchLatestSubmission({ problemInfo }) {
    if (!problemInfo?.contestId || !problemInfo?.problemKey) return null;
    try {
      const url = `https://atcoder.jp/contests/${problemInfo.contestId}/submissions/me`;
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok || res.url.includes('/login')) return null;
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const rows = Array.from(doc.querySelectorAll('table tbody tr'));
      const taskHrefSuffix = `/tasks/${problemInfo.problemKey}`;

      for (const row of rows) {
        const taskLink = row.querySelector(`a[href$="${taskHrefSuffix}"]`);
        if (!taskLink) continue;

        const subLink = row.querySelector('a[href*="/submissions/"]');
        const subHref = subLink?.getAttribute('href') || '';
        const idMatch = subHref.match(/\/submissions\/(\d+)/);
        const id = idMatch ? idMatch[1] : null;
        if (!id) continue;

        const statusCell = row.querySelector('td.text-center, td .label')?.closest('td') || row.querySelectorAll('td')[6];
        const statusText = (statusCell?.textContent || '').replace(/\s+/g, ' ').trim();
        const labelEl = row.querySelector('.label');
        const labelText = (labelEl?.textContent || '').trim();
        const verdict = labelText || statusText || 'WJ';

        const isJudging =
          /^(WJ|WR|\d+\/\d+)$/i.test(verdict) ||
          /WJ|WR|judg/i.test(statusText) ||
          /\d+\s*\/\s*\d+/.test(statusText);

        let time = '';
        let memory = '';
        const tds = Array.from(row.querySelectorAll('td'));
        for (const td of tds) {
          const t = td.textContent.trim();
          if (!time && /^\d+\s*ms$/i.test(t)) time = t;
          else if (!memory && /^\d+\s*KB$/i.test(t)) memory = t;
        }

        return {
          id,
          verdict,
          statusText: statusText || verdict,
          isJudging,
          time,
          memory,
          url: `https://atcoder.jp/contests/${problemInfo.contestId}/submissions/${id}`
        };
      }
    } catch {
      // ignore transient network errors
    }
    return null;
  }

  window.CFStudioAtCoderRunner = {
    DEFAULT_LANGUAGES,
    parseProblemInfoFromUrl,
    getUserHandle,
    parseSampleTests,
    parseDomDetails,
    getLanguagesFromPage,
    fetchLanguagesFromSubmitPage,
    normalizeOutput,
    runCustomTest,
    submitSolution,
    fetchLatestSubmission
  };
})();
