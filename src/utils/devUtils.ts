import { CodeSnippet, ProjectFile, SavedLayoutPanelSlot, WidgetTypeId } from '../types';

/* ------------------------------------------------------------------ */
/* 1. C++ Code Outline Symbol Parser                                  */
/* ------------------------------------------------------------------ */

export interface CodeSymbolItem {
  id: string;
  name: string;
  kind: 'namespace' | 'class' | 'struct' | 'enum' | 'function';
  line: number; // 1-based
  depth: number;
  signature: string;
}

const CONTROL_KEYWORDS = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'else',
  'return',
  'sizeof',
  'alignof',
  'decltype',
]);

export function parseCppOutline(source: string): CodeSymbolItem[] {
  const lines = source.split('\n');
  const symbols: CodeSymbolItem[] = [];
  let braceDepth = 0;
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    // Strip comments minimally for structural matching
    if (inBlockComment) {
      const endIdx = line.indexOf('*/');
      if (endIdx === -1) continue;
      line = line.slice(endIdx + 2);
      inBlockComment = false;
    }
    const blockStart = line.indexOf('/*');
    if (blockStart !== -1) {
      const blockEnd = line.indexOf('*/', blockStart + 2);
      if (blockEnd !== -1) {
        line = line.slice(0, blockStart) + ' ' + line.slice(blockEnd + 2);
      } else {
        line = line.slice(0, blockStart);
        inBlockComment = true;
      }
    }
    const lineComment = line.indexOf('//');
    if (lineComment !== -1) {
      line = line.slice(0, lineComment);
    }

    const trimmed = line.trim();
    const currentDepth = braceDepth;

    if (trimmed && !trimmed.startsWith('#')) {
      const nsMatch = /^namespace\s+([A-Za-z_][A-Za-z0-9_:]*)/.exec(trimmed);
      if (nsMatch) {
        symbols.push({
          id: `sym-${i + 1}-ns-${nsMatch[1]}`,
          name: nsMatch[1],
          kind: 'namespace',
          line: i + 1,
          depth: currentDepth,
          signature: trimmed.replace(/\{.*$/, '').trim(),
        });
      } else {
        const typeMatch = /^(?:template\s*<[^>]*>\s*)?(class|struct|enum(?:\s+class)?)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(
          trimmed
        );
        if (typeMatch && !trimmed.endsWith(';')) {
          const rawKind = typeMatch[1];
          const kind: CodeSymbolItem['kind'] = rawKind.startsWith('class')
            ? 'class'
            : rawKind.startsWith('struct')
            ? 'struct'
            : 'enum';
          symbols.push({
            id: `sym-${i + 1}-${kind}-${typeMatch[2]}`,
            name: typeMatch[2],
            kind,
            line: i + 1,
            depth: currentDepth,
            signature: trimmed.replace(/\{.*$/, '').trim(),
          });
        } else {
          const fnMatch =
            /^(?:(?:inline|static|constexpr|virtual|explicit|friend|template\s*<[^>]*>)\s+)*(?:[\w:<>~*&]+\s+)+([A-Za-z_~][A-Za-z0-9_:~]*)\s*\(([^;{}]*)\)\s*(?:const|noexcept|override|final|\s)*(?:\{|$)/.exec(
              trimmed
            );
          if (fnMatch && !trimmed.endsWith(';')) {
            const fnName = fnMatch[1];
            const bareName = fnName.split('::').pop() || fnName;
            if (!CONTROL_KEYWORDS.has(bareName) && (trimmed.includes('{') || (lines[i + 1] || '').trim().startsWith('{'))) {
              symbols.push({
                id: `sym-${i + 1}-fn-${fnName}`,
                name: fnName,
                kind: 'function',
                line: i + 1,
                depth: currentDepth,
                signature: `${fnName}(${fnMatch[2].trim()})`,
              });
            }
          }
        }
      }
    }

    // Track brace nesting depth
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '{') braceDepth++;
      else if (line[c] === '}') braceDepth = Math.max(0, braceDepth - 1);
    }
  }

  return symbols;
}

/* ------------------------------------------------------------------ */
/* 2. Project-Wide Global Search                                      */
/* ------------------------------------------------------------------ */

export interface GlobalSearchMatch {
  fileId: string;
  fileName: string;
  lineNumber: number; // 1-based
  lineText: string;
  matchStart: number;
  matchEnd: number;
}

export function searchProjectFiles(
  files: ProjectFile[],
  query: string,
  options: { caseSensitive?: boolean; useRegex?: boolean; maxResults?: number } = {}
): { matches: GlobalSearchMatch[]; error?: string } {
  if (!query) return { matches: [] };
  const { caseSensitive = false, useRegex = false, maxResults = 250 } = options;

  let regex: RegExp;
  try {
    const flags = caseSensitive ? 'g' : 'gi';
    const pattern = useRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    regex = new RegExp(pattern, flags);
  } catch (err: unknown) {
    return {
      matches: [],
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    };
  }

  const matches: GlobalSearchMatch[] = [];
  for (const file of files) {
    const lines = file.content.split('\n');
    for (let idx = 0; idx < lines.length; idx++) {
      const lineText = lines[idx];
      regex.lastIndex = 0;
      const hit = regex.exec(lineText);
      if (hit) {
        const matchLen = Math.max(1, hit[0].length);
        matches.push({
          fileId: file.id,
          fileName: file.name,
          lineNumber: idx + 1,
          lineText,
          matchStart: hit.index,
          matchEnd: hit.index + matchLen,
        });
        if (matches.length >= maxResults) {
          return { matches };
        }
      }
    }
  }

  return { matches };
}

/* ------------------------------------------------------------------ */
/* 3. Side-by-Side Line Diff Engine                                  */
/* ------------------------------------------------------------------ */

export interface DiffRow {
  type: 'same' | 'added' | 'removed' | 'modified';
  leftLineNum?: number;
  rightLineNum?: number;
  leftText: string;
  rightText: string;
}

export function computeSideBySideDiff(leftCode: string, rightCode: string): DiffRow[] {
  const a = leftCode.split('\n');
  const b = rightCode.split('\n');
  const n = a.length;
  const m = b.length;

  // Guard huge inputs by falling back to direct line compare beyond 800 lines
  if (n * m > 400000) {
    const maxLen = Math.max(n, m);
    const fallback: DiffRow[] = [];
    for (let i = 0; i < maxLen; i++) {
      const hasA = i < n;
      const hasB = i < m;
      if (hasA && hasB && a[i] === b[i]) {
        fallback.push({ type: 'same', leftLineNum: i + 1, rightLineNum: i + 1, leftText: a[i], rightText: b[i] });
      } else if (hasA && hasB) {
        fallback.push({ type: 'modified', leftLineNum: i + 1, rightLineNum: i + 1, leftText: a[i], rightText: b[i] });
      } else if (hasA) {
        fallback.push({ type: 'removed', leftLineNum: i + 1, leftText: a[i], rightText: '' });
      } else if (hasB) {
        fallback.push({ type: 'added', rightLineNum: i + 1, leftText: '', rightText: b[i] });
      }
    }
    return fallback;
  }

  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const rawOps: Array<{ kind: 'same' | 'del' | 'ins'; l?: number; r?: number }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rawOps.push({ kind: 'same', l: i, r: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ kind: 'del', l: i });
      i++;
    } else {
      rawOps.push({ kind: 'ins', r: j });
      j++;
    }
  }
  while (i < n) {
    rawOps.push({ kind: 'del', l: i++ });
  }
  while (j < m) {
    rawOps.push({ kind: 'ins', r: j++ });
  }

  // Pair adjacent del + ins into modified rows for clean side-by-side readability
  const rows: DiffRow[] = [];
  let k = 0;
  while (k < rawOps.length) {
    const op = rawOps[k];
    if (op.kind === 'same') {
      rows.push({
        type: 'same',
        leftLineNum: op.l! + 1,
        rightLineNum: op.r! + 1,
        leftText: a[op.l!],
        rightText: b[op.r!],
      });
      k++;
    } else if (op.kind === 'del') {
      const dels: number[] = [];
      const inss: number[] = [];
      while (k < rawOps.length && rawOps[k].kind === 'del') {
        dels.push(rawOps[k].l!);
        k++;
      }
      while (k < rawOps.length && rawOps[k].kind === 'ins') {
        inss.push(rawOps[k].r!);
        k++;
      }
      const pairCount = Math.max(dels.length, inss.length);
      for (let p = 0; p < pairCount; p++) {
        const hasL = p < dels.length;
        const hasR = p < inss.length;
        if (hasL && hasR) {
          rows.push({
            type: 'modified',
            leftLineNum: dels[p] + 1,
            rightLineNum: inss[p] + 1,
            leftText: a[dels[p]],
            rightText: b[inss[p]],
          });
        } else if (hasL) {
          rows.push({
            type: 'removed',
            leftLineNum: dels[p] + 1,
            leftText: a[dels[p]],
            rightText: '',
          });
        } else {
          rows.push({
            type: 'added',
            rightLineNum: inss[p] + 1,
            leftText: '',
            rightText: b[inss[p]],
          });
        }
      }
    } else {
      rows.push({
        type: 'added',
        rightLineNum: op.r! + 1,
        leftText: '',
        rightText: b[op.r!],
      });
      k++;
    }
  }

  return rows;
}

/* ------------------------------------------------------------------ */
/* 4. AI Layout Proposal Validator                                    */
/* ------------------------------------------------------------------ */

export function validateAiLayoutProposal(
  raw: unknown,
  validWidgetTypes: Set<WidgetTypeId>
): {
  valid: boolean;
  layoutName: string;
  explanation: string;
  slots: SavedLayoutPanelSlot[];
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, layoutName: 'Custom AI Layout', explanation: '', slots: [] };
  }
  const obj = raw as Record<string, unknown>;
  const rawPanels = Array.isArray(obj.panels) ? obj.panels : [];
  const slots: SavedLayoutPanelSlot[] = [];

  for (const p of rawPanels) {
    if (!p || typeof p !== 'object') continue;
    const item = p as Record<string, unknown>;
    const rawTypes = Array.isArray(item.widgetTypes) ? item.widgetTypes : [];
    const widgetTypes = rawTypes.filter(
      (t): t is WidgetTypeId => typeof t === 'string' && validWidgetTypes.has(t as WidgetTypeId)
    );
    if (widgetTypes.length === 0) continue;

    const col = Math.max(0, Math.min(10, Math.round(Number(item.col) || 0)));
    const colSpan = Math.max(2, Math.min(12 - col, Math.round(Number(item.colSpan) || 4)));
    const row = Math.max(0, Math.min(20, Math.round(Number(item.row) || 0)));
    const rowSpan = Math.max(2, Math.min(12, Math.round(Number(item.rowSpan) || 4)));

    slots.push({ col, row, colSpan, rowSpan, widgetTypes });
  }

  return {
    valid: slots.length > 0,
    layoutName:
      typeof obj.layoutName === 'string' && obj.layoutName.trim()
        ? obj.layoutName.trim().slice(0, 48)
        : 'AI Workspace Layout',
    explanation: typeof obj.explanation === 'string' ? obj.explanation.trim().slice(0, 300) : '',
    slots,
  };
}

/* ------------------------------------------------------------------ */
/* 5. Snippets Import / Export Validation                             */
/* ------------------------------------------------------------------ */

export function serializeSnippetsJson(snippets: CodeSnippet[]): string {
  return JSON.stringify(
    {
      app: 'YuzuCode-Snippets',
      version: 3,
      snippets,
    },
    null,
    2
  );
}

export function validateSnippetsImportJson(
  raw: unknown
): { valid: true; snippets: CodeSnippet[] } | { valid: false; error: string } {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).snippets)
    ? ((raw as Record<string, unknown>).snippets as unknown[])
    : null;

  if (!list) {
    return { valid: false, error: 'Snippets JSON must be an array or { snippets: [...] }.' };
  }

  const sanitized: CodeSnippet[] = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || typeof it !== 'object') continue;
    const obj = it as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const code = typeof obj.code === 'string' ? obj.code : '';
    if (!name || !code) continue;
    sanitized.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `snip_imp_${Date.now()}_${i}`,
      name: name.slice(0, 80),
      prefix: typeof obj.prefix === 'string' ? obj.prefix.trim().slice(0, 24) : 'snip',
      description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 160) : '',
      code,
      category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : 'General',
      tags: Array.isArray(obj.tags)
        ? obj.tags.filter((t): t is string => typeof t === 'string').slice(0, 8)
        : [],
      isFavorite: Boolean(obj.isFavorite),
    });
  }

  if (sanitized.length === 0) {
    return { valid: false, error: 'No valid snippets with name and code were found.' };
  }

  return { valid: true, snippets: sanitized };
}
