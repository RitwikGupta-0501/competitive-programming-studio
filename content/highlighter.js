// Lightweight, zero-dependency syntax highlighter for CF Studio.
// Produces safe DOM nodes (no innerHTML) using One Dark / One Light token classes.

(() => {
  const KEYWORDS = {
    cpp: new Set([
      'alignas', 'alignof', 'and', 'and_eq', 'asm', 'auto', 'bitand', 'bitor',
      'bool', 'break', 'case', 'catch', 'char', 'char8_t', 'char16_t', 'char32_t',
      'class', 'compl', 'concept', 'const', 'consteval', 'constexpr', 'constinit',
      'const_cast', 'continue', 'co_await', 'co_return', 'co_yield', 'decltype',
      'default', 'delete', 'do', 'double', 'dynamic_cast', 'else', 'enum',
      'explicit', 'export', 'extern', 'false', 'float', 'for', 'friend', 'goto',
      'if', 'inline', 'int', 'long', 'mutable', 'namespace', 'new', 'noexcept',
      'not', 'not_eq', 'nullptr', 'operator', 'or', 'or_eq', 'private', 'protected',
      'public', 'register', 'reinterpret_cast', 'requires', 'return', 'short',
      'signed', 'sizeof', 'static', 'static_assert', 'static_cast', 'struct',
      'switch', 'template', 'this', 'thread_local', 'throw', 'true', 'try',
      'typedef', 'typeid', 'typename', 'union', 'unsigned', 'using', 'virtual',
      'void', 'volatile', 'wchar_t', 'while', 'xor', 'xor_eq'
    ]),
    python: new Set([
      'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
      'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally',
      'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal',
      'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
      'match', 'case'
    ]),
    java: new Set([
      'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char',
      'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum',
      'extends', 'false', 'final', 'finally', 'float', 'for', 'goto', 'if',
      'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native',
      'new', 'null', 'package', 'private', 'protected', 'public', 'return',
      'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this',
      'throw', 'throws', 'transient', 'true', 'try', 'var', 'void', 'volatile',
      'while'
    ]),
    rust: new Set([
      'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn',
      'else', 'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let',
      'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self',
      'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe',
      'use', 'where', 'while'
    ]),
    js: new Set([
      'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
      'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends', 'false',
      'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'let',
      'new', 'null', 'of', 'return', 'static', 'super', 'switch', 'this', 'throw',
      'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield'
    ])
  };

  const TYPES = {
    cpp: new Set([
      'string', 'vector', 'pair', 'tuple', 'map', 'unordered_map', 'set',
      'unordered_set', 'multiset', 'multimap', 'queue', 'priority_queue',
      'stack', 'deque', 'array', 'bitset', 'size_t', 'int8_t', 'int16_t',
      'int32_t', 'int64_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t',
      'll', 'ull', 'ld', 'vi', 'vll', 'pii', 'pll', 'std', 'cin', 'cout',
      'cerr', 'endl', 'ios', 'ostream', 'istream', 'function'
    ]),
    python: new Set([
      'int', 'str', 'float', 'bool', 'list', 'dict', 'set', 'tuple', 'bytes',
      'range', 'len', 'print', 'input', 'map', 'filter', 'zip', 'enumerate',
      'sorted', 'reversed', 'sum', 'min', 'max', 'abs', 'pow', 'all', 'any',
      'sys', 'math', 'collections', 'heapq', 'bisect', 'itertools', 'functools'
    ]),
    java: new Set([
      'String', 'Integer', 'Long', 'Double', 'Boolean', 'Character', 'Object',
      'System', 'Math', 'Arrays', 'Collections', 'List', 'ArrayList', 'LinkedList',
      'Map', 'HashMap', 'TreeMap', 'Set', 'HashSet', 'TreeSet', 'Queue',
      'PriorityQueue', 'Deque', 'ArrayDeque', 'Stack', 'StringBuilder',
      'BufferedReader', 'InputStreamReader', 'PrintWriter', 'Scanner',
      'StringTokenizer', 'Exception', 'IOException'
    ]),
    rust: new Set([
      'i8', 'i16', 'i32', 'i64', 'i128', 'isize', 'u8', 'u16', 'u32', 'u64',
      'u128', 'usize', 'f32', 'f64', 'bool', 'char', 'str', 'String', 'Vec',
      'Option', 'Result', 'Some', 'None', 'Ok', 'Err', 'HashMap', 'HashSet',
      'BTreeMap', 'BTreeSet', 'VecDeque', 'BinaryHeap', 'Box'
    ]),
    js: new Set([
      'Array', 'Object', 'String', 'Number', 'Boolean', 'BigInt', 'Map', 'Set',
      'Promise', 'Math', 'JSON', 'Date', 'RegExp', 'console', 'process',
      'Buffer', 'Error', 'Symbol'
    ])
  };

  function detectLanguage(langId, label = '') {
    const id = String(langId);
    const l = String(label).toLowerCase();
    if (l.includes('python') || l.includes('pypy') || ['70', '31', '41', '40'].includes(id)) {
      return 'python';
    }
    if (l.includes('java') && !l.includes('javascript') || ['87', '60', '36'].includes(id)) {
      return 'java';
    }
    if (l.includes('rust') || ['75', '49'].includes(id)) {
      return 'rust';
    }
    if (l.includes('node') || l.includes('javascript') || ['55', '34'].includes(id)) {
      return 'js';
    }
    return 'cpp';
  }

  function buildTokenRegex(lang) {
    if (lang === 'python') {
      return /(#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b0[xXbBoO][\da-fA-F_]+\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|@[A-Za-z_]\w*|\b[A-Za-z_]\w*\b(?=\s*\()|\b[A-Za-z_]\w*\b|[+\-*/%=<>!&|^~?:]+)/g;
    }
    // C/C++, Java, Rust, JS
    return /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|^[ \t]*#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b0[xXbBoO][\da-fA-F_]+\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[uUlLfF]*\b|\b[A-Za-z_]\w*\b(?=\s*\()|\b[A-Za-z_]\w*\b|[+\-*/%=<>!&|^~?:]+)/gm;
  }

  function classifyToken(token, lang) {
    const first = token[0];
    if (lang === 'python') {
      if (first === '#') return 'tok-comment';
      if (first === '@') return 'tok-preproc';
    } else {
      if (token.startsWith('//') || token.startsWith('/*')) return 'tok-comment';
      if (/^[ \t]*#/.test(token)) return 'tok-preproc';
    }
    if (first === '"' || first === "'" || first === '`') return 'tok-string';
    if (first >= '0' && first <= '9') return 'tok-number';
    if (/^[+\-*/%=<>!&|^~?:]+$/.test(token)) return 'tok-op';

    const kw = KEYWORDS[lang];
    const tp = TYPES[lang];
    if (kw && kw.has(token)) return 'tok-keyword';
    if (tp && tp.has(token)) return 'tok-type';
    if (/^[A-Za-z_]\w*$/.test(token)) {
      if (token === 'true' || token === 'false' || token === 'nullptr') return 'tok-number';
      return 'tok-ident';
    }
    return '';
  }

  function highlight(code, langId, langLabel = '') {
    const lang = detectLanguage(langId, langLabel);
    const frag = document.createDocumentFragment();
    const regex = buildTokenRegex(lang);
    let lastIndex = 0;

    for (const match of code.matchAll(regex)) {
      const idx = match.index ?? 0;
      if (idx > lastIndex) {
        frag.appendChild(document.createTextNode(code.slice(lastIndex, idx)));
      }
      const token = match[0];
      const cls = classifyToken(token, lang);

      // Distinguish function calls from plain identifiers
      const nextChar = code[idx + token.length];
      let finalCls = cls;
      if (finalCls === 'tok-ident' && nextChar === '(') {
        finalCls = 'tok-func';
      }

      if (finalCls && finalCls !== 'tok-ident') {
        const span = document.createElement('span');
        span.className = finalCls;
        span.textContent = token;
        frag.appendChild(span);
      } else {
        frag.appendChild(document.createTextNode(token));
      }
      lastIndex = idx + token.length;
    }

    if (lastIndex < code.length) {
      frag.appendChild(document.createTextNode(code.slice(lastIndex)));
    }

    // Keep trailing empty line height synchronized with textarea caret
    if (code.endsWith('\n') || code.length === 0) {
      frag.appendChild(document.createTextNode(' '));
    }

    return frag;
  }

  window.CFStudioHighlighter = {
    detectLanguage,
    highlight
  };
})();
