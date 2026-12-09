import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSideBySideDiff,
  parseCppOutline,
  searchProjectFiles,
  serializeSnippetsJson,
  validateAiLayoutProposal,
  validateSnippetsImportJson,
} from './devUtils';
import { VALID_WIDGET_TYPE_IDS } from '../data/catalog';
import { serializeLayoutJson, STANDARD_LAYOUT_PRESETS, validateImportedLayoutJson } from '../data/layouts';

test('parseCppOutline detects namespaces, structs, classes, and functions with accurate line numbers', () => {
  const sample = `
#include <iostream>
namespace algo {
struct Point {
    int x, y;
    int norm2() const {
        return x * x + y * y;
    }
};
}
int main() {
    if (true) {
        return 0;
    }
}
`;
  const symbols = parseCppOutline(sample);
  assert.ok(symbols.some((s) => s.kind === 'namespace' && s.name === 'algo' && s.line === 3));
  assert.ok(symbols.some((s) => s.kind === 'struct' && s.name === 'Point' && s.line === 4));
  assert.ok(symbols.some((s) => s.kind === 'function' && s.name === 'norm2' && s.line === 6));
  assert.ok(symbols.some((s) => s.kind === 'function' && s.name === 'main' && s.line === 11));
  assert.equal(symbols.some((s) => s.name === 'if'), false);
});

test('searchProjectFiles handles plain, case-sensitive, and invalid regex gracefully', () => {
  const files = [
    { id: 'f1', name: 'main.cpp', content: 'int main() {\n  int Target = 42;\n}', order: 0, updatedAt: 0 },
    { id: 'f2', name: 'helper.hpp', content: 'int targetHelper();', order: 1, updatedAt: 0 },
  ];

  const insens = searchProjectFiles(files, 'target');
  assert.equal(insens.matches.length, 2);
  assert.equal(insens.matches[0].lineNumber, 2);

  const sens = searchProjectFiles(files, 'Target', { caseSensitive: true });
  assert.equal(sens.matches.length, 1);
  assert.equal(sens.matches[0].fileName, 'main.cpp');

  const invalidRegex = searchProjectFiles(files, '[unclosed', { useRegex: true });
  assert.ok(invalidRegex.error);
  assert.equal(invalidRegex.matches.length, 0);
});

test('computeSideBySideDiff pairs modifications and isolates additions/removals', () => {
  const diff = computeSideBySideDiff('a\nb\nc', 'a\nx\nc\nd');
  assert.equal(diff.some((r) => r.type === 'same' && r.leftText === 'a'), true);
  assert.equal(diff.some((r) => r.type === 'modified' && r.leftText === 'b' && r.rightText === 'x'), true);
  assert.equal(diff.some((r) => r.type === 'added' && r.rightText === 'd'), true);
});

test('validateAiLayoutProposal strips unknown widget types and clamps grid geometry', () => {
  const res = validateAiLayoutProposal(
    {
      layoutName: 'Focus CP',
      explanation: 'Balanced layout',
      panels: [
        { col: -2, row: 0, colSpan: 20, rowSpan: 5, widgetTypes: ['code-editor', 'unknown-fake-widget'] },
        { col: 0, row: 5, colSpan: 4, rowSpan: 4, widgetTypes: ['nonexistent'] },
      ],
    },
    VALID_WIDGET_TYPE_IDS
  );
  assert.equal(res.valid, true);
  assert.equal(res.slots.length, 1);
  assert.deepEqual(res.slots[0].widgetTypes, ['code-editor']);
  assert.equal(res.slots[0].col, 0);
  assert.equal(res.slots[0].colSpan, 12);
});

test('layout and snippet JSON roundtrip validators reject malformed payloads', () => {
  const exported = JSON.parse(serializeLayoutJson(STANDARD_LAYOUT_PRESETS[0]));
  const layoutCheck = validateImportedLayoutJson(exported);
  assert.equal(layoutCheck.valid, true);

  const badLayout = validateImportedLayoutJson({ name: 'Empty', slots: [] });
  assert.equal(badLayout.valid, false);

  const snipJson = JSON.parse(
    serializeSnippetsJson([{ id: '1', name: 'Test', prefix: 'tst', description: '', code: 'int x;' }])
  );
  const snipCheck = validateSnippetsImportJson(snipJson);
  assert.equal(snipCheck.valid, true);
});
