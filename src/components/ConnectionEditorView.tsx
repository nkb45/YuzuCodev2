import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Cpu,
  GitBranch,
  Layers,
  Maximize2,
  Minus,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Workflow,
} from 'lucide-react';
import { getCatalogItem } from '../data/catalog';
import {
  getPortTypeMeta,
  LOGIC_NODE_CATALOG,
  TRANSFORM_NODE_CATALOG,
  UTILITY_NODE_CATALOG,
} from '../data/connectionCatalog';
import {
  ConnectionErrorRecord,
  ConnectionExecutionLogEntry,
  ConnectionNode,
  ConnectionTemplate,
  PortDefinition,
  ProjectConnectionGraph,
  WidgetInstance,
  WidgetTypeId,
} from '../types';
import {
  addConnection,
  addNodeToGraph,
  arePortTypesCompatible,
  autoLayoutConnectionNodes,
  createDefaultConnectionGraph,
  createGraphHistory,
  createLogicConnectionNode,
  createTransformConnectionNode,
  createUtilityConnectionNode,
  createWidgetConnectionNode,
  GraphHistoryStack,
  pushGraphHistory,
  redoGraphHistory,
  removeConnection,
  removeNodeFromGraph,
  undoGraphHistory,
  updateNodeInGraph,
  validateConnection,
} from '../utils/connectionEngine';
import {
  ConnectionInspectorAndManager,
  RightPanelTabId,
} from './ConnectionInspectorAndManager';
import { IconResolver } from './IconResolver';
import { Button, IconButton, SearchInput, StatusIndicator } from './ui';
import {
  computeConnectionMinimapMetrics,
  minimapPointToCanvasViewport,
} from '../utils/minimap';

const NODE_HEADER_HEIGHT = 34;
const NODE_BODY_TOP_PAD = 8;
const PORT_ROW_HEIGHT = 24;
const NODE_BOTTOM_PAD = 10;

export function getPortAnchorOffset(node: ConnectionNode, portId: string, direction: 'input' | 'output'): {
  dx: number;
  dy: number;
} {
  const inputs = node.ports.filter((p) => p.direction === 'input');
  const outputs = node.ports.filter((p) => p.direction === 'output');
  const list = direction === 'input' ? inputs : outputs;
  const idx = Math.max(0, list.findIndex((p) => p.portId === portId));
  return {
    dx: direction === 'input' ? 0 : node.width,
    dy: NODE_HEADER_HEIGHT + NODE_BODY_TOP_PAD + idx * PORT_ROW_HEIGHT + PORT_ROW_HEIGHT / 2,
  };
}

export function computeNodeRenderedHeight(node: ConnectionNode): number {
  const inCount = node.ports.filter((p) => p.direction === 'input').length;
  const outCount = node.ports.filter((p) => p.direction === 'output').length;
  const rows = Math.max(1, inCount, outCount);
  return NODE_HEADER_HEIGHT + NODE_BODY_TOP_PAD + rows * PORT_ROW_HEIGHT + NODE_BOTTOM_PAD;
}

interface PendingWireState {
  sourceNodeId: string;
  sourcePortId: string;
  sourceDataType: PortDefinition['dataType'];
  startX: number;
  startY: number;
  currX: number;
  currY: number;
  dragMoved: boolean;
}

export interface ConnectionEditorViewProps {
  graph: ProjectConnectionGraph;
  workspaceWidgets: Record<string, WidgetInstance>;
  templates: ConnectionTemplate[];
  nodeInputs: Record<string, Record<string, unknown>>;
  nodeOutputs: Record<string, Record<string, unknown>>;
  logs: ConnectionExecutionLogEntry[];
  errors: ConnectionErrorRecord[];
  embedded?: boolean;
  onUpdateGraph: (nextGraph: ProjectConnectionGraph) => void;
  onTestNodeOutput: (nodeId: string, portId: string, samplePayload: unknown) => void;
  onApplyTemplate: (template: ConnectionTemplate, autoAddMissing: boolean, replaceExisting: boolean) => void;
  onSaveTemplates: (updater: (prev: ConnectionTemplate[]) => ConnectionTemplate[]) => void;
  onClearLogsAndErrors: () => void;
  onSaveProjectNow?: () => void;
  onClose?: () => void;
  onNotice: (kind: 'ok' | 'err', text: string) => void;
}

export function ConnectionEditorView({
  graph,
  workspaceWidgets,
  templates,
  nodeInputs,
  nodeOutputs,
  logs,
  errors,
  embedded = false,
  onUpdateGraph,
  onTestNodeOutput,
  onApplyTemplate,
  onSaveTemplates,
  onClearLogsAndErrors,
  onSaveProjectNow,
  onClose,
  onNotice,
}: ConnectionEditorViewProps) {
  const safeGraph = graph || createDefaultConnectionGraph();
  const [history, setHistory] = useState<GraphHistoryStack>(() => createGraphHistory(safeGraph));

  // Sync external updates (e.g. from template application or live execution counters) into present without wiping history unnecessarily
  useEffect(() => {
    setHistory((prev) => (prev.present === safeGraph ? prev : { ...prev, present: safeGraph }));
  }, [safeGraph]);

  const currentGraph = history.present;

  const commitGraph = useCallback(
    (next: ProjectConnectionGraph, recordHistory = true) => {
      if (recordHistory) {
        setHistory((prev) => pushGraphHistory(prev, next));
      } else {
        setHistory((prev) => ({ ...prev, present: next }));
      }
      onUpdateGraph(next);
    },
    [onUpdateGraph]
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const nextStack = undoGraphHistory(prev);
      onUpdateGraph(nextStack.present);
      return nextStack;
    });
  }, [onUpdateGraph]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const nextStack = redoGraphHistory(prev);
      onUpdateGraph(nextStack.present);
      return nextStack;
    });
  }, [onUpdateGraph]);

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<RightPanelTabId>('inspector');
  const [showLeftLib, setShowLeftLib] = useState(!embedded);
  const [showRightPanel, setShowRightPanel] = useState(!embedded);
  const [nodeSearch, setNodeSearch] = useState('');
  const [wireErrorBanner, setWireErrorBanner] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  const [pendingWire, setPendingWire] = useState<PendingWireState | null>(null);
  const [hoveredPort, setHoveredPort] = useState<{
    nodeId: string;
    port: PortDefinition;
    x: number;
    y: number;
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 600 });
  const minimapDragRef = useRef(false);
  const dragNodeRef = useRef<{
    nodeId: string;
    startMouseX: number;
    startMouseY: number;
    origX: number;
    origY: number;
    snapshotBeforeDrag: ProjectConnectionGraph;
    moved: boolean;
  } | null>(null);
  const panDragRef = useRef<{
    startMouseX: number;
    startMouseY: number;
    origVpX: number;
    origVpY: number;
  } | null>(null);

  const primarySelectedNodeId = selectedNodeIds[0] || null;
  const nodeMap = useMemo(() => new Map(currentGraph.nodes.map((n) => [n.nodeId, n])), [currentGraph.nodes]);
  const widgetList = useMemo(() => Object.values(workspaceWidgets), [workspaceWidgets]);

  const matchedNodeIds = useMemo(() => {
    const q = nodeSearch.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      currentGraph.nodes
        .filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            String(n.widgetType || n.subKind || '').toLowerCase().includes(q) ||
            n.ports.some((p) => p.name.toLowerCase().includes(q) || p.dataType.toLowerCase().includes(q))
        )
        .map((n) => n.nodeId)
    );
  }, [currentGraph.nodes, nodeSearch]);

  const toWorldCoords = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const { x: vpX, y: vpY, zoom } = currentGraph.viewport;
      return {
        x: (clientX - rect.left - vpX) / zoom,
        y: (clientY - rect.top - vpY) / zoom,
      };
    },
    [currentGraph.viewport]
  );

  // Global mouse move & up handlers for dragging nodes, panning canvas, and wiring ports
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (dragNodeRef.current) {
        const drag = dragNodeRef.current;
        const zoom = currentGraph.viewport.zoom || 1;
        const dx = (e.clientX - drag.startMouseX) / zoom;
        const dy = (e.clientY - drag.startMouseY) / zoom;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
        const nextGraph = updateNodeInGraph(currentGraph, drag.nodeId, (n) => ({
          ...n,
          x: Math.round(drag.origX + dx),
          y: Math.round(drag.origY + dy),
        }));
        commitGraph(nextGraph, false);
        return;
      }

      if (panDragRef.current) {
        const pan = panDragRef.current;
        const dx = e.clientX - pan.startMouseX;
        const dy = e.clientY - pan.startMouseY;
        commitGraph(
          {
            ...currentGraph,
            viewport: {
              ...currentGraph.viewport,
              x: Math.round(pan.origVpX + dx),
              y: Math.round(pan.origVpY + dy),
            },
          },
          false
        );
        return;
      }

      if (minimapDragRef.current && minimapRef.current) {
        const rect = minimapRef.current.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
        const nextVp = minimapPointToCanvasViewport({
          relX,
          relY,
          metrics: minimapMetrics,
          canvasWidth: canvasSize.width,
          canvasHeight: canvasSize.height,
          zoom: currentGraph.viewport.zoom || 1,
        });
        commitGraph(
          {
            ...currentGraph,
            viewport: {
              ...currentGraph.viewport,
              x: nextVp.x,
              y: nextVp.y,
            },
          },
          false
        );
        return;
      }

      if (pendingWire) {
        const world = toWorldCoords(e.clientX, e.clientY);
        setPendingWire((prev) =>
          prev
            ? {
                ...prev,
                currX: world.x,
                currY: world.y,
                dragMoved:
                  prev.dragMoved ||
                  Math.abs(world.x - prev.startX) > 8 ||
                  Math.abs(world.y - prev.startY) > 8,
              }
            : null
        );
      }
    };

    const onMouseUp = () => {
      if (dragNodeRef.current) {
        const drag = dragNodeRef.current;
        dragNodeRef.current = null;
        if (drag.moved) {
          setHistory((prev) => ({
            past: [...prev.past.slice(-49), drag.snapshotBeforeDrag],
            present: currentGraph,
            future: [],
          }));
          onUpdateGraph(currentGraph);
        }
      }
      if (panDragRef.current) {
        panDragRef.current = null;
      }
      if (minimapDragRef.current) {
        minimapDragRef.current = false;
      }
      if (pendingWire && pendingWire.dragMoved) {
        // Released outside any input port: cancel drag wire cleanly
        setPendingWire(null);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [canvasSize.height, canvasSize.width, commitGraph, currentGraph, onUpdateGraph, pendingWire, toWorldCoords]);

  // Scoped Connection Editor keyboard shortcuts (respecting text inputs)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        setSpacePressed(true);
      }
      if (e.key === 'Escape') {
        if (pendingWire) {
          setPendingWire(null);
          return;
        }
        setSelectedNodeIds([]);
        setSelectedConnectionId(null);
        setWireErrorBanner(null);
        return;
      }
      if (isTypingTarget(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        handleUndo();
      } else if (mod && ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')) {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedNodeIds(currentGraph.nodes.map((n) => n.nodeId));
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        onSaveProjectNow?.();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedConnectionId) {
          e.preventDefault();
          commitGraph(removeConnection(currentGraph, selectedConnectionId), true);
          setSelectedConnectionId(null);
        } else if (selectedNodeIds.length > 0) {
          e.preventDefault();
          let next = currentGraph;
          for (const nid of selectedNodeIds) {
            next = removeNodeFromGraph(next, nid);
          }
          commitGraph(next, true);
          setSelectedNodeIds([]);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    commitGraph,
    currentGraph,
    handleRedo,
    handleUndo,
    onSaveProjectNow,
    pendingWire,
    selectedConnectionId,
    selectedNodeIds,
  ]);

  const setZoom = useCallback(
    (nextZoomRaw: number, anchorClientX?: number, anchorClientY?: number) => {
      const nextZoom = Math.max(0.3, Math.min(2.2, Number(nextZoomRaw.toFixed(2))));
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || anchorClientX === undefined || anchorClientY === undefined) {
        commitGraph(
          { ...currentGraph, viewport: { ...currentGraph.viewport, zoom: nextZoom } },
          false
        );
        return;
      }
      const prevZoom = currentGraph.viewport.zoom || 1;
      const mouseX = anchorClientX - rect.left;
      const mouseY = anchorClientY - rect.top;
      const worldX = (mouseX - currentGraph.viewport.x) / prevZoom;
      const worldY = (mouseY - currentGraph.viewport.y) / prevZoom;
      commitGraph(
        {
          ...currentGraph,
          viewport: {
            zoom: nextZoom,
            x: Math.round(mouseX - worldX * nextZoom),
            y: Math.round(mouseY - worldY * nextZoom),
          },
        },
        false
      );
    },
    [commitGraph, currentGraph]
  );

  const handleAddWorkspaceWidgetNode = (widget: WidgetInstance) => {
    const existing = currentGraph.nodes.find((n) => n.widgetId === widget.id);
    if (existing) {
      setSelectedNodeIds([existing.nodeId]);
      setSelectedConnectionId(null);
      commitGraph(
        {
          ...currentGraph,
          viewport: {
            ...currentGraph.viewport,
            x: Math.round(120 - existing.x * currentGraph.viewport.zoom),
            y: Math.round(100 - existing.y * currentGraph.viewport.zoom),
          },
        },
        false
      );
      return;
    }
    const offset = currentGraph.nodes.length * 28;
    const node = createWidgetConnectionNode(widget, 80 + (offset % 240), 80 + (offset % 180));
    commitGraph(addNodeToGraph(currentGraph, node), true);
    setSelectedNodeIds([node.nodeId]);
    setSelectedConnectionId(null);
  };

  const handleCompleteWire = (targetNode: ConnectionNode, targetPort: PortDefinition) => {
    if (!pendingWire) return;
    if (targetPort.direction !== 'input') return;

    const result = addConnection(currentGraph, {
      sourceNodeId: pendingWire.sourceNodeId,
      sourcePortId: pendingWire.sourcePortId,
      targetNodeId: targetNode.nodeId,
      targetPortId: targetPort.portId,
    });
    setPendingWire(null);

    if (!result.ok) {
      setWireErrorBanner(result.error);
      onNotice('err', result.error);
      return;
    }

    setWireErrorBanner(null);
    commitGraph(result.graph, true);
    setSelectedConnectionId(result.connection.connectionId);
    setSelectedNodeIds([]);
    if (result.warning) {
      onNotice('ok', result.warning);
    }
  };

  const nextSpawnCoords = () => {
    const count = currentGraph.nodes.length;
    return {
      x: Math.round((160 + (count % 4) * 260 - currentGraph.viewport.x) / (currentGraph.viewport.zoom || 1)),
      y: Math.round((100 + Math.floor(count / 4) * 180 - currentGraph.viewport.y) / (currentGraph.viewport.zoom || 1)),
    };
  };

  // Observe canvas dimensions so minimap viewport indicator stays accurate
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const syncSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCanvasSize({ width: Math.round(r.width), height: Math.round(r.height) });
      }
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Minimap bounds & live viewport projection
  const minimapMetrics = useMemo(
    () =>
      computeConnectionMinimapMetrics({
        nodes: currentGraph.nodes,
        getNodeHeight: computeNodeRenderedHeight,
        canvasWidth: canvasSize.width,
        canvasHeight: canvasSize.height,
        viewport: currentGraph.viewport,
        minimapWidth: 204,
        minimapHeight: 136,
      }),
    [canvasSize.height, canvasSize.width, currentGraph.nodes, currentGraph.viewport]
  );

  return (
    <div
      data-testid="connection-editor-root"
      className={`${embedded ? 'h-full w-full' : 'fixed inset-0 z-40 h-dvh w-screen'} flex flex-col overflow-hidden select-none`}
      style={{ backgroundColor: 'var(--yuzu-bg)', color: 'var(--yuzu-text)' }}
    >
      {/* Top Toolbar */}
      <header
        className="h-11 px-3 border-b flex items-center justify-between gap-2 shrink-0 overflow-x-auto"
        style={{ backgroundColor: 'var(--yuzu-header-bg)', borderColor: 'var(--yuzu-border)' }}
      >
        <div className="flex items-center gap-2 shrink-0">
          {!embedded && onClose && (
            <Button size="xs" variant="secondary" onClick={onClose}>
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Workspace
            </Button>
          )}
          <div className="flex items-center gap-1.5 font-display font-bold text-xs">
            <Workflow className="w-4 h-4" style={{ color: 'var(--yuzu-accent)' }} />
            <span>Widget Connection Editor</span>
          </div>
          <StatusIndicator tone="neutral" label={`${currentGraph.nodes.length} nodes · ${currentGraph.connections.length} links`} />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <SearchInput
            value={nodeSearch}
            onChange={setNodeSearch}
            placeholder="Find node or port..."
            ariaLabel="Search nodes and ports"
            className="w-44"
          />

          <IconButton
            size="xs"
            label="Undo (Ctrl+Z)"
            disabled={history.past.length === 0}
            onClick={handleUndo}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </IconButton>
          <IconButton
            size="xs"
            label="Redo (Ctrl+Shift+Z)"
            disabled={history.future.length === 0}
            onClick={handleRedo}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </IconButton>

          <Button
            size="xs"
            variant="secondary"
            onClick={() => commitGraph(autoLayoutConnectionNodes(currentGraph), true)}
            title="Auto-arrange nodes topologically"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Auto Layout</span>
          </Button>

          <div className="flex items-center border" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}>
            <IconButton size="xs" label="Zoom Out" onClick={() => setZoom(currentGraph.viewport.zoom - 0.15)}>
              <Minus className="w-3 h-3" />
            </IconButton>
            <span className="px-1.5 font-mono text-[11px] tabular-nums">
              {Math.round(currentGraph.viewport.zoom * 100)}%
            </span>
            <IconButton size="xs" label="Zoom In" onClick={() => setZoom(currentGraph.viewport.zoom + 0.15)}>
              <Plus className="w-3 h-3" />
            </IconButton>
            <IconButton
              size="xs"
              label="Reset Viewport"
              onClick={() => commitGraph({ ...currentGraph, viewport: { x: 0, y: 0, zoom: 1 } }, false)}
            >
              <Maximize2 className="w-3 h-3" />
            </IconButton>
          </div>

          <IconButton
            size="xs"
            active={showLeftLib}
            label="Toggle Node Library"
            onClick={() => setShowLeftLib((v) => !v)}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </IconButton>
          <IconButton
            size="xs"
            active={showRightPanel}
            label="Toggle Inspector Panel"
            onClick={() => setShowRightPanel((v) => !v)}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </IconButton>

          {onSaveProjectNow && (
            <Button size="xs" variant="primary" onClick={onSaveProjectNow}>
              <Save className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save</span>
            </Button>
          )}
        </div>
      </header>

      {/* Main 3-Column Editor Area */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Left Node Palette */}
        {showLeftLib && (
          <aside
            aria-label="Connectable Nodes Library"
            className="w-60 shrink-0 border-r overflow-y-auto p-2.5 space-y-3 text-xs"
            style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
          >
            {/* Workspace Widgets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                  Workspace Widgets ({widgetList.length})
                </span>
                {widgetList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      let next = currentGraph;
                      widgetList.forEach((w, idx) => {
                        if (!next.nodes.some((n) => n.widgetId === w.id)) {
                          next = addNodeToGraph(
                            next,
                            createWidgetConnectionNode(w, 60 + (idx % 3) * 290, 60 + Math.floor(idx / 3) * 220)
                          );
                        }
                      });
                      commitGraph(next, true);
                    }}
                    className="text-[10px] underline cursor-pointer"
                    style={{ color: 'var(--yuzu-accent)' }}
                  >
                    Add All
                  </button>
                )}
              </div>
              {widgetList.length === 0 ? (
                <div className="p-2 border text-[11px]" style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-text-muted)' }}>
                  No widgets placed in workspace yet. Add widgets or apply a Workflow Template.
                </div>
              ) : (
                <div className="space-y-1">
                  {widgetList.map((w) => {
                    const alreadyPlaced = currentGraph.nodes.some((n) => n.widgetId === w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => handleAddWorkspaceWidgetNode(w)}
                        className="w-full px-2 py-1.5 border text-left flex items-center justify-between gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                        style={{
                          borderColor: alreadyPlaced ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                          backgroundColor: 'var(--yuzu-bg)',
                        }}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <IconResolver name={w.appearance.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--yuzu-accent)' }} />
                          <span className="truncate font-medium">{w.appearance.title}</span>
                        </span>
                        <span className="text-[10px] shrink-0" style={{ color: 'var(--yuzu-text-muted)' }}>
                          {alreadyPlaced ? 'Focus' : '+ Add'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Transform Nodes (8) */}
            <div className="space-y-1">
              <div className="font-semibold text-[11px] flex items-center gap-1" style={{ color: 'var(--yuzu-text-muted)' }}>
                <Cpu className="w-3 h-3" />
                Transforms ({TRANSFORM_NODE_CATALOG.length})
              </div>
              {TRANSFORM_NODE_CATALOG.map((tf) => (
                <button
                  key={tf.kind}
                  type="button"
                  title={tf.description}
                  onClick={() => {
                    const pos = nextSpawnCoords();
                    const node = createTransformConnectionNode(tf.kind, tf.name, pos.x, pos.y, tf.defaultConfig);
                    commitGraph(addNodeToGraph(currentGraph, node), true);
                    setSelectedNodeIds([node.nodeId]);
                    setSelectedConnectionId(null);
                  }}
                  className="w-full px-2 py-1 border text-left flex items-center justify-between gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  <span className="truncate">{tf.name}</span>
                  <Plus className="w-3 h-3 opacity-60 shrink-0" />
                </button>
              ))}
            </div>

            {/* Logic & Condition Nodes (8) */}
            <div className="space-y-1">
              <div className="font-semibold text-[11px] flex items-center gap-1" style={{ color: 'var(--yuzu-text-muted)' }}>
                <GitBranch className="w-3 h-3" />
                Logic & Conditions ({LOGIC_NODE_CATALOG.length})
              </div>
              {LOGIC_NODE_CATALOG.map((lg) => (
                <button
                  key={lg.kind}
                  type="button"
                  title={lg.description}
                  onClick={() => {
                    const pos = nextSpawnCoords();
                    const node = createLogicConnectionNode(lg.kind, lg.name, pos.x, pos.y, lg.defaultConfig);
                    commitGraph(addNodeToGraph(currentGraph, node), true);
                    setSelectedNodeIds([node.nodeId]);
                    setSelectedConnectionId(null);
                  }}
                  className="w-full px-2 py-1 border text-left flex items-center justify-between gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  <span className="truncate">{lg.name}</span>
                  <Plus className="w-3 h-3 opacity-60 shrink-0" />
                </button>
              ))}
            </div>

            {/* Utility Nodes (2) */}
            <div className="space-y-1">
              <div className="font-semibold text-[11px] flex items-center gap-1" style={{ color: 'var(--yuzu-text-muted)' }}>
                <Layers className="w-3 h-3" />
                Workflow Utilities ({UTILITY_NODE_CATALOG.length})
              </div>
              {UTILITY_NODE_CATALOG.map((ut) => (
                <button
                  key={ut.kind}
                  type="button"
                  title={ut.description}
                  onClick={() => {
                    const pos = nextSpawnCoords();
                    const node = createUtilityConnectionNode(ut.kind, ut.name, pos.x, pos.y, ut.defaultConfig);
                    commitGraph(addNodeToGraph(currentGraph, node), true);
                    setSelectedNodeIds([node.nodeId]);
                    setSelectedConnectionId(null);
                  }}
                  className="w-full px-2 py-1 border text-left flex items-center justify-between gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  <span className="truncate">{ut.name}</span>
                  <Plus className="w-3 h-3 opacity-60 shrink-0" />
                </button>
              ))}
            </div>
          </aside>
        )}

        {/* Center Node Canvas */}
        <div
          ref={canvasRef}
          data-testid="connection-canvas"
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.1 : -0.1;
            setZoom(currentGraph.viewport.zoom + delta, e.clientX, e.clientY);
          }}
          onMouseDown={(e) => {
            const target = e.target as HTMLElement;
            const isBlankCanvas =
              target === canvasRef.current ||
              target.dataset.canvasBg === 'true' ||
              spacePressed;
            if (!isBlankCanvas) return;

            if (pendingWire) {
              setPendingWire(null);
            }
            if (!spacePressed) {
              setSelectedNodeIds([]);
              setSelectedConnectionId(null);
            }
            panDragRef.current = {
              startMouseX: e.clientX,
              startMouseY: e.clientY,
              origVpX: currentGraph.viewport.x,
              origVpY: currentGraph.viewport.y,
            };
          }}
          className="flex-1 min-w-0 min-h-0 relative overflow-hidden"
          style={{
            cursor: panDragRef.current || spacePressed ? 'grabbing' : pendingWire ? 'crosshair' : 'default',
            backgroundColor: 'var(--yuzu-bg)',
            backgroundImage:
              'radial-gradient(circle, var(--yuzu-border) 1px, transparent 1px)',
            backgroundSize: `${Math.round(24 * currentGraph.viewport.zoom)}px ${Math.round(24 * currentGraph.viewport.zoom)}px`,
            backgroundPosition: `${currentGraph.viewport.x}px ${currentGraph.viewport.y}px`,
          }}
        >
          {/* Canvas Top Status / Rejection Banner */}
          {wireErrorBanner && (
            <div
              role="alert"
              className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 border flex items-center gap-2 text-xs shadow-lg"
              style={{
                backgroundColor: 'var(--yuzu-red-soft)',
                borderColor: 'var(--yuzu-red)',
                color: 'var(--yuzu-red)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{wireErrorBanner}</span>
              <button
                type="button"
                onClick={() => setWireErrorBanner(null)}
                className="underline ml-2 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {pendingWire && (
            <div
              className="absolute top-3 left-3 z-20 px-2.5 py-1 border text-[11px] font-medium shadow-sm"
              style={{
                backgroundColor: 'var(--yuzu-accent-soft)',
                borderColor: 'var(--yuzu-accent)',
                color: 'var(--yuzu-text)',
              }}
            >
              Connecting <strong>{pendingWire.sourceDataType}</strong> output — click or drop on a highlighted input port (Esc to cancel)
            </div>
          )}

          {/* Empty State Helper */}
          {currentGraph.nodes.length === 0 && (
            <div
              data-canvas-bg="true"
              className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none"
            >
              <div
                className="p-5 border max-w-md space-y-2 pointer-events-auto"
                style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
              >
                <Workflow className="w-7 h-7 mx-auto" style={{ color: 'var(--yuzu-accent)' }} />
                <div className="font-display font-bold text-sm">Build Your Widget Automation Graph</div>
                <p className="text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
                  Add widgets, transforms, or logic gates from the left palette, or apply one of the 5 built-in Workflow Templates.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      setShowRightPanel(true);
                      setRightTab('templates');
                    }}
                  >
                    Browse Workflow Templates
                  </Button>
                  {widgetList.length > 0 && (
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        let next = currentGraph;
                        widgetList.forEach((w, idx) => {
                          next = addNodeToGraph(
                            next,
                            createWidgetConnectionNode(w, 60 + (idx % 3) * 290, 60 + Math.floor(idx / 3) * 220)
                          );
                        });
                        commitGraph(next, true);
                      }}
                    >
                      Import Workspace Widgets ({widgetList.length})
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Transformed World Layer */}
          <div
            data-canvas-bg="true"
            className="absolute inset-0 origin-top-left"
            style={{
              transform: `translate(${currentGraph.viewport.x}px, ${currentGraph.viewport.y}px) scale(${currentGraph.viewport.zoom})`,
            }}
          >
            {/* SVG Connections Layer */}
            <svg
              className="overflow-visible pointer-events-none"
              style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1 }}
            >
              {currentGraph.connections.map((conn) => {
                const srcNode = nodeMap.get(conn.sourceNodeId);
                const tgtNode = nodeMap.get(conn.targetNodeId);
                if (!srcNode || !tgtNode) return null;
                const srcAnchor = getPortAnchorOffset(srcNode, conn.sourcePortId, 'output');
                const tgtAnchor = getPortAnchorOffset(tgtNode, conn.targetPortId, 'input');
                const x1 = srcNode.x + srcAnchor.dx;
                const y1 = srcNode.y + srcAnchor.dy;
                const x2 = tgtNode.x + tgtAnchor.dx;
                const y2 = tgtNode.y + tgtAnchor.dy;
                const dist = Math.max(50, Math.abs(x2 - x1) * 0.5);
                const pathD = `M ${x1} ${y1} C ${x1 + dist} ${y1}, ${x2 - dist} ${y2}, ${x2} ${y2}`;

                const srcPort = srcNode.ports.find((p) => p.portId === conn.sourcePortId);
                const typeColor = getPortTypeMeta(srcPort?.dataType || 'any').color;
                const isSelected = selectedConnectionId === conn.connectionId;
                const strokeColor = conn.metadata.lastError
                  ? '#DC2626'
                  : isSelected
                  ? 'var(--yuzu-accent)'
                  : !conn.enabled
                  ? '#9CA3AF'
                  : typeColor;

                const midX = (x1 + x2) / 2;
                const midY = (y1 + y2) / 2;

                return (
                  <g key={conn.connectionId} className="pointer-events-auto">
                    <path
                      d={pathD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedConnectionId(conn.connectionId);
                        setSelectedNodeIds([]);
                        setRightTab('inspector');
                      }}
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 3.5 : 2.25}
                      strokeDasharray={conn.paused || !conn.enabled ? '6 4' : undefined}
                      opacity={conn.enabled ? 1 : 0.45}
                      className="pointer-events-none"
                    />
                    {(conn.metadata.label || isSelected) && (
                      <g transform={`translate(${midX}, ${midY})`}>
                        <rect
                          x={-54}
                          y={-11}
                          width={108}
                          height={22}
                          fill="var(--yuzu-surface)"
                          stroke={isSelected ? 'var(--yuzu-accent)' : 'var(--yuzu-border)'}
                          strokeWidth={1}
                        />
                        <text
                          x={0}
                          y={4}
                          textAnchor="middle"
                          fontSize={10}
                          fill="var(--yuzu-text)"
                          className="font-mono pointer-events-none"
                        >
                          {(conn.metadata.label || srcPort?.name || 'Link').slice(0, 16)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Active Pending Wire Preview */}
              {pendingWire && (
                <path
                  d={`M ${pendingWire.startX} ${pendingWire.startY} C ${
                    pendingWire.startX + Math.max(45, Math.abs(pendingWire.currX - pendingWire.startX) * 0.45)
                  } ${pendingWire.startY}, ${
                    pendingWire.currX - Math.max(45, Math.abs(pendingWire.currX - pendingWire.startX) * 0.45)
                  } ${pendingWire.currY}, ${pendingWire.currX} ${pendingWire.currY}`}
                  fill="none"
                  stroke={getPortTypeMeta(pendingWire.sourceDataType).color}
                  strokeWidth={2.5}
                  strokeDasharray="5 4"
                />
              )}
            </svg>

            {/* Render Graph Nodes */}
            {currentGraph.nodes.map((node) => {
              const inputs = node.ports.filter((p) => p.direction === 'input');
              const outputs = node.ports.filter((p) => p.direction === 'output');
              const rowsCount = Math.max(1, inputs.length, outputs.length);
              const renderedHeight = computeNodeRenderedHeight(node);
              const isSelected = selectedNodeIds.includes(node.nodeId);
              const dimmedBySearch = matchedNodeIds !== null && !matchedNodeIds.has(node.nodeId);
              const catalogMeta = node.widgetType ? getCatalogItem(node.widgetType) : null;

              const headerBadge =
                node.kind === 'widget'
                  ? 'WIDGET'
                  : node.kind === 'transform'
                  ? 'TRANSFORM'
                  : node.kind === 'logic'
                  ? 'LOGIC'
                  : 'UTILITY';

              return (
                <div
                  key={node.nodeId}
                  data-testid={`conn-node-${node.nodeId}`}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setSelectedNodeIds([node.nodeId]);
                    setSelectedConnectionId(null);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelectedNodeIds([node.nodeId]);
                    setSelectedConnectionId(null);
                    setShowRightPanel(true);
                    setRightTab('inspector');
                  }}
                  style={{
                    position: 'absolute',
                    left: node.x,
                    top: node.y,
                    width: node.width,
                    minHeight: renderedHeight,
                    backgroundColor: 'var(--yuzu-surface)',
                    borderColor: isSelected ? 'var(--yuzu-accent)' : 'var(--yuzu-border-strong)',
                    opacity: node.disabled ? 0.55 : dimmedBySearch ? 0.35 : 1,
                    boxShadow: isSelected ? '0 0 0 2px var(--yuzu-accent-soft)' : undefined,
                  }}
                  className="border text-xs"
                >
                  {/* Draggable Node Header */}
                  <div
                    onMouseDown={(e) => {
                      if (e.button !== 0 || spacePressed) return;
                      e.stopPropagation();
                      setSelectedNodeIds([node.nodeId]);
                      setSelectedConnectionId(null);
                      dragNodeRef.current = {
                        nodeId: node.nodeId,
                        startMouseX: e.clientX,
                        startMouseY: e.clientY,
                        origX: node.x,
                        origY: node.y,
                        snapshotBeforeDrag: currentGraph,
                        moved: false,
                      };
                    }}
                    style={{
                      height: NODE_HEADER_HEIGHT,
                      backgroundColor: 'var(--yuzu-header-bg)',
                      borderColor: 'var(--yuzu-border)',
                    }}
                    className="px-2 border-b flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {catalogMeta ? (
                        <IconResolver
                          name={catalogMeta.icon}
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--yuzu-accent)' }}
                        />
                      ) : (
                        <Workflow className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--yuzu-accent)' }} />
                      )}
                      <span className="font-semibold truncate">{node.title}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className="px-1 py-0.2 font-mono text-[9px] font-bold"
                        style={{
                          backgroundColor: 'var(--yuzu-surface-alt)',
                          color: 'var(--yuzu-text-muted)',
                        }}
                      >
                        {headerBadge}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove node ${node.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          commitGraph(removeNodeFromGraph(currentGraph, node.nodeId), true);
                          setSelectedNodeIds((ids) => ids.filter((id) => id !== node.nodeId));
                        }}
                        className="p-0.5 hover:opacity-100 opacity-60 cursor-pointer"
                        style={{ color: 'var(--yuzu-red)' }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Node Ports Grid (Inputs left, Outputs right) */}
                  <div
                    style={{
                      paddingTop: NODE_BODY_TOP_PAD,
                      paddingBottom: NODE_BOTTOM_PAD,
                    }}
                  >
                    {Array.from({ length: rowsCount }).map((_, rowIdx) => {
                      const inPort = inputs[rowIdx];
                      const outPort = outputs[rowIdx];
                      const inMeta = inPort ? getPortTypeMeta(inPort.dataType) : null;
                      const outMeta = outPort ? getPortTypeMeta(outPort.dataType) : null;

                      const isInCompatible =
                        Boolean(pendingWire && inPort) &&
                        pendingWire!.sourceNodeId !== node.nodeId &&
                        inPort!.enabled &&
                        arePortTypesCompatible(pendingWire!.sourceDataType, inPort!.dataType);

                      const isInIncompatible =
                        Boolean(pendingWire && inPort) &&
                        (!inPort!.enabled ||
                          pendingWire!.sourceNodeId === node.nodeId ||
                          !arePortTypesCompatible(pendingWire!.sourceDataType, inPort!.dataType));

                      return (
                        <div
                          key={rowIdx}
                          style={{ height: PORT_ROW_HEIGHT }}
                          className="flex items-center justify-between gap-2 relative"
                        >
                          {/* Input Port (Left) */}
                          {inPort && inMeta ? (
                            <button
                              type="button"
                              aria-label={`Input port ${inPort.name} (${inPort.dataType}) on ${node.title}`}
                              onMouseUp={(e) => {
                                if (!pendingWire) return;
                                e.stopPropagation();
                                handleCompleteWire(node, inPort);
                              }}
                              onClick={(e) => {
                                if (!pendingWire) return;
                                e.stopPropagation();
                                handleCompleteWire(node, inPort);
                              }}
                              onMouseEnter={() => {
                                const anchor = getPortAnchorOffset(node, inPort.portId, 'input');
                                setHoveredPort({
                                  nodeId: node.nodeId,
                                  port: inPort,
                                  x: node.x + anchor.dx,
                                  y: node.y + anchor.dy,
                                });
                              }}
                              onMouseLeave={() => setHoveredPort(null)}
                              className="flex items-center gap-1 min-w-0 text-left pr-1 cursor-pointer group"
                              style={{
                                opacity: isInIncompatible ? 0.35 : inPort.enabled ? 1 : 0.4,
                                backgroundColor: isInCompatible ? 'var(--yuzu-green-soft)' : 'transparent',
                              }}
                            >
                              <span
                                className="w-3 h-3 -ml-1.5 border shrink-0 transition-transform group-hover:scale-110"
                                style={{
                                  backgroundColor: isInCompatible ? '#16A34A' : inMeta.color,
                                  borderColor: isInCompatible ? '#FFFFFF' : 'var(--yuzu-surface)',
                                  boxShadow: isInCompatible ? '0 0 0 2px #16A34A' : undefined,
                                }}
                              />
                              <span
                                className="px-1 font-mono text-[9px] font-bold shrink-0"
                                style={{ backgroundColor: inMeta.color, color: '#fff' }}
                              >
                                {inMeta.shortTag}
                              </span>
                              <span className="truncate text-[11px]">{inPort.name}</span>
                            </button>
                          ) : (
                            <span />
                          )}

                          {/* Output Port (Right) */}
                          {outPort && outMeta ? (
                            <button
                              type="button"
                              aria-label={`Output port ${outPort.name} (${outPort.dataType}) on ${node.title}`}
                              onMouseDown={(e) => {
                                if (e.button !== 0 || !outPort.enabled) return;
                                e.stopPropagation();
                                const anchor = getPortAnchorOffset(node, outPort.portId, 'output');
                                const sx = node.x + anchor.dx;
                                const sy = node.y + anchor.dy;
                                setWireErrorBanner(null);
                                setPendingWire({
                                  sourceNodeId: node.nodeId,
                                  sourcePortId: outPort.portId,
                                  sourceDataType: outPort.dataType,
                                  startX: sx,
                                  startY: sy,
                                  currX: sx,
                                  currY: sy,
                                  dragMoved: false,
                                });
                              }}
                              onMouseEnter={() => {
                                const anchor = getPortAnchorOffset(node, outPort.portId, 'output');
                                setHoveredPort({
                                  nodeId: node.nodeId,
                                  port: outPort,
                                  x: node.x + anchor.dx,
                                  y: node.y + anchor.dy,
                                });
                              }}
                              onMouseLeave={() => setHoveredPort(null)}
                              className="flex items-center gap-1 min-w-0 text-right pl-1 cursor-crosshair group ml-auto"
                              style={{ opacity: outPort.enabled ? 1 : 0.4 }}
                            >
                              <span className="truncate text-[11px]">{outPort.name}</span>
                              <span
                                className="px-1 font-mono text-[9px] font-bold shrink-0"
                                style={{ backgroundColor: outMeta.color, color: '#fff' }}
                              >
                                {outMeta.shortTag}
                              </span>
                              <span
                                className="w-3 h-3 -mr-1.5 border shrink-0 transition-transform group-hover:scale-110"
                                style={{
                                  backgroundColor: outMeta.color,
                                  borderColor: 'var(--yuzu-surface)',
                                }}
                              />
                            </button>
                          ) : (
                            <span />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Hover Port Tooltip */}
            {hoveredPort && (
              <div
                className="pointer-events-none absolute z-30 p-2 border shadow-lg text-[11px] max-w-xs"
                style={{
                  left: hoveredPort.x + 12,
                  top: hoveredPort.y + 12,
                  backgroundColor: 'var(--yuzu-surface)',
                  borderColor: 'var(--yuzu-border-strong)',
                  color: 'var(--yuzu-text)',
                }}
              >
                <div className="font-semibold">
                  {hoveredPort.port.name} ({hoveredPort.port.direction.toUpperCase()})
                </div>
                <div className="font-mono text-[10px]" style={{ color: 'var(--yuzu-accent)' }}>
                  Type: {hoveredPort.port.dataType} · {hoveredPort.port.multipleConnections ? 'Multi-link' : 'Single-link'}
                  {hoveredPort.port.required ? ' · Required' : ''}
                </div>
                {hoveredPort.port.description && (
                  <div className="text-[10px] mt-0.5" style={{ color: 'var(--yuzu-text-muted)' }}>
                    {hoveredPort.port.description}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Interactive Detailed Minimap */}
          <div
            ref={minimapRef}
            className="absolute bottom-3 left-3 z-20 border shadow-md overflow-hidden cursor-crosshair select-none"
            style={{
              width: minimapMetrics.minimapWidth,
              height: minimapMetrics.minimapHeight,
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border-strong)',
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              minimapDragRef.current = true;
              const rect = e.currentTarget.getBoundingClientRect();
              const nextVp = minimapPointToCanvasViewport({
                relX: (e.clientX - rect.left) / Math.max(1, rect.width),
                relY: (e.clientY - rect.top) / Math.max(1, rect.height),
                metrics: minimapMetrics,
                canvasWidth: canvasSize.width,
                canvasHeight: canvasSize.height,
                zoom: currentGraph.viewport.zoom || 1,
              });
              commitGraph(
                {
                  ...currentGraph,
                  viewport: {
                    ...currentGraph.viewport,
                    x: nextVp.x,
                    y: nextVp.y,
                  },
                },
                false
              );
            }}
            title="Minimap (click or drag to navigate)"
            aria-label="Minimap (click or drag to navigate)"
          >
            <svg width={minimapMetrics.minimapWidth} height={minimapMetrics.minimapHeight} className="block">
              <defs>
                <pattern id="minimap-grid-dots" width="12" height="12" patternUnits="userSpaceOnUse">
                  <circle cx="1.5" cy="1.5" r="0.8" fill="var(--yuzu-border-strong)" opacity="0.45" />
                </pattern>
              </defs>
              <rect
                x={0}
                y={0}
                width={minimapMetrics.minimapWidth}
                height={minimapMetrics.minimapHeight}
                fill="url(#minimap-grid-dots)"
              />

              {/* Mini Connection Wires */}
              {currentGraph.connections.map((conn) => {
                const src = nodeMap.get(conn.sourceNodeId);
                const tgt = nodeMap.get(conn.targetNodeId);
                if (!src || !tgt) return null;
                const srcOff = getPortAnchorOffset(src, conn.sourcePortId, 'output');
                const tgtOff = getPortAnchorOffset(tgt, conn.targetPortId, 'input');
                const sx =
                  ((src.x + srcOff.dx - minimapMetrics.minX) / minimapMetrics.width) *
                  minimapMetrics.minimapWidth;
                const sy =
                  ((src.y + srcOff.dy - minimapMetrics.minY) / minimapMetrics.height) *
                  minimapMetrics.minimapHeight;
                const tx =
                  ((tgt.x + tgtOff.dx - minimapMetrics.minX) / minimapMetrics.width) *
                  minimapMetrics.minimapWidth;
                const ty =
                  ((tgt.y + tgtOff.dy - minimapMetrics.minY) / minimapMetrics.height) *
                  minimapMetrics.minimapHeight;
                const ctrl = Math.max(8, Math.abs(tx - sx) * 0.4);
                const srcPort = src.ports.find((p) => p.portId === conn.sourcePortId);
                const meta = getPortTypeMeta(srcPort?.dataType || 'any');
                const isSelected = selectedConnectionId === conn.connectionId;
                return (
                  <path
                    key={`mini-wire-${conn.connectionId}`}
                    d={`M ${sx} ${sy} C ${sx + ctrl} ${sy}, ${tx - ctrl} ${ty}, ${tx} ${ty}`}
                    fill="none"
                    stroke={conn.metadata.lastError ? 'var(--yuzu-red)' : meta.color}
                    strokeWidth={isSelected ? 2 : 1.15}
                    strokeDasharray={conn.enabled ? undefined : '2 2'}
                    opacity={conn.enabled ? (isSelected ? 1 : 0.8) : 0.35}
                  />
                );
              })}

              {/* Mini Node Cards */}
              {currentGraph.nodes.map((n) => {
                const nx =
                  ((n.x - minimapMetrics.minX) / minimapMetrics.width) * minimapMetrics.minimapWidth;
                const ny =
                  ((n.y - minimapMetrics.minY) / minimapMetrics.height) * minimapMetrics.minimapHeight;
                const nw = Math.max(12, (n.width / minimapMetrics.width) * minimapMetrics.minimapWidth);
                const nh = Math.max(
                  10,
                  (computeNodeRenderedHeight(n) / minimapMetrics.height) * minimapMetrics.minimapHeight
                );
                const isSelected = selectedNodeIds.includes(n.nodeId);
                const hasError = errors.some((er) => er.nodeId === n.nodeId);
                const headerColor = hasError
                  ? 'var(--yuzu-red)'
                  : n.kind === 'widget'
                  ? 'var(--yuzu-accent)'
                  : n.kind === 'transform'
                  ? '#0891B2'
                  : n.kind === 'logic'
                  ? '#7C3AED'
                  : '#16A34A';
                const inPorts = n.ports.filter((p) => p.direction === 'input');
                const outPorts = n.ports.filter((p) => p.direction === 'output');

                return (
                  <g key={`mini-node-${n.nodeId}`} opacity={n.disabled ? 0.45 : 1}>
                    <rect
                      x={nx}
                      y={ny}
                      width={nw}
                      height={nh}
                      fill="var(--yuzu-bg)"
                      stroke={isSelected ? 'var(--yuzu-accent)' : 'var(--yuzu-border-strong)'}
                      strokeWidth={isSelected ? 1.5 : 0.75}
                    />
                    <rect x={nx} y={ny} width={nw} height={Math.min(4, nh * 0.28)} fill={headerColor} />
                    {nw >= 20 && nh >= 12 && (
                      <text
                        x={nx + 2.5}
                        y={ny + Math.min(11, nh * 0.65)}
                        fontSize={6.5}
                        fontWeight={600}
                        fill="var(--yuzu-text)"
                        style={{ pointerEvents: 'none' }}
                      >
                        {n.title.length > Math.max(3, Math.floor(nw / 4.2))
                          ? `${n.title.slice(0, Math.max(2, Math.floor(nw / 4.2) - 1))}…`
                          : n.title}
                      </text>
                    )}
                    {inPorts.slice(0, 4).map((p, idx) => (
                      <circle
                        key={`mini-in-${p.portId}`}
                        cx={nx}
                        cy={ny + 5 + ((idx + 1) / (Math.min(4, inPorts.length) + 1)) * Math.max(4, nh - 6)}
                        r={1.3}
                        fill={getPortTypeMeta(p.dataType).color}
                      />
                    ))}
                    {outPorts.slice(0, 4).map((p, idx) => (
                      <circle
                        key={`mini-out-${p.portId}`}
                        cx={nx + nw}
                        cy={ny + 5 + ((idx + 1) / (Math.min(4, outPorts.length) + 1)) * Math.max(4, nh - 6)}
                        r={1.3}
                        fill={getPortTypeMeta(p.dataType).color}
                      />
                    ))}
                  </g>
                );
              })}

              {/* Current Viewport Frame */}
              <rect
                x={minimapMetrics.viewportRect.x}
                y={minimapMetrics.viewportRect.y}
                width={minimapMetrics.viewportRect.width}
                height={minimapMetrics.viewportRect.height}
                fill="var(--yuzu-accent)"
                fillOpacity={0.09}
                stroke="var(--yuzu-accent)"
                strokeWidth={1.35}
              />
            </svg>
            <div
              className="pointer-events-none absolute bottom-0.5 right-1 px-1 text-[9px] font-mono font-semibold"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                color: 'var(--yuzu-text-muted)',
              }}
            >
              {Math.round((currentGraph.viewport.zoom || 1) * 100)}%
            </div>
          </div>

          {/* Selected Connection Quick Actions Hint */}
          {selectedConnHasError(currentGraph, selectedConnectionId) && (
            <div
              className="absolute bottom-3 right-3 z-20 px-2.5 py-1 border text-[11px]"
              style={{
                backgroundColor: 'var(--yuzu-red-soft)',
                borderColor: 'var(--yuzu-red)',
                color: 'var(--yuzu-red)',
              }}
            >
              Connection error detected — open Inspector tab for details.
            </div>
          )}
        </div>

        {/* Right Inspector / Manager / Templates / Logs */}
        {showRightPanel && (
          <ConnectionInspectorAndManager
            activeTab={rightTab}
            onTabChange={setRightTab}
            graph={currentGraph}
            workspaceWidgets={workspaceWidgets}
            templates={templates}
            selectedNodeId={primarySelectedNodeId}
            selectedConnectionId={selectedConnectionId}
            nodeInputs={nodeInputs}
            nodeOutputs={nodeOutputs}
            logs={logs}
            errors={errors}
            onSelectNode={(nid) => setSelectedNodeIds(nid ? [nid] : [])}
            onSelectConnection={setSelectedConnectionId}
            onCommitGraph={commitGraph}
            onTestNodeOutput={onTestNodeOutput}
            onApplyTemplate={onApplyTemplate}
            onSaveTemplates={onSaveTemplates}
            onClearLogsAndErrors={onClearLogsAndErrors}
            onNotice={onNotice}
          />
        )}
      </div>
    </div>
  );
}

function selectedConnHasError(graph: ProjectConnectionGraph, connId: string | null): boolean {
  if (!connId) return false;
  const found = graph.connections.find((c) => c.connectionId === connId);
  return Boolean(found?.metadata.lastError);
}

// Keep unused validateConnection reference clean for external diagnostic callers
export { validateConnection };
