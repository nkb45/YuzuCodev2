import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPanelTiled,
  computeOutputDiff,
  evaluateMathExpression,
  evaluateTestCaseVerdict,
  findNextGridPosition,
  formatCppCode,
  fuzzyMatchScore,
  packPanelsTightly,
  parseTerminalCommand,
  reclaimSpaceOnClose,
  resolveGridCollisions,
  searchWidgetsByName,
  summarizeOverallVerdict,
} from './cppUtils';

test('formatCppCode formats braces and preprocessor directives cleanly', () => {
  const messy = `#include <iostream>
int main(){
if(true){
std::cout << "hi" << std::endl;
}
return 0;
}`;
  const formatted = formatCppCode(messy, 4);
  assert.equal(
    formatted,
    `#include <iostream>
int main(){
    if(true){
        std::cout << "hi" << std::endl;
    }
    return 0;
}
`
  );
});

test('parseTerminalCommand distinguishes yuzu run stdin and rejects arbitrary OS commands', () => {
  const runInline = parseTerminalCommand('yuzu run 1 1');
  assert.deepEqual(runInline, { kind: 'run', stdin: '1 1', useWidgetStdin: false });

  const runMultiline = parseTerminalCommand('yuzu run 2\n10 20');
  assert.deepEqual(runMultiline, { kind: 'run', stdin: '2\n10 20', useWidgetStdin: false });

  const runDefault = parseTerminalCommand('yuzu run');
  assert.deepEqual(runDefault, { kind: 'run', stdin: '', useWidgetStdin: true });

  const osCmd = parseTerminalCommand('rm -rf /');
  assert.equal(osCmd.kind, 'unknown');
});

test('evaluateTestCaseVerdict and summarizeOverallVerdict classify AC/WA/TLE/RE/CE correctly', () => {
  assert.equal(
    evaluateTestCaseVerdict({
      statusId: 3,
      actualOutput: '42 \n\n',
      expectedOutput: '42\n',
      executionTimeMs: 12,
      timeLimitMs: 2000,
    }),
    'AC'
  );
  assert.equal(
    evaluateTestCaseVerdict({
      statusId: 3,
      actualOutput: '41',
      expectedOutput: '42',
      executionTimeMs: 12,
      timeLimitMs: 2000,
    }),
    'WA'
  );
  assert.equal(
    evaluateTestCaseVerdict({
      statusId: 3,
      actualOutput: '42',
      expectedOutput: '42',
      executionTimeMs: 2500,
      timeLimitMs: 2000,
    }),
    'TLE'
  );
  assert.equal(
    summarizeOverallVerdict([
      {
        testCaseId: '1',
        testCaseName: 'Case 1',
        verdict: 'AC',
        actualOutput: '1',
        expectedOutput: '1',
        stderr: '',
        compileOutput: '',
        executionTimeMs: 10,
        memoryUsageKb: 1024,
        exitCode: 0,
      },
      {
        testCaseId: '2',
        testCaseName: 'Case 2',
        verdict: 'WA',
        actualOutput: '2',
        expectedOutput: '3',
        stderr: '',
        compileOutput: '',
        executionTimeMs: 12,
        memoryUsageKb: 1024,
        exitCode: 0,
      },
    ]),
    'WA'
  );
});

test('computeOutputDiff detects line mismatches', () => {
  const diff = computeOutputDiff('10\n20', '10\n21');
  assert.equal(diff.length, 2);
  assert.equal(diff[0].matched, true);
  assert.equal(diff[1].matched, false);
});

test('searchWidgetsByName matches widget name only and excludes description', () => {
  const catalog = [
    { name: 'Clock', description: 'Stopwatch and countdown for Code Editor sessions' },
    { name: 'Code Editor', description: 'Write C++ source files' },
  ];
  const results = searchWidgetsByName(catalog, 'Code');
  assert.equal(results.length, 1);
  assert.equal(results[0].name, 'Code Editor');
});

test('findNextGridPosition and resolveGridCollisions avoid overlaps', () => {
  const existing = [
    { id: 'p1', col: 0, row: 0, colSpan: 6, rowSpan: 4, widgetIds: ['w1'], activeWidgetId: 'w1' },
  ];
  const nextPos = findNextGridPosition(existing, 6, 4);
  assert.deepEqual(nextPos, { col: 6, row: 0 });

  const overlapping = [
    { id: 'p1', col: 0, row: 0, colSpan: 6, rowSpan: 4, widgetIds: ['w1'], activeWidgetId: 'w1' },
    { id: 'p2', col: 2, row: 1, colSpan: 4, rowSpan: 3, widgetIds: ['w2'], activeWidgetId: 'w2' },
  ];
  const resolved = resolveGridCollisions(overlapping, 'p1');
  const p2 = resolved.find((p) => p.id === 'p2')!;
  assert.equal(p2.row, 4);
});

test('evaluateMathExpression evaluates arithmetic and precedence safely', () => {
  assert.deepEqual(evaluateMathExpression('2 + 3 * 4^2'), { ok: true, value: 50 });
  const divZero = evaluateMathExpression('10 / 0');
  assert.equal(divZero.ok, false);
});

test('fuzzyMatchScore ranks exact prefix higher than subsequence', () => {
  assert.ok(fuzzyMatchScore('Run Active File', 'run') > fuzzyMatchScore('Runtime & Memory', 'act'));
  assert.equal(fuzzyMatchScore('Theme: Yuzu Light', 'zzz'), -1);
});

test('addPanelTiled packs Code Editor, File Explorer, and Terminal with 0 empty cells', () => {
  let panels = addPanelTiled([], {
    panelId: 'p1',
    widgetId: 'w1',
    widgetType: 'code-editor',
    defaultColSpan: 6,
    defaultRowSpan: 6,
  });
  assert.deepEqual(
    panels.map((p) => [p.id, p.col, p.row, p.colSpan, p.rowSpan]),
    [['p1', 0, 0, 12, 6]]
  );

  panels = addPanelTiled(panels, {
    panelId: 'p2',
    widgetId: 'w2',
    widgetType: 'file-explorer',
    defaultColSpan: 3,
    defaultRowSpan: 5,
  });
  assert.deepEqual(
    panels.map((p) => [p.id, p.col, p.row, p.colSpan, p.rowSpan]),
    [
      ['p1', 3, 0, 9, 6],
      ['p2', 0, 0, 3, 6],
    ]
  );

  panels = addPanelTiled(panels, {
    panelId: 'p3',
    widgetId: 'w3',
    widgetType: 'terminal',
    defaultColSpan: 6,
    defaultRowSpan: 4,
  });
  const totalArea = panels.reduce((sum, p) => sum + p.colSpan * p.rowSpan, 0);
  assert.equal(totalArea, 12 * 6);
  const editor = panels.find((p) => p.id === 'p1')!;
  const term = panels.find((p) => p.id === 'p3')!;
  assert.equal(editor.col, 3);
  assert.equal(editor.colSpan, 9);
  assert.equal(term.col, 3);
  assert.equal(term.colSpan, 9);
  assert.equal(editor.row + editor.rowSpan, term.row);
  assert.equal(term.row + term.rowSpan, 6);
});

test('reclaimSpaceOnClose and packPanelsTightly eliminate vacated gaps', () => {
  const initial = [
    { id: 'p2', col: 0, row: 0, colSpan: 3, rowSpan: 6, widgetIds: ['w2'], activeWidgetId: 'w2' },
    { id: 'p1', col: 3, row: 0, colSpan: 9, rowSpan: 4, widgetIds: ['w1'], activeWidgetId: 'w1' },
    { id: 'p3', col: 3, row: 4, colSpan: 9, rowSpan: 2, widgetIds: ['w3'], activeWidgetId: 'w3' },
  ];

  // Closing Terminal expands Code Editor down to fill 3..12 x 0..6
  const afterTermClose = reclaimSpaceOnClose(initial, initial[2]);
  assert.equal(afterTermClose.length, 2);
  const ed = afterTermClose.find((p) => p.id === 'p1')!;
  assert.equal(ed.rowSpan, 6);

  // Closing File Explorer expands both Code Editor and Terminal leftward to col 0, colSpan 12
  const afterExplorerClose = reclaimSpaceOnClose(initial, initial[0]);
  assert.equal(afterExplorerClose.length, 2);
  for (const p of afterExplorerClose) {
    assert.equal(p.col, 0);
    assert.equal(p.colSpan, 12);
  }

  // Re-packing loose legacy panels removes gaps
  const loose = [
    { id: 'p1', col: 0, row: 0, colSpan: 6, rowSpan: 6, widgetIds: ['w1'], activeWidgetId: 'w1' },
    { id: 'p2', col: 7, row: 0, colSpan: 4, rowSpan: 4, widgetIds: ['w2'], activeWidgetId: 'w2' },
  ];
  const packed = packPanelsTightly(loose, () => ({
    widgetType: 'code-editor',
    defaultColSpan: 6,
    defaultRowSpan: 6,
  }));
  const packedArea = packed.reduce((sum, p) => sum + p.colSpan * p.rowSpan, 0);
  assert.equal(packedArea, 12 * 6);
});

