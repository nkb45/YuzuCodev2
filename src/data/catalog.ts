import { CodeSnippet, WidgetCategory, WidgetTypeId } from '../types';

export interface WidgetCatalogItem {
  type: WidgetTypeId;
  name: string;
  category: Exclude<WidgetCategory, 'Favorites'>;
  description: string;
  icon: string;
  defaultColSpan: number;
  defaultRowSpan: number;
  minColSpan: number;
  minRowSpan: number;
  previewHighlights: string[];
}

export const WIDGET_CATEGORIES: WidgetCategory[] = [
  'Editor & Code',
  'Execution & Development',
  'Competitive Programming',
  'AI & Git',
  'Notes & Documents',
  'Utilities',
  'Widget Management',
  'Favorites',
];

export const WIDGET_CATALOG: WidgetCatalogItem[] = [
  // A. Editor & Code
  {
    type: 'code-editor',
    name: 'Code Editor',
    category: 'Editor & Code',
    description: 'CodeMirror 6 C++ editor with tabs, folding, search/replace, autocomplete, and minimap.',
    icon: 'Code2',
    defaultColSpan: 6,
    defaultRowSpan: 6,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['C++17/20/23 syntax highlight', 'Multi-file tabs & split view', 'Find/Replace & Send to AI'],
  },
  {
    type: 'file-explorer',
    name: 'File Explorer',
    category: 'Editor & Code',
    description: 'Manage project source files with create, rename, delete, sort, and editor launch.',
    icon: 'FolderTree',
    defaultColSpan: 3,
    defaultRowSpan: 5,
    minColSpan: 2,
    minRowSpan: 3,
    previewHighlights: ['Single & Multi-file tree', 'Sort by name or modified', 'Open into any editor'],
  },
  {
    type: 'global-search',
    name: 'Global Search',
    category: 'Editor & Code',
    description: 'Search across all files in your project with Case-Sensitive and Regex filters.',
    icon: 'FileSearch',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Cross-file regex & case match', 'Grouped line matches', 'Click result to jump to line'],
  },
  {
    type: 'code-outline',
    name: 'Code Outline',
    category: 'Editor & Code',
    description: 'Live structural outline of namespaces, structs, classes, and functions in the active file.',
    icon: 'ListTree',
    defaultColSpan: 3,
    defaultRowSpan: 4,
    minColSpan: 2,
    minRowSpan: 3,
    previewHighlights: ['Functions, structs & classes', 'Live line numbers', 'One-click symbol jump'],
  },
  {
    type: 'diff-viewer',
    name: 'Diff Viewer',
    category: 'Editor & Code',
    description: 'Compare any two project files or custom buffers side-by-side with line change highlighting.',
    icon: 'Diff',
    defaultColSpan: 6,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Side-by-side LCS line diff', 'Next / Prev change stepping', 'Copy patch summary'],
  },
  {
    type: 'code-snippets',
    name: 'Code Snippets',
    category: 'Editor & Code',
    description: 'Store reusable C++ snippets with categories/tags and JSON import/export.',
    icon: 'Braces',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Categories, tags & favorites', 'One-click editor insert', 'JSON import / export'],
  },
  {
    type: 'algorithm-templates',
    name: 'Algorithm Templates',
    category: 'Editor & Code',
    description: 'Curated competitive programming C++ templates ready to insert or create as new files.',
    icon: 'BookOpen',
    defaultColSpan: 4,
    defaultRowSpan: 5,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Segment Tree, Dijkstra, DSU', 'Fast I/O & ModInt', 'Insert or copy to file'],
  },

  // B. Execution & Development
  {
    type: 'terminal',
    name: 'Terminal',
    category: 'Execution & Development',
    description: 'Hybrid YuzuCode CLI terminal for running code, managing files, tests, and compiler settings.',
    icon: 'Terminal',
    defaultColSpan: 6,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['yuzu run / build / test', 'Inline & multiline stdin', 'Command history navigation'],
  },
  {
    type: 'stdin-input',
    name: 'Stdin Input',
    category: 'Execution & Development',
    description: 'Dedicated multi-line standard input editor synchronized with program execution.',
    icon: 'ArrowRightToLine',
    defaultColSpan: 4,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 2,
    previewHighlights: ['Multi-line input buffer', 'Shared across runs', 'Clear & sample paste'],
  },
  {
    type: 'stdout-output',
    name: 'Stdout Output',
    category: 'Execution & Development',
    description: 'View program standard output, status, and errors immediately after execution.',
    icon: 'ArrowLeftFromLine',
    defaultColSpan: 4,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 2,
    previewHighlights: ['Live stdout & stderr view', 'Copy output button', 'Line & byte counts'],
  },
  {
    type: 'compiler-settings',
    name: 'Compiler Settings',
    category: 'Execution & Development',
    description: 'Configure C++17/20/23 standard, optimization flags, warnings, and resource limits.',
    icon: 'SlidersHorizontal',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['C++17 / C++20 / C++23', 'Compiler flags (-O2, -Wall)', 'Custom time & memory limits'],
  },
  {
    type: 'execution-history',
    name: 'Execution History',
    category: 'Execution & Development',
    description: 'Inspect past compile and run records, inspect outputs, and re-run with one click.',
    icon: 'History',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Chronological run log', 'Inspect stdout & stderr', 'One-click re-run'],
  },
  {
    type: 'runtime-memory',
    name: 'Runtime & Memory',
    category: 'Execution & Development',
    description: 'Monitor execution time, memory footprint, exit code, and configured Judge0 limits.',
    icon: 'Gauge',
    defaultColSpan: 3,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 2,
    previewHighlights: ['Time (ms) vs limit bar', 'Memory (KB) telemetry', 'Exit code & status'],
  },
  {
    type: 'debug-information',
    name: 'Debug Information',
    category: 'Execution & Development',
    description: 'Detailed compiler diagnostics, stderr stream, compiler flags, and error classification.',
    icon: 'Bug',
    defaultColSpan: 5,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Full compiler diagnostics', 'Stderr & exit status', 'Compiler flag audit'],
  },

  // C. Competitive Programming
  {
    type: 'test-case-manager',
    name: 'Test Case Manager',
    category: 'Competitive Programming',
    description: 'Create, edit, import/export, and batch-run test cases against your C++ code.',
    icon: 'ListChecks',
    defaultColSpan: 5,
    defaultRowSpan: 5,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Batch run all test cases', 'JSON import & export', 'Synced with Terminal CLI'],
  },
  {
    type: 'test-results',
    name: 'Test Results',
    category: 'Competitive Programming',
    description: 'Detailed per-case breakdown showing verdict, runtime, memory, and output preview.',
    icon: 'TableProperties',
    defaultColSpan: 5,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Per-case AC/WA/TLE/RE/CE', 'Execution time & memory', 'Click case to inspect diff'],
  },
  {
    type: 'verdict',
    name: 'Verdict',
    category: 'Competitive Programming',
    description: 'At-a-glance overall verdict summary across all executed test cases.',
    icon: 'Award',
    defaultColSpan: 3,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 2,
    previewHighlights: ['AC / WA / TLE / RE / CE', 'Passed case ratio', 'Max time & peak memory'],
  },
  {
    type: 'output-diff',
    name: 'Output Diff',
    category: 'Competitive Programming',
    description: 'Compare expected output and actual output line-by-line with mismatch highlighting.',
    icon: 'GitCompareArrows',
    defaultColSpan: 5,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Line-by-line comparison', 'Whitespace mismatch check', 'Select any test case'],
  },
  {
    type: 'random-test',
    name: 'Random Test',
    category: 'Competitive Programming',
    description: 'Generate randomized test inputs (integers, arrays, permutations, trees, strings) and run.',
    icon: 'Shuffle',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Customizable constraints', 'Array, tree, graph, string', 'Send to Stdin or run'],
  },
  {
    type: 'stress-test',
    name: 'Stress Test',
    category: 'Competitive Programming',
    description: 'Run your active code against a brute-force reference C++ solution on random inputs.',
    icon: 'Zap',
    defaultColSpan: 5,
    defaultRowSpan: 5,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Compare main vs brute-force', 'Save failing counterexample', 'Configurable trial count'],
  },
  {
    type: 'problem-manager',
    name: 'Problem Manager',
    category: 'Competitive Programming',
    description: 'Organize multiple contest problems with dedicated files, limits, notes, and test cases.',
    icon: 'FolderKanban',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Switch contest problems', 'Per-problem code & cases', 'Custom TL / ML per problem'],
  },

  // D. AI & Git
  {
    type: 'ai-assistant',
    name: 'AI Assistant',
    category: 'AI & Git',
    description: 'Explain, debug, generate, refactor, review code, analyze complexity, and propose layouts with Gemini.',
    icon: 'Bot',
    defaultColSpan: 4,
    defaultRowSpan: 6,
    minColSpan: 3,
    minRowSpan: 4,
    previewHighlights: ['Explain, Debug, Review & Refactor', 'Selection context + diff approval', 'AI Layout Assistant'],
  },
  {
    type: 'git-client',
    name: 'Git Client',
    category: 'AI & Git',
    description: 'Track modified project files, inspect diffs, stage, commit, switch branches, and inspect commit history.',
    icon: 'GitBranch',
    defaultColSpan: 4,
    defaultRowSpan: 5,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Real Git status, diff & stage', 'Commit & branch switching', 'Interactive commit log'],
  },

  // E. Notes & Documents
  {
    type: 'notepad',
    name: 'Notepad',
    category: 'Notes & Documents',
    description: 'Lightweight persistent scratchpad independent per widget instance.',
    icon: 'StickyNote',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 2,
    minRowSpan: 2,
    previewHighlights: ['Independent per instance', 'Auto-saved to IndexedDB', 'Quick clear & copy'],
  },
  {
    type: 'markdown-editor',
    name: 'Markdown Editor',
    category: 'Notes & Documents',
    description: 'Write formatted problem analyses or documentation in Markdown.',
    icon: 'FileEdit',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Synced with Markdown Preview', 'Quick formatting toolbar', 'Word & line count'],
  },
  {
    type: 'markdown-preview',
    name: 'Markdown Preview',
    category: 'Notes & Documents',
    description: 'Live rendered preview for your project Markdown notes.',
    icon: 'Eye',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Headings, lists, code blocks', 'Inline math & tables', 'Live sync with Editor'],
  },
  {
    type: 'todo-list',
    name: 'TODO List',
    category: 'Notes & Documents',
    description: 'Track debugging tasks, edge cases, and implementation steps.',
    icon: 'CheckSquare',
    defaultColSpan: 3,
    defaultRowSpan: 4,
    minColSpan: 2,
    minRowSpan: 3,
    previewHighlights: ['Add, toggle, remove tasks', 'Completion progress bar', 'Clear completed items'],
  },
  {
    type: 'study-notes',
    name: 'Study Notes',
    category: 'Notes & Documents',
    description: 'Organize algorithm study notes and complexity summaries by topic.',
    icon: 'NotebookPen',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Topic-based notebook', 'Searchable entries', 'Persistent per project'],
  },

  // F. Utilities
  {
    type: 'calculator',
    name: 'Calculator',
    category: 'Utilities',
    description: 'Evaluate arithmetic, bitwise, modulo, and power expressions for algorithm math.',
    icon: 'Calculator',
    defaultColSpan: 3,
    defaultRowSpan: 4,
    minColSpan: 2,
    minRowSpan: 3,
    previewHighlights: ['Expressions & powers (^)', 'Bitwise & modulo ops', 'Calculation history'],
  },
  {
    type: 'char-line-counter',
    name: 'Character & Line Counter',
    category: 'Utilities',
    description: 'Inspect character, word, line, and byte metrics for the active file or custom text.',
    icon: 'Hash',
    defaultColSpan: 3,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 2,
    previewHighlights: ['Active file or custom text', 'Characters, words, lines', 'UTF-8 byte size'],
  },
  {
    type: 'color-picker',
    name: 'Color Picker',
    category: 'Utilities',
    description: 'Pick colors and copy HEX, RGB, or HSL values for widget customization.',
    icon: 'Palette',
    defaultColSpan: 3,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 3,
    previewHighlights: ['HEX, RGB & HSL readout', 'Yuzu palette presets', 'One-click clipboard copy'],
  },
  {
    type: 'clock',
    name: 'Clock',
    category: 'Utilities',
    description: 'Current time display with built-in contest stopwatch and countdown timer.',
    icon: 'Clock',
    defaultColSpan: 3,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 2,
    previewHighlights: ['Live system clock', 'Contest stopwatch', 'Countdown timer'],
  },
  {
    type: 'unit-converter',
    name: 'Unit Converter',
    category: 'Utilities',
    description: 'Convert memory sizes (B/KB/MB/GB), time units (ms/s), and number bases (Dec/Hex/Bin).',
    icon: 'ArrowLeftRight',
    defaultColSpan: 3,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 3,
    previewHighlights: ['Memory & time units', 'Dec / Hex / Bin converter', 'Instant conversion'],
  },

  // G. Widget Management
  {
    type: 'widget-settings',
    name: 'Widget Settings',
    category: 'Widget Management',
    description: 'Inspect and edit settings for any placed widget right from the workspace.',
    icon: 'Settings2',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Select any active widget', 'Open right Settings Panel', 'Duplicate or remove'],
  },
  {
    type: 'appearance-customization',
    name: 'Appearance Customization',
    category: 'Widget Management',
    description: 'Quickly theme and restyle placed widgets with Yuzu presets or custom colors.',
    icon: 'Paintbrush',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['Background, text, border', 'Radius, opacity & shadow', 'Apply across widget'],
  },
  {
    type: 'layout-settings',
    name: 'Layout Settings',
    category: 'Widget Management',
    description: 'Adjust workspace grid gap, row height, or clear/compact widget panels.',
    icon: 'LayoutGrid',
    defaultColSpan: 3,
    defaultRowSpan: 3,
    minColSpan: 2,
    minRowSpan: 3,
    previewHighlights: ['Grid gap & row height', 'Auto-pack panels', 'Clear workspace option'],
  },
  {
    type: 'widget-list',
    name: 'Widget List',
    category: 'Widget Management',
    description: 'View all currently placed panels and tabs, jump to any widget, or manage tabs.',
    icon: 'Layers',
    defaultColSpan: 4,
    defaultRowSpan: 4,
    minColSpan: 3,
    minRowSpan: 3,
    previewHighlights: ['All active panels & tabs', 'Focus or open settings', 'Quick close / duplicate'],
  },
  {
    type: 'connection-editor',
    name: 'Widget Connection Editor',
    category: 'Widget Management',
    description: 'Visual node-based workflow editor to wire widgets, data transforms, logic gates, and automation templates.',
    icon: 'Workflow',
    defaultColSpan: 8,
    defaultRowSpan: 6,
    minColSpan: 4,
    minRowSpan: 4,
    previewHighlights: ['Visual port wiring & Bezier wires', '8 Transforms & 8 Logic nodes', 'Workflow templates & live logs'],
  },
];

export const VALID_WIDGET_TYPE_IDS = new Set<WidgetTypeId>([
  ...WIDGET_CATALOG.map((w) => w.type),
  'custom-widget',
]);

export const DEFAULT_SNIPPETS: CodeSnippet[] = [
  {
    id: 'snip-fast-io',
    name: 'Fast I/O Boilerplate',
    prefix: 'fastio',
    category: 'Competitive',
    tags: ['io', 'main'],
    isFavorite: true,
    description: 'Standard competitive programming main template with fast I/O.',
    code: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    return 0;
}
`,
  },
  {
    id: 'snip-rep',
    name: 'Loop Macro & Aliases',
    prefix: 'rep',
    category: 'Macros',
    tags: ['loop', 'll'],
    description: 'Common 64-bit integer alias and loop helpers.',
    code: `using ll = long long;
#define rep(i, a, b) for (int i = (a); i < (b); ++i)
`,
  },
  {
    id: 'snip-chminmax',
    name: 'chmin / chmax',
    prefix: 'chmin',
    category: 'DP Helpers',
    tags: ['dp', 'template'],
    description: 'Template functions for clean DP transitions.',
    code: `template <class T> bool chmin(T& a, const T& b) { return b < a ? (a = b, true) : false; }
template <class T> bool chmax(T& a, const T& b) { return a < b ? (a = b, true) : false; }
`,
  },
];

export interface AlgorithmTemplate {
  id: string;
  title: string;
  category: string;
  complexity: string;
  description: string;
  code: string;
}

export const ALGORITHM_TEMPLATES: AlgorithmTemplate[] = [
  {
    id: 'algo-dsu',
    title: 'Disjoint Set Union (DSU)',
    category: 'Graphs & Trees',
    complexity: 'O(alpha(N)) per op',
    description: 'Union-Find with path compression and union by size.',
    code: `struct DSU {
    vector<int> parent, sz;
    DSU(int n) : parent(n), sz(n, 1) {
        iota(parent.begin(), parent.end(), 0);
    }
    int find(int x) {
        return parent[x] == x ? x : parent[x] = find(parent[x]);
    }
    bool unite(int a, int b) {
        a = find(a);
        b = find(b);
        if (a == b) return false;
        if (sz[a] < sz[b]) swap(a, b);
        parent[b] = a;
        sz[a] += sz[b];
        return true;
    }
    bool same(int a, int b) { return find(a) == find(b); }
    int size(int x) { return sz[find(x)]; }
};
`,
  },
  {
    id: 'algo-segtree',
    title: 'Iterative Segment Tree',
    category: 'Data Structures',
    complexity: 'O(log N) query/update',
    description: 'Generic point-update, range-query iterative segment tree.',
    code: `template <class S, S (*op)(S, S), S (*e)()>
struct SegTree {
    int n;
    vector<S> tree;
    SegTree(int n) : n(n), tree(2 * n, e()) {}
    void set(int p, S val) {
        p += n;
        tree[p] = val;
        for (p >>= 1; p >= 1; p >>= 1) {
            tree[p] = op(tree[p << 1], tree[(p << 1) | 1]);
        }
    }
    S query(int l, int r) const { // [l, r)
        S resL = e(), resR = e();
        for (l += n, r += n; l < r; l >>= 1, r >>= 1) {
            if (l & 1) resL = op(resL, tree[l++]);
            if (r & 1) resR = op(tree[--r], resR);
        }
        return op(resL, resR);
    }
};
`,
  },
  {
    id: 'algo-dijkstra',
    title: "Dijkstra's Shortest Path",
    category: 'Graphs & Trees',
    complexity: 'O((V + E) log V)',
    description: 'Single-source shortest paths on non-negative weighted graphs.',
    code: `vector<long long> dijkstra(int n, int src, const vector<vector<pair<int, long long>>>& adj) {
    const long long INF = numeric_limits<long long>::max() / 4;
    vector<long long> dist(n, INF);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
    dist[src] = 0;
    pq.push({0, src});
    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (d > dist[u]) continue;
        for (auto [v, w] : adj[u]) {
            if (dist[u] + w < dist[v]) {
                dist[v] = dist[u] + w;
                pq.push({dist[v], v});
            }
        }
    }
    return dist;
}
`,
  },
  {
    id: 'algo-modint',
    title: 'Modular Arithmetic (ModInt)',
    category: 'Math & Number Theory',
    complexity: 'O(1) add/mul, O(log M) inv',
    description: 'Safe 64-bit modular arithmetic struct for 998244353 or 1000000007.',
    code: `template <long long MOD>
struct ModInt {
    long long v;
    ModInt(long long x = 0) : v((x % MOD + MOD) % MOD) {}
    ModInt operator+(const ModInt& o) const { return ModInt(v + o.v); }
    ModInt operator-(const ModInt& o) const { return ModInt(v - o.v); }
    ModInt operator*(const ModInt& o) const { return ModInt(v * o.v % MOD); }
    ModInt pow(long long e) const {
        ModInt res(1), base(*this);
        while (e > 0) {
            if (e & 1) res = res * base;
            base = base * base;
            e >>= 1;
        }
        return res;
    }
    ModInt inv() const { return pow(MOD - 2); }
    ModInt operator/(const ModInt& o) const { return *this * o.inv(); }
};
`,
  },
  {
    id: 'algo-binsearch',
    title: 'Binary Search on Answer',
    category: 'Algorithms',
    complexity: 'O(log(R - L))',
    description: 'Clean predicate-based integer binary search template.',
    code: `template <class F>
long long first_true(long long lo, long long hi, F pred) {
    while (lo < hi) {
        long long mid = lo + (hi - lo) / 2;
        if (pred(mid)) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
`,
  },
];

export function getCatalogItem(type: WidgetTypeId): WidgetCatalogItem {
  if (type === 'custom-widget') {
    return {
      type: 'custom-widget',
      name: 'Custom Widget',
      category: 'Widget Management',
      description: 'User-defined custom workspace widget.',
      icon: 'Sparkles',
      defaultColSpan: 4,
      defaultRowSpan: 4,
      minColSpan: 2,
      minRowSpan: 2,
      previewHighlights: ['User created widget'],
    };
  }
  return WIDGET_CATALOG.find((w) => w.type === type) || WIDGET_CATALOG[0];
}
