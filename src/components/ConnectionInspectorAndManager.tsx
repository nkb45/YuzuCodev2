import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { getCatalogItem } from '../data/catalog';
import { getPortTypeMeta, PORT_TYPE_META } from '../data/connectionCatalog';
import {
  BuiltInPortDataType,
  ConnectionErrorRecord,
  ConnectionExecutionLogEntry,
  ConnectionNode,
  ConnectionTemplate,
  PortDataType,
  PortDefinition,
  ProjectConnectionGraph,
  WidgetConnection,
  WidgetInstance,
  WidgetTypeId,
} from '../types';
import {
  addCustomDataType,
  addPortToNode,
  createTemplateFromGraph,
  findMissingWidgetTypesForTemplate,
  formatScalarForDisplay,
  removeConnection,
  removeNodeFromGraph,
  removePortFromNode,
  serializeTemplateJson,
  toggleConnectionEnabled,
  toggleConnectionPaused,
  updateConnection,
  updateNodeInGraph,
  validateEntireGraph,
  validateTemplateImportJson,
} from '../utils/connectionEngine';
import { Button, Checkbox, IconButton, Input, SearchInput, Select, StatusIndicator, Textarea } from './ui';

export type RightPanelTabId = 'inspector' | 'connections' | 'templates' | 'logs';

interface ConnectionInspectorAndManagerProps {
  activeTab: RightPanelTabId;
  onTabChange: (tab: RightPanelTabId) => void;
  graph: ProjectConnectionGraph;
  workspaceWidgets: Record<string, WidgetInstance>;
  templates: ConnectionTemplate[];
  selectedNodeId: string | null;
  selectedConnectionId: string | null;
  nodeInputs: Record<string, Record<string, unknown>>;
  nodeOutputs: Record<string, Record<string, unknown>>;
  logs: ConnectionExecutionLogEntry[];
  errors: ConnectionErrorRecord[];
  onSelectNode: (nodeId: string | null) => void;
  onSelectConnection: (connId: string | null) => void;
  onCommitGraph: (next: ProjectConnectionGraph, pushHistory?: boolean) => void;
  onTestNodeOutput: (nodeId: string, portId: string, samplePayload: unknown) => void;
  onApplyTemplate: (template: ConnectionTemplate, autoAddMissing: boolean, replaceExisting: boolean) => void;
  onSaveTemplates: (updater: (prev: ConnectionTemplate[]) => ConnectionTemplate[]) => void;
  onClearLogsAndErrors: () => void;
  onNotice: (kind: 'ok' | 'err', text: string) => void;
}

const BUILTIN_DATA_TYPES: BuiltInPortDataType[] = [
  'any',
  'string',
  'number',
  'boolean',
  'object',
  'array',
  'code',
  'file',
  'execution-result',
  'event',
];

export function ConnectionInspectorAndManager({
  activeTab,
  onTabChange,
  graph,
  workspaceWidgets,
  templates,
  selectedNodeId,
  selectedConnectionId,
  nodeInputs,
  nodeOutputs,
  logs,
  errors,
  onSelectNode,
  onSelectConnection,
  onCommitGraph,
  onTestNodeOutput,
  onApplyTemplate,
  onSaveTemplates,
  onClearLogsAndErrors,
  onNotice,
}: ConnectionInspectorAndManagerProps) {
  const [connQuery, setConnQuery] = useState('');
  const [newPortId, setNewPortId] = useState('');
  const [newPortName, setNewPortName] = useState('');
  const [newPortDir, setNewPortDir] = useState<'input' | 'output'>('input');
  const [newPortType, setNewPortType] = useState<PortDataType>('string');
  const [newPortMulti, setNewPortMulti] = useState(true);
  const [newPortReq, setNewPortReq] = useState(false);
  const [newCustomTypeName, setNewCustomTypeName] = useState('');
  const [testPayloadText, setTestPayloadText] = useState('42');
  const [testPortId, setTestPortId] = useState('');

  // Template UI state
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplCat, setTplCat] = useState('Custom');
  const [previewTplId, setPreviewTplId] = useState<string | null>(templates[0]?.id ?? null);
  const [renamingTplId, setRenamingTplId] = useState<string | null>(null);
  const [renameTplText, setRenameTplText] = useState('');
  const [pendingTemplateApply, setPendingTemplateApply] = useState<{
    template: ConnectionTemplate;
    missing: WidgetTypeId[];
  } | null>(null);
  const [replaceOnApply, setReplaceOnApply] = useState(false);

  const tplImportRef = React.useRef<HTMLInputElement | null>(null);

  const selectedNode: ConnectionNode | null = useMemo(
    () => graph.nodes.find((n) => n.nodeId === selectedNodeId) || null,
    [graph.nodes, selectedNodeId]
  );

  const selectedConn: WidgetConnection | null = useMemo(
    () => graph.connections.find((c) => c.connectionId === selectedConnectionId) || null,
    [graph.connections, selectedConnectionId]
  );

  const validationSummary = useMemo(
    () => validateEntireGraph(graph, workspaceWidgets),
    [graph, workspaceWidgets]
  );

  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.nodeId, n])), [graph.nodes]);

  const filteredConnections = useMemo(() => {
    const q = connQuery.trim().toLowerCase();
    if (!q) return graph.connections;
    return graph.connections.filter((c) => {
      const sNode = nodeMap.get(c.sourceNodeId);
      const tNode = nodeMap.get(c.targetNodeId);
      const sPort = sNode?.ports.find((p) => p.portId === c.sourcePortId);
      const tPort = tNode?.ports.find((p) => p.portId === c.targetPortId);
      return [
        sNode?.title,
        tNode?.title,
        sPort?.name,
        tPort?.name,
        sPort?.dataType,
        tPort?.dataType,
        c.metadata.label,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
    });
  }, [connQuery, graph.connections, nodeMap]);

  const allAvailablePortTypes = useMemo<PortDataType[]>(() => {
    return [
      ...BUILTIN_DATA_TYPES,
      ...graph.customDataTypes.map((ct) => `custom:${ct}` as PortDataType),
    ];
  }, [graph.customDataTypes]);

  const updateNodeConfig = (nodeId: string, patch: Record<string, unknown>) => {
    onCommitGraph(
      updateNodeInGraph(graph, nodeId, (n) => ({
        ...n,
        config: { ...n.config, ...patch },
      })),
      true
    );
  };

  const renderNodeInspector = (node: ConnectionNode) => {
    const outputPorts = node.ports.filter((p) => p.direction === 'output');
    const chosenTestPort = outputPorts.find((p) => p.portId === testPortId)?.portId || outputPorts[0]?.portId || '';
    const lastIns = nodeInputs[node.nodeId] || {};
    const lastOuts = nodeOutputs[node.nodeId] || {};

    return (
      <div className="space-y-3 text-xs">
        {/* Node Basic Info */}
        <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
          <div className="flex items-center justify-between gap-2">
            <StatusIndicator
              tone={node.disabled ? 'warn' : 'accent'}
              label={`${node.kind.toUpperCase()}${node.subKind ? ` · ${node.subKind}` : ''}`}
            />
            <div className="flex items-center gap-1">
              <Button
                size="xs"
                variant="secondary"
                onClick={() =>
                  onCommitGraph(
                    updateNodeInGraph(graph, node.nodeId, (n) => ({ ...n, disabled: !n.disabled })),
                    true
                  )
                }
              >
                {node.disabled ? 'Enable' : 'Disable'}
              </Button>
              <IconButton
                size="xs"
                tone="danger"
                label={`Remove node ${node.title}`}
                onClick={() => {
                  onCommitGraph(removeNodeFromGraph(graph, node.nodeId), true);
                  onSelectNode(null);
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--yuzu-text-muted)' }}>
              Node Title
            </label>
            <Input
              value={node.title}
              onChange={(e) =>
                onCommitGraph(
                  updateNodeInGraph(graph, node.nodeId, (n) => ({ ...n, title: e.target.value })),
                  false
                )
              }
              className="w-full"
            />
          </div>
        </div>

        {/* Transform / Logic / Utility Config */}
        {node.kind === 'transform' && (
          <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
            <div className="font-semibold text-[11px]">Transform Settings ({node.subKind})</div>
            {node.subKind === 'string-to-number' && (
              <div>
                <label className="block text-[11px] mb-1">Fallback Number</label>
                <Input
                  type="number"
                  value={Number(node.config.fallback ?? 0)}
                  onChange={(e) => updateNodeConfig(node.nodeId, { fallback: Number(e.target.value) || 0 })}
                  className="w-full"
                />
              </div>
            )}
            {node.subKind === 'number-to-string' && (
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="block text-[10px] mb-0.5">Precision (-1=auto)</label>
                  <Input
                    type="number"
                    min={-1}
                    max={12}
                    value={Number(node.config.precision ?? -1)}
                    onChange={(e) => updateNodeConfig(node.nodeId, { precision: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-[10px] mb-0.5">Prefix</label>
                  <Input
                    value={String(node.config.prefix ?? '')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { prefix: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-[10px] mb-0.5">Suffix</label>
                  <Input
                    value={String(node.config.suffix ?? '')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { suffix: e.target.value })}
                    className="w-full"
                  />
                </div>
              </div>
            )}
            {node.subKind === 'object-to-json' && (
              <Checkbox
                checked={node.config.pretty !== false}
                onChange={(checked) => updateNodeConfig(node.nodeId, { pretty: checked })}
                label="Pretty-print JSON (2-space indent)"
              />
            )}
            {node.subKind === 'array-filter' && (
              <div className="space-y-1.5">
                <Input
                  placeholder="Field path (e.g. verdict)"
                  value={String(node.config.field ?? '')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { field: e.target.value })}
                  className="w-full"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <Select
                    value={String(node.config.operator ?? '!=')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { operator: e.target.value })}
                    className="w-full"
                  >
                    <option value="==">==</option>
                    <option value="!=">!=</option>
                    <option value=">">&gt;</option>
                    <option value="<">&lt;</option>
                    <option value="contains">contains</option>
                    <option value="regex">regex</option>
                  </Select>
                  <Input
                    placeholder="Compare value"
                    value={String(node.config.value ?? '')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { value: e.target.value })}
                    className="w-full"
                  />
                </div>
              </div>
            )}
            {node.subKind === 'array-map' && (
              <div className="space-y-1.5">
                <Input
                  placeholder="Field path (optional)"
                  value={String(node.config.field ?? '')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { field: e.target.value })}
                  className="w-full"
                />
                <Input
                  placeholder="Template (e.g. {{item.testCaseName}}: {{item.verdict}})"
                  value={String(node.config.template ?? '{{item}}')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { template: e.target.value })}
                  className="w-full font-mono"
                />
              </div>
            )}
            {node.subKind === 'boolean-condition' && (
              <div className="space-y-1.5">
                <Select
                  value={String(node.config.mode ?? 'truthy')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { mode: e.target.value })}
                  className="w-full"
                >
                  <option value="truthy">Is Truthy</option>
                  <option value="non-empty">Non-empty</option>
                  <option value="empty">Empty</option>
                  <option value="contains">Contains Pattern</option>
                  <option value="regex">Matches Regex</option>
                  <option value="equals">Equals Value</option>
                </Select>
                <Input
                  placeholder="Pattern / Target value"
                  value={String(node.config.pattern ?? '')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { pattern: e.target.value })}
                  className="w-full font-mono"
                />
              </div>
            )}
            {node.subKind === 'custom-transformer' && (
              <div className="space-y-1">
                <Textarea
                  rows={3}
                  value={String(node.config.expression ?? 'template:{{input}}')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { expression: e.target.value })}
                  placeholder="e.g. trim | upper | template:Out={{input}}"
                  className="w-full font-mono text-[11px]"
                />
                <div className="text-[10px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                  Safe stages (pipe `|`): <code>trim</code>, <code>upper</code>, <code>lower</code>, <code>length</code>,{' '}
                  <code>get:field</code>, <code>template:{'{{input}}'}</code>, <code>math:{'{{input}}*2'}</code>
                </div>
              </div>
            )}
          </div>
        )}

        {node.kind === 'logic' && (
          <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
            <div className="font-semibold text-[11px]">Logic Settings ({String(node.subKind).toUpperCase()})</div>
            {(node.subKind === 'compare' || node.subKind === 'filter') && (
              <div className="space-y-1.5">
                <Input
                  placeholder="Field path (blank = whole input)"
                  value={String(node.config.field ?? '')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { field: e.target.value })}
                  className="w-full"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <Select
                    value={String(node.config.operator ?? '==')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { operator: e.target.value })}
                    className="w-full"
                  >
                    <option value="==">==</option>
                    <option value="!=">!=</option>
                    <option value=">">&gt;</option>
                    <option value="<">&lt;</option>
                    <option value=">=">&gt;=</option>
                    <option value="<=">&lt;=</option>
                    <option value="contains">contains</option>
                    <option value="regex">regex</option>
                    <option value="non-empty">non-empty</option>
                    <option value="empty">empty</option>
                  </Select>
                  <Input
                    placeholder="Target value"
                    value={String(node.config.targetValue ?? '')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { targetValue: e.target.value })}
                    className="w-full"
                  />
                </div>
              </div>
            )}
            {node.subKind === 'switch' && (
              <div className="space-y-1.5">
                <Input
                  placeholder="Field path (blank = input)"
                  value={String(node.config.field ?? '')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { field: e.target.value })}
                  className="w-full"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <Input
                    placeholder="Case A (e.g. AC)"
                    value={String(node.config.caseA ?? 'AC')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { caseA: e.target.value })}
                    className="w-full"
                  />
                  <Input
                    placeholder="Case B (e.g. WA)"
                    value={String(node.config.caseB ?? 'WA')}
                    onChange={(e) => updateNodeConfig(node.nodeId, { caseB: e.target.value })}
                    className="w-full"
                  />
                </div>
              </div>
            )}
            {(node.subKind === 'if' || node.subKind === 'else' || node.subKind === 'and' || node.subKind === 'or' || node.subKind === 'not') && (
              <p className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                Evaluates connected boolean inputs automatically during propagation.
              </p>
            )}
          </div>
        )}

        {node.kind === 'utility' && (
          <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
            <div className="font-semibold text-[11px]">Utility Config</div>
            {node.subKind === 'notification' ? (
              <>
                <Select
                  value={String(node.config.tone ?? 'ok')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { tone: e.target.value })}
                  className="w-full"
                >
                  <option value="ok">Success (Green)</option>
                  <option value="info">Info (Accent)</option>
                  <option value="err">Error (Red)</option>
                </Select>
                <Input
                  placeholder="Message template ({{input}})"
                  value={String(node.config.messageTemplate ?? 'Notification: {{input}}')}
                  onChange={(e) => updateNodeConfig(node.nodeId, { messageTemplate: e.target.value })}
                  className="w-full"
                />
              </>
            ) : (
              <Input
                placeholder="Error Alert Title"
                value={String(node.config.title ?? 'Workflow Error Alert')}
                onChange={(e) => updateNodeConfig(node.nodeId, { title: e.target.value })}
                className="w-full"
              />
            )}
          </div>
        )}

        {/* Test Fire Output Port */}
        {outputPorts.length > 0 && (
          <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
            <div className="font-semibold text-[11px]">Test Emit from Node</div>
            <Select
              value={chosenTestPort}
              onChange={(e) => setTestPortId(e.target.value)}
              className="w-full"
            >
              {outputPorts.map((p) => (
                <option key={p.portId} value={p.portId}>
                  {p.name} ({p.dataType})
                </option>
              ))}
            </Select>
            <Input
              value={testPayloadText}
              onChange={(e) => setTestPayloadText(e.target.value)}
              placeholder='Sample value or JSON (e.g. "AC", 42, {"verdict":"AC"})'
              className="w-full font-mono"
            />
            <Button
              size="xs"
              variant="primary"
              className="w-full"
              onClick={() => {
                let parsed: unknown = testPayloadText;
                try {
                  parsed = JSON.parse(testPayloadText);
                } catch {
                  parsed = testPayloadText;
                }
                onTestNodeOutput(node.nodeId, chosenTestPort, parsed);
              }}
            >
              <Play className="w-3 h-3" />
              Test Trigger Downstream
            </Button>
          </div>
        )}

        {/* Ports List & Custom Port Builder */}
        <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
          <div className="font-semibold text-[11px]">Ports ({node.ports.length})</div>
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {node.ports.map((port) => {
              const meta = getPortTypeMeta(port.dataType);
              return (
                <div
                  key={`${port.direction}-${port.portId}`}
                  className="p-1.5 border flex items-center justify-between gap-1.5 text-[11px]"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="px-1 py-0.2 font-mono text-[9px] font-bold"
                        style={{ backgroundColor: meta.color, color: '#fff' }}
                      >
                        {meta.shortTag}
                      </span>
                      <span className="font-medium truncate">
                        {port.direction === 'input' ? 'IN' : 'OUT'}: {port.name}
                      </span>
                    </div>
                    <div className="text-[10px] truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
                      {port.portId} · {port.multipleConnections ? 'Multi' : 'Single'}
                      {port.required ? ' · Required' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onCommitGraph(
                          updateNodeInGraph(graph, node.nodeId, (n) => ({
                            ...n,
                            ports: n.ports.map((p) =>
                              p.portId === port.portId && p.direction === port.direction
                                ? { ...p, enabled: !p.enabled }
                                : p
                            ),
                          })),
                          true
                        )
                      }
                      className="px-1.5 py-0.5 border text-[10px] cursor-pointer"
                      style={{
                        borderColor: 'var(--yuzu-border)',
                        color: port.enabled ? 'var(--yuzu-green)' : 'var(--yuzu-text-subtle)',
                      }}
                    >
                      {port.enabled ? 'On' : 'Off'}
                    </button>
                    <IconButton
                      size="xs"
                      tone="danger"
                      label={`Delete port ${port.name}`}
                      onClick={() =>
                        onCommitGraph(removePortFromNode(graph, node.nodeId, port.portId, port.direction), true)
                      }
                    >
                      <Trash2 className="w-3 h-3" />
                    </IconButton>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Custom Port */}
          <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--yuzu-border)' }}>
            <div className="font-semibold text-[11px]">Add Port to Node</div>
            <div className="grid grid-cols-2 gap-1.5">
              <Input
                placeholder="portId (e.g. payload)"
                value={newPortId}
                onChange={(e) => setNewPortId(e.target.value)}
                className="font-mono"
              />
              <Input
                placeholder="Display name"
                value={newPortName}
                onChange={(e) => setNewPortName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Select
                value={newPortDir}
                onChange={(e) => setNewPortDir(e.target.value as 'input' | 'output')}
              >
                <option value="input">Input (Left)</option>
                <option value="output">Output (Right)</option>
              </Select>
              <Select
                value={newPortType}
                onChange={(e) => setNewPortType(e.target.value as PortDataType)}
              >
                {allAvailablePortTypes.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <Checkbox checked={newPortMulti} onChange={setNewPortMulti} label="Multi-link" />
              <Checkbox checked={newPortReq} onChange={setNewPortReq} label="Required" />
            </div>
            <Button
              size="xs"
              variant="secondary"
              className="w-full"
              onClick={() => {
                const portDef: PortDefinition = {
                  portId: newPortId.trim() || `port_${Date.now().toString(36)}`,
                  name: newPortName.trim() || newPortId.trim() || 'Custom Port',
                  description: 'User-added port',
                  direction: newPortDir,
                  dataType: newPortType,
                  required: newPortReq,
                  multipleConnections: newPortMulti,
                  enabled: true,
                };
                const res = addPortToNode(graph, node.nodeId, portDef);
                if (!res.ok) {
                  onNotice('err', res.error);
                  return;
                }
                onCommitGraph(res.graph, true);
                setNewPortId('');
                setNewPortName('');
                onNotice('ok', `Added ${portDef.direction} port "${portDef.name}".`);
              }}
            >
              <Plus className="w-3 h-3" />
              Add Port
            </Button>
          </div>
        </div>

        {/* Live I/O Snapshot */}
        {(Object.keys(lastIns).length > 0 || Object.keys(lastOuts).length > 0) && (
          <div className="p-2.5 border space-y-1.5" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
            <div className="font-semibold text-[11px]">Last Runtime Values</div>
            {Object.entries(lastIns).map(([pid, val]) => (
              <div key={`in-${pid}`} className="font-mono text-[10px] truncate">
                IN.{pid}: <strong>{formatScalarForDisplay(val)}</strong>
              </div>
            ))}
            {Object.entries(lastOuts).map(([pid, val]) => (
              <div key={`out-${pid}`} className="font-mono text-[10px] truncate">
                OUT.{pid}: <strong>{formatScalarForDisplay(val)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderConnectionInspector = (conn: WidgetConnection) => {
    const srcNode = nodeMap.get(conn.sourceNodeId);
    const tgtNode = nodeMap.get(conn.targetNodeId);
    const srcPort = srcNode?.ports.find((p) => p.portId === conn.sourcePortId);
    const tgtPort = tgtNode?.ports.find((p) => p.portId === conn.targetPortId);

    return (
      <div className="space-y-3 text-xs">
        <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
          <div className="flex items-center justify-between gap-2">
            <StatusIndicator
              tone={!conn.enabled ? 'neutral' : conn.paused ? 'warn' : 'ok'}
              label={!conn.enabled ? 'Disabled' : conn.paused ? 'Paused' : 'Active'}
            />
            <div className="flex items-center gap-1">
              <Button
                size="xs"
                variant="secondary"
                onClick={() => onCommitGraph(toggleConnectionPaused(graph, conn.connectionId), true)}
              >
                {conn.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                {conn.paused ? 'Resume' : 'Pause'}
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => onCommitGraph(toggleConnectionEnabled(graph, conn.connectionId), true)}
              >
                {conn.enabled ? 'Disable' : 'Enable'}
              </Button>
              <IconButton
                size="xs"
                tone="danger"
                label="Delete connection"
                onClick={() => {
                  onCommitGraph(removeConnection(graph, conn.connectionId), true);
                  onSelectConnection(null);
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          </div>

          <div className="font-mono text-[11px] p-2 border" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}>
            <div>
              From: <strong>{srcNode?.title || conn.sourceNodeId}</strong>.{srcPort?.name || conn.sourcePortId}{' '}
              <span className="opacity-70">({srcPort?.dataType || '?'})</span>
            </div>
            <div>
              To: <strong>{tgtNode?.title || conn.targetNodeId}</strong>.{tgtPort?.name || conn.targetPortId}{' '}
              <span className="opacity-70">({tgtPort?.dataType || '?'})</span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1">Connection Label</label>
            <Input
              value={conn.metadata.label || ''}
              placeholder="Optional label shown on wire..."
              onChange={(e) =>
                onCommitGraph(
                  updateConnection(graph, conn.connectionId, (c) => ({
                    ...c,
                    metadata: { ...c.metadata, label: e.target.value, updatedAt: Date.now() },
                  })),
                  false
                )
              }
              className="w-full"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1">Notes</label>
            <Textarea
              rows={2}
              value={conn.metadata.notes || ''}
              placeholder="Describe what this connection automates..."
              onChange={(e) =>
                onCommitGraph(
                  updateConnection(graph, conn.connectionId, (c) => ({
                    ...c,
                    metadata: { ...c.metadata, notes: e.target.value, updatedAt: Date.now() },
                  })),
                  false
                )
              }
              className="w-full"
            />
          </div>

          <div className="text-[11px] space-y-0.5 tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
            <div>Trigger Count: {conn.metadata.triggerCount || 0}</div>
            <div>
              Last Triggered:{' '}
              {conn.metadata.lastTriggeredAt ? new Date(conn.metadata.lastTriggeredAt).toLocaleTimeString() : 'Never'}
            </div>
            {conn.metadata.lastPayloadSummary && (
              <div className="truncate">Last Payload: {conn.metadata.lastPayloadSummary}</div>
            )}
            {conn.metadata.lastError && (
              <div style={{ color: 'var(--yuzu-red)' }}>Last Error: {conn.metadata.lastError}</div>
            )}
          </div>

          <Button
            size="xs"
            variant="primary"
            className="w-full"
            onClick={() => onTestNodeOutput(conn.sourceNodeId, conn.sourcePortId, 'Test Signal')}
          >
            <Play className="w-3 h-3" />
            Test Execution Along Source Port
          </Button>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Connection Inspector and Manager"
      className="w-80 shrink-0 border-l flex flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
    >
      {/* Right Tabs */}
      <div className="flex border-b shrink-0 overflow-x-auto" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-header-bg)' }}>
        {(
          [
            ['inspector', 'Inspect'],
            ['connections', `Links (${graph.connections.length})`],
            ['templates', 'Templates'],
            ['logs', `Logs (${errors.length > 0 ? `!${errors.length}` : logs.length})`],
          ] as Array<[RightPanelTabId, string]>
        ).map(([tid, label]) => {
          const active = activeTab === tid;
          return (
            <button
              key={tid}
              type="button"
              onClick={() => onTabChange(tid)}
              className="flex-1 px-2 py-2 text-[11px] font-semibold border-b-2 whitespace-nowrap cursor-pointer"
              style={{
                borderColor: active ? 'var(--yuzu-accent)' : 'transparent',
                color: active ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                backgroundColor: active ? 'var(--yuzu-surface)' : 'transparent',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
        {activeTab === 'inspector' && (
          <>
            {selectedNode ? (
              renderNodeInspector(selectedNode)
            ) : selectedConn ? (
              renderConnectionInspector(selectedConn)
            ) : (
              <div className="space-y-3">
                <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
                  <div className="font-semibold">Graph Runtime & Safety Settings</div>
                  <Checkbox
                    checked={graph.allowControlledCycles}
                    onChange={(checked) =>
                      onCommitGraph({ ...graph, allowControlledCycles: checked }, true)
                    }
                    label="Allow Controlled Cycles"
                    description="Enable bounded feedback loops (capped by Max Cycle Iterations)."
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold mb-0.5">Max Cycle Iterations</label>
                      <Input
                        type="number"
                        min={1}
                        max={20}
                        value={graph.maxCycleIterations}
                        onChange={(e) =>
                          onCommitGraph(
                            { ...graph, maxCycleIterations: Math.max(1, Math.min(20, Number(e.target.value) || 3)) },
                            false
                          )
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold mb-0.5">Max Hops / Event</label>
                      <Input
                        type="number"
                        min={4}
                        max={100}
                        value={graph.maxHopsPerEvent}
                        onChange={(e) =>
                          onCommitGraph(
                            { ...graph, maxHopsPerEvent: Math.max(4, Math.min(100, Number(e.target.value) || 32)) },
                            false
                          )
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>

                {/* Custom Data Type Manager */}
                <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
                  <div className="font-semibold">Custom Port Data Types</div>
                  <div className="flex gap-1.5">
                    <Input
                      value={newCustomTypeName}
                      onChange={(e) => setNewCustomTypeName(e.target.value)}
                      placeholder="e.g. graph-adj"
                      className="flex-1 font-mono"
                    />
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        if (!newCustomTypeName.trim()) return;
                        onCommitGraph(addCustomDataType(graph, newCustomTypeName), true);
                        setNewCustomTypeName('');
                        onNotice('ok', 'Added custom port data type.');
                      }}
                    >
                      Add
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {Object.values(PORT_TYPE_META).map((m) => (
                      <span
                        key={m.type}
                        className="px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                        style={{ backgroundColor: m.color, color: '#fff' }}
                      >
                        {m.shortTag}
                      </span>
                    ))}
                    {graph.customDataTypes.map((ct) => (
                      <span
                        key={ct}
                        className="px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                        style={{ backgroundColor: '#9333EA', color: '#fff' }}
                      >
                        custom:{ct}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Graph Validation Report */}
                <div className="p-2.5 border space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Graph Validation</span>
                    <StatusIndicator
                      tone={validationSummary.valid && validationSummary.issues.length === 0 ? 'ok' : validationSummary.valid ? 'warn' : 'err'}
                      label={`${validationSummary.issues.length} issue(s)`}
                    />
                  </div>
                  {validationSummary.issues.length === 0 ? (
                    <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--yuzu-green)' }}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>All nodes, ports, and links are valid.</span>
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {validationSummary.issues.map((iss, i) => (
                        <div
                          key={i}
                          className="p-1.5 border text-[11px]"
                          style={{
                            borderColor: iss.severity === 'error' ? 'var(--yuzu-red)' : 'var(--yuzu-accent)',
                            backgroundColor: iss.severity === 'error' ? 'var(--yuzu-red-soft)' : 'var(--yuzu-accent-soft)',
                          }}
                        >
                          {iss.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                  Click any node or connection line on the canvas to inspect and edit its properties.
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'connections' && (
          <div className="space-y-2.5">
            <SearchInput
              value={connQuery}
              onChange={setConnQuery}
              placeholder="Search connections, nodes, ports..."
              ariaLabel="Search connections"
            />

            {filteredConnections.length === 0 ? (
              <div className="p-4 border text-center text-[11px]" style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-text-muted)' }}>
                {graph.connections.length === 0
                  ? 'No connections yet. Drag from an output port (right) to a compatible input port (left), or apply a Template.'
                  : 'No connections match your search.'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredConnections.map((conn) => {
                  const sNode = nodeMap.get(conn.sourceNodeId);
                  const tNode = nodeMap.get(conn.targetNodeId);
                  const sPort = sNode?.ports.find((p) => p.portId === conn.sourcePortId);
                  const tPort = tNode?.ports.find((p) => p.portId === conn.targetPortId);
                  const isSelected = selectedConnectionId === conn.connectionId;
                  return (
                    <div
                      key={conn.connectionId}
                      className="p-2 border space-y-1.5"
                      style={{
                        borderColor: isSelected ? 'var(--yuzu-accent)' : conn.metadata.lastError ? 'var(--yuzu-red)' : 'var(--yuzu-border)',
                        backgroundColor: isSelected ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConnection(conn.connectionId);
                          onTabChange('inspector');
                        }}
                        className="w-full text-left cursor-pointer"
                      >
                        <div className="font-semibold truncate">
                          {sNode?.title || '?'} → {tNode?.title || '?'}
                        </div>
                        <div className="text-[10px] font-mono truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
                          {sPort?.name || conn.sourcePortId} → {tPort?.name || conn.targetPortId}
                        </div>
                        {conn.metadata.label && (
                          <div className="text-[10px] truncate" style={{ color: 'var(--yuzu-accent)' }}>
                            {conn.metadata.label}
                          </div>
                        )}
                      </button>

                      <div className="flex items-center justify-between gap-1 pt-1 border-t" style={{ borderColor: 'var(--yuzu-border)' }}>
                        <span className="text-[10px] tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                          Runs: {conn.metadata.triggerCount || 0}
                        </span>
                        <div className="flex items-center gap-1">
                          <IconButton
                            size="xs"
                            label={conn.paused ? 'Resume connection' : 'Pause connection'}
                            onClick={() => onCommitGraph(toggleConnectionPaused(graph, conn.connectionId), true)}
                          >
                            {conn.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                          </IconButton>
                          <button
                            type="button"
                            onClick={() => onCommitGraph(toggleConnectionEnabled(graph, conn.connectionId), true)}
                            className="px-1.5 py-0.5 border text-[10px] cursor-pointer"
                            style={{
                              borderColor: 'var(--yuzu-border)',
                              color: conn.enabled ? 'var(--yuzu-green)' : 'var(--yuzu-text-subtle)',
                            }}
                          >
                            {conn.enabled ? 'On' : 'Off'}
                          </button>
                          <IconButton
                            size="xs"
                            tone="danger"
                            label="Delete connection"
                            onClick={() => onCommitGraph(removeConnection(graph, conn.connectionId), true)}
                          >
                            <Trash2 className="w-3 h-3" />
                          </IconButton>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'templates' && (
          <div className="space-y-3">
            {/* Save Current Graph as Template */}
            <div className="p-2.5 border space-y-1.5" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
              <div className="font-semibold text-[11px]">Save Current Graph as Template</div>
              <Input
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Template name..."
                className="w-full"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <Input
                  value={tplCat}
                  onChange={(e) => setTplCat(e.target.value)}
                  placeholder="Category"
                />
                <Input
                  value={tplDesc}
                  onChange={(e) => setTplDesc(e.target.value)}
                  placeholder="Short description"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="xs"
                  variant="primary"
                  disabled={graph.nodes.length === 0}
                  onClick={() => {
                    const created = createTemplateFromGraph(graph, {
                      name: tplName.trim() || `Workflow (${graph.nodes.length} nodes)`,
                      description: tplDesc,
                      category: tplCat,
                    });
                    onSaveTemplates((prev) => [created, ...prev]);
                    setPreviewTplId(created.id);
                    setTplName('');
                    setTplDesc('');
                    onNotice('ok', `Saved template "${created.name}".`);
                  }}
                >
                  <Plus className="w-3 h-3" />
                  Save Template
                </Button>
                <input
                  ref={tplImportRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      try {
                        const parsed = JSON.parse(String(reader.result));
                        const check = validateTemplateImportJson(parsed);
                        if (!check.valid) {
                          onNotice('err', check.error);
                          return;
                        }
                        onSaveTemplates((prev) => [check.template, ...prev]);
                        setPreviewTplId(check.template.id);
                        onNotice('ok', `Imported template "${check.template.name}".`);
                      } catch {
                        onNotice('err', 'Invalid JSON template file.');
                      }
                    };
                    reader.readAsText(f);
                    e.target.value = '';
                  }}
                />
                <Button size="xs" variant="secondary" onClick={() => tplImportRef.current?.click()}>
                  <Upload className="w-3 h-3" />
                  Import JSON
                </Button>
              </div>
            </div>

            <Checkbox
              checked={replaceOnApply}
              onChange={setReplaceOnApply}
              label="Replace existing graph when applying template"
            />

            {/* Missing Widget Confirmation Box */}
            {pendingTemplateApply && (
              <div
                className="p-2.5 border space-y-2"
                style={{ borderColor: 'var(--yuzu-accent)', backgroundColor: 'var(--yuzu-accent-soft)' }}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-accent)' }} />
                  Missing Workspace Widgets
                </div>
                <p className="text-[11px]">
                  Template "{pendingTemplateApply.template.name}" requires:{' '}
                  <strong>{pendingTemplateApply.missing.map((t) => getCatalogItem(t).name).join(', ')}</strong>.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      onApplyTemplate(pendingTemplateApply.template, true, replaceOnApply);
                      setPendingTemplateApply(null);
                    }}
                  >
                    Auto-Add Widgets & Apply
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => {
                      onApplyTemplate(pendingTemplateApply.template, false, replaceOnApply);
                      setPendingTemplateApply(null);
                    }}
                  >
                    Apply Available Only
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setPendingTemplateApply(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {/* Template List */}
            <div className="space-y-2">
              {templates.map((tpl) => {
                const missing = findMissingWidgetTypesForTemplate(tpl, workspaceWidgets);
                const isPreview = previewTplId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className="p-2.5 border space-y-1.5"
                    style={{
                      borderColor: isPreview ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                      backgroundColor: 'var(--yuzu-bg)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      {renamingTplId === tpl.id ? (
                        <div className="flex gap-1 flex-1">
                          <Input
                            value={renameTplText}
                            onChange={(e) => setRenameTplText(e.target.value)}
                            className="flex-1"
                          />
                          <Button
                            size="xs"
                            variant="primary"
                            onClick={() => {
                              if (renameTplText.trim()) {
                                onSaveTemplates((prev) =>
                                  prev.map((t) =>
                                    t.id === tpl.id ? { ...t, name: renameTplText.trim(), updatedAt: Date.now() } : t
                                  )
                                );
                              }
                              setRenamingTplId(null);
                            }}
                          >
                            Save
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPreviewTplId(isPreview ? null : tpl.id)}
                          className="text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="font-semibold truncate">{tpl.name}</div>
                          <div className="text-[10px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                            {tpl.category} · {tpl.nodes.length} nodes · {tpl.connections.length} links
                            {tpl.isBuiltin ? ' · Built-in' : ' · Custom'}
                          </div>
                        </button>
                      )}
                      <div className="flex items-center gap-0.5 shrink-0">
                        <IconButton
                          size="xs"
                          label={`Duplicate ${tpl.name}`}
                          onClick={() => {
                            const dup: ConnectionTemplate = {
                              ...JSON.parse(JSON.stringify(tpl)),
                              id: `tpl_${Date.now().toString(36)}`,
                              name: `${tpl.name} (Copy)`,
                              isBuiltin: false,
                              createdAt: Date.now(),
                              updatedAt: Date.now(),
                            };
                            onSaveTemplates((prev) => [dup, ...prev]);
                            onNotice('ok', `Duplicated "${tpl.name}".`);
                          }}
                        >
                          <Copy className="w-3 h-3" />
                        </IconButton>
                        <IconButton
                          size="xs"
                          label={`Export ${tpl.name} JSON`}
                          onClick={() => {
                            const blob = new Blob([serializeTemplateJson(tpl)], { type: 'application/json' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${tpl.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.yuzu-workflow.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                        >
                          <Download className="w-3 h-3" />
                        </IconButton>
                        {!tpl.isBuiltin && (
                          <>
                            <IconButton
                              size="xs"
                              label={`Rename ${tpl.name}`}
                              onClick={() => {
                                setRenamingTplId(tpl.id);
                                setRenameTplText(tpl.name);
                              }}
                            >
                              <Edit3 className="w-3 h-3" />
                            </IconButton>
                            <IconButton
                              size="xs"
                              tone="danger"
                              label={`Delete ${tpl.name}`}
                              onClick={() => {
                                onSaveTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
                                onNotice('ok', `Deleted template "${tpl.name}".`);
                              }}
                            >
                              <Trash2 className="w-3 h-3" />
                            </IconButton>
                          </>
                        )}
                      </div>
                    </div>

                    <p className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                      {tpl.description}
                    </p>

                    {isPreview && (
                      <div className="p-2 border text-[10px] space-y-1" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}>
                        <div className="font-semibold">Workflow Steps:</div>
                        {tpl.connections.map((c, idx) => (
                          <div key={idx} className="font-mono truncate">
                            {c.sourceKey}.{c.sourcePortId} → {c.targetKey}.{c.targetPortId}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {missing.length > 0 ? (
                        <span className="text-[10px]" style={{ color: 'var(--yuzu-accent)' }}>
                          Needs {missing.length} widget(s)
                        </span>
                      ) : (
                        <span className="text-[10px]" style={{ color: 'var(--yuzu-green)' }}>
                          All widgets ready
                        </span>
                      )}
                      <Button
                        size="xs"
                        variant="primary"
                        onClick={() => {
                          if (missing.length > 0) {
                            setPendingTemplateApply({ template: tpl, missing });
                          } else {
                            onApplyTemplate(tpl, false, replaceOnApply);
                          }
                        }}
                      >
                        Apply Template
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Execution Logs & Errors</span>
              <Button size="xs" variant="secondary" onClick={onClearLogsAndErrors}>
                <RefreshCw className="w-3 h-3" />
                Clear
              </Button>
            </div>

            {errors.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-[11px] flex items-center gap-1" style={{ color: 'var(--yuzu-red)' }}>
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Errors ({errors.length})
                </div>
                {errors.map((err) => (
                  <div
                    key={err.id}
                    className="p-2 border text-[11px] space-y-0.5"
                    style={{ borderColor: 'var(--yuzu-red)', backgroundColor: 'var(--yuzu-red-soft)' }}
                  >
                    <div className="font-mono font-bold" style={{ color: 'var(--yuzu-red)' }}>
                      [{err.code}] {new Date(err.timestamp).toLocaleTimeString()}
                    </div>
                    <div>{err.message}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="font-semibold text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                Propagation Log ({logs.length})
              </div>
              {logs.length === 0 ? (
                <div className="p-4 border text-center text-[11px]" style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-text-muted)' }}>
                  No propagation events recorded yet. Run code, edit a file, or click "Test Trigger" on a node.
                </div>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2 border text-[11px] space-y-0.5"
                    style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <StatusIndicator
                        tone={
                          entry.status === 'delivered'
                            ? 'ok'
                            : entry.status === 'error'
                            ? 'err'
                            : 'warn'
                        }
                        label={entry.status.toUpperCase()}
                      />
                      <span className="font-mono text-[10px]" style={{ color: 'var(--yuzu-text-subtle)' }}>
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] break-words">{entry.summary}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
