import {
  getDefaultPortsForLogic,
  getDefaultPortsForTransform,
  getDefaultPortsForUtility,
  getDefaultPortsForWidgetType,
} from '../data/connectionCatalog';
import {
  ConnectionErrorRecord,
  ConnectionEventType,
  ConnectionExecutionLogEntry,
  ConnectionNode,
  ConnectionTemplate,
  LogicNodeKind,
  PortDataType,
  PortDefinition,
  ProjectConnectionGraph,
  TransformNodeKind,
  UtilityNodeKind,
  WidgetConnection,
  WidgetInstance,
  WidgetTypeId,
} from '../types';
import { evaluateMathExpression } from './cppUtils';

export const MAX_PAYLOAD_BYTES = 131072; // 128 KB safeguard

export function generateEngineId(prefix = 'conn'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultConnectionGraph(): ProjectConnectionGraph {
  return {
    version: 1,
    nodes: [],
    connections: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    customDataTypes: [],
    allowControlledCycles: false,
    maxCycleIterations: 3,
    maxHopsPerEvent: 32,
    savedAt: Date.now(),
  };
}

export function sanitizePortDefinition(raw: unknown): PortDefinition | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.portId !== 'string' || !obj.portId.trim()) return null;
  const direction = obj.direction === 'input' || obj.direction === 'output' ? obj.direction : 'input';
  const dataType = typeof obj.dataType === 'string' && obj.dataType.trim() ? (obj.dataType as PortDataType) : 'any';
  return {
    portId: obj.portId.trim(),
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : obj.portId.trim(),
    description: typeof obj.description === 'string' ? obj.description : '',
    direction,
    dataType,
    required: Boolean(obj.required),
    multipleConnections: typeof obj.multipleConnections === 'boolean' ? obj.multipleConnections : true,
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
  };
}

export function sanitizeConnectionGraph(
  raw: unknown,
  workspaceWidgets?: Record<string, WidgetInstance>
): ProjectConnectionGraph {
  const base = createDefaultConnectionGraph();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const rawNodes = Array.isArray(obj.nodes) ? obj.nodes : [];
  const nodes: ConnectionNode[] = [];
  const seenNodeIds = new Set<string>();

  for (const item of rawNodes) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Record<string, unknown>;
    if (typeof n.nodeId !== 'string' || !n.nodeId.trim() || seenNodeIds.has(n.nodeId)) continue;
    seenNodeIds.add(n.nodeId);

    const kind =
      n.kind === 'widget' || n.kind === 'transform' || n.kind === 'logic' || n.kind === 'utility'
        ? n.kind
        : 'widget';

    const ports: PortDefinition[] = Array.isArray(n.ports)
      ? n.ports.map(sanitizePortDefinition).filter((p): p is PortDefinition => Boolean(p))
      : [];

    const widgetId = typeof n.widgetId === 'string' ? n.widgetId : undefined;
    if (kind === 'widget' && widgetId && workspaceWidgets && !workspaceWidgets[widgetId]) {
      // Skip orphaned widget nodes whose workspace widget no longer exists
      continue;
    }

    nodes.push({
      nodeId: n.nodeId,
      kind,
      widgetId,
      widgetType: typeof n.widgetType === 'string' ? (n.widgetType as WidgetTypeId) : undefined,
      subKind: typeof n.subKind === 'string' ? (n.subKind as ConnectionNode['subKind']) : undefined,
      title: typeof n.title === 'string' && n.title.trim() ? n.title : 'Node',
      x: typeof n.x === 'number' && Number.isFinite(n.x) ? n.x : 60,
      y: typeof n.y === 'number' && Number.isFinite(n.y) ? n.y : 60,
      width: typeof n.width === 'number' && n.width >= 180 ? n.width : 240,
      height: typeof n.height === 'number' && n.height >= 80 ? n.height : 160,
      visible: typeof n.visible === 'boolean' ? n.visible : true,
      disabled: Boolean(n.disabled),
      config: n.config && typeof n.config === 'object' ? { ...(n.config as Record<string, unknown>) } : {},
      ports,
    });
  }

  const nodeMap = new Map(nodes.map((n) => [n.nodeId, n]));
  const rawConns = Array.isArray(obj.connections) ? obj.connections : [];
  const connections: WidgetConnection[] = [];
  const seenConnIds = new Set<string>();

  for (const item of rawConns) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    if (
      typeof c.connectionId !== 'string' ||
      typeof c.sourceNodeId !== 'string' ||
      typeof c.sourcePortId !== 'string' ||
      typeof c.targetNodeId !== 'string' ||
      typeof c.targetPortId !== 'string'
    ) {
      continue;
    }
    if (seenConnIds.has(c.connectionId)) continue;
    const srcNode = nodeMap.get(c.sourceNodeId);
    const tgtNode = nodeMap.get(c.targetNodeId);
    if (!srcNode || !tgtNode) continue;
    const srcPortExists = srcNode.ports.some((p) => p.portId === c.sourcePortId && p.direction === 'output');
    const tgtPortExists = tgtNode.ports.some((p) => p.portId === c.targetPortId && p.direction === 'input');
    if (!srcPortExists || !tgtPortExists) continue;

    seenConnIds.add(c.connectionId);
    const metaObj = c.metadata && typeof c.metadata === 'object' ? (c.metadata as Record<string, unknown>) : {};
    connections.push({
      connectionId: c.connectionId,
      sourceNodeId: c.sourceNodeId,
      sourceWidgetId: typeof c.sourceWidgetId === 'string' ? c.sourceWidgetId : srcNode.widgetId || srcNode.nodeId,
      sourcePortId: c.sourcePortId,
      targetNodeId: c.targetNodeId,
      targetWidgetId: typeof c.targetWidgetId === 'string' ? c.targetWidgetId : tgtNode.widgetId || tgtNode.nodeId,
      targetPortId: c.targetPortId,
      enabled: typeof c.enabled === 'boolean' ? c.enabled : true,
      paused: Boolean(c.paused),
      metadata: {
        label: typeof metaObj.label === 'string' ? metaObj.label : undefined,
        notes: typeof metaObj.notes === 'string' ? metaObj.notes : undefined,
        createdAt: typeof metaObj.createdAt === 'number' ? metaObj.createdAt : Date.now(),
        updatedAt: typeof metaObj.updatedAt === 'number' ? metaObj.updatedAt : Date.now(),
        lastTriggeredAt: typeof metaObj.lastTriggeredAt === 'number' ? metaObj.lastTriggeredAt : undefined,
        triggerCount: typeof metaObj.triggerCount === 'number' ? metaObj.triggerCount : 0,
        lastError: typeof metaObj.lastError === 'string' ? metaObj.lastError : null,
        lastPayloadSummary: typeof metaObj.lastPayloadSummary === 'string' ? metaObj.lastPayloadSummary : undefined,
      },
    });
  }

  const rawVp = obj.viewport && typeof obj.viewport === 'object' ? (obj.viewport as Record<string, unknown>) : {};
  const zoom =
    typeof rawVp.zoom === 'number' && Number.isFinite(rawVp.zoom)
      ? Math.max(0.25, Math.min(2.5, rawVp.zoom))
      : 1;

  return {
    version: 1,
    nodes,
    connections,
    viewport: {
      x: typeof rawVp.x === 'number' && Number.isFinite(rawVp.x) ? rawVp.x : 0,
      y: typeof rawVp.y === 'number' && Number.isFinite(rawVp.y) ? rawVp.y : 0,
      zoom,
    },
    customDataTypes: Array.isArray(obj.customDataTypes)
      ? obj.customDataTypes.filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
      : [],
    allowControlledCycles: Boolean(obj.allowControlledCycles),
    maxCycleIterations:
      typeof obj.maxCycleIterations === 'number' && Number.isFinite(obj.maxCycleIterations)
        ? Math.max(1, Math.min(20, Math.round(obj.maxCycleIterations)))
        : 3,
    maxHopsPerEvent:
      typeof obj.maxHopsPerEvent === 'number' && Number.isFinite(obj.maxHopsPerEvent)
        ? Math.max(4, Math.min(100, Math.round(obj.maxHopsPerEvent)))
        : 32,
    savedAt: typeof obj.savedAt === 'number' ? obj.savedAt : Date.now(),
  };
}

/* ------------------------------------------------------------------ */
/* Port Type & Connection Validation                                  */
/* ------------------------------------------------------------------ */

export function arePortTypesCompatible(sourceType: PortDataType, targetType: PortDataType): boolean {
  if (sourceType === 'any' || targetType === 'any') return true;
  return sourceType === targetType;
}

export function detectCycleInGraph(
  connections: WidgetConnection[],
  candidateSourceNodeId: string,
  candidateTargetNodeId: string
): boolean {
  if (candidateSourceNodeId === candidateTargetNodeId) return true;
  const adjacency = new Map<string, string[]>();
  for (const conn of connections) {
    if (!conn.enabled) continue;
    const list = adjacency.get(conn.sourceNodeId) || [];
    list.push(conn.targetNodeId);
    adjacency.set(conn.sourceNodeId, list);
  }
  const visited = new Set<string>();
  const stack = [candidateTargetNodeId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === candidateSourceNodeId) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const next of adjacency.get(curr) || []) {
      if (!visited.has(next)) stack.push(next);
    }
  }
  return false;
}

export interface ConnectionValidationResult {
  valid: boolean;
  reason?: string;
  warning?: string;
}

export function validateConnection(
  graph: ProjectConnectionGraph,
  candidate: {
    sourceNodeId: string;
    sourcePortId: string;
    targetNodeId: string;
    targetPortId: string;
  }
): ConnectionValidationResult {
  if (candidate.sourceNodeId === candidate.targetNodeId) {
    return { valid: false, reason: 'Cannot connect a node to itself.' };
  }

  const srcNode = graph.nodes.find((n) => n.nodeId === candidate.sourceNodeId);
  const tgtNode = graph.nodes.find((n) => n.nodeId === candidate.targetNodeId);
  if (!srcNode || !tgtNode) {
    return { valid: false, reason: 'Source or target node was not found.' };
  }

  const srcPort = srcNode.ports.find((p) => p.portId === candidate.sourcePortId && p.direction === 'output');
  const tgtPort = tgtNode.ports.find((p) => p.portId === candidate.targetPortId && p.direction === 'input');
  if (!srcPort) {
    return { valid: false, reason: 'Source port must be a valid output port.' };
  }
  if (!tgtPort) {
    return { valid: false, reason: 'Target port must be a valid input port.' };
  }
  if (!srcPort.enabled || !tgtPort.enabled) {
    return { valid: false, reason: 'Disabled ports cannot be connected.' };
  }

  if (!arePortTypesCompatible(srcPort.dataType, tgtPort.dataType)) {
    return {
      valid: false,
      reason: `Incompatible port types: output "${srcPort.dataType}" cannot connect to input "${tgtPort.dataType}".`,
    };
  }

  const duplicate = graph.connections.some(
    (c) =>
      c.sourceNodeId === candidate.sourceNodeId &&
      c.sourcePortId === candidate.sourcePortId &&
      c.targetNodeId === candidate.targetNodeId &&
      c.targetPortId === candidate.targetPortId
  );
  if (duplicate) {
    return { valid: false, reason: 'This connection already exists.' };
  }

  if (!tgtPort.multipleConnections) {
    const hasExistingTarget = graph.connections.some(
      (c) => c.targetNodeId === candidate.targetNodeId && c.targetPortId === candidate.targetPortId
    );
    if (hasExistingTarget) {
      return {
        valid: false,
        reason: `Input port "${tgtPort.name}" only accepts a single connection.`,
      };
    }
  }

  if (!srcPort.multipleConnections) {
    const hasExistingSource = graph.connections.some(
      (c) => c.sourceNodeId === candidate.sourceNodeId && c.sourcePortId === candidate.sourcePortId
    );
    if (hasExistingSource) {
      return {
        valid: false,
        reason: `Output port "${srcPort.name}" only allows a single outgoing connection.`,
      };
    }
  }

  const createsCycle = detectCycleInGraph(graph.connections, candidate.sourceNodeId, candidate.targetNodeId);
  if (createsCycle && !graph.allowControlledCycles) {
    return {
      valid: false,
      reason: 'Connection creates a cycle. Enable "Allow Controlled Cycles" in graph settings if intentional.',
    };
  }

  if (createsCycle) {
    return {
      valid: true,
      warning: `Controlled cycle allowed (capped at ${graph.maxCycleIterations} iterations per event).`,
    };
  }

  return { valid: true };
}

/* ------------------------------------------------------------------ */
/* Graph CRUD Operations                                              */
/* ------------------------------------------------------------------ */

export function createWidgetConnectionNode(widget: WidgetInstance, x = 80, y = 80): ConnectionNode {
  return {
    nodeId: `node_${widget.id}`,
    kind: 'widget',
    widgetId: widget.id,
    widgetType: widget.type,
    title: widget.appearance.title,
    x,
    y,
    width: 248,
    height: 180,
    visible: true,
    disabled: false,
    config: {},
    ports: getDefaultPortsForWidgetType(widget.type),
  };
}

export function createTransformConnectionNode(
  subKind: TransformNodeKind,
  title: string,
  x = 260,
  y = 140,
  config: Record<string, unknown> = {}
): ConnectionNode {
  return {
    nodeId: generateEngineId('node_tf'),
    kind: 'transform',
    subKind,
    title,
    x,
    y,
    width: 236,
    height: 150,
    visible: true,
    disabled: false,
    config: { ...config },
    ports: getDefaultPortsForTransform(subKind),
  };
}

export function createLogicConnectionNode(
  subKind: LogicNodeKind,
  title: string,
  x = 320,
  y = 160,
  config: Record<string, unknown> = {}
): ConnectionNode {
  return {
    nodeId: generateEngineId('node_lg'),
    kind: 'logic',
    subKind,
    title,
    x,
    y,
    width: 236,
    height: 156,
    visible: true,
    disabled: false,
    config: { ...config },
    ports: getDefaultPortsForLogic(subKind),
  };
}

export function createUtilityConnectionNode(
  subKind: UtilityNodeKind,
  title: string,
  x = 460,
  y = 160,
  config: Record<string, unknown> = {}
): ConnectionNode {
  return {
    nodeId: generateEngineId('node_ut'),
    kind: 'utility',
    subKind,
    title,
    x,
    y,
    width: 236,
    height: 140,
    visible: true,
    disabled: false,
    config: { ...config },
    ports: getDefaultPortsForUtility(subKind),
  };
}

export function addNodeToGraph(graph: ProjectConnectionGraph, node: ConnectionNode): ProjectConnectionGraph {
  if (graph.nodes.some((n) => n.nodeId === node.nodeId)) return graph;
  return {
    ...graph,
    nodes: [...graph.nodes, node],
    savedAt: Date.now(),
  };
}

export function updateNodeInGraph(
  graph: ProjectConnectionGraph,
  nodeId: string,
  updater: (node: ConnectionNode) => ConnectionNode
): ProjectConnectionGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) => (n.nodeId === nodeId ? updater(n) : n)),
    savedAt: Date.now(),
  };
}

export function removeNodeFromGraph(graph: ProjectConnectionGraph, nodeId: string): ProjectConnectionGraph {
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => n.nodeId !== nodeId),
    connections: graph.connections.filter((c) => c.sourceNodeId !== nodeId && c.targetNodeId !== nodeId),
    savedAt: Date.now(),
  };
}

export function removeWidgetAndCleanupConnections(
  graph: ProjectConnectionGraph,
  widgetId: string
): { graph: ProjectConnectionGraph; removedConnections: number; removedNodes: number } {
  const targetNodeIds = new Set(
    graph.nodes.filter((n) => n.widgetId === widgetId || n.nodeId === `node_${widgetId}`).map((n) => n.nodeId)
  );
  const nextNodes = graph.nodes.filter((n) => !targetNodeIds.has(n.nodeId));
  const nextConns = graph.connections.filter(
    (c) =>
      !targetNodeIds.has(c.sourceNodeId) &&
      !targetNodeIds.has(c.targetNodeId) &&
      c.sourceWidgetId !== widgetId &&
      c.targetWidgetId !== widgetId
  );
  return {
    graph: {
      ...graph,
      nodes: nextNodes,
      connections: nextConns,
      savedAt: Date.now(),
    },
    removedConnections: graph.connections.length - nextConns.length,
    removedNodes: graph.nodes.length - nextNodes.length,
  };
}

export function countConnectionsForWidget(graph: ProjectConnectionGraph | undefined, widgetId: string): number {
  if (!graph) return 0;
  const nodeIds = new Set(
    graph.nodes.filter((n) => n.widgetId === widgetId || n.nodeId === `node_${widgetId}`).map((n) => n.nodeId)
  );
  return graph.connections.filter(
    (c) =>
      nodeIds.has(c.sourceNodeId) ||
      nodeIds.has(c.targetNodeId) ||
      c.sourceWidgetId === widgetId ||
      c.targetWidgetId === widgetId
  ).length;
}

export function addConnection(
  graph: ProjectConnectionGraph,
  candidate: {
    sourceNodeId: string;
    sourcePortId: string;
    targetNodeId: string;
    targetPortId: string;
    label?: string;
    notes?: string;
  }
): { ok: true; graph: ProjectConnectionGraph; connection: WidgetConnection; warning?: string } | { ok: false; error: string } {
  const check = validateConnection(graph, candidate);
  if (!check.valid) {
    return { ok: false, error: check.reason || 'Invalid connection.' };
  }
  const srcNode = graph.nodes.find((n) => n.nodeId === candidate.sourceNodeId)!;
  const tgtNode = graph.nodes.find((n) => n.nodeId === candidate.targetNodeId)!;
  const now = Date.now();
  const conn: WidgetConnection = {
    connectionId: generateEngineId('link'),
    sourceNodeId: candidate.sourceNodeId,
    sourceWidgetId: srcNode.widgetId || srcNode.nodeId,
    sourcePortId: candidate.sourcePortId,
    targetNodeId: candidate.targetNodeId,
    targetWidgetId: tgtNode.widgetId || tgtNode.nodeId,
    targetPortId: candidate.targetPortId,
    enabled: true,
    paused: false,
    metadata: {
      label: candidate.label,
      notes: candidate.notes,
      createdAt: now,
      updatedAt: now,
      triggerCount: 0,
      lastError: null,
    },
  };
  return {
    ok: true,
    graph: {
      ...graph,
      connections: [...graph.connections, conn],
      savedAt: now,
    },
    connection: conn,
    warning: check.warning,
  };
}

export function removeConnection(graph: ProjectConnectionGraph, connectionId: string): ProjectConnectionGraph {
  return {
    ...graph,
    connections: graph.connections.filter((c) => c.connectionId !== connectionId),
    savedAt: Date.now(),
  };
}

export function updateConnection(
  graph: ProjectConnectionGraph,
  connectionId: string,
  updater: (conn: WidgetConnection) => WidgetConnection
): ProjectConnectionGraph {
  return {
    ...graph,
    connections: graph.connections.map((c) => (c.connectionId === connectionId ? updater(c) : c)),
    savedAt: Date.now(),
  };
}

export function toggleConnectionEnabled(graph: ProjectConnectionGraph, connectionId: string): ProjectConnectionGraph {
  return updateConnection(graph, connectionId, (c) => ({
    ...c,
    enabled: !c.enabled,
    metadata: { ...c.metadata, updatedAt: Date.now() },
  }));
}

export function toggleConnectionPaused(graph: ProjectConnectionGraph, connectionId: string): ProjectConnectionGraph {
  return updateConnection(graph, connectionId, (c) => ({
    ...c,
    paused: !c.paused,
    metadata: { ...c.metadata, updatedAt: Date.now() },
  }));
}

export function addPortToNode(
  graph: ProjectConnectionGraph,
  nodeId: string,
  port: PortDefinition
): { ok: true; graph: ProjectConnectionGraph } | { ok: false; error: string } {
  const node = graph.nodes.find((n) => n.nodeId === nodeId);
  if (!node) return { ok: false, error: 'Node not found.' };
  const cleanId = port.portId.trim();
  if (!cleanId) return { ok: false, error: 'Port ID cannot be empty.' };
  if (node.ports.some((p) => p.portId === cleanId && p.direction === port.direction)) {
    return { ok: false, error: `Port "${cleanId}" (${port.direction}) already exists on this node.` };
  }
  return {
    ok: true,
    graph: updateNodeInGraph(graph, nodeId, (n) => ({
      ...n,
      ports: [...n.ports, { ...port, portId: cleanId }],
    })),
  };
}

export function removePortFromNode(
  graph: ProjectConnectionGraph,
  nodeId: string,
  portId: string,
  direction: 'input' | 'output'
): ProjectConnectionGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.nodeId === nodeId
        ? { ...n, ports: n.ports.filter((p) => !(p.portId === portId && p.direction === direction)) }
        : n
    ),
    connections: graph.connections.filter((c) => {
      if (direction === 'output' && c.sourceNodeId === nodeId && c.sourcePortId === portId) return false;
      if (direction === 'input' && c.targetNodeId === nodeId && c.targetPortId === portId) return false;
      return true;
    }),
    savedAt: Date.now(),
  };
}

export function addCustomDataType(graph: ProjectConnectionGraph, rawName: string): ProjectConnectionGraph {
  const clean = rawName.trim().replace(/^custom:/i, '');
  if (!clean || graph.customDataTypes.includes(clean)) return graph;
  return {
    ...graph,
    customDataTypes: [...graph.customDataTypes, clean],
    savedAt: Date.now(),
  };
}

export function syncWidgetTitlesInGraph(
  graph: ProjectConnectionGraph,
  widgets: Record<string, WidgetInstance>
): ProjectConnectionGraph {
  let changed = false;
  const nextNodes = graph.nodes.map((n) => {
    if (n.kind !== 'widget' || !n.widgetId) return n;
    const w = widgets[n.widgetId];
    if (!w) return n;
    if (n.title !== w.appearance.title) {
      changed = true;
      return { ...n, title: w.appearance.title };
    }
    return n;
  });
  return changed ? { ...graph, nodes: nextNodes } : graph;
}

export function autoLayoutConnectionNodes(graph: ProjectConnectionGraph): ProjectConnectionGraph {
  if (graph.nodes.length === 0) return graph;
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const n of graph.nodes) {
    inDegree.set(n.nodeId, 0);
    outgoing.set(n.nodeId, []);
  }
  for (const c of graph.connections) {
    inDegree.set(c.targetNodeId, (inDegree.get(c.targetNodeId) || 0) + 1);
    outgoing.get(c.sourceNodeId)?.push(c.targetNodeId);
  }

  const level = new Map<string, number>();
  const queue: string[] = [];
  for (const n of graph.nodes) {
    if ((inDegree.get(n.nodeId) || 0) === 0) {
      level.set(n.nodeId, 0);
      queue.push(n.nodeId);
    }
  }
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLv = level.get(curr) || 0;
    for (const nxt of outgoing.get(curr) || []) {
      const candidate = currLv + 1;
      if ((level.get(nxt) ?? -1) < candidate && candidate <= graph.nodes.length) {
        level.set(nxt, candidate);
        queue.push(nxt);
      }
    }
  }
  for (const n of graph.nodes) {
    if (!level.has(n.nodeId)) level.set(n.nodeId, 0);
  }

  const columns = new Map<number, ConnectionNode[]>();
  for (const n of graph.nodes) {
    const col = level.get(n.nodeId) || 0;
    const list = columns.get(col) || [];
    list.push(n);
    columns.set(col, list);
  }

  const positioned = new Map<string, { x: number; y: number }>();
  for (const [col, list] of columns.entries()) {
    list.forEach((node, idx) => {
      positioned.set(node.nodeId, {
        x: 60 + col * 310,
        y: 60 + idx * 220,
      });
    });
  }

  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      const pos = positioned.get(n.nodeId);
      return pos ? { ...n, x: pos.x, y: pos.y } : n;
    }),
    savedAt: Date.now(),
  };
}

export interface GraphValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  nodeId?: string;
  connectionId?: string;
  message: string;
}

export function validateEntireGraph(
  graph: ProjectConnectionGraph,
  workspaceWidgets?: Record<string, WidgetInstance>
): { valid: boolean; issues: GraphValidationIssue[] } {
  const issues: GraphValidationIssue[] = [];
  const nodeMap = new Map(graph.nodes.map((n) => [n.nodeId, n]));

  for (const node of graph.nodes) {
    if (node.kind === 'widget' && node.widgetId && workspaceWidgets && !workspaceWidgets[node.widgetId]) {
      issues.push({
        severity: 'error',
        code: 'MISSING_WIDGET',
        nodeId: node.nodeId,
        message: `Node "${node.title}" references a removed workspace widget (${node.widgetId}).`,
      });
    }
    for (const port of node.ports) {
      if (port.direction === 'input' && port.required && port.enabled) {
        const hasIncoming = graph.connections.some(
          (c) => c.enabled && c.targetNodeId === node.nodeId && c.targetPortId === port.portId
        );
        if (!hasIncoming) {
          issues.push({
            severity: 'warning',
            code: 'REQUIRED_INPUT_UNCONNECTED',
            nodeId: node.nodeId,
            message: `Required input port "${port.name}" on "${node.title}" has no active connection.`,
          });
        }
      }
    }
  }

  for (const conn of graph.connections) {
    const srcNode = nodeMap.get(conn.sourceNodeId);
    const tgtNode = nodeMap.get(conn.targetNodeId);
    if (!srcNode || !tgtNode) {
      issues.push({
        severity: 'error',
        code: 'ORPHANED_CONNECTION',
        connectionId: conn.connectionId,
        message: `Connection ${conn.connectionId} references a missing node.`,
      });
      continue;
    }
    const srcPort = srcNode.ports.find((p) => p.portId === conn.sourcePortId && p.direction === 'output');
    const tgtPort = tgtNode.ports.find((p) => p.portId === conn.targetPortId && p.direction === 'input');
    if (!srcPort || !tgtPort) {
      issues.push({
        severity: 'error',
        code: 'MISSING_PORT',
        connectionId: conn.connectionId,
        message: `Connection "${srcNode.title} -> ${tgtNode.title}" references a missing port.`,
      });
      continue;
    }
    if (!arePortTypesCompatible(srcPort.dataType, tgtPort.dataType)) {
      issues.push({
        severity: 'error',
        code: 'TYPE_MISMATCH',
        connectionId: conn.connectionId,
        message: `Type mismatch on "${srcNode.title}.${srcPort.name} -> ${tgtNode.title}.${tgtPort.name}".`,
      });
    }
    if ((srcNode.disabled || tgtNode.disabled) && conn.enabled) {
      issues.push({
        severity: 'warning',
        code: 'DISABLED_ENDPOINT',
        connectionId: conn.connectionId,
        message: `Connection "${srcNode.title} -> ${tgtNode.title}" has a disabled endpoint.`,
      });
    }
  }

  return {
    valid: !issues.some((i) => i.severity === 'error'),
    issues,
  };
}

/* ------------------------------------------------------------------ */
/* Safe Field Access, Comparison, Transform & Logic Evaluation        */
/* ------------------------------------------------------------------ */

export function getValueByPath(input: unknown, path: string): unknown {
  const clean = path.trim();
  if (!clean) return input;
  const parts = clean.split('.');
  let curr: unknown = input;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    if (Array.isArray(curr) && /^\d+$/.test(part)) {
      curr = curr[Number(part)];
    } else if (typeof curr === 'object') {
      curr = (curr as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return curr;
}

export function renderSafeTemplate(template: string, input: unknown): string {
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_match, expr: string) => {
    const key = expr.trim();
    if (key === 'input' || key === 'item') {
      return formatScalarForDisplay(input);
    }
    if (key.startsWith('input.')) {
      return formatScalarForDisplay(getValueByPath(input, key.slice('input.'.length)));
    }
    if (key.startsWith('item.')) {
      return formatScalarForDisplay(getValueByPath(input, key.slice('item.'.length)));
    }
    const nested = getValueByPath(input, key);
    return nested !== undefined ? formatScalarForDisplay(nested) : '';
  });
}

export function formatScalarForDisplay(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export function evaluatePredicate(
  leftRaw: unknown,
  operator: string,
  rightRaw: unknown,
  fieldPath = ''
): boolean {
  const leftVal = fieldPath.trim() ? getValueByPath(leftRaw, fieldPath) : leftRaw;
  const op = (operator || '==').trim();

  if (op === 'truthy') return Boolean(leftVal);
  if (op === 'falsy') return !leftVal;
  if (op === 'empty') {
    if (leftVal === null || leftVal === undefined) return true;
    if (typeof leftVal === 'string' || Array.isArray(leftVal)) return leftVal.length === 0;
    if (typeof leftVal === 'object') return Object.keys(leftVal).length === 0;
    return false;
  }
  if (op === 'non-empty') {
    return !evaluatePredicate(leftRaw, 'empty', rightRaw, fieldPath);
  }

  const leftStr = formatScalarForDisplay(leftVal);
  const rightStr = formatScalarForDisplay(rightRaw);

  if (op === 'contains') {
    return leftStr.toLowerCase().includes(rightStr.toLowerCase());
  }
  if (op === 'startsWith') {
    return leftStr.startsWith(rightStr);
  }
  if (op === 'endsWith') {
    return leftStr.endsWith(rightStr);
  }
  if (op === 'regex') {
    try {
      const rx = new RegExp(rightStr);
      return rx.test(leftStr);
    } catch {
      return false;
    }
  }

  const leftNum = Number(leftVal);
  const rightNum = Number(rightRaw);
  const bothNums =
    leftVal !== '' &&
    rightRaw !== '' &&
    typeof leftVal !== 'boolean' &&
    typeof rightRaw !== 'boolean' &&
    Number.isFinite(leftNum) &&
    Number.isFinite(rightNum);

  if (op === '==' || op === '===') {
    return bothNums ? leftNum === rightNum : leftStr === rightStr;
  }
  if (op === '!=' || op === '!==') {
    return bothNums ? leftNum !== rightNum : leftStr !== rightStr;
  }
  if (op === '>') {
    return bothNums ? leftNum > rightNum : leftStr > rightStr;
  }
  if (op === '<') {
    return bothNums ? leftNum < rightNum : leftStr < rightStr;
  }
  if (op === '>=') {
    return bothNums ? leftNum >= rightNum : leftStr >= rightStr;
  }
  if (op === '<=') {
    return bothNums ? leftNum <= rightNum : leftStr <= rightStr;
  }
  return leftStr === rightStr;
}

/**
 * Evaluates a safe, non-eval declarative transform pipeline on incoming data.
 * Supported pipe-separated stages:
 *   trim, upper, lower, length, number, string, bool, json, parseJson,
 *   get:<path>, template:<text>, split:<sep>, join:<sep>,
 *   replace:<from>=><to>, math:<expr>
 */
export function evaluateCustomTransformerExpression(expression: string, input: unknown): unknown {
  const rawExpr = (expression || '').trim();
  if (!rawExpr) return input;
  const stages = rawExpr.split('|').map((s) => s.trim()).filter(Boolean);
  let acc: unknown = input;

  for (const stage of stages) {
    if (stage === 'trim') {
      acc = formatScalarForDisplay(acc).trim();
    } else if (stage === 'upper') {
      acc = formatScalarForDisplay(acc).toUpperCase();
    } else if (stage === 'lower') {
      acc = formatScalarForDisplay(acc).toLowerCase();
    } else if (stage === 'length') {
      if (Array.isArray(acc) || typeof acc === 'string') acc = acc.length;
      else if (acc && typeof acc === 'object') acc = Object.keys(acc).length;
      else acc = formatScalarForDisplay(acc).length;
    } else if (stage === 'number') {
      const n = Number(acc);
      acc = Number.isFinite(n) ? n : 0;
    } else if (stage === 'string') {
      acc = formatScalarForDisplay(acc);
    } else if (stage === 'bool') {
      acc = Boolean(acc);
    } else if (stage === 'json') {
      acc = JSON.stringify(acc, null, 2);
    } else if (stage === 'parseJson') {
      acc = JSON.parse(String(acc));
    } else if (stage.startsWith('get:')) {
      acc = getValueByPath(acc, stage.slice('get:'.length));
    } else if (stage.startsWith('template:')) {
      acc = renderSafeTemplate(stage.slice('template:'.length), acc);
    } else if (stage.startsWith('split:')) {
      const sep = stage.slice('split:'.length);
      acc = formatScalarForDisplay(acc).split(sep);
    } else if (stage.startsWith('join:')) {
      const sep = stage.slice('join:'.length);
      acc = Array.isArray(acc) ? acc.map(formatScalarForDisplay).join(sep) : formatScalarForDisplay(acc);
    } else if (stage.startsWith('replace:')) {
      const spec = stage.slice('replace:'.length);
      const arrow = spec.indexOf('=>');
      if (arrow !== -1) {
        const from = spec.slice(0, arrow);
        const to = spec.slice(arrow + 2);
        acc = formatScalarForDisplay(acc).split(from).join(to);
      }
    } else if (stage.startsWith('math:')) {
      const exprText = renderSafeTemplate(stage.slice('math:'.length), acc);
      const mathRes = evaluateMathExpression(exprText);
      if (!mathRes.ok) {
        throw new Error(`Math transform error: ${mathRes.error}`);
      }
      acc = mathRes.value;
    } else {
      // Fallback: treat stage as template if it contains {{...}}, else return stage text or pass through
      acc = stage.includes('{{') ? renderSafeTemplate(stage, acc) : acc;
    }
  }

  return acc;
}

export function evaluateTransformNode(
  kind: TransformNodeKind,
  config: Record<string, unknown>,
  input: unknown
): Record<string, unknown> {
  switch (kind) {
    case 'string-to-number': {
      const trim = config.trim !== false;
      const fallback = typeof config.fallback === 'number' && Number.isFinite(config.fallback) ? config.fallback : 0;
      const rawStr = typeof input === 'string' ? (trim ? input.trim() : input) : String(input ?? '');
      const parsed = rawStr === '' ? NaN : Number(rawStr);
      const valid = Number.isFinite(parsed);
      return {
        out: valid ? parsed : fallback,
        valid,
      };
    }

    case 'number-to-string': {
      const num = Number(input);
      const precision = typeof config.precision === 'number' ? Math.trunc(config.precision) : -1;
      const prefix = typeof config.prefix === 'string' ? config.prefix : '';
      const suffix = typeof config.suffix === 'string' ? config.suffix : '';
      const formatted = Number.isFinite(num)
        ? precision >= 0 && precision <= 12
          ? num.toFixed(precision)
          : String(num)
        : 'NaN';
      return {
        out: `${prefix}${formatted}${suffix}`,
      };
    }

    case 'object-to-json': {
      const pretty = config.pretty !== false;
      return {
        out: typeof input === 'string' ? input : JSON.stringify(input ?? null, null, pretty ? 2 : 0),
      };
    }

    case 'json-to-object': {
      const fallbackObject =
        config.fallbackObject && typeof config.fallbackObject === 'object' ? config.fallbackObject : {};
      if (input && typeof input === 'object') {
        return { out: input, valid: true };
      }
      try {
        const parsed = JSON.parse(String(input ?? ''));
        return { out: parsed, valid: true };
      } catch {
        return { out: fallbackObject, valid: false };
      }
    }

    case 'array-filter': {
      const list = Array.isArray(input) ? input : [];
      const field = typeof config.field === 'string' ? config.field : '';
      const operator = typeof config.operator === 'string' ? config.operator : '!=';
      const targetVal = config.value;
      const filtered = list.filter((item) => evaluatePredicate(item, operator, targetVal, field));
      return {
        out: filtered,
        count: filtered.length,
      };
    }

    case 'array-map': {
      const list = Array.isArray(input) ? input : [];
      const field = typeof config.field === 'string' ? config.field.trim() : '';
      const tpl = typeof config.template === 'string' ? config.template : '';
      const mapped = list.map((item) => {
        if (tpl && tpl !== '{{item}}') {
          return renderSafeTemplate(tpl, item);
        }
        if (field) {
          return getValueByPath(item, field);
        }
        return item;
      });
      return {
        out: mapped,
        joined: mapped.map(formatScalarForDisplay).join('\n'),
      };
    }

    case 'boolean-condition': {
      const mode = typeof config.mode === 'string' ? config.mode : 'truthy';
      const pattern = typeof config.pattern === 'string' ? config.pattern : '';
      const boolRes =
        mode === 'non-empty'
          ? evaluatePredicate(input, 'non-empty', '')
          : mode === 'empty'
          ? evaluatePredicate(input, 'empty', '')
          : mode === 'contains'
          ? evaluatePredicate(input, 'contains', pattern)
          : mode === 'regex'
          ? evaluatePredicate(input, 'regex', pattern)
          : mode === 'equals'
          ? evaluatePredicate(input, '==', pattern)
          : Boolean(input);
      return { out: boolRes };
    }

    case 'custom-transformer': {
      const expr = typeof config.expression === 'string' ? config.expression : 'template:{{input}}';
      return {
        out: evaluateCustomTransformerExpression(expr, input),
      };
    }
  }
}

export function evaluateLogicNode(
  kind: LogicNodeKind,
  config: Record<string, unknown>,
  inputs: Record<string, unknown>
): Record<string, unknown> {
  switch (kind) {
    case 'if': {
      const hasCond = 'condition' in inputs && inputs.condition !== undefined;
      const condVal = hasCond ? Boolean(inputs.condition) : Boolean(inputs.payload);
      const payload = inputs.payload !== undefined ? inputs.payload : condVal;
      if (condVal) {
        return {
          true: payload,
          'event-true': { type: 'if.true', payload, timestamp: Date.now() },
        };
      }
      return {
        false: payload,
        'event-false': { type: 'if.false', payload, timestamp: Date.now() },
      };
    }

    case 'else': {
      const hasCond = 'condition' in inputs && inputs.condition !== undefined;
      const condVal = hasCond ? Boolean(inputs.condition) : Boolean(inputs.payload);
      if (!condVal) {
        return { out: inputs.payload !== undefined ? inputs.payload : false };
      }
      return {};
    }

    case 'switch': {
      const val = inputs.in;
      const field = typeof config.field === 'string' ? config.field : '';
      const extracted = field.trim() ? getValueByPath(val, field) : val;
      const str = formatScalarForDisplay(extracted);
      const caseA = formatScalarForDisplay(config.caseA ?? 'AC');
      const caseB = formatScalarForDisplay(config.caseB ?? 'WA');
      if (str === caseA) return { 'case-a': val };
      if (str === caseB) return { 'case-b': val };
      return { default: val };
    }

    case 'and': {
      const a = Boolean(inputs.a);
      const b = Boolean(inputs.b);
      return { result: a && b };
    }

    case 'or': {
      const a = Boolean(inputs.a);
      const b = Boolean(inputs.b);
      return { result: a || b };
    }

    case 'not': {
      return { out: !Boolean(inputs.in) };
    }

    case 'compare': {
      const a = inputs.a;
      const b = inputs.b !== undefined ? inputs.b : config.targetValue;
      const field = typeof config.field === 'string' ? config.field : '';
      const op = typeof config.operator === 'string' ? config.operator : '==';
      const matched = evaluatePredicate(a, op, b, field);
      return {
        result: matched,
        payload: a,
      };
    }

    case 'filter': {
      const val = inputs.in;
      const field = typeof config.field === 'string' ? config.field : '';
      const op = typeof config.operator === 'string' ? config.operator : '!=';
      const targetVal = config.targetValue ?? '';
      const passed = evaluatePredicate(val, op, targetVal, field);
      if (passed) {
        return { out: val, passed: true };
      }
      return { passed: false };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Live Graph Propagation & Real IDE Dispatch Actions                 */
/* ------------------------------------------------------------------ */

export type EngineDispatchAction =
  | { kind: 'update-stdin'; widgetId: string; stdin: string }
  | { kind: 'run-code'; widgetId: string; stdin?: string; compileOnly: boolean }
  | { kind: 'compile-code'; widgetId: string }
  | { kind: 'run-tests'; widgetId: string }
  | { kind: 'open-file'; widgetId: string; fileId: string }
  | { kind: 'update-editor-code'; widgetId: string; code: string }
  | { kind: 'format-active-file'; widgetId: string }
  | { kind: 'send-ai-prompt'; widgetId: string; prompt: string; autoDebug?: boolean }
  | { kind: 'update-widget-state'; widgetId: string; statePatch: Record<string, unknown> }
  | { kind: 'append-notepad'; widgetId: string; text: string }
  | { kind: 'append-terminal-log'; widgetId: string; text: string }
  | { kind: 'run-terminal-command'; widgetId: string; command: string }
  | { kind: 'update-shared-markdown'; widgetId: string; text: string }
  | { kind: 'add-todo'; widgetId: string; text: string }
  | { kind: 'show-notification'; nodeId: string; tone: 'ok' | 'info' | 'err'; message: string }
  | { kind: 'record-error-view'; nodeId: string; title: string; message: string; payload: unknown };

export interface PropagationExecutionResult {
  eventId: string;
  graph: ProjectConnectionGraph;
  nodeInputs: Record<string, Record<string, unknown>>;
  nodeOutputs: Record<string, Record<string, unknown>>;
  dispatches: EngineDispatchAction[];
  logs: ConnectionExecutionLogEntry[];
  errors: ConnectionErrorRecord[];
}

export function computePayloadByteSize(payload: unknown): number {
  try {
    const serialized = JSON.stringify(payload);
    return serialized ? serialized.length * 2 : 0;
  } catch {
    return MAX_PAYLOAD_BYTES + 1;
  }
}

function summarizePayload(payload: unknown): string {
  if (payload === null) return 'null';
  if (payload === undefined) return 'undefined';
  if (typeof payload === 'string') return payload.length > 60 ? `${payload.slice(0, 57)}...` : payload;
  if (typeof payload === 'number' || typeof payload === 'boolean') return String(payload);
  if (Array.isArray(payload)) return `Array(${payload.length})`;
  if (typeof payload === 'object') {
    const keys = Object.keys(payload);
    return `{${keys.slice(0, 4).join(', ')}${keys.length > 4 ? ', ...' : ''}}`;
  }
  return String(payload);
}

function buildWidgetInputDispatch(
  targetNode: ConnectionNode,
  portId: string,
  payload: unknown
): EngineDispatchAction | null {
  const widgetId = targetNode.widgetId || targetNode.nodeId;
  const wType = targetNode.widgetType;

  if (wType === 'stdin-input' && portId === 'set-stdin') {
    return { kind: 'update-stdin', widgetId, stdin: formatScalarForDisplay(payload) };
  }
  if (wType === 'compiler-settings') {
    if (portId === 'stdin') return { kind: 'update-stdin', widgetId, stdin: formatScalarForDisplay(payload) };
    if (portId === 'compile-trigger') return { kind: 'compile-code', widgetId };
    if (portId === 'run-trigger') return { kind: 'run-code', widgetId, compileOnly: false };
    if (portId === 'code') return { kind: 'update-editor-code', widgetId, code: formatScalarForDisplay(payload) };
  }
  if (wType === 'code-editor') {
    if (portId === 'open-file' && payload && typeof payload === 'object' && 'id' in payload) {
      return { kind: 'open-file', widgetId, fileId: String((payload as { id: unknown }).id) };
    }
    if (portId === 'set-code') {
      return { kind: 'update-editor-code', widgetId, code: formatScalarForDisplay(payload) };
    }
    if (portId === 'trigger-format') {
      return { kind: 'format-active-file', widgetId };
    }
  }
  if (wType === 'file-explorer' && portId === 'select-file' && payload && typeof payload === 'object' && 'id' in payload) {
    return { kind: 'open-file', widgetId, fileId: String((payload as { id: unknown }).id) };
  }
  if (wType === 'terminal') {
    if (portId === 'run-trigger') return { kind: 'run-code', widgetId, compileOnly: false };
    if (portId === 'log') return { kind: 'append-terminal-log', widgetId, text: formatScalarForDisplay(payload) };
    if (portId === 'command') return { kind: 'run-terminal-command', widgetId, command: formatScalarForDisplay(payload) };
  }
  if (wType === 'test-case-manager') {
    if (portId === 'run-tests-trigger') return { kind: 'run-tests', widgetId };
    if (portId === 'execution-result') {
      const rec = payload as { errorType?: string } | null;
      if (!rec || rec.errorType === 'none') {
        return { kind: 'run-tests', widgetId };
      }
      return null;
    }
  }
  if (wType === 'ai-assistant') {
    if (portId === 'prompt') {
      return { kind: 'send-ai-prompt', widgetId, prompt: formatScalarForDisplay(payload) };
    }
    if (portId === 'trigger-debug') {
      return { kind: 'send-ai-prompt', widgetId, prompt: 'Debug latest error', autoDebug: true };
    }
    if (portId === 'execution-result') {
      const rec = payload as { errorType?: string; statusDescription?: string; compileOutput?: string; stderr?: string } | null;
      if (rec && rec.errorType && rec.errorType !== 'none') {
        return {
          kind: 'send-ai-prompt',
          widgetId,
          prompt: `Analyze and fix this error: ${rec.statusDescription || ''}\n${rec.compileOutput || rec.stderr || ''}`,
          autoDebug: true,
        };
      }
      return null;
    }
  }
  if (wType === 'notepad' || wType === 'study-notes') {
    return { kind: 'append-notepad', widgetId, text: formatScalarForDisplay(payload) };
  }
  if (wType === 'markdown-editor' || wType === 'markdown-preview') {
    return { kind: 'update-shared-markdown', widgetId, text: formatScalarForDisplay(payload) };
  }
  if (wType === 'todo-list' && portId === 'add-todo') {
    return { kind: 'add-todo', widgetId, text: formatScalarForDisplay(payload) };
  }

  return {
    kind: 'update-widget-state',
    widgetId,
    statePatch: {
      lastConnectionPayload: payload,
      lastConnectionPort: portId,
      lastConnectionReceivedAt: Date.now(),
    },
  };
}

export function executeConnectionPropagation(
  graph: ProjectConnectionGraph,
  params: {
    sourceNodeId: string;
    sourcePortId: string;
    payload: unknown;
    eventType?: ConnectionEventType;
    initialNodeInputs?: Record<string, Record<string, unknown>>;
    initialNodeOutputs?: Record<string, Record<string, unknown>>;
  }
): PropagationExecutionResult {
  const eventId = generateEngineId('evt');
  const now = Date.now();
  const nodeInputs: Record<string, Record<string, unknown>> = { ...(params.initialNodeInputs || {}) };
  const nodeOutputs: Record<string, Record<string, unknown>> = { ...(params.initialNodeOutputs || {}) };
  const dispatches: EngineDispatchAction[] = [];
  const logs: ConnectionExecutionLogEntry[] = [];
  const errors: ConnectionErrorRecord[] = [];
  const connUpdates = new Map<string, Partial<WidgetConnection['metadata']>>();

  const nodeMap = new Map(graph.nodes.map((n) => [n.nodeId, n]));
  const maxHops = Math.max(4, Math.min(100, graph.maxHopsPerEvent || 32));
  const maxCycleIter = graph.allowControlledCycles ? Math.max(1, Math.min(20, graph.maxCycleIterations || 3)) : 1;

  if (computePayloadByteSize(params.payload) > MAX_PAYLOAD_BYTES) {
    errors.push({
      id: generateEngineId('err'),
      timestamp: now,
      nodeId: params.sourceNodeId,
      code: 'PAYLOAD_TOO_LARGE',
      message: `Payload exceeded ${MAX_PAYLOAD_BYTES} bytes limit and was blocked.`,
    });
    return { eventId, graph, nodeInputs, nodeOutputs, dispatches, logs, errors };
  }

  // Record initial source output
  nodeOutputs[params.sourceNodeId] = {
    ...(nodeOutputs[params.sourceNodeId] || {}),
    [params.sourcePortId]: params.payload,
  };

  interface QueueItem {
    sourceNodeId: string;
    sourcePortId: string;
    payload: unknown;
    hop: number;
  }

  const queue: QueueItem[] = [
    {
      sourceNodeId: params.sourceNodeId,
      sourcePortId: params.sourcePortId,
      payload: params.payload,
      hop: 0,
    },
  ];
  const connectionVisits = new Map<string, number>();

  while (queue.length > 0) {
    const item = queue.shift()!;
    if (item.hop >= maxHops) {
      errors.push({
        id: generateEngineId('err'),
        timestamp: Date.now(),
        nodeId: item.sourceNodeId,
        code: 'MAX_HOPS_EXCEEDED',
        message: `Event ${eventId} stopped after reaching max hop limit (${maxHops}).`,
      });
      continue;
    }

    const srcNode = nodeMap.get(item.sourceNodeId);
    if (!srcNode || srcNode.disabled) continue;

    const matchingConns = graph.connections.filter(
      (c) =>
        c.sourceNodeId === item.sourceNodeId &&
        c.sourcePortId === item.sourcePortId &&
        c.enabled &&
        !c.paused
    );

    for (const conn of matchingConns) {
      const visits = connectionVisits.get(conn.connectionId) || 0;
      if (visits >= maxCycleIter) {
        logs.push({
          id: generateEngineId('log'),
          timestamp: Date.now(),
          connectionId: conn.connectionId,
          sourceNodeId: conn.sourceNodeId,
          targetNodeId: conn.targetNodeId,
          eventType: params.eventType,
          portId: conn.targetPortId,
          status: 'blocked',
          summary: `Cycle limit (${maxCycleIter}) reached; propagation stopped safely.`,
        });
        continue;
      }
      connectionVisits.set(conn.connectionId, visits + 1);

      const targetNode = nodeMap.get(conn.targetNodeId);
      if (!targetNode || targetNode.disabled) continue;

      const srcPort = srcNode.ports.find((p) => p.portId === conn.sourcePortId && p.direction === 'output');
      const tgtPort = targetNode.ports.find((p) => p.portId === conn.targetPortId && p.direction === 'input');
      if (!srcPort || !tgtPort || !srcPort.enabled || !tgtPort.enabled) {
        logs.push({
          id: generateEngineId('log'),
          timestamp: Date.now(),
          connectionId: conn.connectionId,
          sourceNodeId: conn.sourceNodeId,
          targetNodeId: conn.targetNodeId,
          eventType: params.eventType,
          portId: conn.targetPortId,
          status: 'blocked',
          summary: 'Endpoint port is missing or disabled.',
        });
        continue;
      }

      if (!arePortTypesCompatible(srcPort.dataType, tgtPort.dataType)) {
        const msg = `Incompatible type (${srcPort.dataType} -> ${tgtPort.dataType})`;
        connUpdates.set(conn.connectionId, { lastError: msg, updatedAt: Date.now() });
        errors.push({
          id: generateEngineId('err'),
          timestamp: Date.now(),
          connectionId: conn.connectionId,
          nodeId: targetNode.nodeId,
          code: 'TYPE_MISMATCH',
          message: msg,
        });
        continue;
      }

      // Store incoming value on target node
      nodeInputs[targetNode.nodeId] = {
        ...(nodeInputs[targetNode.nodeId] || {}),
        [conn.targetPortId]: item.payload,
      };

      connUpdates.set(conn.connectionId, {
        lastTriggeredAt: Date.now(),
        triggerCount: (conn.metadata.triggerCount || 0) + 1,
        lastError: null,
        lastPayloadSummary: summarizePayload(item.payload),
        updatedAt: Date.now(),
      });

      logs.push({
        id: generateEngineId('log'),
        timestamp: Date.now(),
        connectionId: conn.connectionId,
        sourceNodeId: conn.sourceNodeId,
        targetNodeId: conn.targetNodeId,
        eventType: params.eventType,
        portId: conn.targetPortId,
        status: 'delivered',
        summary: `${srcNode.title}.${srcPort.name} -> ${targetNode.title}.${tgtPort.name} (${summarizePayload(item.payload)})`,
      });

      try {
        if (targetNode.kind === 'transform' && targetNode.subKind) {
          const produced = evaluateTransformNode(
            targetNode.subKind as TransformNodeKind,
            targetNode.config,
            item.payload
          );
          nodeOutputs[targetNode.nodeId] = {
            ...(nodeOutputs[targetNode.nodeId] || {}),
            ...produced,
          };
          for (const [outPortId, outVal] of Object.entries(produced)) {
            if (outVal !== undefined) {
              queue.push({
                sourceNodeId: targetNode.nodeId,
                sourcePortId: outPortId,
                payload: outVal,
                hop: item.hop + 1,
              });
            }
          }
        } else if (targetNode.kind === 'logic' && targetNode.subKind) {
          const produced = evaluateLogicNode(
            targetNode.subKind as LogicNodeKind,
            targetNode.config,
            nodeInputs[targetNode.nodeId] || {}
          );
          nodeOutputs[targetNode.nodeId] = {
            ...(nodeOutputs[targetNode.nodeId] || {}),
            ...produced,
          };
          const outEntries = Object.entries(produced);
          if (outEntries.length === 0) {
            logs.push({
              id: generateEngineId('log'),
              timestamp: Date.now(),
              connectionId: conn.connectionId,
              sourceNodeId: targetNode.nodeId,
              eventType: params.eventType,
              portId: conn.targetPortId,
              status: 'filtered',
              summary: `${targetNode.title} did not emit downstream (predicate/condition gated).`,
            });
          } else {
            for (const [outPortId, outVal] of outEntries) {
              if (outVal !== undefined) {
                queue.push({
                  sourceNodeId: targetNode.nodeId,
                  sourcePortId: outPortId,
                  payload: outVal,
                  hop: item.hop + 1,
                });
              }
            }
          }
        } else if (targetNode.kind === 'utility') {
          if (targetNode.subKind === 'notification') {
            const tpl =
              typeof targetNode.config.messageTemplate === 'string'
                ? targetNode.config.messageTemplate
                : 'Notification: {{input}}';
            const toneRaw = targetNode.config.tone;
            const tone: 'ok' | 'info' | 'err' =
              toneRaw === 'err' ? 'err' : toneRaw === 'info' ? 'info' : 'ok';
            const msg = renderSafeTemplate(tpl, item.payload) || 'Workflow notification triggered.';
            dispatches.push({ kind: 'show-notification', nodeId: targetNode.nodeId, tone, message: msg });
            const doneEvt = { type: 'notification.shown', message: msg, timestamp: Date.now() };
            nodeOutputs[targetNode.nodeId] = { done: doneEvt };
            queue.push({
              sourceNodeId: targetNode.nodeId,
              sourcePortId: 'done',
              payload: doneEvt,
              hop: item.hop + 1,
            });
          } else if (targetNode.subKind === 'error-viewer') {
            const title =
              typeof targetNode.config.title === 'string' && targetNode.config.title.trim()
                ? targetNode.config.title
                : targetNode.title;
            const msg = formatScalarForDisplay(item.payload) || 'Workflow error reported.';
            dispatches.push({
              kind: 'record-error-view',
              nodeId: targetNode.nodeId,
              title,
              message: msg,
              payload: item.payload,
            });
            nodeOutputs[targetNode.nodeId] = { message: msg };
            queue.push({
              sourceNodeId: targetNode.nodeId,
              sourcePortId: 'message',
              payload: msg,
              hop: item.hop + 1,
            });
          }
        } else if (targetNode.kind === 'widget') {
          const action = buildWidgetInputDispatch(targetNode, conn.targetPortId, item.payload);
          if (action) dispatches.push(action);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Node execution failed.';
        connUpdates.set(conn.connectionId, {
          lastError: message,
          updatedAt: Date.now(),
        });
        errors.push({
          id: generateEngineId('err'),
          timestamp: Date.now(),
          connectionId: conn.connectionId,
          nodeId: targetNode.nodeId,
          code: 'NODE_EXECUTION_ERROR',
          message,
        });
        logs.push({
          id: generateEngineId('log'),
          timestamp: Date.now(),
          connectionId: conn.connectionId,
          sourceNodeId: conn.sourceNodeId,
          targetNodeId: targetNode.nodeId,
          eventType: params.eventType,
          portId: conn.targetPortId,
          status: 'error',
          summary: message,
        });
      }
    }
  }

  const nextGraph: ProjectConnectionGraph =
    connUpdates.size === 0
      ? graph
      : {
          ...graph,
          connections: graph.connections.map((c) => {
            const patch = connUpdates.get(c.connectionId);
            return patch ? { ...c, metadata: { ...c.metadata, ...patch } } : c;
          }),
        };

  return {
    eventId,
    graph: nextGraph,
    nodeInputs,
    nodeOutputs,
    dispatches,
    logs,
    errors,
  };
}

/* ------------------------------------------------------------------ */
/* Undo / Redo History Stack                                          */
/* ------------------------------------------------------------------ */

export interface GraphHistoryStack {
  past: ProjectConnectionGraph[];
  present: ProjectConnectionGraph;
  future: ProjectConnectionGraph[];
}

export function createGraphHistory(initial: ProjectConnectionGraph): GraphHistoryStack {
  return { past: [], present: initial, future: [] };
}

export function pushGraphHistory(
  stack: GraphHistoryStack,
  next: ProjectConnectionGraph,
  maxPast = 50
): GraphHistoryStack {
  return {
    past: [...stack.past.slice(-(maxPast - 1)), stack.present],
    present: next,
    future: [],
  };
}

export function undoGraphHistory(stack: GraphHistoryStack): GraphHistoryStack {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoGraphHistory(stack: GraphHistoryStack): GraphHistoryStack {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}

/* ------------------------------------------------------------------ */
/* Connection Templates: Check Missing Widgets, Apply, Import/Export  */
/* ------------------------------------------------------------------ */

export function findMissingWidgetTypesForTemplate(
  template: ConnectionTemplate,
  workspaceWidgets: Record<string, WidgetInstance>
): WidgetTypeId[] {
  const presentTypes = new Set(Object.values(workspaceWidgets).map((w) => w.type));
  const requiredFromNodes = template.nodes
    .filter((n) => n.kind === 'widget' && n.widgetType)
    .map((n) => n.widgetType!);
  const allRequired = Array.from(new Set([...template.requiredWidgetTypes, ...requiredFromNodes]));
  return allRequired.filter((t) => !presentTypes.has(t));
}

export function applyConnectionTemplate(params: {
  graph: ProjectConnectionGraph;
  template: ConnectionTemplate;
  workspaceWidgets: Record<string, WidgetInstance>;
  replaceExisting?: boolean;
}): {
  graph: ProjectConnectionGraph;
  addedNodes: number;
  addedConnections: number;
  missingWidgetTypes: WidgetTypeId[];
} {
  const { template, workspaceWidgets, replaceExisting = false } = params;
  let workingGraph = replaceExisting
    ? { ...params.graph, nodes: [], connections: [] }
    : { ...params.graph, nodes: [...params.graph.nodes], connections: [...params.graph.connections] };

  const missingWidgetTypes = findMissingWidgetTypesForTemplate(template, workspaceWidgets);
  const keyToNodeId = new Map<string, string>();
  let addedNodes = 0;
  let addedConnections = 0;

  // Offset new template nodes below existing nodes if merging
  const yOffset =
    !replaceExisting && workingGraph.nodes.length > 0
      ? Math.max(...workingGraph.nodes.map((n) => n.y + n.height)) + 40
      : 0;

  for (const spec of template.nodes) {
    if (spec.kind === 'widget' && spec.widgetType) {
      const matchingWidget = Object.values(workspaceWidgets).find((w) => w.type === spec.widgetType);
      if (!matchingWidget) {
        continue;
      }
      const existingNode = workingGraph.nodes.find((n) => n.widgetId === matchingWidget.id);
      if (existingNode) {
        keyToNodeId.set(spec.key, existingNode.nodeId);
        continue;
      }
      const newNode = createWidgetConnectionNode(matchingWidget, spec.x, spec.y + yOffset);
      workingGraph = addNodeToGraph(workingGraph, newNode);
      keyToNodeId.set(spec.key, newNode.nodeId);
      addedNodes++;
    } else if (spec.kind === 'transform' && spec.subKind) {
      const newNode = createTransformConnectionNode(
        spec.subKind as TransformNodeKind,
        spec.title,
        spec.x,
        spec.y + yOffset,
        spec.config || {}
      );
      workingGraph = addNodeToGraph(workingGraph, newNode);
      keyToNodeId.set(spec.key, newNode.nodeId);
      addedNodes++;
    } else if (spec.kind === 'logic' && spec.subKind) {
      const newNode = createLogicConnectionNode(
        spec.subKind as LogicNodeKind,
        spec.title,
        spec.x,
        spec.y + yOffset,
        spec.config || {}
      );
      workingGraph = addNodeToGraph(workingGraph, newNode);
      keyToNodeId.set(spec.key, newNode.nodeId);
      addedNodes++;
    } else if (spec.kind === 'utility' && spec.subKind) {
      const newNode = createUtilityConnectionNode(
        spec.subKind as UtilityNodeKind,
        spec.title,
        spec.x,
        spec.y + yOffset,
        spec.config || {}
      );
      workingGraph = addNodeToGraph(workingGraph, newNode);
      keyToNodeId.set(spec.key, newNode.nodeId);
      addedNodes++;
    }
  }

  for (const link of template.connections) {
    const srcId = keyToNodeId.get(link.sourceKey);
    const tgtId = keyToNodeId.get(link.targetKey);
    if (!srcId || !tgtId) continue;
    const res = addConnection(workingGraph, {
      sourceNodeId: srcId,
      sourcePortId: link.sourcePortId,
      targetNodeId: tgtId,
      targetPortId: link.targetPortId,
      label: link.label,
    });
    if (res.ok) {
      workingGraph = res.graph;
      addedConnections++;
    }
  }

  return {
    graph: workingGraph,
    addedNodes,
    addedConnections,
    missingWidgetTypes,
  };
}

export function createTemplateFromGraph(
  graph: ProjectConnectionGraph,
  meta: { name: string; description: string; category: string }
): ConnectionTemplate {
  const now = Date.now();
  const nodeIdToKey = new Map<string, string>();
  const requiredWidgetTypes = new Set<WidgetTypeId>();

  const nodes = graph.nodes.map((n, idx) => {
    const key = `n${idx + 1}`;
    nodeIdToKey.set(n.nodeId, key);
    if (n.kind === 'widget' && n.widgetType) {
      requiredWidgetTypes.add(n.widgetType);
    }
    return {
      key,
      kind: n.kind,
      widgetType: n.widgetType,
      subKind: n.subKind,
      title: n.title,
      x: Math.round(n.x),
      y: Math.round(n.y),
      config: { ...n.config },
    };
  });

  const connections = graph.connections
    .map((c) => {
      const sourceKey = nodeIdToKey.get(c.sourceNodeId);
      const targetKey = nodeIdToKey.get(c.targetNodeId);
      if (!sourceKey || !targetKey) return null;
      return {
        sourceKey,
        sourcePortId: c.sourcePortId,
        targetKey,
        targetPortId: c.targetPortId,
        label: c.metadata.label,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return {
    id: generateEngineId('tpl'),
    name: meta.name.trim() || 'Custom Workflow Template',
    description: meta.description.trim() || 'Saved from Widget Connection Editor.',
    category: meta.category.trim() || 'Custom',
    isBuiltin: false,
    requiredWidgetTypes: Array.from(requiredWidgetTypes),
    nodes,
    connections,
    createdAt: now,
    updatedAt: now,
  };
}

export function serializeTemplateJson(template: ConnectionTemplate): string {
  return JSON.stringify(
    {
      app: 'YuzuCode-ConnectionTemplate',
      version: 1,
      template,
    },
    null,
    2
  );
}

export function validateTemplateImportJson(
  raw: unknown
): { valid: true; template: ConnectionTemplate } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Template JSON must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  const candidate =
    obj.app === 'YuzuCode-ConnectionTemplate' && obj.template && typeof obj.template === 'object'
      ? (obj.template as Record<string, unknown>)
      : obj;

  if (
    typeof candidate.name !== 'string' ||
    !candidate.name.trim() ||
    !Array.isArray(candidate.nodes) ||
    !Array.isArray(candidate.connections)
  ) {
    return { valid: false, error: 'Invalid connection template format (missing name, nodes, or connections).' };
  }

  const now = Date.now();
  return {
    valid: true,
    template: {
      id: generateEngineId('tpl'),
      name: candidate.name.trim(),
      description: typeof candidate.description === 'string' ? candidate.description : 'Imported workflow template.',
      category: typeof candidate.category === 'string' && candidate.category.trim() ? candidate.category : 'Imported',
      isBuiltin: false,
      requiredWidgetTypes: Array.isArray(candidate.requiredWidgetTypes)
        ? candidate.requiredWidgetTypes.filter((t): t is WidgetTypeId => typeof t === 'string')
        : [],
      nodes: candidate.nodes as ConnectionTemplate['nodes'],
      connections: candidate.connections as ConnectionTemplate['connections'],
      createdAt: now,
      updatedAt: now,
    },
  };
}
