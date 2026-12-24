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
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentUnit
} from '@codemirror/language';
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

function createEditorTheme(fontSize, isDark) {
  return EditorView.theme({
    '&': {
      height: '100%',
      fontSize: `${fontSize}px`,
      backgroundColor: isDark ? '#282c34' : '#fafafa',
      color: isDark ? '#abb2bf' : '#383a42'
    },
    '.cm-scroller': {
      fontFamily: '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace',
      lineHeight: '1.55',
      overflow: 'auto'
    },
    '.cm-content': {
      padding: '10px 0'
    },
    '.cm-gutters': {
      backgroundColor: isDark ? '#21252b' : '#f0f1f4',
      color: isDark ? '#5c6370' : '#a0a1a7',
      borderRight: isDark ? '1px solid #3a404d' : '1px solid #d0d5dd'
    }
  }, { dark: isDark });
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
    theme: [
      opts.theme === 'light'
        ? syntaxHighlighting(defaultHighlightStyle, { fallback: true })
        : oneDark,
      createEditorTheme(opts.fontSize || 13.5, opts.theme !== 'light')
    ],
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
