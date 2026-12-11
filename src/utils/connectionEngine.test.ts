import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CONNECTION_TEMPLATES } from '../data/connectionCatalog';
import { WidgetInstance } from '../types';
import {
  addConnection,
  addCustomDataType,
  addNodeToGraph,
  addPortToNode,
  applyConnectionTemplate,
  arePortTypesCompatible,
  createDefaultConnectionGraph,
  createGraphHistory,
  createLogicConnectionNode,
  createTransformConnectionNode,
  createUtilityConnectionNode,
  createWidgetConnectionNode,
  executeConnectionPropagation,
  findMissingWidgetTypesForTemplate,
  MAX_PAYLOAD_BYTES,
  pushGraphHistory,
  redoGraphHistory,
  removeConnection,
  removeWidgetAndCleanupConnections,
  sanitizeConnectionGraph,
  serializeTemplateJson,
  toggleConnectionEnabled,
  toggleConnectionPaused,
  undoGraphHistory,
  updateNodeInGraph,
  validateConnection,
  validateEntireGraph,
  validateTemplateImportJson,
} from './connectionEngine';

function makeWidget(id: string, type: WidgetInstance['type'], title: string): WidgetInstance {
  return {
    id,
    type,
    appearance: {
      backgroundColor: '',
      textColor: '',
      borderColor: '',
      borderWidth: 1,
      borderRadius: 0,
      opacity: 1,
      shadow: 'none',
      headerVisible: true,
      title,
      icon: 'Code2',
    },
    state: {},
  };
}

test('1 & 2: Node addition, movement, and input/output port management', () => {
  let graph = createDefaultConnectionGraph();
  const wEditor = makeWidget('w1', 'code-editor', 'Main Editor');
  const node = createWidgetConnectionNode(wEditor, 40, 60);
  graph = addNodeToGraph(graph, node);
  assert.equal(graph.nodes.length, 1);
  assert.ok(node.ports.some((p) => p.direction === 'input' && p.portId === 'set-code'));
  assert.ok(node.ports.some((p) => p.direction === 'output' && p.portId === 'code'));

  graph = updateNodeInGraph(graph, node.nodeId, (n) => ({ ...n, x: 240, y: 310 }));
  assert.equal(graph.nodes[0].x, 240);
  assert.equal(graph.nodes[0].y, 310);

  graph = addCustomDataType(graph, 'matrix-grid');
  assert.ok(graph.customDataTypes.includes('matrix-grid'));
  const portRes = addPortToNode(graph, node.nodeId, {
    portId: 'custom-matrix',
    name: 'Custom Matrix',
    description: 'User custom port',
    direction: 'output',
    dataType: 'custom:matrix-grid',
    required: false,
    multipleConnections: true,
    enabled: true,
  });
  assert.equal(portRes.ok, true);
  if (portRes.ok) {
    assert.ok(portRes.graph.nodes[0].ports.some((p) => p.portId === 'custom-matrix'));
  }
});

test('3 & 4: Compatible connection succeeds and incompatible type connection is rejected', () => {
  let graph = createDefaultConnectionGraph();
  const explorerNode = createWidgetConnectionNode(makeWidget('w_exp', 'file-explorer', 'Explorer'), 20, 20);
  const editorNode = createWidgetConnectionNode(makeWidget('w_ed', 'code-editor', 'Editor'), 300, 20);
  const counterNode = createWidgetConnectionNode(makeWidget('w_cnt', 'char-line-counter', 'Counter'), 600, 20);
  graph = addNodeToGraph(addNodeToGraph(addNodeToGraph(graph, explorerNode), editorNode), counterNode);

  // Valid: file -> file
  const validRes = addConnection(graph, {
    sourceNodeId: explorerNode.nodeId,
    sourcePortId: 'selected-file',
    targetNodeId: editorNode.nodeId,
    targetPortId: 'open-file',
  });
  assert.equal(validRes.ok, true);
  if (validRes.ok) graph = validRes.graph;

  // Invalid: number -> code
  assert.equal(arePortTypesCompatible('number', 'code'), false);
  const badRes = addConnection(graph, {
    sourceNodeId: counterNode.nodeId,
    sourcePortId: 'line-count',
    targetNodeId: editorNode.nodeId,
    targetPortId: 'set-code',
  });
  assert.equal(badRes.ok, false);
  if (!badRes.ok) {
    assert.match(badRes.error, /Incompatible port types/i);
  }

  // Self-loop rejected
  const selfRes = validateConnection(graph, {
    sourceNodeId: editorNode.nodeId,
    sourcePortId: 'code',
    targetNodeId: editorNode.nodeId,
    targetPortId: 'set-code',
  });
  assert.equal(selfRes.valid, false);
});

test('5 & 6: Data delivery & event propagation across real widget nodes', () => {
  let graph = createDefaultConnectionGraph();
  const editorNode = createWidgetConnectionNode(makeWidget('w_ed', 'code-editor', 'Editor'), 20, 20);
  const compilerNode = createWidgetConnectionNode(makeWidget('w_cmp', 'compiler-settings', 'Compiler'), 320, 20);
  const notepadNode = createWidgetConnectionNode(makeWidget('w_note', 'notepad', 'Notepad'), 620, 20);
  graph = addNodeToGraph(addNodeToGraph(addNodeToGraph(graph, editorNode), compilerNode), notepadNode);

  let res = addConnection(graph, {
    sourceNodeId: editorNode.nodeId,
    sourcePortId: 'on-content-changed',
    targetNodeId: compilerNode.nodeId,
    targetPortId: 'compile-trigger',
  });
  assert.equal(res.ok, true);
  if (res.ok) graph = res.graph;

  res = addConnection(graph, {
    sourceNodeId: compilerNode.nodeId,
    sourcePortId: 'stdout',
    targetNodeId: notepadNode.nodeId,
    targetPortId: 'text',
  });
  assert.equal(res.ok, true);
  if (res.ok) graph = res.graph;

  const prop1 = executeConnectionPropagation(graph, {
    sourceNodeId: editorNode.nodeId,
    sourcePortId: 'on-content-changed',
    eventType: 'editor.contentChanged',
    payload: { fileId: 'f1', timestamp: 123 },
  });
  assert.equal(prop1.dispatches.length, 1);
  assert.equal(prop1.dispatches[0].kind, 'compile-code');

  const prop2 = executeConnectionPropagation(prop1.graph, {
    sourceNodeId: compilerNode.nodeId,
    sourcePortId: 'stdout',
    eventType: 'execution.completed',
    payload: '42\n',
  });
  assert.equal(prop2.dispatches.length, 1);
  assert.deepEqual(prop2.dispatches[0], { kind: 'append-notepad', widgetId: 'w_note', text: '42\n' });
});

test('7 & 8: IF / Switch / Compare / AND / OR / NOT / Filter condition branching', () => {
  let graph = createDefaultConnectionGraph();
  const verdictNode = createWidgetConnectionNode(makeWidget('w_ver', 'verdict', 'Verdict'), 20, 80);
  const cmpNode = createLogicConnectionNode('compare', 'Is AC', 260, 80, {
    field: '',
    operator: '==',
    targetValue: 'AC',
  });
  const ifNode = createLogicConnectionNode('if', 'IF AC', 500, 80);
  const notNode = createLogicConnectionNode('not', 'NOT AC', 500, 240);
  const andNode = createLogicConnectionNode('and', 'AND Gate', 720, 240);
  const orNode = createLogicConnectionNode('or', 'OR Gate', 720, 360);
  const switchNode = createLogicConnectionNode('switch', 'Switch Verdict', 260, 280, {
    field: '',
    caseA: 'AC',
    caseB: 'WA',
  });
  const filterNode = createLogicConnectionNode('filter', 'Only Non-AC', 260, 440, {
    field: '',
    operator: '!=',
    targetValue: 'AC',
  });
  const okNote = createUtilityConnectionNode('notification', 'OK Notice', 760, 40, {
    tone: 'ok',
    messageTemplate: 'Verdict ok: {{input}}',
  });
  const errView = createUtilityConnectionNode('error-viewer', 'WA Viewer', 760, 140, {
    title: 'Failed Check',
  });

  for (const n of [verdictNode, cmpNode, ifNode, notNode, andNode, orNode, switchNode, filterNode, okNote, errView]) {
    graph = addNodeToGraph(graph, n);
  }

  const links: Array<[string, string, string, string]> = [
    [verdictNode.nodeId, 'overall-verdict', cmpNode.nodeId, 'a'],
    [cmpNode.nodeId, 'result', ifNode.nodeId, 'condition'],
    [verdictNode.nodeId, 'overall-verdict', ifNode.nodeId, 'payload'],
    [ifNode.nodeId, 'true', okNote.nodeId, 'trigger'],
    [ifNode.nodeId, 'false', errView.nodeId, 'error'],
    [cmpNode.nodeId, 'result', notNode.nodeId, 'in'],
    [cmpNode.nodeId, 'result', andNode.nodeId, 'a'],
    [notNode.nodeId, 'out', andNode.nodeId, 'b'],
    [cmpNode.nodeId, 'result', orNode.nodeId, 'a'],
    [notNode.nodeId, 'out', orNode.nodeId, 'b'],
    [verdictNode.nodeId, 'overall-verdict', switchNode.nodeId, 'in'],
    [verdictNode.nodeId, 'overall-verdict', filterNode.nodeId, 'in'],
  ];

  for (const [sn, sp, tn, tp] of links) {
    const r = addConnection(graph, { sourceNodeId: sn, sourcePortId: sp, targetNodeId: tn, targetPortId: tp });
    assert.equal(r.ok, true, `Failed connecting ${sp} -> ${tp}`);
    if (r.ok) graph = r.graph;
  }

  // Case 1: AC -> true branch fires Notification, filter blocks, switch hits case-a, AND=false, OR=true
  const runAc = executeConnectionPropagation(graph, {
    sourceNodeId: verdictNode.nodeId,
    sourcePortId: 'overall-verdict',
    payload: 'AC',
  });
  assert.ok(runAc.dispatches.some((d) => d.kind === 'show-notification' && d.message === 'Verdict ok: AC'));
  assert.ok(!runAc.dispatches.some((d) => d.kind === 'record-error-view'));
  assert.equal(runAc.nodeOutputs[andNode.nodeId].result, false);
  assert.equal(runAc.nodeOutputs[orNode.nodeId].result, true);
  assert.equal(runAc.nodeOutputs[switchNode.nodeId]['case-a'], 'AC');
  assert.equal(runAc.nodeOutputs[filterNode.nodeId].passed, false);

  // Case 2: WA -> false branch fires Error Viewer, filter passes, switch hits case-b
  const runWa = executeConnectionPropagation(graph, {
    sourceNodeId: verdictNode.nodeId,
    sourcePortId: 'overall-verdict',
    payload: 'WA',
  });
  assert.ok(runWa.dispatches.some((d) => d.kind === 'record-error-view' && d.message === 'WA'));
  assert.equal(runWa.nodeOutputs[switchNode.nodeId]['case-b'], 'WA');
  assert.equal(runWa.nodeOutputs[filterNode.nodeId].passed, true);
  assert.equal(runWa.nodeOutputs[filterNode.nodeId].out, 'WA');
});

test('9: All 8 Data Transform nodes convert payloads safely without eval', () => {
  let graph = createDefaultConnectionGraph();
  const src = createWidgetConnectionNode(makeWidget('w_stdin', 'stdin-input', 'Stdin'), 20, 20);
  const str2num = createTransformConnectionNode('string-to-number', 'Str->Num', 240, 20, { fallback: -1 });
  const num2str = createTransformConnectionNode('number-to-string', 'Num->Str', 460, 20, {
    precision: 2,
    prefix: 'val=',
  });
  const customTf = createTransformConnectionNode('custom-transformer', 'Custom', 680, 20, {
    expression: 'trim | upper | template:RESULT_{{input}}',
  });
  const arrFilter = createTransformConnectionNode('array-filter', 'FilterWA', 240, 200, {
    field: 'verdict',
    operator: '!=',
    value: 'AC',
  });
  const arrMap = createTransformConnectionNode('array-map', 'MapName', 460, 200, {
    field: 'name',
    template: '{{item}}',
  });
  const obj2json = createTransformConnectionNode('object-to-json', 'Obj->JSON', 680, 200, { pretty: false });
  const json2obj = createTransformConnectionNode('json-to-object', 'JSON->Obj', 900, 200);
  const boolCond = createTransformConnectionNode('boolean-condition', 'NonEmpty', 900, 20, {
    mode: 'contains',
    pattern: 'RESULT_',
  });

  for (const n of [src, str2num, num2str, customTf, arrFilter, arrMap, obj2json, json2obj, boolCond]) {
    graph = addNodeToGraph(graph, n);
  }

  const pairs: Array<[string, string, string, string]> = [
    [src.nodeId, 'stdin', str2num.nodeId, 'in'],
    [str2num.nodeId, 'out', num2str.nodeId, 'in'],
    [num2str.nodeId, 'out', customTf.nodeId, 'in'],
    [customTf.nodeId, 'out', boolCond.nodeId, 'in'],
    [arrFilter.nodeId, 'out', arrMap.nodeId, 'in'],
    [arrMap.nodeId, 'out', obj2json.nodeId, 'in'],
    [obj2json.nodeId, 'out', json2obj.nodeId, 'in'],
  ];
  for (const [sn, sp, tn, tp] of pairs) {
    const r = addConnection(graph, { sourceNodeId: sn, sourcePortId: sp, targetNodeId: tn, targetPortId: tp });
    assert.equal(r.ok, true);
    if (r.ok) graph = r.graph;
  }

  const res1 = executeConnectionPropagation(graph, {
    sourceNodeId: src.nodeId,
    sourcePortId: 'stdin',
    payload: ' 42.5 ',
  });
  assert.equal(res1.nodeOutputs[str2num.nodeId].out, 42.5);
  assert.equal(res1.nodeOutputs[num2str.nodeId].out, 'val=42.50');
  assert.equal(res1.nodeOutputs[customTf.nodeId].out, 'RESULT_VAL=42.50');
  assert.equal(res1.nodeOutputs[boolCond.nodeId].out, true);

  // Also test math stage in custom transformer
  const mathTf = createTransformConnectionNode('custom-transformer', 'Math', 100, 100, {
    expression: 'math:({{input}} + 8) * 2',
  });
  let g2 = addNodeToGraph(addNodeToGraph(createDefaultConnectionGraph(), str2num), mathTf);
  const link2 = addConnection(g2, {
    sourceNodeId: str2num.nodeId,
    sourcePortId: 'out',
    targetNodeId: mathTf.nodeId,
    targetPortId: 'in',
  });
  assert.equal(link2.ok, true);
  if (link2.ok) g2 = link2.graph;
  const resMath = executeConnectionPropagation(g2, {
    sourceNodeId: str2num.nodeId,
    sourcePortId: 'out',
    payload: 12,
  });
  // Triggering directly from str2num -> mathTf: simulate upstream transform by injecting node
  const resDirect = executeConnectionPropagation(g2, {
    sourceNodeId: str2num.nodeId,
    sourcePortId: 'out',
    payload: 12,
  });
  assert.equal(resDirect.nodeOutputs[mathTf.nodeId].out, 40);
  void resMath;

  // Test array filter -> map -> json -> object
  const testResultsNode = createWidgetConnectionNode(makeWidget('w_tr', 'test-results', 'Results'), 20, 200);
  graph = addNodeToGraph(graph, testResultsNode);
  const linkArr = addConnection(graph, {
    sourceNodeId: testResultsNode.nodeId,
    sourcePortId: 'test-results',
    targetNodeId: arrFilter.nodeId,
    targetPortId: 'in',
  });
  assert.equal(linkArr.ok, true);
  if (linkArr.ok) graph = linkArr.graph;

  const resArr = executeConnectionPropagation(graph, {
    sourceNodeId: testResultsNode.nodeId,
    sourcePortId: 'test-results',
    payload: [
      { name: 'Case 1', verdict: 'AC' },
      { name: 'Case 2', verdict: 'WA' },
      { name: 'Case 3', verdict: 'TLE' },
    ],
  });
  assert.equal(resArr.nodeOutputs[arrFilter.nodeId].count, 2);
  assert.deepEqual(resArr.nodeOutputs[arrMap.nodeId].out, ['Case 2', 'Case 3']);
  assert.equal(resArr.nodeOutputs[obj2json.nodeId].out, '["Case 2","Case 3"]');
  assert.deepEqual(resArr.nodeOutputs[json2obj.nodeId].out, ['Case 2', 'Case 3']);
  assert.equal(resArr.nodeOutputs[json2obj.nodeId].valid, true);
});

test('10 & 11: Connection deletion, enable/pause toggle, and Undo/Redo history', () => {
  const initial = createDefaultConnectionGraph();
  const n1 = createWidgetConnectionNode(makeWidget('w1', 'stdin-input', 'Stdin'), 0, 0);
  const n2 = createWidgetConnectionNode(makeWidget('w2', 'notepad', 'Notepad'), 300, 0);
  const g1 = addNodeToGraph(addNodeToGraph(initial, n1), n2);
  const linkRes = addConnection(g1, {
    sourceNodeId: n1.nodeId,
    sourcePortId: 'stdin',
    targetNodeId: n2.nodeId,
    targetPortId: 'text',
  });
  assert.equal(linkRes.ok, true);
  const g2 = linkRes.ok ? linkRes.graph : g1;

  let history = createGraphHistory(initial);
  history = pushGraphHistory(history, g1);
  history = pushGraphHistory(history, g2);
  assert.equal(history.present.connections.length, 1);

  history = undoGraphHistory(history);
  assert.equal(history.present.connections.length, 0);
  history = redoGraphHistory(history);
  assert.equal(history.present.connections.length, 1);

  // Pause & disable stops propagation
  const paused = toggleConnectionPaused(history.present, history.present.connections[0].connectionId);
  const pRes = executeConnectionPropagation(paused, {
    sourceNodeId: n1.nodeId,
    sourcePortId: 'stdin',
    payload: 'hello',
  });
  assert.equal(pRes.dispatches.length, 0);

  const disabled = toggleConnectionEnabled(history.present, history.present.connections[0].connectionId);
  assert.equal(disabled.connections[0].enabled, false);

  const removed = removeConnection(history.present, history.present.connections[0].connectionId);
  assert.equal(removed.connections.length, 0);
});

test('12 & 13: Save/Reload JSON sanitization and widget deletion integrity', () => {
  const w1 = makeWidget('w1', 'file-explorer', 'Explorer');
  const w2 = makeWidget('w2', 'code-editor', 'Editor');
  let graph = addNodeToGraph(
    addNodeToGraph(createDefaultConnectionGraph(), createWidgetConnectionNode(w1, 10, 20)),
    createWidgetConnectionNode(w2, 260, 20)
  );
  const connRes = addConnection(graph, {
    sourceNodeId: `node_${w1.id}`,
    sourcePortId: 'selected-file',
    targetNodeId: `node_${w2.id}`,
    targetPortId: 'open-file',
  });
  assert.equal(connRes.ok, true);
  if (connRes.ok) graph = connRes.graph;

  // Simulate JSON serialization -> reload sanitization with both widgets intact
  const rawReloaded = JSON.parse(JSON.stringify(graph));
  const restored = sanitizeConnectionGraph(rawReloaded, { [w1.id]: w1, [w2.id]: w2 });
  assert.equal(restored.nodes.length, 2);
  assert.equal(restored.connections.length, 1);

  // Delete widget w1 -> cleans up node & orphaned link
  const cleaned = removeWidgetAndCleanupConnections(restored, w1.id);
  assert.equal(cleaned.removedNodes, 1);
  assert.equal(cleaned.removedConnections, 1);
  assert.equal(cleaned.graph.nodes.length, 1);
  assert.equal(cleaned.graph.connections.length, 0);
});

test('14 & 15: Cycle prevention, controlled cycle limit, and payload size guard', () => {
  let graph = createDefaultConnectionGraph();
  const n1 = createTransformConnectionNode('custom-transformer', 'Step 1', 100, 100, { expression: 'trim' });
  const n2 = createTransformConnectionNode('custom-transformer', 'Step 2', 350, 100, { expression: 'upper' });
  graph = addNodeToGraph(addNodeToGraph(graph, n1), n2);

  const f1 = addConnection(graph, { sourceNodeId: n1.nodeId, sourcePortId: 'out', targetNodeId: n2.nodeId, targetPortId: 'in' });
  assert.equal(f1.ok, true);
  if (f1.ok) graph = f1.graph;

  // Reject cycle by default
  const cycleDenied = addConnection(graph, { sourceNodeId: n2.nodeId, sourcePortId: 'out', targetNodeId: n1.nodeId, targetPortId: 'in' });
  assert.equal(cycleDenied.ok, false);

  // Enable controlled cycles capped at 2 iterations
  graph = { ...graph, allowControlledCycles: true, maxCycleIterations: 2 };
  const cycleAllowed = addConnection(graph, { sourceNodeId: n2.nodeId, sourcePortId: 'out', targetNodeId: n1.nodeId, targetPortId: 'in' });
  assert.equal(cycleAllowed.ok, true);
  if (cycleAllowed.ok) graph = cycleAllowed.graph;

  const loopRes = executeConnectionPropagation(graph, {
    sourceNodeId: n1.nodeId,
    sourcePortId: 'out',
    payload: ' abc ',
  });
  assert.ok(loopRes.logs.some((l) => l.status === 'blocked' && l.summary.includes('Cycle limit (2)')));

  // Oversized payload blocked safely
  const hugePayload = 'x'.repeat(MAX_PAYLOAD_BYTES + 100);
  const blockedPayload = executeConnectionPropagation(graph, {
    sourceNodeId: n1.nodeId,
    sourcePortId: 'out',
    payload: hugePayload,
  });
  assert.equal(blockedPayload.errors.length, 1);
  assert.equal(blockedPayload.errors[0].code, 'PAYLOAD_TOO_LARGE');
});

test('16, 17 & 18: Template missing-widget detection, instantiation, JSON import/export, and graph validation', () => {
  const autoTestTpl = INITIAL_CONNECTION_TEMPLATES.find((t) => t.id === 'tpl-auto-test')!;
  assert.ok(autoTestTpl);

  // Missing widgets when workspace only has compiler-settings
  const partialWorkspace: Record<string, WidgetInstance> = {
    w_comp: makeWidget('w_comp', 'compiler-settings', 'Compiler Settings'),
  };
  const missing = findMissingWidgetTypesForTemplate(autoTestTpl, partialWorkspace);
  assert.deepEqual(missing.sort(), ['test-case-manager', 'verdict'].sort());

  // Full workspace instantiation
  const fullWorkspace: Record<string, WidgetInstance> = {
    w_comp: makeWidget('w_comp', 'compiler-settings', 'Compiler Settings'),
    w_tcm: makeWidget('w_tcm', 'test-case-manager', 'Test Case Manager'),
    w_ver: makeWidget('w_ver', 'verdict', 'Verdict'),
  };
  const applied = applyConnectionTemplate({
    graph: createDefaultConnectionGraph(),
    template: autoTestTpl,
    workspaceWidgets: fullWorkspace,
    replaceExisting: true,
  });
  assert.equal(applied.missingWidgetTypes.length, 0);
  assert.equal(applied.addedNodes, 7);
  assert.equal(applied.addedConnections, 7);

  const check = validateEntireGraph(applied.graph, fullWorkspace);
  assert.equal(check.valid, true);

  // Template JSON roundtrip
  const json = serializeTemplateJson(autoTestTpl);
  const parsed = validateTemplateImportJson(JSON.parse(json));
  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.template.name, autoTestTpl.name);
    assert.equal(parsed.template.connections.length, autoTestTpl.connections.length);
  }
});
