// Lightweight, zero-dependency autocomplete popup for CF Studio.
// Supports language-specific keywords/STL/snippets + identifiers from the current buffer.

(() => {
  const SUGGESTIONS = {
    cpp: [
      { label: '#include <bits/stdc++.h>', insert: '#include <bits/stdc++.h>', kind: 'pre' },
      { label: 'using namespace std;', insert: 'using namespace std;', kind: 'kw' },
      { label: 'vector', insert: 'vector<>', cursorOffset: -1, kind: 'type' },
      { label: 'vector<int>', insert: 'vector<int>', kind: 'type' },
      { label: 'vector<long long>', insert: 'vector<long long>', kind: 'type' },
      { label: 'unordered_map', insert: 'unordered_map<, >', cursorOffset: -3, kind: 'type' },
      { label: 'unordered_set', insert: 'unordered_set<>', cursorOffset: -1, kind: 'type' },
      { label: 'priority_queue', insert: 'priority_queue<>', cursorOffset: -1, kind: 'type' },
      { label: 'multiset', insert: 'multiset<>', cursorOffset: -1, kind: 'type' },
      { label: 'string', insert: 'string', kind: 'type' },
      { label: 'pair', insert: 'pair<, >', cursorOffset: -3, kind: 'type' },
      { label: 'deque', insert: 'deque<>', cursorOffset: -1, kind: 'type' },
      { label: 'queue', insert: 'queue<>', cursorOffset: -1, kind: 'type' },
      { label: 'stack', insert: 'stack<>', cursorOffset: -1, kind: 'type' },
      { label: 'bitset', insert: 'bitset<>', cursorOffset: -1, kind: 'type' },
      { label: 'sort', insert: 'sort(.begin(), .end());', cursorOffset: -17, kind: 'fn' },
      { label: 'reverse', insert: 'reverse(.begin(), .end());', cursorOffset: -17, kind: 'fn' },
      { label: 'lower_bound', insert: 'lower_bound(.begin(), .end(), )', cursorOffset: -19, kind: 'fn' },
      { label: 'upper_bound', insert: 'upper_bound(.begin(), .end(), )', cursorOffset: -19, kind: 'fn' },
      { label: 'max_element', insert: '*max_element(.begin(), .end())', cursorOffset: -16, kind: 'fn' },
      { label: 'min_element', insert: '*min_element(.begin(), .end())', cursorOffset: -16, kind: 'fn' },
      { label: 'accumulate', insert: 'accumulate(.begin(), .end(), 0LL)', cursorOffset: -21, kind: 'fn' },
      { label: 'push_back', insert: 'push_back()', cursorOffset: -1, kind: 'fn' },
      { label: 'emplace_back', insert: 'emplace_back()', cursorOffset: -1, kind: 'fn' },
      { label: 'pop_back', insert: 'pop_back()', kind: 'fn' },
      { label: 'make_pair', insert: 'make_pair(, )', cursorOffset: -3, kind: 'fn' },
      { label: 'to_string', insert: 'to_string()', cursorOffset: -1, kind: 'fn' },
      { label: 'getline', insert: 'getline(cin, )', cursorOffset: -1, kind: 'fn' },
      { label: 'cout', insert: 'cout <<  << "\\n";', cursorOffset: -8, kind: 'var' },
      { label: 'cin', insert: 'cin >> ;', cursorOffset: -1, kind: 'var' },
      { label: 'nullptr', insert: 'nullptr', kind: 'kw' },
      { label: 'constexpr', insert: 'constexpr', kind: 'kw' },
      { label: 'long long', insert: 'long long', kind: 'type' },
      { label: 'fori', insert: 'for (int i = 0; i < n; i++) {\n    \n}', cursorOffset: -2, kind: 'snip' },
      { label: 'while', insert: 'while () {\n    \n}', cursorOffset: -10, kind: 'kw' },
      { label: 'return', insert: 'return ', kind: 'kw' }
    ],
    python: [
      { label: 'import sys', insert: 'import sys', kind: 'kw' },
      { label: 'from collections import', insert: 'from collections import ', kind: 'kw' },
      { label: 'defaultdict', insert: 'defaultdict()', cursorOffset: -1, kind: 'type' },
      { label: 'Counter', insert: 'Counter()', cursorOffset: -1, kind: 'type' },
      { label: 'deque', insert: 'deque()', cursorOffset: -1, kind: 'type' },
      { label: 'heapq', insert: 'heapq', kind: 'type' },
      { label: 'bisect_left', insert: 'bisect_left(, )', cursorOffset: -3, kind: 'fn' },
      { label: 'bisect_right', insert: 'bisect_right(, )', cursorOffset: -3, kind: 'fn' },
      { label: 'enumerate', insert: 'enumerate()', cursorOffset: -1, kind: 'fn' },
      { label: 'sorted', insert: 'sorted()', cursorOffset: -1, kind: 'fn' },
      { label: 'reversed', insert: 'reversed()', cursorOffset: -1, kind: 'fn' },
      { label: 'print', insert: 'print()', cursorOffset: -1, kind: 'fn' },
      { label: 'input', insert: 'input()', kind: 'fn' },
      { label: 'range', insert: 'range()', cursorOffset: -1, kind: 'fn' },
      { label: 'append', insert: 'append()', cursorOffset: -1, kind: 'fn' },
      { label: 'readline', insert: 'sys.stdin.readline().strip()', kind: 'fn' },
      { label: 'mapint', insert: 'map(int, input().split())', kind: 'snip' },
      { label: 'listmap', insert: 'list(map(int, input().split()))', kind: 'snip' },
      { label: 'fori', insert: 'for i in range(n):\n    ', kind: 'snip' },
      { label: 'def', insert: 'def ():', cursorOffset: -3, kind: 'kw' },
      { label: 'return', insert: 'return ', kind: 'kw' }
    ],
    java: [
      { label: 'ArrayList', insert: 'ArrayList<>()', cursorOffset: -3, kind: 'type' },
      { label: 'HashMap', insert: 'HashMap<>()', cursorOffset: -3, kind: 'type' },
      { label: 'HashSet', insert: 'HashSet<>()', cursorOffset: -3, kind: 'type' },
      { label: 'TreeMap', insert: 'TreeMap<>()', cursorOffset: -3, kind: 'type' },
      { label: 'TreeSet', insert: 'TreeSet<>()', cursorOffset: -3, kind: 'type' },
      { label: 'PriorityQueue', insert: 'PriorityQueue<>()', cursorOffset: -3, kind: 'type' },
      { label: 'ArrayDeque', insert: 'ArrayDeque<>()', cursorOffset: -3, kind: 'type' },
      { label: 'StringBuilder', insert: 'StringBuilder', kind: 'type' },
      { label: 'StringTokenizer', insert: 'StringTokenizer', kind: 'type' },
      { label: 'Arrays.sort', insert: 'Arrays.sort()', cursorOffset: -1, kind: 'fn' },
      { label: 'Collections.sort', insert: 'Collections.sort()', cursorOffset: -1, kind: 'fn' },
      { label: 'System.out.println', insert: 'System.out.println()', cursorOffset: -1, kind: 'fn' },
      { label: 'Math.max', insert: 'Math.max(, )', cursorOffset: -3, kind: 'fn' },
      { label: 'Math.min', insert: 'Math.min(, )', cursorOffset: -3, kind: 'fn' },
      { label: 'nextInt', insert: 'nextInt()', kind: 'fn' },
      { label: 'nextLong', insert: 'nextLong()', kind: 'fn' },
      { label: 'fori', insert: 'for (int i = 0; i < n; i++) {\n    \n}', cursorOffset: -2, kind: 'snip' }
    ],
    rust: [
      { label: 'Vec', insert: 'Vec::new()', kind: 'type' },
      { label: 'HashMap', insert: 'HashMap::new()', kind: 'type' },
      { label: 'HashSet', insert: 'HashSet::new()', kind: 'type' },
      { label: 'BTreeMap', insert: 'BTreeMap::new()', kind: 'type' },
      { label: 'BTreeSet', insert: 'BTreeSet::new()', kind: 'type' },
      { label: 'BinaryHeap', insert: 'BinaryHeap::new()', kind: 'type' },
      { label: 'println!', insert: 'println!("{}", );', cursorOffset: -2, kind: 'fn' },
      { label: 'writeln!', insert: 'writeln!(out, "{}", ).unwrap();', cursorOffset: -11, kind: 'fn' },
      { label: 'unwrap', insert: 'unwrap()', kind: 'fn' },
      { label: 'collect', insert: 'collect::<Vec<_>>()', kind: 'fn' },
      { label: 'enumerate', insert: 'enumerate()', kind: 'fn' },
      { label: 'sort_unstable', insert: 'sort_unstable()', kind: 'fn' }
    ],
    js: [
      { label: 'console.log', insert: 'console.log()', cursorOffset: -1, kind: 'fn' },
      { label: 'function', insert: 'function () {\n    \n}', cursorOffset: -10, kind: 'kw' },
      { label: 'const', insert: 'const ', kind: 'kw' },
      { label: 'return', insert: 'return ', kind: 'kw' },
      { label: 'Array.from', insert: 'Array.from({ length: n }, () => 0)', kind: 'fn' },
      { label: 'Map', insert: 'new Map()', kind: 'type' },
      { label: 'Set', insert: 'new Set()', kind: 'type' },
      { label: 'Math.max', insert: 'Math.max(, )', cursorOffset: -3, kind: 'fn' },
      { label: 'Math.min', insert: 'Math.min(, )', cursorOffset: -3, kind: 'fn' },
      { label: 'Math.floor', insert: 'Math.floor()', cursorOffset: -1, kind: 'fn' },
      { label: 'forEach', insert: 'forEach(() => {})', cursorOffset: -2, kind: 'fn' },
      { label: 'filter', insert: 'filter(() => )', cursorOffset: -1, kind: 'fn' }
    ]
  };

  function getCaretCoordinates(textarea) {
    const pos = textarea.selectionStart;
    const style = window.getComputedStyle(textarea);
    const mirror = document.createElement('div');
    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.whiteSpace = 'pre';
    mirror.style.top = '0';
    mirror.style.left = '0';

    const props = [
      'fontFamily', 'fontSize', 'fontWeight', 'lineHeight',
      'letterSpacing', 'tabSize', 'paddingTop', 'paddingRight',
      'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth'
    ];
    for (const p of props) {
      mirror.style[p] = style[p];
    }

    const textBefore = textarea.value.slice(0, pos);
    mirror.textContent = textBefore;
    const marker = document.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);

    document.body.appendChild(mirror);
    const top = marker.offsetTop - textarea.scrollTop + parseFloat(style.lineHeight || '20');
    const left = marker.offsetLeft - textarea.scrollLeft;
    mirror.remove();

    return { top, left };
  }

  function extractBufferWords(code, currentPrefix) {
    const seen = new Set();
    const matches = code.match(/\b[A-Za-z_]\w{2,}\b/g) || [];
    for (const w of matches) {
      if (w !== currentPrefix) seen.add(w);
    }
    return Array.from(seen).map((w) => ({ label: w, insert: w, kind: 'id' }));
  }

  function getWordPrefix(textarea) {
    const pos = textarea.selectionStart;
    const before = textarea.value.slice(0, pos);
    const match = before.match(/([#A-Za-z_][\w.]*)$/);
    return match ? { prefix: match[1], start: pos - match[1].length, end: pos } : null;
  }

  function attach({ textarea, container, getLangKey, onApply }) {
    const popup = document.createElement('ul');
    popup.className = 'cfs-ac-popup';
    popup.hidden = true;
    container.appendChild(popup);

    let items = [];
    let activeIndex = 0;
    let currentRange = null;

    function hide() {
      popup.hidden = true;
      items = [];
      currentRange = null;
    }

    function applyItem(item) {
      if (!item || !currentRange) return;
      const val = textarea.value;
      const before = val.slice(0, currentRange.start);
      const after = val.slice(currentRange.end);
      textarea.value = before + item.insert + after;
      const baseCursor = currentRange.start + item.insert.length;
      const cursor = item.cursorOffset ? baseCursor + item.cursorOffset : baseCursor;
      textarea.selectionStart = textarea.selectionEnd = cursor;
      textarea.focus();
      hide();
      if (onApply) onApply();
    }

    function render() {
      popup.replaceChildren();
      items.forEach((item, idx) => {
        const li = document.createElement('li');
        li.className = 'cfs-ac-item';
        if (idx === activeIndex) li.classList.add('is-active');

        const label = document.createElement('span');
        label.className = 'cfs-ac-label';
        label.textContent = item.label;

        const kind = document.createElement('span');
        kind.className = `cfs-ac-kind cfs-ac-${item.kind}`;
        kind.textContent = item.kind;

        li.append(label, kind);
        li.addEventListener('mousedown', (e) => {
          e.preventDefault();
          applyItem(item);
        });
        popup.appendChild(li);
      });

      const { top, left } = getCaretCoordinates(textarea);
      const maxLeft = Math.max(0, container.clientWidth - 260);
      const maxTop = Math.max(0, container.clientHeight - 160);
      popup.style.left = `${Math.min(Math.max(8, left), maxLeft)}px`;
      popup.style.top = `${Math.min(Math.max(8, top), maxTop)}px`;
      popup.hidden = false;

      const activeEl = popup.children[activeIndex];
      if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    }

    function update(force = false) {
      const info = getWordPrefix(textarea);
      if (!info || (!force && info.prefix.length < 2 && !info.prefix.startsWith('#'))) {
        hide();
        return;
      }

      const prefixLower = info.prefix.toLowerCase();
      const langKey = getLangKey();
      const langList = SUGGESTIONS[langKey] || SUGGESTIONS.cpp;
      const bufList = extractBufferWords(textarea.value, info.prefix);

      const seen = new Set();
      const results = [];
      for (const entry of [...langList, ...bufList]) {
        const lblLower = entry.label.toLowerCase();
        if (
          lblLower.startsWith(prefixLower) &&
          lblLower !== prefixLower &&
          !seen.has(entry.label)
        ) {
          seen.add(entry.label);
          results.push(entry);
        }
        if (results.length >= 10) break;
      }

      if (results.length === 0) {
        hide();
        return;
      }

      items = results;
      activeIndex = 0;
      currentRange = { start: info.start, end: info.end };
      render();
    }

    function handleKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
        e.preventDefault();
        update(true);
        return true;
      }

      if (popup.hidden) return false;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIndex = (activeIndex + 1) % items.length;
        render();
        return true;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIndex = (activeIndex - 1 + items.length) % items.length;
        render();
        return true;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applyItem(items[activeIndex]);
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        hide();
        return true;
      }
      return false;
    }

    textarea.addEventListener('input', () => update(false));
    textarea.addEventListener('blur', () => setTimeout(hide, 120));
    textarea.addEventListener('scroll', hide);

    return { handleKeyDown, hide, update };
  }

  window.CFStudioAutocomplete = { attach };
})();
