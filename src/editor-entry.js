import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab
} from '@codemirror/commands';
import {
  indentOnInput,
  syntaxHighlighting,
  defaultHighlightStyle,
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentUnit
} from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  snippetCompletion
} from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { oneDark } from '@codemirror/theme-one-dark';
import { cpp } from '@codemirror/lang-cpp';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { rust } from '@codemirror/lang-rust';
import { javascript } from '@codemirror/lang-javascript';

const CP_SNIPPETS = {
  cpp: [
    snippetCompletion('#include <bits/stdc++.h>', { label: '#include <bits/stdc++.h>', type: 'keyword' }),
    snippetCompletion('for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n    ${}\n}', { label: 'fori', type: 'snippet', detail: 'for loop' }),
    snippetCompletion('vector<${int}> ${v}(${n});', { label: 'vi', type: 'snippet', detail: 'vector declaration' }),
    snippetCompletion('sort(${a}.begin(), ${a}.end());', { label: 'sort', type: 'function', detail: 'sort range' }),
    snippetCompletion('unordered_map<${int}, ${int}> ${mp};', { label: 'umap', type: 'type', detail: 'hash map' }),
    snippetCompletion('priority_queue<${int}> ${pq};', { label: 'pq', type: 'type', detail: 'max heap' }),
    snippetCompletion('cout << ${ans} << "\\n";', { label: 'cout', type: 'snippet' })
  ],
  python: [
    snippetCompletion('for ${i} in range(${n}):\n    ${}', { label: 'fori', type: 'snippet', detail: 'range loop' }),
    snippetCompletion('map(int, input().split())', { label: 'mapint', type: 'snippet' }),
    snippetCompletion('list(map(int, input().split()))', { label: 'listmap', type: 'snippet' }),
    snippetCompletion('sys.stdin.readline().strip()', { label: 'readline', type: 'function' }),
    snippetCompletion('defaultdict(${int})', { label: 'defaultdict', type: 'type' }),
    snippetCompletion('Counter(${arr})', { label: 'Counter', type: 'type' })
  ],
  java: [
    snippetCompletion('for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n    ${}\n}', { label: 'fori', type: 'snippet' }),
    snippetCompletion('ArrayList<${Integer}> ${list} = new ArrayList<>();', { label: 'alist', type: 'type' }),
    snippetCompletion('HashMap<${Integer}, ${Integer}> ${map} = new HashMap<>();', { label: 'hmap', type: 'type' }),
    snippetCompletion('PriorityQueue<${Integer}> ${pq} = new PriorityQueue<>();', { label: 'pq', type: 'type' }),
    snippetCompletion('Arrays.sort(${arr});', { label: 'asort', type: 'function' })
  ],
  rust: [
    snippetCompletion('let mut ${v}: Vec<${i64}> = Vec::new();', { label: 'vec', type: 'type' }),
    snippetCompletion('writeln!(out, "{}", ${ans}).unwrap();', { label: 'writeln', type: 'function' })
  ],
  js: [
    snippetCompletion('Array.from({ length: ${n} }, () => ${0})', { label: 'arr', type: 'function' }),
    snippetCompletion('console.log(${ans});', { label: 'log', type: 'function' })
  ]
};

function makeCpCompletionSource(langKey) {
  const list = CP_SNIPPETS[langKey] || [];
  return (context) => {
    const word = context.matchBefore(/[#A-Za-z_]\w*/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    if (list.length === 0) return null;
    return {
      from: word.from,
      options: list
    };
  };
}

function getLangExtension(langKey) {
  switch (langKey) {
    case 'python': return python();
    case 'java': return java();
    case 'rust': return rust();
    case 'js': return javascript();
    case 'cpp':
    default: return cpp();
  }
}

const EDITOR_THEMES = {
  dark: {
    isDark: true,
    bg: '#282c34',
    gutter: '#21252b',
    gutterText: '#5c6370',
    border: '#3a404d',
    fg: '#abb2bf',
    keyword: '#c678dd',
    fn: '#61afef',
    str: '#98c379',
    num: '#d19a66',
    type: '#e5c07b',
    comment: '#5c6370',
    op: '#56b6c2',
    prop: '#e06c75',
    useOneDark: true
  },
  dracula: {
    isDark: true,
    bg: '#282a36',
    gutter: '#21222c',
    gutterText: '#6272a4',
    border: '#44475a',
    fg: '#f8f8f2',
    keyword: '#ff79c6',
    fn: '#50fa7b',
    str: '#f1fa8c',
    num: '#bd93f9',
    type: '#8be9fd',
    comment: '#6272a4',
    op: '#ff79c6',
    prop: '#8be9fd'
  },
  'tokyo-night': {
    isDark: true,
    bg: '#1a1b26',
    gutter: '#16161e',
    gutterText: '#565f89',
    border: '#292e42',
    fg: '#c0caf5',
    keyword: '#bb9af7',
    fn: '#7aa2f7',
    str: '#9ece6a',
    num: '#ff9e64',
    type: '#2ac3de',
    comment: '#565f89',
    op: '#89ddff',
    prop: '#73daca'
  },
  catppuccin: {
    isDark: true,
    bg: '#1e1e2e',
    gutter: '#181825',
    gutterText: '#6c7086',
    border: '#313244',
    fg: '#cdd6f4',
    keyword: '#cba6f7',
    fn: '#89b4fa',
    str: '#a6e3a1',
    num: '#fab387',
    type: '#f9e2af',
    comment: '#6c7086',
    op: '#89dceb',
    prop: '#f38ba8'
  },
  nord: {
    isDark: true,
    bg: '#2e3440',
    gutter: '#272c36',
    gutterText: '#616e88',
    border: '#3b4252',
    fg: '#d8dee9',
    keyword: '#81a1c1',
    fn: '#88c0d0',
    str: '#a3be8c',
    num: '#b48ead',
    type: '#ebcb8b',
    comment: '#616e88',
    op: '#81a1c1',
    prop: '#bf616a'
  },
  gruvbox: {
    isDark: true,
    bg: '#282828',
    gutter: '#1d2021',
    gutterText: '#928374',
    border: '#3c3836',
    fg: '#ebdbb2',
    keyword: '#fb4934',
    fn: '#b8bb26',
    str: '#b8bb26',
    num: '#d3869b',
    type: '#fabd2f',
    comment: '#928374',
    op: '#fe8019',
    prop: '#83a598'
  },
  light: {
    isDark: false,
    bg: '#fafafa',
    gutter: '#f0f1f4',
    gutterText: '#a0a1a7',
    border: '#d0d5dd',
    fg: '#383a42',
    useDefaultLight: true
  },
  'github-light': {
    isDark: false,
    bg: '#ffffff',
    gutter: '#f6f8fa',
    gutterText: '#8c959f',
    border: '#d0d7de',
    fg: '#24292f',
    keyword: '#cf222e',
    fn: '#8250df',
    str: '#0a3069',
    num: '#0550ae',
    type: '#953800',
    comment: '#6e7781',
    op: '#0550ae',
    prop: '#116329'
  }
};

function createSyntaxHighlight(p) {
  return syntaxHighlighting(
    HighlightStyle.define([
      { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier], color: p.keyword },
      { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: p.fn },
      { tag: [t.string, t.special(t.string), t.regexp, t.character], color: p.str },
      { tag: [t.number, t.bool, t.null, t.atom], color: p.num },
      { tag: [t.typeName, t.className, t.namespace, t.macroName], color: p.type },
      { tag: [t.comment, t.lineComment, t.blockComment], color: p.comment, fontStyle: 'italic' },
      { tag: [t.operator, t.punctuation, t.separator], color: p.op },
      { tag: [t.propertyName, t.attributeName, t.meta], color: p.prop }
    ])
  );
}

function createEditorTheme(fontSize, themeKey, customPalette) {
  const p = customPalette || EDITOR_THEMES[themeKey] || EDITOR_THEMES.dark;
  return EditorView.theme({
    '&': {
      height: '100%',
      fontSize: `${fontSize}px`,
      backgroundColor: p.bg,
      color: p.fg
    },
    '.cm-scroller': {
      fontFamily: '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace',
      lineHeight: '1.55',
      overflow: 'auto'
    },
    '.cm-content': {
      padding: '10px 0',
      caretColor: p.fn || p.fg
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: p.fn || p.fg
    },
    '.cm-gutters': {
      backgroundColor: p.gutter,
      color: p.gutterText,
      borderRight: `1px solid ${p.border}`
    },
    '.cm-activeLine': {
      backgroundColor: p.isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.035)'
    },
    '.cm-activeLineGutter': {
      backgroundColor: p.isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)',
      color: p.fg
    }
  }, { dark: p.isDark });
}

function createCodeEditor({ parent, initialDoc = '', langKey = 'cpp', options = {}, onChange }) {
  const langComp = new Compartment();
  const themeComp = new Compartment();
  const tabSizeComp = new Compartment();
  const lineNumComp = new Compartment();
  const activeLineComp = new Compartment();
  const bracketMatchComp = new Compartment();
  const closeBracketsComp = new Compartment();
  const autocompleteComp = new Compartment();
  const foldComp = new Compartment();
  const wrapComp = new Compartment();

  let currentLangKey = langKey;
  let suppressChange = false;

  const buildFeatureExtensions = (opts, lKey) => ({
    theme: (() => {
      if (opts.customTheme && typeof opts.customTheme === 'object') {
        const p = opts.customTheme;
        const highlight = p.useOneDark
          ? oneDark
          : p.useDefaultLight
            ? syntaxHighlighting(defaultHighlightStyle, { fallback: true })
            : createSyntaxHighlight(p);
        return [highlight, createEditorTheme(opts.fontSize || 13.5, opts.theme, p)];
      }
      const key = EDITOR_THEMES[opts.theme] ? opts.theme : 'dark';
      const p = EDITOR_THEMES[key];
      const highlight = p.useOneDark
        ? oneDark
        : p.useDefaultLight
          ? syntaxHighlighting(defaultHighlightStyle, { fallback: true })
          : createSyntaxHighlight(p);
      return [highlight, createEditorTheme(opts.fontSize || 13.5, key)];
    })(),
    tabSize: [
      EditorState.tabSize.of(Number(opts.tabSize) === 2 ? 2 : 4),
      indentUnit.of(' '.repeat(Number(opts.tabSize) === 2 ? 2 : 4))
    ],
    lineNumbers: opts.editorLineNumbers !== false ? lineNumbers() : [],
    activeLine: opts.editorActiveLine !== false ? [highlightActiveLine(), highlightActiveLineGutter()] : [],
    bracketMatching: opts.editorBracketMatching !== false ? bracketMatching() : [],
    closeBrackets: opts.editorCloseBrackets !== false ? closeBrackets() : [],
    autocomplete:
      opts.editorAutocomplete !== false
        ? autocompletion({
            activateOnTyping: true,
            override: undefined
          })
        : [],
    fold: opts.editorCodeFolding !== false ? foldGutter() : [],
    wrap: opts.editorLineWrap ? EditorView.lineWrapping : [],
    lang: [
      getLangExtension(lKey),
      opts.editorAutocomplete !== false
        ? EditorState.languageData.of(() => [{ autocomplete: makeCpCompletionSource(lKey) }])
        : []
    ]
  });

  const fx = buildFeatureExtensions(options, currentLangKey);

  const state = EditorState.create({
    doc: initialDoc,
    extensions: [
      history(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      rectangularSelection(),
      crosshairCursor(),
      highlightSelectionMatches(),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...foldKeymap,
        ...completionKeymap,
        indentWithTab
      ]),
      langComp.of(fx.lang),
      themeComp.of(fx.theme),
      tabSizeComp.of(fx.tabSize),
      lineNumComp.of(fx.lineNumbers),
      activeLineComp.of(fx.activeLine),
      bracketMatchComp.of(fx.bracketMatching),
      closeBracketsComp.of(fx.closeBrackets),
      autocompleteComp.of(fx.autocomplete),
      foldComp.of(fx.fold),
      wrapComp.of(fx.wrap),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !suppressChange && typeof onChange === 'function') {
          onChange(update.state.doc.toString());
        }
      })
    ]
  });

  const view = new EditorView({ state, parent });

  return {
    getValue: () => view.state.doc.toString(),
    setValue: (text) => {
      suppressChange = true;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        scrollIntoView: false
      });
      suppressChange = false;
    },
    setLanguage: (nextLangKey, opts = options) => {
      currentLangKey = nextLangKey;
      const next = buildFeatureExtensions(opts, currentLangKey);
      view.dispatch({ effects: langComp.reconfigure(next.lang) });
    },
    updateOptions: (nextOpts) => {
      options = { ...options, ...nextOpts };
      const next = buildFeatureExtensions(options, currentLangKey);
      view.dispatch({
        effects: [
          themeComp.reconfigure(next.theme),
          tabSizeComp.reconfigure(next.tabSize),
          lineNumComp.reconfigure(next.lineNumbers),
          activeLineComp.reconfigure(next.activeLine),
          bracketMatchComp.reconfigure(next.bracketMatching),
          closeBracketsComp.reconfigure(next.closeBrackets),
          autocompleteComp.reconfigure(next.autocomplete),
          foldComp.reconfigure(next.fold),
          wrapComp.reconfigure(next.wrap),
          langComp.reconfigure(next.lang)
        ]
      });
    },
    focus: () => view.focus(),
    destroy: () => view.destroy()
  };
}

window.CFStudioCodeMirror = { createCodeEditor };
