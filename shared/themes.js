// CF Studio — Single-source-of-truth theme registry, validator, and CSS variable applier.
// Exposed as window.CFStudioThemes for content scripts, Options, Dashboard, and Companion Bar.

(() => {
  const SCHEMA_VERSION = 'cf-studio-theme/v1';

  const SAFE_COLOR_RE =
    /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/;

  const BUILTIN_THEMES = [
    {
      schema: SCHEMA_VERSION,
      id: 'dark',
      name: 'One Dark Pro',
      mode: 'dark',
      builtin: true,
      useOneDark: true,
      colors: {
        bg: '#282c34',
        surface: '#21252b',
        surfaceElev: '#2c313c',
        surfaceHover: '#353b45',
        border: '#3a404d',
        text: '#abb2bf',
        textStrong: '#e6ebf5',
        textMuted: '#7f848e',
        accent: '#61afef',
        green: '#98c379',
        greenSolid: '#4f9e59',
        greenHover: '#428a4b',
        red: '#e06c75',
        amber: '#e5c07b',
        purple: '#c678dd',
        cyan: '#56b6c2',
        orange: '#d19a66',
        statementBg: '#242830',
        statementCode: '#1e2227'
      },
      syntax: {
        keyword: '#c678dd',
        fn: '#61afef',
        str: '#98c379',
        num: '#d19a66',
        type: '#e5c07b',
        comment: '#5c6370',
        op: '#56b6c2',
        prop: '#e06c75'
      }
    },
    {
      schema: SCHEMA_VERSION,
      id: 'dracula',
      name: 'Dracula',
      mode: 'dark',
      builtin: true,
      colors: {
        bg: '#282a36',
        surface: '#21222c',
        surfaceElev: '#343746',
        surfaceHover: '#44475a',
        border: '#44475a',
        text: '#f8f8f2',
        textStrong: '#ffffff',
        textMuted: '#9aa2c2',
        accent: '#bd93f9',
        green: '#50fa7b',
        greenSolid: '#39a959',
        greenHover: '#2e8e49',
        red: '#ff5555',
        amber: '#f1fa8c',
        purple: '#ff79c6',
        cyan: '#8be9fd',
        orange: '#ffb86c',
        statementBg: '#242632',
        statementCode: '#1e1f29'
      },
      syntax: {
        keyword: '#ff79c6',
        fn: '#50fa7b',
        str: '#f1fa8c',
        num: '#bd93f9',
        type: '#8be9fd',
        comment: '#6272a4',
        op: '#ff79c6',
        prop: '#8be9fd'
      }
    },
    {
      schema: SCHEMA_VERSION,
      id: 'tokyo-night',
      name: 'Tokyo Night',
      mode: 'dark',
      builtin: true,
      colors: {
        bg: '#1a1b26',
        surface: '#16161e',
        surfaceElev: '#24283b',
        surfaceHover: '#2f3549',
        border: '#292e42',
        text: '#a9b1d6',
        textStrong: '#c0caf5',
        textMuted: '#565f89',
        accent: '#7aa2f7',
        green: '#9ece6a',
        greenSolid: '#4f9e59',
        greenHover: '#428a4b',
        red: '#f7768e',
        amber: '#e0af68',
        purple: '#bb9af7',
        cyan: '#7dcfff',
        orange: '#ff9e64',
        statementBg: '#181924',
        statementCode: '#13141c'
      },
      syntax: {
        keyword: '#bb9af7',
        fn: '#7aa2f7',
        str: '#9ece6a',
        num: '#ff9e64',
        type: '#2ac3de',
        comment: '#565f89',
        op: '#89ddff',
        prop: '#73daca'
      }
    },
    {
      schema: SCHEMA_VERSION,
      id: 'catppuccin',
      name: 'Catppuccin Mocha',
      mode: 'dark',
      builtin: true,
      colors: {
        bg: '#1e1e2e',
        surface: '#181825',
        surfaceElev: '#27273a',
        surfaceHover: '#313244',
        border: '#313244',
        text: '#cdd6f4',
        textStrong: '#f5f5ff',
        textMuted: '#7f849c',
        accent: '#cba6f7',
        green: '#a6e3a1',
        greenSolid: '#4f9e66',
        greenHover: '#418756',
        red: '#f38ba8',
        amber: '#f9e2af',
        purple: '#cba6f7',
        cyan: '#89dceb',
        orange: '#fab387',
        statementBg: '#1b1b29',
        statementCode: '#14141f'
      },
      syntax: {
        keyword: '#cba6f7',
        fn: '#89b4fa',
        str: '#a6e3a1',
        num: '#fab387',
        type: '#f9e2af',
        comment: '#6c7086',
        op: '#89dceb',
        prop: '#f38ba8'
      }
    },
    {
      schema: SCHEMA_VERSION,
      id: 'nord',
      name: 'Nord',
      mode: 'dark',
      builtin: true,
      colors: {
        bg: '#2e3440',
        surface: '#272c36',
        surfaceElev: '#3b4252',
        surfaceHover: '#434c5e',
        border: '#434c5e',
        text: '#d8dee9',
        textStrong: '#eceff4',
        textMuted: '#8892a8',
        accent: '#88c0d0',
        green: '#a3be8c',
        greenSolid: '#5d8a5e',
        greenHover: '#4e754f',
        red: '#bf616a',
        amber: '#ebcb8b',
        purple: '#b48ead',
        cyan: '#8fbcbb',
        orange: '#d08770',
        statementBg: '#2b303b',
        statementCode: '#232831'
      },
      syntax: {
        keyword: '#81a1c1',
        fn: '#88c0d0',
        str: '#a3be8c',
        num: '#b48ead',
        type: '#ebcb8b',
        comment: '#616e88',
        op: '#81a1c1',
        prop: '#bf616a'
      }
    },
    {
      schema: SCHEMA_VERSION,
      id: 'gruvbox',
      name: 'Gruvbox Dark',
      mode: 'dark',
      builtin: true,
      colors: {
        bg: '#282828',
        surface: '#1d2021',
        surfaceElev: '#32302f',
        surfaceHover: '#3c3836',
        border: '#504945',
        text: '#ebdbb2',
        textStrong: '#fbf1c7',
        textMuted: '#a89984',
        accent: '#fabd2f',
        green: '#b8bb26',
        greenSolid: '#689d6a',
        greenHover: '#568558',
        red: '#fb4934',
        amber: '#fabd2f',
        purple: '#d3869b',
        cyan: '#8ec07c',
        orange: '#fe8019',
        statementBg: '#242424',
        statementCode: '#1a1c1d'
      },
      syntax: {
        keyword: '#fb4934',
        fn: '#b8bb26',
        str: '#b8bb26',
        num: '#d3869b',
        type: '#fabd2f',
        comment: '#928374',
        op: '#fe8019',
        prop: '#83a598'
      }
    },
    {
      schema: SCHEMA_VERSION,
      id: 'light',
      name: 'One Light',
      mode: 'light',
      builtin: true,
      useDefaultLight: true,
      colors: {
        bg: '#fafafa',
        surface: '#f0f1f4',
        surfaceElev: '#e6e8ee',
        surfaceHover: '#dcdfe6',
        border: '#d0d5dd',
        text: '#383a42',
        textStrong: '#1b1f27',
        textMuted: '#696c77',
        accent: '#4078f2',
        green: '#50a14f',
        greenSolid: '#449043',
        greenHover: '#387a37',
        red: '#e45649',
        amber: '#c18401',
        purple: '#a626a4',
        cyan: '#0184bc',
        orange: '#986801',
        statementBg: '#ffffff',
        statementCode: '#f0f1f4'
      },
      syntax: {
        keyword: '#a626a4',
        fn: '#4078f2',
        str: '#50a14f',
        num: '#986801',
        type: '#c18401',
        comment: '#a0a1a7',
        op: '#0184bc',
        prop: '#e45649'
      }
    },
    {
      schema: SCHEMA_VERSION,
      id: 'github-light',
      name: 'GitHub Light',
      mode: 'light',
      builtin: true,
      colors: {
        bg: '#ffffff',
        surface: '#f6f8fa',
        surfaceElev: '#eaeef2',
        surfaceHover: '#dfe5eb',
        border: '#d0d7de',
        text: '#24292f',
        textStrong: '#1b1f24',
        textMuted: '#57606a',
        accent: '#0969da',
        green: '#1a7f37',
        greenSolid: '#1f883d',
        greenHover: '#1a7f37',
        red: '#cf222e',
        amber: '#9a6700',
        purple: '#8250df',
        cyan: '#0969da',
        orange: '#bc4c00',
        statementBg: '#ffffff',
        statementCode: '#f6f8fa'
      },
      syntax: {
        keyword: '#cf222e',
        fn: '#8250df',
        str: '#0a3069',
        num: '#0550ae',
        type: '#953800',
        comment: '#6e7781',
        op: '#0550ae',
        prop: '#116329'
      },
      heatmap: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39']
    }
  ];

  const BUILTIN_MAP = Object.fromEntries(BUILTIN_THEMES.map((t) => [t.id, t]));

  function getBaseTheme(mode) {
    return mode === 'light' ? BUILTIN_MAP.light : BUILTIN_MAP.dark;
  }

  function isSafeColor(val) {
    return typeof val === 'string' && SAFE_COLOR_RE.test(val.trim());
  }

  function hexToRgba(hex, alpha) {
    if (typeof hex !== 'string') return null;
    const h = hex.trim().replace(/^#/, '');
    if (h.length === 3) {
      const r = parseInt(h[0] + h[0], 16);
      const g = parseInt(h[1] + h[1], 16);
      const b = parseInt(h[2] + h[2], 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    if (h.length === 6) {
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return null;
  }

  function slugify(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
  }

  function resolveTheme(themeId, customThemes = []) {
    if (themeId && BUILTIN_MAP[themeId]) return BUILTIN_MAP[themeId];
    if (themeId && Array.isArray(customThemes)) {
      const found = customThemes.find((t) => t && t.id === themeId);
      if (found) return found;
    }
    return BUILTIN_MAP.dark;
  }

  function isLightTheme(themeOrId, customThemes = []) {
    const obj = typeof themeOrId === 'string' ? resolveTheme(themeOrId, customThemes) : themeOrId;
    return obj?.mode === 'light';
  }

  function validateAndNormalizeTheme(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'Theme file must be a JSON object.' };
    }
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
    if (!name) {
      return { ok: false, error: 'Missing required field: "name".' };
    }
    const mode = raw.mode === 'light' || raw.mode === 'dark' ? raw.mode : null;
    if (!mode) {
      return { ok: false, error: 'Field "mode" must be either "dark" or "light".' };
    }
    if (!raw.colors || typeof raw.colors !== 'object' || Array.isArray(raw.colors)) {
      return { ok: false, error: 'Missing required field: "colors".' };
    }
    for (const reqKey of ['bg', 'surface', 'text', 'accent']) {
      if (!isSafeColor(raw.colors[reqKey])) {
        return {
          ok: false,
          error: `Color "colors.${reqKey}" is required and must be a valid hex or rgb/rgba color.`
        };
      }
    }

    const base = getBaseTheme(mode);
    const colors = { ...base.colors };
    for (const [k, v] of Object.entries(raw.colors)) {
      if (k in base.colors && v !== undefined && v !== null && v !== '') {
        if (!isSafeColor(v)) {
          return { ok: false, error: `Invalid color value for "colors.${k}": ${v}` };
        }
        colors[k] = v.trim();
      }
    }
    // Derive surface defaults gracefully if user only gave the core 4 colors
    if (!isSafeColor(raw.colors.statementBg)) colors.statementBg = colors.bg;
    if (!isSafeColor(raw.colors.statementCode)) colors.statementCode = colors.surface;
    if (!isSafeColor(raw.colors.textStrong)) colors.textStrong = colors.text;
    if (!isSafeColor(raw.colors.surfaceElev)) colors.surfaceElev = colors.surface;
    if (!isSafeColor(raw.colors.surfaceHover)) colors.surfaceHover = colors.surfaceElev;
    if (!isSafeColor(raw.colors.border)) colors.border = colors.surfaceHover;
    if (!isSafeColor(raw.colors.greenSolid)) colors.greenSolid = colors.green;
    if (!isSafeColor(raw.colors.greenHover)) colors.greenHover = colors.green;

    const syntax = { ...base.syntax };
    if (raw.syntax && typeof raw.syntax === 'object' && !Array.isArray(raw.syntax)) {
      for (const [k, v] of Object.entries(raw.syntax)) {
        if (k in base.syntax && v !== undefined && v !== null && v !== '') {
          if (!isSafeColor(v)) {
            return { ok: false, error: `Invalid color value for "syntax.${k}": ${v}` };
          }
          syntax[k] = v.trim();
        }
      }
    }

    let heatmap = null;
    if (Array.isArray(raw.heatmap) && raw.heatmap.length === 5 && raw.heatmap.every(isSafeColor)) {
      heatmap = raw.heatmap.map((c) => c.trim());
    }

    const rawSlug = slugify(String(raw.id || name).replace(/^custom:/, '')) || `theme-${Date.now()}`;
    const id = `custom:${rawSlug}`;

    return {
      ok: true,
      theme: {
        schema: SCHEMA_VERSION,
        id,
        name,
        mode,
        builtin: false,
        author: typeof raw.author === 'string' ? raw.author.trim().slice(0, 60) : '',
        colors,
        syntax,
        ...(heatmap ? { heatmap } : {}),
        updatedAt: Date.now()
      }
    };
  }

  function toEditorThemePalette(themeObj) {
    const t = themeObj || BUILTIN_MAP.dark;
    const base = getBaseTheme(t.mode);
    const c = { ...base.colors, ...(t.colors || {}) };
    const s = { ...base.syntax, ...(t.syntax || {}) };
    return {
      isDark: t.mode !== 'light',
      useOneDark: Boolean(t.useOneDark),
      useDefaultLight: Boolean(t.useDefaultLight),
      bg: c.bg,
      gutter: c.surface,
      gutterText: s.comment || c.textMuted,
      border: c.border,
      fg: c.text,
      keyword: s.keyword,
      fn: s.fn,
      str: s.str,
      num: s.num,
      type: s.type,
      comment: s.comment,
      op: s.op,
      prop: s.prop
    };
  }

  function applyThemeToElement(el, themeObj, variant = 'studio') {
    if (!el) return;
    const t = themeObj || BUILTIN_MAP.dark;
    const isLight = t.mode === 'light';
    const base = getBaseTheme(t.mode);
    const c = { ...base.colors, ...(t.colors || {}) };
    const s = { ...base.syntax, ...(t.syntax || {}) };

    el.dataset.theme = t.id;
    el.dataset.themeMode = isLight ? 'light' : 'dark';

    const set = (k, v) => {
      if (v) el.style.setProperty(k, v);
    };

    if (variant === 'companion') {
      const cGlass = hexToRgba(c.surface, isLight ? 0.82 : 0.76) || c.surface;
      const cBorderSubtle = hexToRgba(c.border, isLight ? 0.55 : 0.45) || c.border;
      set('--c-bg', c.surface);
      set('--c-glass', cGlass);
      set('--c-elev', c.surfaceElev);
      set('--c-hover', c.surfaceHover);
      set('--c-border', c.border);
      set('--c-border-subtle', cBorderSubtle);
      set('--c-text', c.text);
      set('--c-strong', c.textStrong);
      set('--c-accent', c.accent);
      set('--c-green', c.green);
      set('--c-amber', c.amber);
      return;
    }

    const accentBg = hexToRgba(c.accent, isLight ? 0.1 : 0.15) || 'rgba(97, 175, 239, 0.15)';
    const accentBorder = hexToRgba(c.accent, isLight ? 0.4 : 0.45) || 'rgba(97, 175, 239, 0.45)';
    const accentHover = hexToRgba(c.accent, isLight ? 0.18 : 0.24) || 'rgba(97, 175, 239, 0.24)';
    const selection = hexToRgba(c.accent, isLight ? 0.2 : 0.26) || 'rgba(97, 175, 239, 0.26)';
    const glassBg = hexToRgba(c.surface, isLight ? 0.84 : 0.78) || c.surface;
    const borderSubtle = hexToRgba(c.border, isLight ? 0.55 : 0.45) || c.border;
    const surfaceFrame = isLight ? c.surfaceElev : (c.statementCode || c.surface);

    set('--bg', c.bg);
    set('--surface', c.surface);
    set('--surface-frame', surfaceFrame);
    set('--surface-elev', c.surfaceElev);
    set('--surface-hover', c.surfaceHover);
    set('--border', c.border);
    set('--border-subtle', borderSubtle);
    set('--glass-bg', glassBg);
    set('--text', c.text);
    set('--text-strong', c.textStrong);
    set('--text-muted', c.textMuted);
    set('--accent', c.accent);
    set('--accent-bg', accentBg);
    set('--accent-border', accentBorder);
    set('--accent-hover', accentHover);
    set('--green', c.green);
    set('--green-solid', c.greenSolid || c.green);
    set('--green-hover', c.greenHover || c.green);
    set('--red', c.red);
    set('--amber', c.amber);
    set('--purple', c.purple);
    set('--cyan', c.cyan);
    set('--orange', c.orange);
    set('--comment', s.comment || c.textMuted);
    set('--selection', selection);
    set('--statement-bg', c.statementBg || c.bg);
    set('--statement-code', c.statementCode || c.surface);
    set('--shadow-sm', isLight ? '0 1px 2px rgba(15, 23, 42, 0.08)' : '0 1px 2px rgba(0, 0, 0, 0.35)');

    if (Array.isArray(t.heatmap) && t.heatmap.length === 5) {
      t.heatmap.forEach((color, idx) => set(`--heat-${idx}`, color));
    } else if (isLight) {
      set('--heat-0', c.surfaceElev);
      set('--heat-1', '#bbf7d0');
      set('--heat-2', '#86efac');
      set('--heat-3', '#4ade80');
      set('--heat-4', '#16a34a');
    } else {
      set('--heat-0', c.surfaceElev);
      set('--heat-1', '#1e4b34');
      set('--heat-2', '#246e46');
      set('--heat-3', '#2a9458');
      set('--heat-4', '#38c172');
    }
  }

  function toExportableJson(themeObj) {
    const t = themeObj || BUILTIN_MAP.dark;
    return {
      schema: SCHEMA_VERSION,
      id: t.id.replace(/^custom:/, ''),
      name: t.name,
      mode: t.mode,
      ...(t.author ? { author: t.author } : {}),
      colors: { ...t.colors },
      syntax: { ...t.syntax },
      ...(t.heatmap ? { heatmap: [...t.heatmap] } : {})
    };
  }

  window.CFStudioThemes = {
    SCHEMA_VERSION,
    BUILTIN_THEMES,
    resolveTheme,
    isLightTheme,
    validateAndNormalizeTheme,
    toEditorThemePalette,
    applyThemeToElement,
    toExportableJson
  };
})();
