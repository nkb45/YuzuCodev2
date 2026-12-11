import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCodeMinimapLayout,
  computeConnectionMinimapMetrics,
  computeEditorScrollFromMinimapY,
  minimapPointToCanvasViewport,
  tokenizeMinimapLine,
} from './minimap';
import { createLogicConnectionNode, createWidgetConnectionNode } from './connectionEngine';

test('tokenizeMinimapLine classifies indentation, preprocessor, keywords, types, strings, numbers, comments', () => {
  const directiveTokens = tokenizeMinimapLine('  #include <iostream>');
  assert.deepEqual(directiveTokens, [
    { text: '  ', kind: 'whitespace' },
    { text: '#include <iostream>', kind: 'preprocessor' },
  ]);

  const codeTokens = tokenizeMinimapLine('    int count = 42; // items "ok"');
  assert.equal(codeTokens[0]?.kind, 'whitespace');
  assert.equal(codeTokens[1]?.kind, 'type');
  assert.equal(codeTokens[1]?.text, 'int');
  assert.equal(codeTokens[3]?.kind, 'identifier');
  assert.equal(codeTokens[3]?.text, 'count');
  assert.equal(codeTokens[7]?.kind, 'number');
  assert.equal(codeTokens[7]?.text, '42');
  assert.equal(codeTokens[codeTokens.length - 1]?.kind, 'comment');

  const strTokens = tokenizeMinimapLine('return "hello world";');
  assert.equal(strTokens[0]?.kind, 'keyword');
  assert.equal(strTokens[2]?.kind, 'string');
});

test('computeCodeMinimapLayout scales viewport slider and scrolls long files proportionally', () => {
  const shortLayout = computeCodeMinimapLayout({
    totalLines: 20,
    canvasHeight: 300,
    scrollTop: 0,
    scrollHeight: 400,
    clientHeight: 400,
    activeLine: 4,
  });
  assert.equal(shortLayout.minimapScrollTop, 0);
  assert.equal(shortLayout.startLine, 1);
  assert.equal(shortLayout.endLine, 20);
  assert.equal(shortLayout.activeLineY, 9);

  // 1000-line file taller than 300px minimap scrolled halfway
  const longLayout = computeCodeMinimapLayout({
    totalLines: 1000,
    canvasHeight: 300,
    scrollTop: 5000,
    scrollHeight: 10400,
    clientHeight: 400,
    lineStep: 3,
    activeLine: 505,
  });
  assert.ok(longLayout.minimapScrollTop > 1000);
  assert.ok(longLayout.startLine > 400);
  assert.ok(longLayout.endLine <= 1000);
  assert.ok(longLayout.vpTop > 100 && longLayout.vpTop < 200);

  const bottomScroll = computeEditorScrollFromMinimapY({
    pointerY: 300,
    canvasHeight: 300,
    totalLines: 1000,
    scrollHeight: 10400,
    clientHeight: 400,
    lineStep: 3,
  });
  assert.equal(bottomScroll, 10000);
});

test('computeConnectionMinimapMetrics includes nodes and live viewport rectangle with click-to-pan mapping', () => {
  const w1 = createWidgetConnectionNode(
    {
      id: 'w1',
      type: 'code-editor',
      appearance: {
        backgroundColor: '#FFFFFF',
        textColor: '#1E1B16',
        borderColor: '#E6DEC8',
        borderWidth: 1,
        borderRadius: 0,
        opacity: 1,
        shadow: 'none',
        headerVisible: true,
        title: 'Code Editor',
        icon: 'code',
      },
      state: {},
    },
    100,
    120
  );
  const l1 = createLogicConnectionNode('if', 'If Gate', 1600, 900);
  const metrics = computeConnectionMinimapMetrics({
    nodes: [w1, l1],
    getNodeHeight: () => 180,
    canvasWidth: 1000,
    canvasHeight: 600,
    viewport: { x: 0, y: 0, zoom: 1 },
    minimapWidth: 192,
    minimapHeight: 128,
  });

  assert.ok(metrics.width >= 1800);
  assert.ok(metrics.height >= 1000);
  assert.ok(metrics.viewportRect.width > 10 && metrics.viewportRect.width < 192);
  assert.ok(metrics.viewportRect.height > 8 && metrics.viewportRect.height < 128);

  const panned = minimapPointToCanvasViewport({
    relX: 0.5,
    relY: 0.5,
    metrics,
    canvasWidth: 1000,
    canvasHeight: 600,
    zoom: 1,
  });
  assert.equal(typeof panned.x, 'number');
  assert.equal(typeof panned.y, 'number');
});
