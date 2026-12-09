import {
  GridPanel,
  JudgeVerdict,
  TestCaseResult,
  WidgetCatalogItemLike,
} from './cppUtilsTypes';

export interface DiffLine {
  lineNumber: number;
  expected: string;
  actual: string;
  matched: boolean;
}

/**
 * Formats an entire C++ source file with consistent 4-space (or custom) indentation,
 * clean brace placement, and normalized spacing.
 */
export function formatCppCode(source: string, tabSize = 4): string {
  const indentUnit = ' '.repeat(Math.max(2, Math.min(8, tabSize)));
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let indentLevel = 0;
  let inBlockComment = false;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (trimmed === '') {
      if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
      continue;
    }

    if (inBlockComment) {
      out.push(`${indentUnit.repeat(indentLevel)}${trimmed}`);
      if (trimmed.includes('*/')) {
        inBlockComment = false;
      }
      continue;
    }

    if (trimmed.startsWith('/*') && !trimmed.includes('*/')) {
      out.push(`${indentUnit.repeat(indentLevel)}${trimmed}`);
      inBlockComment = true;
      continue;
    }

    // Preprocessor directives stay at column 0
    if (trimmed.startsWith('#')) {
      out.push(trimmed);
      continue;
    }

    // Strip string literals & line comments before counting braces
    const codeOnly = trimmed
      .replace(/\/\/.*$/, '')
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/'(?:\\.|[^'\\])*'/g, "''");

    let leadingClosers = 0;
    for (let k = 0; k < codeOnly.length; k++) {
      if (codeOnly[k] === '}') leadingClosers++;
      else if (!/\s/.test(codeOnly[k])) break;
    }

    const lineIndent = Math.max(0, indentLevel - leadingClosers);

    // Public/private/protected labels indent one level less than class body
    const isAccessSpecifier = /^(public|private|protected)\s*:/.test(trimmed);
    const effectiveIndent = isAccessSpecifier ? Math.max(0, lineIndent - 1) : lineIndent;

    out.push(`${indentUnit.repeat(effectiveIndent)}${trimmed}`);

    let opens = 0;
    let closes = 0;
    for (const ch of codeOnly) {
      if (ch === '{') opens++;
      else if (ch === '}') closes++;
    }
    indentLevel = Math.max(0, indentLevel + opens - closes);
  }

  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }
  return out.length > 0 ? out.join('\n') + '\n' : '';
}

export type ParsedTerminalCommand =
  | { kind: 'run'; stdin: string; useWidgetStdin: boolean }
  | { kind: 'build' }
  | { kind: 'test'; index?: number }
  | { kind: 'clear' }
  | { kind: 'help' }
  | { kind: 'file'; action: 'ls' | 'new' | 'rm' | 'mv' | 'cat'; args: string[] }
  | { kind: 'project'; action: 'info' | 'switch' | 'list'; args: string[] }
  | { kind: 'compiler'; action: 'show' | 'std' | 'opts'; args: string[] }
  | { kind: 'testcase'; action: 'list' | 'add' | 'edit' | 'rm' | 'run'; args: string[] }
  | { kind: 'history'; action: 'list' | 'show' | 'rerun'; args: string[] }
  | { kind: 'snippet'; action: 'list' | 'add' | 'use' | 'edit' | 'rm'; args: string[] }
  | { kind: 'unknown'; raw: string; error: string };

/**
 * Tokenizes shell-like quoted arguments while preserving escaped characters.
 */
export function tokenizeTerminalArgs(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaped) {
      if (ch === 'n') current += '\n';
      else if (ch === 't') current += '\t';
      else current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

/**
 * Parses YuzuCode hybrid terminal commands.
 * Supports `yuzu run 1 1`, `yuzu run --stdin "1\n2"`, multiline lines after first line, etc.
 */
export function parseTerminalCommand(rawInput: string): ParsedTerminalCommand {
  const normalized = rawInput.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { kind: 'unknown', raw: rawInput, error: 'Empty command. Type "yuzu help" for available commands.' };
  }

  const newlineIdx = normalized.indexOf('\n');
  const firstLine = newlineIdx === -1 ? normalized : normalized.slice(0, newlineIdx).trim();
  const extraLines = newlineIdx === -1 ? '' : normalized.slice(newlineIdx + 1);

  // Shorthand aliases without yuzu prefix
  const rawTokens = tokenizeTerminalArgs(firstLine);
  let cmdTokens = rawTokens;
  if (rawTokens[0] === 'clear') return { kind: 'clear' };
  if (rawTokens[0] === 'help') return { kind: 'help' };
  if (rawTokens[0] === 'yuzu') {
    cmdTokens = rawTokens.slice(1);
  } else {
    return {
      kind: 'unknown',
      raw: rawInput,
      error: `Command "${rawTokens[0]}" is not permitted. Only "yuzu" workspace commands are supported (no arbitrary OS shell commands). Type "yuzu help".`,
    };
  }

  if (cmdTokens.length === 0) return { kind: 'help' };

  const sub = cmdTokens[0].toLowerCase();
  const rest = cmdTokens.slice(1);

  if (sub === 'help') return { kind: 'help' };
  if (sub === 'clear') return { kind: 'clear' };
  if (sub === 'build') return { kind: 'build' };

  if (sub === 'run') {
    const afterRun = firstLine.replace(/^yuzu\s+run\b/i, '').trim();
    if (rest[0] === '--stdin' || rest[0] === '-i') {
      const inlineVal = rest.slice(1).join(' ');
      const fullStdin = extraLines ? (inlineVal ? `${inlineVal}\n${extraLines}` : extraLines) : inlineVal;
      return { kind: 'run', stdin: fullStdin, useWidgetStdin: false };
    }
    if (!afterRun && !extraLines) {
      return { kind: 'run', stdin: '', useWidgetStdin: true };
    }
    const combinedStdin = extraLines
      ? afterRun
        ? `${afterRun}\n${extraLines}`
        : extraLines
      : afterRun;
    return { kind: 'run', stdin: combinedStdin, useWidgetStdin: false };
  }

  if (sub === 'test') {
    const idx = rest[0] ? Number(rest[0]) : undefined;
    return { kind: 'test', index: Number.isInteger(idx) && idx! > 0 ? idx : undefined };
  }

  if (sub === 'file') {
    const action = (rest[0] || 'ls').toLowerCase();
    if (action === 'ls' || action === 'new' || action === 'rm' || action === 'mv' || action === 'cat') {
      return { kind: 'file', action, args: rest.slice(1) };
    }
    return { kind: 'unknown', raw: rawInput, error: `Unknown file subcommand "${action}". Try: ls, new, rm, mv, cat.` };
  }

  if (sub === 'project') {
    const action = (rest[0] || 'info').toLowerCase();
    if (action === 'info' || action === 'switch' || action === 'list') {
      return { kind: 'project', action, args: rest.slice(1) };
    }
    return { kind: 'unknown', raw: rawInput, error: `Unknown project subcommand "${action}". Try: info, list, switch.` };
  }

  if (sub === 'compiler') {
    const action = (rest[0] || 'show').toLowerCase();
    if (action === 'show' || action === 'std' || action === 'opts') {
      return { kind: 'compiler', action, args: rest.slice(1) };
    }
    return { kind: 'unknown', raw: rawInput, error: `Unknown compiler subcommand "${action}". Try: show, std, opts.` };
  }

  if (sub === 'testcase' || sub === 'tc') {
    const action = (rest[0] || 'list').toLowerCase();
    if (action === 'list' || action === 'add' || action === 'edit' || action === 'rm' || action === 'run') {
      return { kind: 'testcase', action, args: rest.slice(1) };
    }
    return { kind: 'unknown', raw: rawInput, error: `Unknown testcase subcommand "${action}". Try: list, add, edit, rm, run.` };
  }

  if (sub === 'history') {
    const action = (rest[0] || 'list').toLowerCase();
    if (action === 'list' || action === 'show' || action === 'rerun') {
      return { kind: 'history', action, args: rest.slice(1) };
    }
    return { kind: 'unknown', raw: rawInput, error: `Unknown history subcommand "${action}". Try: list, show, rerun.` };
  }

  if (sub === 'snippet') {
    const action = (rest[0] || 'list').toLowerCase();
    if (action === 'list' || action === 'add' || action === 'use' || action === 'edit' || action === 'rm') {
      return { kind: 'snippet', action, args: rest.slice(1) };
    }
    return { kind: 'unknown', raw: rawInput, error: `Unknown snippet subcommand "${action}". Try: list, add, use, edit, rm.` };
  }

  return {
    kind: 'unknown',
    raw: rawInput,
    error: `Unknown command "yuzu ${sub}". Type "yuzu help" to see supported commands.`,
  };
}

/**
 * Normalizes trailing spaces per line and trailing empty lines for competitive programming output comparison.
 */
export function normalizeJudgeOutput(output: string): string {
  return output
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

export function evaluateTestCaseVerdict(params: {
  statusId: number;
  actualOutput: string;
  expectedOutput: string;
  executionTimeMs: number;
  timeLimitMs: number;
}): JudgeVerdict {
  if (params.statusId === 6) return 'CE';
  if (params.statusId === 5 || params.executionTimeMs > params.timeLimitMs) return 'TLE';
  if (params.statusId >= 7 && params.statusId <= 12) return 'RE';
  if (params.statusId >= 13) return 'ERR';

  const normActual = normalizeJudgeOutput(params.actualOutput);
  const normExpected = normalizeJudgeOutput(params.expectedOutput);
  return normActual === normExpected ? 'AC' : 'WA';
}

export function summarizeOverallVerdict(results: TestCaseResult[]): JudgeVerdict {
  if (results.length === 0) return 'PENDING';
  const priority: JudgeVerdict[] = ['CE', 'ERR', 'RE', 'TLE', 'WA', 'PENDING'];
  for (const v of priority) {
    if (results.some((r) => r.verdict === v)) return v;
  }
  return 'AC';
}

export function computeOutputDiff(expected: string, actual: string): DiffLine[] {
  const expLines = expected.replace(/\r\n/g, '\n').split('\n');
  const actLines = actual.replace(/\r\n/g, '\n').split('\n');
  const maxLen = Math.max(expLines.length, actLines.length);
  const rows: DiffLine[] = [];
  for (let i = 0; i < maxLen; i++) {
    const e = expLines[i] ?? '';
    const a = actLines[i] ?? '';
    rows.push({
      lineNumber: i + 1,
      expected: e,
      actual: a,
      matched: e.replace(/\s+$/g, '') === a.replace(/\s+$/g, ''),
    });
  }
  return rows;
}

/**
 * Searches widget catalog strictly by widget name (excludes description per specification).
 */
export function searchWidgetsByName<T extends WidgetCatalogItemLike>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => item.name.toLowerCase().includes(q));
}

/**
 * Fuzzy subsequence match score for Command Palette (higher = better, -1 = no match).
 */
export function fuzzyMatchScore(text: string, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const target = text.toLowerCase();
  if (target === q) return 1000;
  if (target.startsWith(q)) return 500 + (100 - target.length);
  if (target.includes(q)) return 250 + (100 - target.indexOf(q));

  let qi = 0;
  let consecutive = 0;
  let score = 0;
  for (let ti = 0; ti < target.length && qi < q.length; ti++) {
    if (target[ti] === q[qi]) {
      qi++;
      consecutive++;
      score += 10 + consecutive * 5;
    } else {
      consecutive = 0;
    }
  }
  return qi === q.length ? score : -1;
}

/**
 * Finds the first free (col, row) slot in a 12-column grid for a new panel.
 */
export function findNextGridPosition(
  panels: GridPanel[],
  colSpan: number,
  rowSpan: number,
  totalCols = 12
): { col: number; row: number } {
  const w = Math.max(1, Math.min(totalCols, colSpan));
  const h = Math.max(1, rowSpan);

  const overlaps = (c: number, r: number): boolean => {
    for (const p of panels) {
      const horiz = c < p.col + p.colSpan && c + w > p.col;
      const vert = r < p.row + p.rowSpan && r + h > p.row;
      if (horiz && vert) return true;
    }
    return false;
  };

  const maxRow = panels.reduce((acc, p) => Math.max(acc, p.row + p.rowSpan), 0);
  for (let r = 0; r <= maxRow + 2; r++) {
    for (let c = 0; c <= totalCols - w; c++) {
      if (!overlaps(c, r)) {
        return { col: c, row: r };
      }
    }
  }
  return { col: 0, row: maxRow };
}

/**
 * Moves/resizes a panel and pushes colliding panels downward so panels never overlap.
 */
export function resolveGridCollisions(panels: GridPanel[], movedPanelId: string, totalCols = 12): GridPanel[] {
  const cloned = panels.map((p) => ({
    ...p,
    col: Math.max(0, Math.min(totalCols - p.colSpan, p.col)),
    row: Math.max(0, p.row),
    colSpan: Math.max(1, Math.min(totalCols, p.colSpan)),
    rowSpan: Math.max(1, p.rowSpan),
  }));

  const doesOverlap = (a: GridPanel, b: GridPanel) =>
    a.col < b.col + b.colSpan &&
    a.col + a.colSpan > b.col &&
    a.row < b.row + b.rowSpan &&
    a.row + a.rowSpan > b.row;

  // Sort moving panel first, then top-to-bottom, left-to-right
  const queue = [movedPanelId];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const current = cloned.find((p) => p.id === id);
    if (!current) continue;

    for (const other of cloned) {
      if (other.id === current.id) continue;
      if (doesOverlap(current, other)) {
        other.row = current.row + current.rowSpan;
        queue.push(other.id);
      }
    }
  }

  return cloned;
}

const BOTTOM_PREFERRING_WIDGETS = new Set([
  'terminal',
  'stdout-output',
  'stdin-input',
  'test-results',
  'output-diff',
  'debug-information',
  'execution-history',
  'runtime-memory',
]);

/**
 * Adds a panel into a 12-column tiling workspace with zero dead space by splitting
 * an existing panel cleanly (or filling the entire 12-col canvas when empty).
 */
export function addPanelTiled(
  panels: GridPanel[],
  options: {
    panelId: string;
    widgetId: string;
    widgetType: string;
    defaultColSpan: number;
    defaultRowSpan: number;
    totalCols?: number;
    preferredTargetPanelId?: string;
    widgetIds?: string[];
  }
): GridPanel[] {
  const totalCols = options.totalCols ?? 12;
  const cloned = panels.map((p) => ({ ...p }));
  const widgetIds = options.widgetIds && options.widgetIds.length > 0 ? options.widgetIds : [options.widgetId];

  if (cloned.length === 0) {
    return [
      {
        id: options.panelId,
        col: 0,
        row: 0,
        colSpan: totalCols,
        rowSpan: Math.max(6, options.defaultRowSpan),
        widgetIds,
        activeWidgetId: options.widgetId,
      },
    ];
  }

  const byAreaDesc = (a: GridPanel, b: GridPanel) => {
    const areaDiff = b.colSpan * b.rowSpan - a.colSpan * a.rowSpan;
    if (areaDiff !== 0) return areaDiff;
    return a.row - b.row || a.col - b.col;
  };

  if (options.widgetType === 'file-explorer') {
    const leftCandidates = cloned
      .filter((p) => p.col === 0 && p.colSpan >= 5)
      .sort(byAreaDesc);
    const target = leftCandidates[0] ?? [...cloned].sort(byAreaDesc)[0];
    if (target && target.colSpan >= 5) {
      const leftW = Math.max(2, Math.min(3, Math.floor(target.colSpan / 2)));
      const newPanel: GridPanel = {
        id: options.panelId,
        col: target.col,
        row: target.row,
        colSpan: leftW,
        rowSpan: target.rowSpan,
        widgetIds,
        activeWidgetId: options.widgetId,
      };
      target.col += leftW;
      target.colSpan -= leftW;
      return [...cloned, newPanel];
    }
  }

  const preferred = options.preferredTargetPanelId
    ? cloned.find((p) => p.id === options.preferredTargetPanelId)
    : undefined;

  const preferBottom = BOTTOM_PREFERRING_WIDGETS.has(options.widgetType);

  const candidates = preferred
    ? [preferred, ...cloned.filter((p) => p.id !== preferred.id).sort(byAreaDesc)]
    : [...cloned].sort(byAreaDesc);

  for (const target of candidates) {
    const canSplitVert = target.rowSpan >= 4;
    const canSplitHoriz = target.colSpan >= 4;

    if (preferBottom && canSplitVert) {
      const topH = Math.max(2, Math.min(target.rowSpan - 2, Math.ceil(target.rowSpan * 0.6)));
      const botH = target.rowSpan - topH;
      const newPanel: GridPanel = {
        id: options.panelId,
        col: target.col,
        row: target.row + topH,
        colSpan: target.colSpan,
        rowSpan: botH,
        widgetIds,
        activeWidgetId: options.widgetId,
      };
      target.rowSpan = topH;
      return [...cloned, newPanel];
    }

    if (canSplitHoriz && (target.colSpan >= 5 || !canSplitVert)) {
      const rightW = Math.max(
        2,
        Math.min(target.colSpan - 2, Math.min(options.defaultColSpan, Math.floor(target.colSpan / 2)))
      );
      const leftW = target.colSpan - rightW;
      const newPanel: GridPanel = {
        id: options.panelId,
        col: target.col + leftW,
        row: target.row,
        colSpan: rightW,
        rowSpan: target.rowSpan,
        widgetIds,
        activeWidgetId: options.widgetId,
      };
      target.colSpan = leftW;
      return [...cloned, newPanel];
    }

    if (canSplitVert) {
      const topH = Math.max(2, Math.floor(target.rowSpan / 2));
      const botH = target.rowSpan - topH;
      const newPanel: GridPanel = {
        id: options.panelId,
        col: target.col,
        row: target.row + topH,
        colSpan: target.colSpan,
        rowSpan: botH,
        widgetIds,
        activeWidgetId: options.widgetId,
      };
      target.rowSpan = topH;
      return [...cloned, newPanel];
    }
  }

  const maxRow = cloned.reduce((acc, p) => Math.max(acc, p.row + p.rowSpan), 0);
  return [
    ...cloned,
    {
      id: options.panelId,
      col: 0,
      row: maxRow,
      colSpan: totalCols,
      rowSpan: Math.max(2, options.defaultRowSpan),
      widgetIds,
      activeWidgetId: options.widgetId,
    },
  ];
}

/**
 * Expands adjacent sibling panel(s) into the rectangle vacated by a closed panel
 * whenever neighbors form an exact contiguous edge partition.
 */
export function reclaimSpaceOnClose(panels: GridPanel[], removedPanel: GridPanel): GridPanel[] {
  const cloned = panels.filter((p) => p.id !== removedPanel.id).map((p) => ({ ...p }));
  if (cloned.length === 0) return cloned;

  const remRight = removedPanel.col + removedPanel.colSpan;
  const remBottom = removedPanel.row + removedPanel.rowSpan;

  const findPartition = (
    candidates: GridPanel[],
    start: number,
    end: number,
    getStart: (p: GridPanel) => number,
    getEnd: (p: GridPanel) => number
  ): GridPanel[] | null => {
    if (candidates.length === 0) return null;
    const sorted = [...candidates].sort((a, b) => getStart(a) - getStart(b));
    let cursor = start;
    for (const p of sorted) {
      if (getStart(p) !== cursor) return null;
      cursor = getEnd(p);
    }
    return cursor === end ? sorted : null;
  };

  type ExpansionCandidate = {
    side: 'left' | 'right' | 'top' | 'bottom';
    targets: GridPanel[];
  };

  const options: ExpansionCandidate[] = [];

  const leftMatch = findPartition(
    cloned.filter(
      (p) => p.col + p.colSpan === removedPanel.col && p.row >= removedPanel.row && p.row + p.rowSpan <= remBottom
    ),
    removedPanel.row,
    remBottom,
    (p) => p.row,
    (p) => p.row + p.rowSpan
  );
  if (leftMatch) options.push({ side: 'left', targets: leftMatch });

  const rightMatch = findPartition(
    cloned.filter(
      (p) => p.col === remRight && p.row >= removedPanel.row && p.row + p.rowSpan <= remBottom
    ),
    removedPanel.row,
    remBottom,
    (p) => p.row,
    (p) => p.row + p.rowSpan
  );
  if (rightMatch) options.push({ side: 'right', targets: rightMatch });

  const topMatch = findPartition(
    cloned.filter(
      (p) => p.row + p.rowSpan === removedPanel.row && p.col >= removedPanel.col && p.col + p.colSpan <= remRight
    ),
    removedPanel.col,
    remRight,
    (p) => p.col,
    (p) => p.col + p.colSpan
  );
  if (topMatch) options.push({ side: 'top', targets: topMatch });

  const bottomMatch = findPartition(
    cloned.filter(
      (p) => p.row === remBottom && p.col >= removedPanel.col && p.col + p.colSpan <= remRight
    ),
    removedPanel.col,
    remRight,
    (p) => p.col,
    (p) => p.col + p.colSpan
  );
  if (bottomMatch) options.push({ side: 'bottom', targets: bottomMatch });

  if (options.length === 0) return cloned;

  // Prefer expanding the fewest panels (exact single-panel sibling before split groups)
  options.sort((a, b) => a.targets.length - b.targets.length);
  const chosen = options[0];

  for (const t of chosen.targets) {
    if (chosen.side === 'left') {
      t.colSpan += removedPanel.colSpan;
    } else if (chosen.side === 'right') {
      t.col = removedPanel.col;
      t.colSpan += removedPanel.colSpan;
    } else if (chosen.side === 'top') {
      t.rowSpan += removedPanel.rowSpan;
    } else {
      t.row = removedPanel.row;
      t.rowSpan += removedPanel.rowSpan;
    }
  }

  return cloned;
}

/**
 * Re-packs existing panels cleanly with zero dead space across the 12-column grid.
 */
export function packPanelsTightly(
  panels: GridPanel[],
  getPanelMeta: (activeWidgetId: string) => { widgetType: string; defaultColSpan: number; defaultRowSpan: number },
  totalCols = 12
): GridPanel[] {
  const ordered = [...panels].sort((a, b) => a.row - b.row || a.col - b.col);
  let acc: GridPanel[] = [];
  for (const p of ordered) {
    const meta = getPanelMeta(p.activeWidgetId);
    acc = addPanelTiled(acc, {
      panelId: p.id,
      widgetId: p.activeWidgetId,
      widgetType: meta.widgetType,
      defaultColSpan: meta.defaultColSpan,
      defaultRowSpan: meta.defaultRowSpan,
      totalCols,
      widgetIds: p.widgetIds,
    });
  }
  return acc;
}

/**
 * Safe recursive-descent math expression evaluator (supports +, -, *, /, %, ^, parentheses, bitwise & | ^).
 */
export function evaluateMathExpression(expr: string): { ok: true; value: number } | { ok: false; error: string } {
  const cleaned = expr.trim();
  if (!cleaned) return { ok: false, error: 'Enter an expression' };

  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = ch;
      i++;
      while (i < cleaned.length && /[0-9.eE]/.test(cleaned[i])) {
        num += cleaned[i++];
      }
      tokens.push(num);
      continue;
    }
    if ('+-*/%^()'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    return { ok: false, error: `Unexpected character "${ch}"` };
  }

  let pos = 0;

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/' || tokens[pos] === '%')) {
      const op = tokens[pos++];
      const rhs = parsePower();
      if ((op === '/' || op === '%') && rhs === 0) {
        throw new Error('Division by zero');
      }
      if (op === '*') val *= rhs;
      else if (op === '/') val /= rhs;
      else val %= rhs;
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (pos < tokens.length && tokens[pos] === '^') {
      pos++;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (tokens[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    if (tokens[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const tok = tokens[pos];
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok === '(') {
      pos++;
      const val = parseExpr();
      if (tokens[pos] !== ')') throw new Error('Missing closing parenthesis');
      pos++;
      return val;
    }
    const n = Number(tok);
    if (!Number.isFinite(n)) throw new Error(`Invalid number "${tok}"`);
    pos++;
    return n;
  };

  try {
    const value = parseExpr();
    if (pos < tokens.length) {
      return { ok: false, error: `Unexpected token "${tokens[pos]}"` };
    }
    if (!Number.isFinite(value)) {
      return { ok: false, error: 'Result is not finite' };
    }
    return { ok: true, value };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid expression' };
  }
}

export type RandomInputKind = 'integers' | 'array' | 'permutation' | 'string' | 'tree';

export function generateRandomTestInput(params: {
  kind: RandomInputKind;
  count: number;
  minVal: number;
  maxVal: number;
  includeLength?: boolean;
}): string {
  const n = Math.max(1, Math.min(200, Math.round(params.count)));
  const lo = Math.min(params.minVal, params.maxVal);
  const hi = Math.max(params.minVal, params.maxVal);
  const randInt = (a: number, b: number) => Math.floor(Math.random() * (b - a + 1)) + a;

  if (params.kind === 'integers') {
    const vals = Array.from({ length: n }, () => randInt(lo, hi));
    return vals.join(' ');
  }
  if (params.kind === 'array') {
    const vals = Array.from({ length: n }, () => randInt(lo, hi));
    return params.includeLength !== false ? `${n}\n${vals.join(' ')}` : vals.join(' ');
  }
  if (params.kind === 'permutation') {
    const arr = Array.from({ length: n }, (_, idx) => idx + 1);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return params.includeLength !== false ? `${n}\n${arr.join(' ')}` : arr.join(' ');
  }
  if (params.kind === 'string') {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz';
    const str = Array.from({ length: n }, () => alphabet[randInt(0, alphabet.length - 1)]).join('');
    return params.includeLength !== false ? `${n}\n${str}` : str;
  }
  // tree (1-indexed n nodes, n-1 edges)
  const edges: string[] = [];
  for (let i = 2; i <= n; i++) {
    const p = randInt(1, i - 1);
    edges.push(`${p} ${i}`);
  }
  return `${n}\n${edges.join('\n')}`;
}
