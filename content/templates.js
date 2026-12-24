// Shared standard competitive programming templates for CF Studio.
// Used by both the content script and the extension settings page.

(() => {
  const STANDARD_TEMPLATES = {
    cpp: `#include <bits/stdc++.h>
using namespace std;

using ll = long long;
using vi = vector<int>;
using vll = vector<ll>;
using pii = pair<int, int>;

void solve() {
    
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int t = 1;
    // cin >> t;
    while (t--) {
        solve();
    }
    return 0;
}
`,
    python: `import sys
input = sys.stdin.readline

def solve():
    
    pass

def main():
    t = 1
    # t = int(input())
    for _ in range(t):
        solve()

if __name__ == "__main__":
    main()
`,
    java: `import java.io.*;
import java.util.*;

public class Main {
    static BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
    static StringTokenizer st;

    static String next() throws IOException {
        while (st == null || !st.hasMoreTokens()) {
            String line = br.readLine();
            if (line == null) return null;
            st = new StringTokenizer(line);
        }
        return st.nextToken();
    }

    static int nextInt() throws IOException {
        return Integer.parseInt(next());
    }

    static long nextLong() throws IOException {
        return Long.parseLong(next());
    }

    public static void main(String[] args) throws Exception {
        StringBuilder out = new StringBuilder();
        int t = 1;
        // t = nextInt();
        while (t-- > 0) {
            
        }
        System.out.print(out);
    }
}
`,
    rust: `use std::io::{self, Read, Write};

fn solve(it: &mut std::str::SplitWhitespace, out: &mut impl Write) {
    let _ = (it, out);
}

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let mut it = input.split_whitespace();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    let t: usize = 1;
    // let t: usize = it.next().unwrap().parse().unwrap();
    for _ in 0..t {
        solve(&mut it, &mut out);
    }
}
`,
    js: `'use strict';
const fs = require('fs');

const data = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);
let ptr = 0;
const next = () => data[ptr++];
const nextInt = () => Number(next());

function solve() {
    
}

function main() {
    if (data.length === 0 || data[0] === '') return;
    let t = 1;
    // t = nextInt();
    while (t-- > 0) {
        solve();
    }
}

main();
`
  };

  const TEMPLATE_LANG_LABELS = {
    cpp: 'C++',
    python: 'Python',
    java: 'Java',
    rust: 'Rust',
    js: 'JavaScript'
  };

  window.CFStudioTemplates = {
    STANDARD_TEMPLATES,
    TEMPLATE_LANG_LABELS
  };
})();
