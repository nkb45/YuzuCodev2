import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { EditorRegisteredActions } from './components/CodeEditorPane';
import { CommandPalette, PaletteCommand } from './components/CommandPalette';
import { ConnectionEditorView } from './components/ConnectionEditorView';
import { HomeView } from './components/HomeView';
import { ActivityBarAndSidePanel, IdeStatusBar, IdeTopBar } from './components/IdeShellChrome';
import { SettingsPanel } from './components/SettingsPanel';
import { ThemeStoreView } from './components/ThemeStoreView';
import { ConfirmDialog } from './components/ui';
import {
  IdeActionsContext,
  PendingAiSelectionInfo,
  WidgetBodyRenderer,
} from './components/WidgetsContent';
import { WidgetStoreModal } from './components/WidgetStoreModal';
import { WidgetWorkspace } from './components/WidgetWorkspace';
import { getCatalogItem, WIDGET_CATALOG } from './data/catalog';
import {
  buildWorkspaceFromSavedLayout,
  mapLegacyPresetToLayoutId,
  STANDARD_LAYOUT_PRESETS,
} from './data/layouts';
import { applyThemeToDocument, resolveEffectiveTheme } from './data/themes';
import {
  BackupPayload,
  ConnectionErrorRecord,
  ConnectionEventType,
  ConnectionExecutionLogEntry,
  ConnectionTemplate,
  CustomWidgetDefinition,
  DefaultLayoutPreset,
  ExecutionRecord,
  GlobalSettings,
  GridPanel,
  ProjectConnectionGraph,
  ProjectData,
  ProjectFile,
  ProjectTemplateKind,
  ProjectType,
  SavedLayoutDefinition,
  TestCaseResult,
  ThemeDefinition,
  TodoItem,
  WidgetInstance,
  WidgetTypeId,
  WorkspaceLayout,
} from './types';
import {
  applyConnectionTemplate,
  countConnectionsForWidget,
  createDefaultConnectionGraph,
  EngineDispatchAction,
  executeConnectionPropagation,
  findMissingWidgetTypesForTemplate,
  removeWidgetAndCleanupConnections,
  syncWidgetTitlesInGraph,
  validateEntireGraph,
} from './utils/connectionEngine';
import {
  addPanelTiled,
  evaluateTestCaseVerdict,
  formatCppCode,
  generateRandomTestInput,
  normalizeJudgeOutput,
  packPanelsTightly,
  RandomInputKind,
  reclaimSpaceOnClose,
  resolveGridCollisions,
  summarizeOverallVerdict,
} from './utils/cppUtils';
import {
  clearAllIndexedDbData,
  createEmptyProject,
  createId,
  DEFAULT_GLOBAL_SETTINGS,
  deleteProjectFromDb,
  loadAllProjects,
  loadGlobalSettings,
  replaceAllBackupData,
  saveGlobalSettings,
  saveProjectToDb,
  validateBackupPayload,
} from './utils/storage';
import { matchesShortcut } from './utils/themeUtils';

export default function App() {
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [settings, setSettings] = useState<GlobalSettings>(DEFAULT_GLOBAL_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [showStore, setShowStore] = useState(false);
  const [showConnectionEditor, setShowConnectionEditor] = useState(false);
  const [showThemeStore, setShowThemeStore] = useState(false);
  const [showGlobalSettings, setShowGlobalSettings] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<ThemeDefinition | null>(null);

  const [settingsPanelWidgetId, setSettingsPanelWidgetId] = useState<string | null>(null);
  const [showWidgetSettingsPanel, setShowWidgetSettingsPanel] = useState(false);

  const [executionPhase, setExecutionPhase] = useState<'idle' | 'compiling' | 'running'>('idle');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [cursorPosition, setCursorPosition] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [pendingAiSelection, setPendingAiSelection] = useState<PendingAiSelectionInfo | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingImportBackup, setPendingImportBackup] = useState<BackupPayload | null>(null);
  const [importError, setImportError] = useState('');

  // Connection System runtime state
  const [connectionNodeInputs, setConnectionNodeInputs] = useState<Record<string, Record<string, unknown>>>({});
  const [connectionNodeOutputs, setConnectionNodeOutputs] = useState<Record<string, Record<string, unknown>>>({});
  const [connectionLogs, setConnectionLogs] = useState<ConnectionExecutionLogEntry[]>([]);
  const [connectionErrors, setConnectionErrors] = useState<ConnectionErrorRecord[]>([]);
  const [pendingDeleteWidgetConfirm, setPendingDeleteWidgetConfirm] = useState<{
    widgetId: string;
    title: string;
    count: number;
  } | null>(null);

  const editorActionsRef = useRef<Record<string, EditorRegisteredActions>>({});
  const autosaveTimerRef = useRef<number | null>(null);
  const dirtyProjectRef = useRef<ProjectData | null>(null);
  const activeExecAbortRef = useRef<AbortController | null>(null);
  const pendingScrollRef = useRef<{ fileId: string; line: number } | null>(null);
  const activeProjectRef = useRef<ProjectData | null>(null);
  const connectionInputsRef = useRef<Record<string, Record<string, unknown>>>({});
  const connectionOutputsRef = useRef<Record<string, Record<string, unknown>>>({});
  const executionPhaseRef = useRef<'idle' | 'compiling' | 'running'>('idle');
  const lastAutomatedRunAtRef = useRef<number>(0);
  const runActiveCodeRef = useRef<((customStdin?: string, compileOnly?: boolean) => Promise<ExecutionRecord | null>) | null>(null);
  const runAllTestCasesRef = useRef<((singleIndex?: number) => Promise<void>) | null>(null);
  const emitWidgetTypeSignalsRef = useRef<
    ((widgetTypes: WidgetTypeId[], portId: string, payload: unknown, eventType?: ConnectionEventType) => void) | null
  >(null);

  const showNotice = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  // Load projects & settings from IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [loadedProjects, loadedSettings] = await Promise.all([
          loadAllProjects(),
          loadGlobalSettings(),
        ]);
        if (!mounted) return;
        setProjects(loadedProjects);
        setSettings(loadedSettings);
        if (
          loadedSettings.startupScreen === 'last-project' &&
          loadedSettings.lastActiveProjectId &&
          loadedProjects.some(
            (p) => p.id === loadedSettings.lastActiveProjectId && p.trashedAt === null
          )
        ) {
          setActiveProjectId(loadedSettings.lastActiveProjectId);
        }
      } catch (err: unknown) {
        showNotice('err', err instanceof Error ? err.message : 'Failed to load data from IndexedDB.');
      } finally {
        if (mounted) setIsLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [showNotice]);

  const effectiveThemeDef = useMemo(
    () => previewTheme || resolveEffectiveTheme(settings.theme, settings),
    [previewTheme, settings]
  );

  // Apply active or live-preview theme + appearance overrides to documentElement
  useEffect(() => {
    applyThemeToDocument(effectiveThemeDef, settings.appearance);
  }, [effectiveThemeDef, settings.appearance]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId && p.trashedAt === null) || null,
    [projects, activeProjectId]
  );
  activeProjectRef.current = activeProject;
  executionPhaseRef.current = executionPhase;

  // Lock page-level scrolling while inside an open project workspace
  const isInProjectWorkspace = Boolean(activeProject && !showThemeStore);
  useEffect(() => {
    if (!isInProjectWorkspace) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';
    window.scrollTo(0, 0);

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [isInProjectWorkspace]);

  // Persist global settings immediately when changed
  const updateGlobalSettings = useCallback(
    (updater: (prev: GlobalSettings) => GlobalSettings) => {
      setSettings((prev) => {
        const next = updater(prev);
        void saveGlobalSettings(next).catch((err) => {
          showNotice('err', `Failed to save settings: ${err instanceof Error ? err.message : 'Unknown error'}`);
        });
        return next;
      });
    },
    [showNotice]
  );

  const allAvailableLayouts = useMemo(
    () => [...STANDARD_LAYOUT_PRESETS, ...settings.customLayouts],
    [settings.customLayouts]
  );

  const openProjectById = useCallback(
    (pid: string, layoutId?: string) => {
      const targetLayout = layoutId
        ? allAvailableLayouts.find((l) => l.id === layoutId) || null
        : null;
      const now = Date.now();
      let updatedToSave: ProjectData | null = null;

      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== pid) return p;
          let nextWorkspace = p.workspace;
          let nextActiveLayoutId = p.activeLayoutId;
          const nextHistory = [...(p.workHistory || [])];

          if (targetLayout) {
            nextWorkspace = buildWorkspaceFromSavedLayout({
              layout: targetLayout,
              files: p.files,
              rowHeight: settings.defaultWidgetRowHeight,
              headerMode: settings.defaultPanelHeaderMode,
              existingWorkspace: p.workspace,
              preserveWidgetStates: true,
            });
            nextActiveLayoutId = targetLayout.id;
            nextHistory.unshift({
              id: createId('hist'),
              timestamp: now,
              action: 'Opened with Layout',
              detail: targetLayout.name,
            });
          } else {
            nextHistory.unshift({
              id: createId('hist'),
              timestamp: now,
              action: 'Opened Project',
              detail: p.name,
            });
          }

          updatedToSave = {
            ...p,
            lastOpenedAt: now,
            workspace: nextWorkspace,
            activeLayoutId: nextActiveLayoutId,
            workHistory: nextHistory.slice(0, 30),
          };
          return updatedToSave;
        })
      );

      if (updatedToSave) {
        void saveProjectToDb(updatedToSave).catch(() => undefined);
      }

      setActiveProjectId(pid);
      setShowWidgetSettingsPanel(false);
      setSettingsPanelWidgetId(null);
      setPendingAiSelection(null);
      setShowConnectionEditor(false);
      setPendingDeleteWidgetConfirm(null);
      connectionInputsRef.current = {};
      connectionOutputsRef.current = {};
      setConnectionNodeInputs({});
      setConnectionNodeOutputs({});
      setConnectionLogs([]);
      setConnectionErrors([]);
      updateGlobalSettings((s) => ({
        ...s,
        lastActiveProjectId: pid,
        recentLayoutIds: targetLayout
          ? [targetLayout.id, ...s.recentLayoutIds.filter((id) => id !== targetLayout.id)].slice(0, 8)
          : s.recentLayoutIds,
      }));
    },
    [allAvailableLayouts, settings.defaultWidgetRowHeight, settings.defaultPanelHeaderMode, updateGlobalSettings]
  );

  // Configurable debounced auto-save for project edits
  const scheduleProjectSave = useCallback(
    (projectToSave: ProjectData) => {
      dirtyProjectRef.current = projectToSave;
      setSaveStatus('saving');
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (!settings.autoSaveEnabled) return;
      const delayMs = Math.max(1000, settings.autoSaveIntervalSec * 1000);
      autosaveTimerRef.current = window.setTimeout(() => {
        const target = dirtyProjectRef.current;
        if (!target) return;
        void saveProjectToDb(target)
          .then(() => {
            dirtyProjectRef.current = null;
            setSaveStatus('saved');
          })
          .catch((err) => {
            setSaveStatus('error');
            showNotice('err', `Auto-save failed: ${err instanceof Error ? err.message : 'IndexedDB write error'}`);
          });
      }, delayMs);
    },
    [settings.autoSaveEnabled, settings.autoSaveIntervalSec, showNotice]
  );

  const flushProjectSave = useCallback(
    async (explicitProject?: ProjectData) => {
      const target = explicitProject || dirtyProjectRef.current || activeProject;
      if (!target) return;
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      setSaveStatus('saving');
      try {
        await saveProjectToDb(target);
        dirtyProjectRef.current = null;
        setSaveStatus('saved');
        if (!explicitProject) {
          showNotice('ok', 'Project saved to IndexedDB.');
          const activeFile = target.files.find((f) => f.id === target.activeFileId) || target.files[0];
          emitWidgetTypeSignalsRef.current?.(
            ['code-editor'],
            'on-file-saved',
            {
              type: 'file.saved',
              fileId: activeFile?.id || null,
              fileName: activeFile?.name || null,
              timestamp: Date.now(),
            },
            'file.saved'
          );
        }
      } catch (err: unknown) {
        setSaveStatus('error');
        showNotice('err', `Save failed: ${err instanceof Error ? err.message : 'IndexedDB error'}`);
      }
    },
    [activeProject, showNotice]
  );

  const updateActiveProject = useCallback(
    (updater: (prev: ProjectData) => ProjectData) => {
      if (!activeProjectId) return;
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProjectId) return p;
          const next = { ...updater(p), updatedAt: Date.now() };
          if (activeProjectRef.current?.id === next.id) {
            activeProjectRef.current = next;
          }
          scheduleProjectSave(next);
          return next;
        })
      );
    },
    [activeProjectId, scheduleProjectSave]
  );

  const updateWidgetState = useCallback(
    (widgetId: string, statePatch: Record<string, unknown>) => {
      updateActiveProject((p) => {
        const w = p.workspace.widgets[widgetId];
        if (!w) return p;
        return {
          ...p,
          workspace: {
            ...p.workspace,
            widgets: {
              ...p.workspace.widgets,
              [widgetId]: { ...w, state: { ...w.state, ...statePatch } },
            },
          },
        };
      });
    },
    [updateActiveProject]
  );

  // Connection System dispatch executor & propagation engine helpers
  const executeConnectionDispatches = useCallback(
    (dispatches: EngineDispatchAction[]) => {
      if (dispatches.length === 0) return;
      for (const action of dispatches) {
        switch (action.kind) {
          case 'update-stdin':
            updateActiveProject((p) => ({ ...p, stdin: action.stdin }));
            break;

          case 'compile-code': {
            const now = Date.now();
            if (executionPhaseRef.current === 'idle' && now - lastAutomatedRunAtRef.current > 600) {
              lastAutomatedRunAtRef.current = now;
              window.setTimeout(() => {
                void runActiveCodeRef.current?.('', true);
              }, 0);
            }
            break;
          }

          case 'run-code': {
            const now = Date.now();
            if (executionPhaseRef.current === 'idle' && now - lastAutomatedRunAtRef.current > 600) {
              lastAutomatedRunAtRef.current = now;
              window.setTimeout(() => {
                void runActiveCodeRef.current?.(action.stdin, Boolean(action.compileOnly));
              }, 0);
            }
            break;
          }

          case 'run-tests': {
            const now = Date.now();
            if (executionPhaseRef.current === 'idle' && now - lastAutomatedRunAtRef.current > 600) {
              lastAutomatedRunAtRef.current = now;
              window.setTimeout(() => {
                void runAllTestCasesRef.current?.();
              }, 0);
            }
            break;
          }

          case 'open-file':
            updateActiveProject((p) => {
              if (!p.files.some((f) => f.id === action.fileId)) return p;
              const nextWidgets = { ...p.workspace.widgets };
              const firstEditor = Object.values(nextWidgets).find((w) => w.type === 'code-editor');
              if (firstEditor) {
                const tabs = Array.isArray(firstEditor.state.openTabIds)
                  ? (firstEditor.state.openTabIds as string[])
                  : [];
                nextWidgets[firstEditor.id] = {
                  ...firstEditor,
                  state: {
                    ...firstEditor.state,
                    openTabIds: tabs.includes(action.fileId) ? tabs : [...tabs, action.fileId],
                    activeTabId: action.fileId,
                  },
                };
              }
              return {
                ...p,
                activeFileId: action.fileId,
                workspace: { ...p.workspace, widgets: nextWidgets },
              };
            });
            break;

          case 'update-editor-code':
            updateActiveProject((p) => {
              const fid = p.activeFileId || p.files[0]?.id;
              if (!fid) return p;
              return {
                ...p,
                files: p.files.map((f) =>
                  f.id === fid ? { ...f, content: action.code, updatedAt: Date.now() } : f
                ),
              };
            });
            break;

          case 'format-active-file':
            updateActiveProject((p) => {
              const fid = p.activeFileId || p.files[0]?.id;
              if (!fid) return p;
              return {
                ...p,
                files: p.files.map((f) =>
                  f.id === fid
                    ? { ...f, content: formatCppCode(f.content, settings.editorTabSize), updatedAt: Date.now() }
                    : f
                ),
              };
            });
            break;

          case 'send-ai-prompt': {
            const proj = activeProjectRef.current;
            const activeFile = proj?.files.find((f) => f.id === proj.activeFileId) || proj?.files[0];
            setPendingAiSelection({
              fileId: activeFile?.id || '',
              fileName: activeFile?.name || 'workflow-context',
              selection: action.prompt,
              lineFrom: 1,
              lineTo: 1,
            });
            const hasAiWidget =
              proj && Object.values(proj.workspace.widgets).some((w) => w.type === 'ai-assistant');
            if (!hasAiWidget) {
              updateGlobalSettings((s) => ({
                ...s,
                sidePanelOpen: true,
                activeActivitySection: 'ai',
              }));
            }
            showNotice('ok', 'Sent workflow diagnostics to AI Assistant context.');
            break;
          }

          case 'update-widget-state':
            updateWidgetState(action.widgetId, action.statePatch);
            break;

          case 'append-notepad':
            updateActiveProject((p) => {
              const target = p.workspace.widgets[action.widgetId];
              if (!target) return p;
              const prevText = typeof target.state.text === 'string' ? target.state.text : '';
              const nextText = prevText ? `${prevText}\n${action.text}` : action.text;
              return {
                ...p,
                workspace: {
                  ...p.workspace,
                  widgets: {
                    ...p.workspace.widgets,
                    [action.widgetId]: {
                      ...target,
                      state: { ...target.state, text: nextText },
                    },
                  },
                },
              };
            });
            break;

          case 'append-terminal-log':
            updateActiveProject((p) => {
              const target = p.workspace.widgets[action.widgetId];
              if (!target) return p;
              const prevLines = Array.isArray(target.state.lines) ? target.state.lines : [];
              const nextLines = [
                ...prevLines,
                { id: createId('term'), kind: 'out', text: `[workflow] ${action.text}` },
              ].slice(-200);
              return {
                ...p,
                workspace: {
                  ...p.workspace,
                  widgets: {
                    ...p.workspace.widgets,
                    [action.widgetId]: {
                      ...target,
                      state: { ...target.state, lines: nextLines },
                    },
                  },
                },
              };
            });
            break;

          case 'run-terminal-command': {
            const cmd = action.command.trim().toLowerCase();
            if (cmd === 'yuzu build' || cmd === 'build') {
              void runActiveCodeRef.current?.('', true);
            } else if (cmd === 'yuzu test' || cmd === 'test') {
              void runAllTestCasesRef.current?.();
            } else if (cmd.startsWith('yuzu run') || cmd === 'run') {
              void runActiveCodeRef.current?.(undefined, false);
            } else {
              updateActiveProject((p) => {
                const target = p.workspace.widgets[action.widgetId];
                if (!target) return p;
                const prevLines = Array.isArray(target.state.lines) ? target.state.lines : [];
                const nextLines = [
                  ...prevLines,
                  { id: createId('term'), kind: 'cmd', text: `$ ${action.command}` },
                ].slice(-200);
                return {
                  ...p,
                  workspace: {
                    ...p.workspace,
                    widgets: {
                      ...p.workspace.widgets,
                      [action.widgetId]: { ...target, state: { ...target.state, lines: nextLines } },
                    },
                  },
                };
              });
            }
            break;
          }

          case 'update-shared-markdown':
            updateActiveProject((p) => ({ ...p, sharedMarkdown: action.text }));
            break;

          case 'add-todo':
            if (action.text.trim()) {
              const item: TodoItem = { id: createId('todo'), text: action.text.trim(), done: false };
              updateActiveProject((p) => ({ ...p, todos: [...p.todos, item] }));
            }
            break;

          case 'show-notification':
            showNotice(action.tone === 'err' ? 'err' : 'ok', action.message);
            break;

          case 'record-error-view': {
            const errRec: ConnectionErrorRecord = {
              id: createId('cerr'),
              timestamp: Date.now(),
              nodeId: action.nodeId,
              code: 'WORKFLOW_ERROR_VIEW',
              message: `${action.title}: ${action.message}`,
            };
            setConnectionErrors((prev) => [...prev, errRec].slice(-100));
            showNotice('err', `${action.title}: ${action.message}`);
            break;
          }
        }
      }
    },
    [settings.editorTabSize, showNotice, updateActiveProject, updateGlobalSettings, updateWidgetState]
  );

  const propagateConnectionNodeOutput = useCallback(
    (
      sourceNodeId: string,
      sourcePortId: string,
      payload: unknown,
      eventType?: ConnectionEventType,
      forceEvaluate = false
    ) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      const graph = proj.connectionGraph || createDefaultConnectionGraph();
      const hasNode = graph.nodes.some((n) => n.nodeId === sourceNodeId);
      if (!hasNode) return;

      const hasOutgoing = graph.connections.some(
        (c) =>
          c.sourceNodeId === sourceNodeId &&
          c.sourcePortId === sourcePortId &&
          c.enabled &&
          !c.paused
      );

      if (!hasOutgoing && !forceEvaluate) {
        connectionOutputsRef.current = {
          ...connectionOutputsRef.current,
          [sourceNodeId]: {
            ...(connectionOutputsRef.current[sourceNodeId] || {}),
            [sourcePortId]: payload,
          },
        };
        return;
      }

      const res = executeConnectionPropagation(graph, {
        sourceNodeId,
        sourcePortId,
        payload,
        eventType,
        initialNodeInputs: connectionInputsRef.current,
        initialNodeOutputs: connectionOutputsRef.current,
      });

      connectionInputsRef.current = res.nodeInputs;
      connectionOutputsRef.current = res.nodeOutputs;
      setConnectionNodeInputs(res.nodeInputs);
      setConnectionNodeOutputs(res.nodeOutputs);
      if (res.logs.length > 0) {
        setConnectionLogs((prev) => [...prev, ...res.logs].slice(-150));
      }
      if (res.errors.length > 0) {
        setConnectionErrors((prev) => [...prev, ...res.errors].slice(-100));
      }
      if (res.graph !== graph) {
        updateActiveProject((p) => ({ ...p, connectionGraph: res.graph }));
      }
      if (res.dispatches.length > 0) {
        executeConnectionDispatches(res.dispatches);
      }
    },
    [executeConnectionDispatches, updateActiveProject]
  );

  const emitWidgetSignal = useCallback(
    (widgetId: string, portId: string, payload: unknown, eventType?: ConnectionEventType) => {
      const proj = activeProjectRef.current;
      if (!proj?.connectionGraph) return;
      const matchingNodes = proj.connectionGraph.nodes.filter((n) => n.widgetId === widgetId);
      for (const node of matchingNodes) {
        propagateConnectionNodeOutput(node.nodeId, portId, payload, eventType, false);
      }
    },
    [propagateConnectionNodeOutput]
  );

  const emitWidgetTypeSignals = useCallback(
    (widgetTypes: WidgetTypeId[], portId: string, payload: unknown, eventType?: ConnectionEventType) => {
      const proj = activeProjectRef.current;
      if (!proj?.connectionGraph) return;
      const typeSet = new Set(widgetTypes);
      const matchingNodes = proj.connectionGraph.nodes.filter((n) => {
        if (n.kind !== 'widget') return false;
        const wType = n.widgetType || (n.widgetId ? proj.workspace.widgets[n.widgetId]?.type : undefined);
        return Boolean(wType && typeSet.has(wType));
      });
      for (const node of matchingNodes) {
        propagateConnectionNodeOutput(node.nodeId, portId, payload, eventType, false);
      }
    },
    [propagateConnectionNodeOutput]
  );
  emitWidgetTypeSignalsRef.current = emitWidgetTypeSignals;

  const applySavedLayout = useCallback(
    (layout: SavedLayoutDefinition, preserveStates = true) => {
      if (!activeProject) return;
      const nextWorkspace = buildWorkspaceFromSavedLayout({
        layout,
        files: activeProject.files,
        rowHeight: settings.defaultWidgetRowHeight,
        headerMode: settings.defaultPanelHeaderMode,
        existingWorkspace: activeProject.workspace,
        preserveWidgetStates: preserveStates,
      });
      updateActiveProject((p) => ({
        ...p,
        activeLayoutId: layout.id,
        workspace: nextWorkspace,
        workHistory: [
          {
            id: createId('hist'),
            timestamp: Date.now(),
            action: 'Applied Layout',
            detail: layout.name,
          },
          ...(p.workHistory || []),
        ].slice(0, 30),
      }));
      updateGlobalSettings((s) => ({
        ...s,
        recentLayoutIds: [layout.id, ...s.recentLayoutIds.filter((id) => id !== layout.id)].slice(0, 8),
      }));
      showNotice('ok', `Applied layout "${layout.name}".`);
    },
    [
      activeProject,
      settings.defaultWidgetRowHeight,
      settings.defaultPanelHeaderMode,
      updateActiveProject,
      updateGlobalSettings,
      showNotice,
    ]
  );

  const buildWorkspaceFromPreset = useCallback(
    (preset: DefaultLayoutPreset, files: ProjectFile[], rowHeight: number): WorkspaceLayout => {
      const mappedId = mapLegacyPresetToLayoutId(preset);
      const found =
        allAvailableLayouts.find((l) => l.id === mappedId) || STANDARD_LAYOUT_PRESETS[0];
      return buildWorkspaceFromSavedLayout({
        layout: found,
        files,
        rowHeight,
        headerMode: settings.defaultPanelHeaderMode,
        preserveWidgetStates: false,
      });
    },
    [allAvailableLayouts, settings.defaultPanelHeaderMode]
  );

  // Project Management handlers
  const handleCreateProject = async (data: {
    name: string;
    description: string;
    type: ProjectType;
    icon: string;
    color: string;
    tags: string[];
    template: ProjectTemplateKind;
    initialLayoutId: string;
  }) => {
    const baseProj = createEmptyProject({
      name: data.name,
      description: data.description,
      type: data.type,
      icon: data.icon,
      color: data.color,
      tags: data.tags,
      template: data.template,
      compilerDefaults: {
        standard: settings.defaultCppStandard,
        options: settings.defaultCompilerOptions,
        cpuTimeLimitSec: settings.defaultExecutionTimeoutSec,
        stdin: settings.defaultStdin,
      },
      defaultRowHeight: settings.defaultWidgetRowHeight,
    });
    const fallbackLayoutId =
      data.initialLayoutId || settings.defaultLayoutId || mapLegacyPresetToLayoutId(settings.defaultLayoutPreset);
    const chosenLayout =
      allAvailableLayouts.find((l) => l.id === fallbackLayoutId) || STANDARD_LAYOUT_PRESETS[0];
    const workspace = buildWorkspaceFromSavedLayout({
      layout: chosenLayout,
      files: baseProj.files,
      rowHeight: settings.defaultWidgetRowHeight,
      headerMode: settings.defaultPanelHeaderMode,
      preserveWidgetStates: false,
    });
    const proj: ProjectData = {
      ...baseProj,
      activeLayoutId: chosenLayout.id,
      workspace,
    };

    setProjects((prev) => [proj, ...prev]);
    updateGlobalSettings((s) => ({
      ...s,
      recentLayoutIds: [chosenLayout.id, ...s.recentLayoutIds.filter((id) => id !== chosenLayout.id)].slice(0, 8),
    }));
    try {
      await saveProjectToDb(proj);
      showNotice('ok', `Created project "${proj.name}".`);
    } catch (err: unknown) {
      showNotice('err', `Failed to save project: ${err instanceof Error ? err.message : 'IndexedDB error'}`);
    }
  };

  const handleRenameProject = useCallback(
    async (projectId: string, rawName: string) => {
      const nextName = rawName.trim();
      if (!nextName) return;
      let updated: ProjectData | null = null;
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          updated = { ...p, name: nextName, updatedAt: Date.now() };
          return updated;
        })
      );
      if (updated) {
        await saveProjectToDb(updated).catch(() => showNotice('err', 'Failed to rename project.'));
        showNotice('ok', `Renamed project to "${nextName}".`);
      }
    },
    [showNotice]
  );

  const handleDuplicateProject = useCallback(
    async (projectId: string) => {
      const orig = projects.find((p) => p.id === projectId);
      if (!orig) return;
      const now = Date.now();
      const copy: ProjectData = {
        ...JSON.parse(JSON.stringify(orig)),
        id: createId('proj'),
        name: `${orig.name} (Copy)`,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
        isFavorite: false,
        trashedAt: null,
        workHistory: [
          {
            id: createId('hist'),
            timestamp: now,
            action: 'Duplicated Project',
            detail: `From ${orig.name}`,
          },
        ],
      };
      setProjects((prev) => [copy, ...prev]);
      await saveProjectToDb(copy).catch(() => showNotice('err', 'Failed to save duplicated project.'));
      showNotice('ok', `Duplicated "${orig.name}".`);
    },
    [projects, showNotice]
  );

  const handleToggleFavoriteProject = useCallback(
    async (projectId: string) => {
      let updated: ProjectData | null = null;
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          updated = { ...p, isFavorite: !p.isFavorite };
          return updated;
        })
      );
      if (updated) {
        await saveProjectToDb(updated).catch(() => undefined);
      }
    },
    []
  );

  const handleExportProjectJson = useCallback(
    (projectId: string) => {
      const proj = projects.find((p) => p.id === projectId);
      if (!proj) return;
      const payload = {
        app: 'YuzuCode-Project',
        version: 3,
        exportedAt: Date.now(),
        project: proj,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${proj.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.yuzucode.json`;
      a.click();
      URL.revokeObjectURL(url);
      showNotice('ok', `Exported "${proj.name}" as JSON.`);
    },
    [projects, showNotice]
  );

  const handleMoveToTrash = async (projectId: string) => {
    let updated: ProjectData | null = null;
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        updated = { ...p, trashedAt: Date.now() };
        return updated;
      })
    );
    if (activeProjectId === projectId) setActiveProjectId(null);
    if (updated) {
      await saveProjectToDb(updated).catch(() => showNotice('err', 'Failed to update Trash in IndexedDB.'));
    }
  };

  const handleRestoreProject = async (projectId: string) => {
    let updated: ProjectData | null = null;
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        updated = { ...p, trashedAt: null };
        return updated;
      })
    );
    if (updated) {
      await saveProjectToDb(updated).catch(() => showNotice('err', 'Failed to restore project.'));
    }
  };

  const handleDeletePermanently = async (projectId: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    await deleteProjectFromDb(projectId).catch(() => showNotice('err', 'Failed to delete project permanently.'));
  };

  const handleEmptyTrash = async () => {
    const trashedIds = projects.filter((p) => p.trashedAt !== null).map((p) => p.id);
    setProjects((prev) => prev.filter((p) => p.trashedAt === null));
    for (const id of trashedIds) {
      await deleteProjectFromDb(id).catch(() => undefined);
    }
  };

  // Widget addition / duplication / closing
  const createWidgetInstance = useCallback(
    (type: WidgetTypeId, initialState: Record<string, unknown> = {}): WidgetInstance => {
      const cat = getCatalogItem(type);
      const baseState: Record<string, unknown> = { ...initialState };
      if (type === 'code-editor' && !Array.isArray(baseState.openTabIds)) {
        const activeFid = activeProject?.activeFileId || activeProject?.files[0]?.id;
        baseState.openTabIds = activeFid ? [activeFid] : [];
        baseState.activeTabId = activeFid || null;
      }
      return {
        id: createId('w'),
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
          headerMode: settings.defaultPanelHeaderMode,
          title: cat.name,
          icon: cat.icon,
        },
        state: baseState,
      };
    },
    [activeProject, settings.defaultPanelHeaderMode]
  );

  const addWidgetToWorkspace = useCallback(
    (type: WidgetTypeId, col?: number, row?: number, initialState?: Record<string, unknown>) => {
      if (!activeProject) return;
      const cat = getCatalogItem(type);
      const instance = createWidgetInstance(type, initialState);

      updateActiveProject((p) => {
        let nextPanels: GridPanel[];
        if (typeof col === 'number' && typeof row === 'number') {
          const newPanel: GridPanel = {
            id: createId('panel'),
            col: Math.max(0, Math.min(12 - cat.defaultColSpan, col)),
            row: Math.max(0, row),
            colSpan: cat.defaultColSpan,
            rowSpan: cat.defaultRowSpan,
            widgetIds: [instance.id],
            activeWidgetId: instance.id,
          };
          nextPanels = resolveGridCollisions([...p.workspace.panels, newPanel], newPanel.id, 12);
        } else {
          nextPanels = addPanelTiled(p.workspace.panels, {
            panelId: createId('panel'),
            widgetId: instance.id,
            widgetType: type,
            defaultColSpan: cat.defaultColSpan,
            defaultRowSpan: cat.defaultRowSpan,
            totalCols: 12,
          });
        }

        return {
          ...p,
          workspace: {
            ...p.workspace,
            widgets: { ...p.workspace.widgets, [instance.id]: instance },
            panels: nextPanels,
          },
        };
      });

      updateGlobalSettings((s) => ({
        ...s,
        widgetAddOrder: [...s.widgetAddOrder.filter((t) => t !== type), type],
        widgetUsageCounts: {
          ...s.widgetUsageCounts,
          [type]: (s.widgetUsageCounts[type] || 0) + 1,
        },
      }));
    },
    [activeProject, createWidgetInstance, updateActiveProject, updateGlobalSettings]
  );

  const handleAddCustomWidget = useCallback(
    (def: CustomWidgetDefinition) => {
      if (!activeProject) return;
      const wid = createId('w');
      const instance: WidgetInstance = {
        id: wid,
        type: 'custom-widget',
        customDefId: def.id,
        appearance: {
          backgroundColor: '',
          textColor: '',
          borderColor: '',
          borderWidth: 1,
          borderRadius: 0,
          opacity: 1,
          shadow: 'none',
          headerVisible: true,
          headerMode: settings.defaultPanelHeaderMode,
          title: def.name,
          icon: def.icon,
        },
        state: {
          content: def.defaultContent || '',
          items: [],
        },
      };

      updateActiveProject((p) => {
        const nextPanels = addPanelTiled(p.workspace.panels, {
          panelId: createId('panel'),
          widgetId: wid,
          widgetType: 'custom-widget',
          defaultColSpan: def.defaultColSpan || 4,
          defaultRowSpan: def.defaultRowSpan || 4,
          totalCols: 12,
        });
        return {
          ...p,
          workspace: {
            ...p.workspace,
            widgets: { ...p.workspace.widgets, [wid]: instance },
            panels: nextPanels,
          },
        };
      });

      updateGlobalSettings((s) => ({
        ...s,
        widgetAddOrder: [...s.widgetAddOrder.filter((t) => t !== 'custom-widget'), 'custom-widget'],
        widgetUsageCounts: {
          ...s.widgetUsageCounts,
          [def.id]: (s.widgetUsageCounts[def.id] || 0) + 1,
        },
      }));
    },
    [activeProject, settings.defaultPanelHeaderMode, updateActiveProject, updateGlobalSettings]
  );

  const duplicateWidget = useCallback(
    (widgetId: string) => {
      if (!activeProject) return;
      const orig = activeProject.workspace.widgets[widgetId];
      if (!orig) return;
      const origPanel = activeProject.workspace.panels.find((pl) => pl.widgetIds.includes(widgetId));
      const origCat = getCatalogItem(orig.type);
      const newWidgetId = createId('w');
      const cloned: WidgetInstance = {
        ...orig,
        id: newWidgetId,
        appearance: { ...orig.appearance, title: `${orig.appearance.title} (Copy)` },
        state: JSON.parse(JSON.stringify(orig.state)),
      };

      updateActiveProject((p) => {
        const nextPanels = addPanelTiled(p.workspace.panels, {
          panelId: createId('panel'),
          widgetId: newWidgetId,
          widgetType: orig.type,
          defaultColSpan: origCat.defaultColSpan,
          defaultRowSpan: origCat.defaultRowSpan,
          totalCols: 12,
          preferredTargetPanelId: origPanel?.id,
        });
        return {
          ...p,
          workspace: {
            ...p.workspace,
            widgets: { ...p.workspace.widgets, [newWidgetId]: cloned },
            panels: nextPanels,
          },
        };
      });
    },
    [activeProject, updateActiveProject]
  );

  const executeCloseWidget = useCallback(
    (widgetId: string) => {
      updateActiveProject((p) => {
        const nextWidgets = { ...p.workspace.widgets };
        delete nextWidgets[widgetId];
        const nextPanels: GridPanel[] = [];
        let removedPanel: GridPanel | null = null;
        for (const panel of p.workspace.panels) {
          if (!panel.widgetIds.includes(widgetId)) {
            nextPanels.push(panel);
            continue;
          }
          const remaining = panel.widgetIds.filter((id) => id !== widgetId);
          if (remaining.length > 0) {
            nextPanels.push({
              ...panel,
              widgetIds: remaining,
              activeWidgetId: panel.activeWidgetId === widgetId ? remaining[0] : panel.activeWidgetId,
            });
          } else {
            removedPanel = panel;
          }
        }
        const finalPanels = removedPanel
          ? reclaimSpaceOnClose(nextPanels, removedPanel)
          : nextPanels;
        const cleanedGraph = removeWidgetAndCleanupConnections(
          p.connectionGraph || createDefaultConnectionGraph(),
          widgetId
        ).graph;
        return {
          ...p,
          workspace: { ...p.workspace, widgets: nextWidgets, panels: finalPanels },
          connectionGraph: cleanedGraph,
        };
      });
      if (settingsPanelWidgetId === widgetId) {
        setShowWidgetSettingsPanel(false);
        setSettingsPanelWidgetId(null);
      }
    },
    [updateActiveProject, settingsPanelWidgetId]
  );

  const requestCloseWidget = useCallback(
    (widgetId: string) => {
      const proj = activeProjectRef.current;
      if (!proj) return;
      const count = countConnectionsForWidget(proj.connectionGraph, widgetId);
      if (count > 0) {
        const w = proj.workspace.widgets[widgetId];
        setPendingDeleteWidgetConfirm({
          widgetId,
          title: w?.appearance.title || widgetId,
          count,
        });
        return;
      }
      executeCloseWidget(widgetId);
    },
    [executeCloseWidget]
  );

  const handleApplyConnectionTemplate = useCallback(
    (template: ConnectionTemplate, autoAddMissing: boolean, replaceExisting: boolean) => {
      const proj = activeProjectRef.current;
      if (!proj) return;

      let workingWidgets = { ...proj.workspace.widgets };
      let workingPanels = [...proj.workspace.panels];
      let addedWidgetCount = 0;

      if (autoAddMissing) {
        const missingTypes = findMissingWidgetTypesForTemplate(template, workingWidgets);
        for (const wType of missingTypes) {
          const cat = getCatalogItem(wType);
          const instance = createWidgetInstance(wType);
          workingWidgets = { ...workingWidgets, [instance.id]: instance };
          workingPanels = addPanelTiled(workingPanels, {
            panelId: createId('panel'),
            widgetId: instance.id,
            widgetType: wType,
            defaultColSpan: cat.defaultColSpan,
            defaultRowSpan: cat.defaultRowSpan,
            totalCols: 12,
          });
          addedWidgetCount++;
        }
      }

      const applied = applyConnectionTemplate({
        graph: proj.connectionGraph || createDefaultConnectionGraph(),
        template,
        workspaceWidgets: workingWidgets,
        replaceExisting,
      });

      updateActiveProject((p) => ({
        ...p,
        workspace: {
          ...p.workspace,
          widgets: workingWidgets,
          panels: workingPanels,
        },
        connectionGraph: syncWidgetTitlesInGraph(applied.graph, workingWidgets),
      }));

      const extraMsg = addedWidgetCount > 0 ? `, auto-added ${addedWidgetCount} widget(s)` : '';
      showNotice(
        'ok',
        `Applied template "${template.name}" (${applied.addedNodes} nodes, ${applied.addedConnections} connections${extraMsg}).`
      );
    },
    [createWidgetInstance, showNotice, updateActiveProject]
  );

  // File Operations
  const createNewFile = useCallback(
    (rawName: string): { ok: boolean; error?: string } => {
      if (!activeProject) return { ok: false, error: 'No active project.' };
      const name = rawName.trim();
      if (!name) return { ok: false, error: 'File name cannot be empty.' };
      if (activeProject.type === 'single-file' && activeProject.files.length >= 1) {
        return { ok: false, error: 'Single-file project allows only 1 file.' };
      }
      if (activeProject.files.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
        return { ok: false, error: `File "${name}" already exists.` };
      }

      const newFileId = createId('file');
      updateActiveProject((p) => {
        // Also open the new file in the first code-editor widget if one exists
        const nextWidgets = { ...p.workspace.widgets };
        const firstEditor = Object.values(nextWidgets).find((w) => w.type === 'code-editor');
        if (firstEditor) {
          const tabs = Array.isArray(firstEditor.state.openTabIds) ? (firstEditor.state.openTabIds as string[]) : [];
          nextWidgets[firstEditor.id] = {
            ...firstEditor,
            state: {
              ...firstEditor.state,
              openTabIds: [...tabs, newFileId],
              activeTabId: newFileId,
            },
          };
        }
        return {
          ...p,
          files: [
            ...p.files,
            { id: newFileId, name, content: '', order: p.files.length, updatedAt: Date.now() },
          ],
          activeFileId: newFileId,
          workspace: { ...p.workspace, widgets: nextWidgets },
        };
      });
      return { ok: true };
    },
    [activeProject, updateActiveProject]
  );

  const renameFile = useCallback(
    (fileId: string, rawName: string): { ok: boolean; error?: string } => {
      if (!activeProject) return { ok: false, error: 'No active project.' };
      const name = rawName.trim();
      if (!name) return { ok: false, error: 'File name cannot be empty.' };
      if (activeProject.files.some((f) => f.id !== fileId && f.name.toLowerCase() === name.toLowerCase())) {
        return { ok: false, error: `File "${name}" already exists.` };
      }
      updateActiveProject((p) => ({
        ...p,
        files: p.files.map((f) => (f.id === fileId ? { ...f, name, updatedAt: Date.now() } : f)),
      }));
      return { ok: true };
    },
    [activeProject, updateActiveProject]
  );

  const deleteFile = useCallback(
    (fileId: string) => {
      updateActiveProject((p) => {
        const remaining = p.files.filter((f) => f.id !== fileId);
        const nextWidgets = { ...p.workspace.widgets };
        for (const w of Object.values(nextWidgets)) {
          if (w.type === 'code-editor') {
            const tabs = ((w.state.openTabIds as string[]) || []).filter((id) => id !== fileId);
            nextWidgets[w.id] = {
              ...w,
              state: {
                ...w.state,
                openTabIds: tabs,
                activeTabId: w.state.activeTabId === fileId ? tabs[0] || null : w.state.activeTabId,
              },
            };
          }
        }
        return {
          ...p,
          files: remaining,
          activeFileId: p.activeFileId === fileId ? remaining[0]?.id || null : p.activeFileId,
          workspace: { ...p.workspace, widgets: nextWidgets },
        };
      });
    },
    [updateActiveProject]
  );

  const moveFileOrder = useCallback(
    (fileId: string, dir: -1 | 1) => {
      updateActiveProject((p) => {
        const sorted = [...p.files].sort((a, b) => a.order - b.order);
        const idx = sorted.findIndex((f) => f.id === fileId);
        const nextIdx = idx + dir;
        if (idx === -1 || nextIdx < 0 || nextIdx >= sorted.length) return p;
        [sorted[idx], sorted[nextIdx]] = [sorted[nextIdx], sorted[idx]];
        return {
          ...p,
          files: sorted.map((f, i) => ({ ...f, order: i })),
        };
      });
    },
    [updateActiveProject]
  );

  const selectFileInEditor = useCallback(
    (fileId: string) => {
      updateActiveProject((p) => {
        const nextWidgets = { ...p.workspace.widgets };
        const firstEditor = Object.values(nextWidgets).find((w) => w.type === 'code-editor');
        if (firstEditor) {
          const tabs = Array.isArray(firstEditor.state.openTabIds) ? (firstEditor.state.openTabIds as string[]) : [];
          nextWidgets[firstEditor.id] = {
            ...firstEditor,
            state: {
              ...firstEditor.state,
              openTabIds: tabs.includes(fileId) ? tabs : [...tabs, fileId],
              activeTabId: fileId,
            },
          };
        }
        return {
          ...p,
          activeFileId: fileId,
          workspace: { ...p.workspace, widgets: nextWidgets },
        };
      });
      const fileObj = activeProjectRef.current?.files.find((f) => f.id === fileId);
      if (fileObj) {
        emitWidgetTypeSignals(['file-explorer'], 'selected-file', fileObj, 'file.changed');
        emitWidgetTypeSignals(['file-explorer'], 'on-file-changed', fileObj, 'file.changed');
        emitWidgetTypeSignals(['code-editor'], 'code', fileObj.content, 'file.changed');
      }
    },
    [emitWidgetTypeSignals, updateActiveProject]
  );

  const openInNewEditorWidget = useCallback(
    (fileId: string) => {
      addWidgetToWorkspace('code-editor', undefined, undefined, {
        openTabIds: [fileId],
        activeTabId: fileId,
      });
    },
    [addWidgetToWorkspace]
  );

  const formatFileById = useCallback(
    (fileId: string) => {
      updateActiveProject((p) => ({
        ...p,
        files: p.files.map((f) =>
          f.id === fileId
            ? { ...f, content: formatCppCode(f.content, settings.editorTabSize), updatedAt: Date.now() }
            : f
        ),
      }));
      showNotice('ok', 'Formatted C++ file.');
    },
    [updateActiveProject, settings.editorTabSize, showNotice]
  );

  const registerEditorActions = useCallback(
    (widgetId: string, actions: EditorRegisteredActions) => {
      editorActionsRef.current[widgetId] = actions;
    },
    []
  );

  const jumpToFileLine = useCallback(
    (fileId: string, lineNumber: number) => {
      if (!activeProject) return;
      pendingScrollRef.current = { fileId, line: Math.max(1, lineNumber) };

      const editors = Object.values(activeProject.workspace.widgets).filter(
        (w) => w.type === 'code-editor'
      );
      if (editors.length === 0) {
        addWidgetToWorkspace('code-editor', undefined, undefined, {
          openTabIds: [fileId],
          activeTabId: fileId,
        });
        updateActiveProject((p) => ({ ...p, activeFileId: fileId }));
        return;
      }

      const firstEditor = editors[0];
      if (activeProject.activeFileId === fileId && firstEditor.state.activeTabId === fileId) {
        editorActionsRef.current[firstEditor.id]?.scrollToLine(Math.max(1, lineNumber));
        pendingScrollRef.current = null;
        return;
      }
      selectFileInEditor(fileId);
    },
    [activeProject, addWidgetToWorkspace, selectFileInEditor, updateActiveProject]
  );

  // Flush queued scroll-to-line after switching file or mounting a code editor widget
  useEffect(() => {
    const pending = pendingScrollRef.current;
    if (!pending || !activeProject || activeProject.activeFileId !== pending.fileId) return;
    const firstEditor = Object.values(activeProject.workspace.widgets).find(
      (w) => w.type === 'code-editor'
    );
    if (!firstEditor) return;
    const raf = window.requestAnimationFrame(() => {
      const act = editorActionsRef.current[firstEditor.id];
      if (act) {
        act.scrollToLine(pending.line);
        pendingScrollRef.current = null;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeProject]);

  const handleSendSelectionToAi = useCallback(
    (info: PendingAiSelectionInfo) => {
      setPendingAiSelection(info);
      const hasAiWidgetOnCanvas =
        activeProject &&
        Object.values(activeProject.workspace.widgets).some((w) => w.type === 'ai-assistant');
      if (!hasAiWidgetOnCanvas) {
        updateGlobalSettings((s) => ({
          ...s,
          sidePanelOpen: true,
          activeActivitySection: 'ai',
        }));
      }
    },
    [activeProject, updateGlobalSettings]
  );

  const insertTextIntoActiveEditor = useCallback(
    (txt: string) => {
      if (!activeProject) return;
      const editors = Object.values(activeProject.workspace.widgets).filter((w) => w.type === 'code-editor');
      const target = editors[0];
      if (!target) {
        showNotice('err', 'Add a Code Editor widget to insert code.');
        return;
      }
      editorActionsRef.current[target.id]?.insertText(txt);
    },
    [activeProject, showNotice]
  );

  const handleStopExecution = useCallback(() => {
    if (activeExecAbortRef.current) {
      activeExecAbortRef.current.abort();
      activeExecAbortRef.current = null;
    }
    setExecutionPhase('idle');
    showNotice('ok', 'Execution stopped.');
  }, [showNotice]);

  // Judge0 CE Execution Engine (Backend Proxy)
  const callJudge0Endpoint = useCallback(
    async (
      sourceCode: string,
      stdin: string,
      compileOnly: boolean,
      projSnapshot: ProjectData,
      signal?: AbortSignal
    ): Promise<ExecutionRecord> => {
      const endpoint = compileOnly ? '/api/judge0/compile' : '/api/judge0/run';
      const activeFile =
        projSnapshot.files.find((f) => f.id === projSnapshot.activeFileId) || projSnapshot.files[0];

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          sourceCode,
          stdin,
          cppStandard: projSnapshot.compiler.standard,
          compilerOptions: projSnapshot.compiler.options,
          cpuTimeLimit: projSnapshot.compiler.cpuTimeLimitSec,
          memoryLimit: projSnapshot.compiler.memoryLimitKb,
        }),
      });

      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok || !data) {
        const message = (data?.message as string) || `Server returned HTTP ${res.status}`;
        const errType = (data?.errorType as string) || 'judge0_api_error';
        return {
          id: createId('exec'),
          timestamp: Date.now(),
          fileName: activeFile?.name || 'main.cpp',
          cppStandard: projSnapshot.compiler.standard,
          compilerOptions: projSnapshot.compiler.options,
          stdin,
          stdout: '',
          stderr: [message, data?.details ? String(data.details) : ''].filter(Boolean).join('\n'),
          compileOutput: '',
          statusDescription: message,
          errorType: errType,
          executionTimeMs: 0,
          memoryUsageKb: 0,
          exitCode: null,
        };
      }

      return {
        id: createId('exec'),
        timestamp: Date.now(),
        fileName: activeFile?.name || 'main.cpp',
        cppStandard: projSnapshot.compiler.standard,
        compilerOptions: projSnapshot.compiler.options,
        stdin,
        stdout: String(data.stdout ?? ''),
        stderr: String(data.stderr ?? ''),
        compileOutput: String(data.compileOutput ?? ''),
        statusDescription: String(data.statusDescription ?? 'Completed'),
        errorType: String(data.errorType ?? 'none'),
        executionTimeMs: Number(data.executionTimeMs ?? 0),
        memoryUsageKb: Number(data.memoryUsageKb ?? 0),
        exitCode: typeof data.exitCode === 'number' ? data.exitCode : null,
        compilerName: typeof data.compilerName === 'string' ? data.compilerName : undefined,
        compilerFlags: typeof data.compilerFlags === 'string' ? data.compilerFlags : undefined,
        note: typeof data.note === 'string' ? data.note : undefined,
      };
    },
    []
  );

  const runActiveCode = useCallback(
    async (customStdin?: string, compileOnly = false): Promise<ExecutionRecord | null> => {
      if (!activeProject) return null;
      const activeFile =
        activeProject.files.find((f) => f.id === activeProject.activeFileId) || activeProject.files[0];
      if (!activeFile || !activeFile.content.trim()) {
        showNotice('err', 'Active C++ file is empty. Write code before running.');
        return null;
      }

      activeExecAbortRef.current?.abort();
      const controller = new AbortController();
      activeExecAbortRef.current = controller;

      setExecutionPhase('compiling');
      emitWidgetTypeSignals(
        ['compiler-settings', 'terminal'],
        'on-execution-started',
        {
          type: 'execution.started',
          fileName: activeFile.name,
          compileOnly,
          timestamp: Date.now(),
        },
        'execution.started'
      );

      const timer = window.setTimeout(() => {
        if (!compileOnly && !controller.signal.aborted) setExecutionPhase('running');
      }, 450);

      try {
        const stdinToUse = customStdin !== undefined ? customStdin : activeProject.stdin;
        const record = await callJudge0Endpoint(
          activeFile.content,
          stdinToUse,
          compileOnly,
          activeProject,
          controller.signal
        );
        updateActiveProject((p) => ({
          ...p,
          lastExecution: record,
          executionHistory: [record, ...p.executionHistory].slice(0, 50),
        }));
        if (record.errorType !== 'none') {
          showNotice('err', record.statusDescription);
        }

        const isOk = record.errorType === 'none';
        const evtType: ConnectionEventType = isOk ? 'execution.completed' : 'execution.failed';
        emitWidgetTypeSignals(
          ['compiler-settings', 'terminal', 'execution-history'],
          'execution-result',
          record,
          evtType
        );
        emitWidgetTypeSignals(
          ['compiler-settings', 'terminal', 'stdout-output'],
          'stdout',
          record.stdout,
          evtType
        );
        emitWidgetTypeSignals(['runtime-memory'], 'time-ms', record.executionTimeMs, evtType);
        emitWidgetTypeSignals(['runtime-memory'], 'memory-kb', record.memoryUsageKb, evtType);

        if (isOk) {
          emitWidgetTypeSignals(['compiler-settings', 'terminal'], 'on-execution-completed', record, evtType);
          emitWidgetTypeSignals(['debug-information'], 'has-error', false, evtType);
        } else {
          const diag = record.compileOutput || record.stderr || record.statusDescription;
          emitWidgetTypeSignals(['compiler-settings'], 'stderr', diag, evtType);
          emitWidgetTypeSignals(['compiler-settings', 'debug-information'], 'on-execution-failed', record, evtType);
          emitWidgetTypeSignals(['debug-information'], 'error-text', diag, evtType);
          emitWidgetTypeSignals(['debug-information'], 'has-error', true, evtType);
        }

        return record;
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return null;
        }
        const msg = err instanceof Error ? err.message : 'Network error calling Judge0 proxy.';
        showNotice('err', msg);
        return null;
      } finally {
        window.clearTimeout(timer);
        if (activeExecAbortRef.current === controller) {
          activeExecAbortRef.current = null;
        }
        setExecutionPhase('idle');
      }
    },
    [activeProject, callJudge0Endpoint, emitWidgetTypeSignals, showNotice, updateActiveProject]
  );
  runActiveCodeRef.current = runActiveCode;

  const runAllTestCases = useCallback(
    async (singleIndex?: number) => {
      if (!activeProject) return;
      const activeFile =
        activeProject.files.find((f) => f.id === activeProject.activeFileId) || activeProject.files[0];
      if (!activeFile || !activeFile.content.trim()) {
        showNotice('err', 'Active C++ file is empty.');
        return;
      }
      const cases = singleIndex
        ? activeProject.testCases[singleIndex - 1]
          ? [activeProject.testCases[singleIndex - 1]]
          : []
        : activeProject.testCases;
      if (cases.length === 0) {
        showNotice('err', 'No test cases available to run.');
        return;
      }

      activeExecAbortRef.current?.abort();
      const controller = new AbortController();
      activeExecAbortRef.current = controller;

      setExecutionPhase('running');
      const results: TestCaseResult[] = [];
      const timeLimitMs = activeProject.compiler.cpuTimeLimitSec * 1000;

      try {
        for (const tc of cases) {
          if (controller.signal.aborted) break;
          const rec = await callJudge0Endpoint(
            activeFile.content,
            tc.input,
            false,
            activeProject,
            controller.signal
          );
          const statusId =
            rec.errorType === 'compilation_error'
              ? 6
              : rec.errorType === 'timeout'
              ? 5
              : rec.errorType === 'runtime_error'
              ? 11
              : rec.errorType === 'judge0_api_error' || rec.errorType === 'network_error'
              ? 13
              : 3;

          const verdict = evaluateTestCaseVerdict({
            statusId,
            actualOutput: rec.stdout,
            expectedOutput: tc.expectedOutput,
            executionTimeMs: rec.executionTimeMs,
            timeLimitMs,
          });

          results.push({
            testCaseId: tc.id,
            testCaseName: tc.name,
            verdict,
            actualOutput: rec.stdout,
            expectedOutput: tc.expectedOutput,
            stderr: rec.stderr,
            compileOutput: rec.compileOutput,
            executionTimeMs: rec.executionTimeMs,
            memoryUsageKb: rec.memoryUsageKb,
            exitCode: rec.exitCode,
          });

          if (verdict === 'CE' || verdict === 'ERR') {
            break;
          }
        }

        if (!controller.signal.aborted) {
          updateActiveProject((p) => ({
            ...p,
            lastTestResults: results,
          }));

          const overall = summarizeOverallVerdict(results);
          const failedCount = results.filter((r) => r.verdict !== 'AC').length;
          const summaryObj = {
            overallVerdict: overall,
            passed: results.length - failedCount,
            total: results.length,
            maxTimeMs: results.reduce((m, r) => Math.max(m, r.executionTimeMs), 0),
          };
          const evtType: ConnectionEventType = failedCount > 0 ? 'test.failed' : 'test.completed';
          emitWidgetTypeSignals(['test-case-manager', 'test-results'], 'test-results', results, evtType);
          emitWidgetTypeSignals(['test-case-manager'], 'verdict-summary', summaryObj, evtType);
          emitWidgetTypeSignals(['test-results', 'verdict'], 'overall-verdict', overall, evtType);
          emitWidgetTypeSignals(['test-results'], 'failed-count', failedCount, evtType);
          emitWidgetTypeSignals(['verdict'], 'is-ac', failedCount === 0 && results.length > 0, evtType);
          emitWidgetTypeSignals(
            ['test-case-manager'],
            failedCount > 0 ? 'on-test-failed' : 'on-test-completed',
            summaryObj,
            evtType
          );
        }
      } catch (err: unknown) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          showNotice('err', err instanceof Error ? err.message : 'Test execution failed.');
        }
      } finally {
        if (activeExecAbortRef.current === controller) {
          activeExecAbortRef.current = null;
        }
        setExecutionPhase('idle');
      }
    },
    [activeProject, callJudge0Endpoint, emitWidgetTypeSignals, showNotice, updateActiveProject]
  );
  runAllTestCasesRef.current = runAllTestCases;

  const runStressTest = useCallback(
    async (params: {
      bruteCode: string;
      trials: number;
      kind: RandomInputKind;
      count: number;
      minVal: number;
      maxVal: number;
    }) => {
      if (!activeProject) return { status: 'No active project.' };
      const activeFile =
        activeProject.files.find((f) => f.id === activeProject.activeFileId) || activeProject.files[0];
      if (!activeFile || !activeFile.content.trim()) {
        return { status: 'Active C++ file is empty.' };
      }

      for (let t = 1; t <= params.trials; t++) {
        const input = generateRandomTestInput({
          kind: params.kind,
          count: params.count,
          minVal: params.minVal,
          maxVal: params.maxVal,
        });
        const [mainRec, bruteRec] = await Promise.all([
          callJudge0Endpoint(activeFile.content, input, false, activeProject),
          callJudge0Endpoint(params.bruteCode, input, false, activeProject),
        ]);
        if (mainRec.errorType !== 'none' || bruteRec.errorType !== 'none') {
          return {
            status: `Stopped on trial #${t}: ${mainRec.errorType !== 'none' ? mainRec.statusDescription : bruteRec.statusDescription}`,
            counterexample: input,
            mainOut: mainRec.stdout,
            bruteOut: bruteRec.stdout,
          };
        }
        if (normalizeJudgeOutput(mainRec.stdout) !== normalizeJudgeOutput(bruteRec.stdout)) {
          return {
            status: `Mismatch found on trial #${t}!`,
            counterexample: input,
            mainOut: mainRec.stdout,
            bruteOut: bruteRec.stdout,
          };
        }
      }
      return { status: `All ${params.trials} stress test trials matched!` };
    },
    [activeProject, callJudge0Endpoint]
  );

  // Backup Export & Import
  const handleExportBackup = useCallback(() => {
    const payload: BackupPayload = {
      app: 'YuzuCode',
      version: 2,
      exportedAt: Date.now(),
      settings,
      projects,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yuzucode-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('ok', 'JSON backup exported.');
  }, [projects, settings, showNotice]);

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const check = validateBackupPayload(parsed);
        if (!check.valid) {
          setImportError(check.error);
          return;
        }
        setImportError('');
        setPendingImportBackup(check.data);
      } catch {
        setImportError('Selected file is not valid JSON.');
      }
    };
    reader.readAsText(file);
  };

  const confirmImportBackup = async () => {
    if (!pendingImportBackup) return;
    try {
      await replaceAllBackupData(pendingImportBackup);
      setProjects(pendingImportBackup.projects);
      setSettings(pendingImportBackup.settings);
      setActiveProjectId(null);
      setPendingImportBackup(null);
      showNotice('ok', 'Backup imported and restored.');
    } catch (err: unknown) {
      showNotice('err', `Import failed: ${err instanceof Error ? err.message : 'IndexedDB error'}`);
    }
  };

  // Unified Command Palette registry
  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const activeFile = activeProject?.files.find((f) => f.id === activeProject.activeFileId);
    const cmds: PaletteCommand[] = [
      {
        id: 'exec-run',
        title: 'Run Active File',
        category: 'Execution',
        shortcut: settings.shortcuts['run-active'],
        disabledReason: !activeProject ? 'Open a project first.' : !activeFile ? 'No active C++ file selected.' : undefined,
        run: () => void runActiveCode(undefined, false),
      },
      {
        id: 'exec-compile',
        title: 'Compile Active File (Build Only)',
        category: 'Execution',
        shortcut: settings.shortcuts['compile-active'],
        disabledReason: !activeProject ? 'Open a project first.' : !activeFile ? 'No active C++ file selected.' : undefined,
        run: () => void runActiveCode('', true),
      },
      {
        id: 'editor-format',
        title: 'Format C++ File',
        category: 'Editor',
        shortcut: settings.shortcuts['format-file'],
        disabledReason: !activeFile ? 'No active C++ file open to format.' : undefined,
        run: () => activeFile && formatFileById(activeFile.id),
      },
      {
        id: 'editor-toggle-minimap',
        title: settings.editorMinimap ? 'Disable Editor Minimap' : 'Enable Editor Minimap',
        category: 'Editor',
        run: () => updateGlobalSettings((s) => ({ ...s, editorMinimap: !s.editorMinimap })),
      },
      {
        id: 'editor-toggle-wrap',
        title: settings.editorWordWrap ? 'Disable Word Wrap' : 'Enable Word Wrap',
        category: 'Editor',
        run: () => updateGlobalSettings((s) => ({ ...s, editorWordWrap: !s.editorWordWrap })),
      },
      {
        id: 'cp-run-tests',
        title: 'Run All Test Cases',
        category: 'Competitive Programming',
        disabledReason:
          !activeProject || activeProject.testCases.length === 0
            ? 'Add at least one test case first.'
            : undefined,
        run: () => void runAllTestCases(),
      },
      {
        id: 'store-open',
        title: 'Open Widget Store',
        category: 'Widgets',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => setShowStore(true),
      },
      {
        id: 'connection-editor-open',
        title: 'Open Widget Connection Editor',
        category: 'Connections',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => setShowConnectionEditor(true),
      },
      {
        id: 'connection-graph-validate',
        title: 'Validate Connection Graph',
        category: 'Connections',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => {
          if (!activeProject) return;
          const res = validateEntireGraph(
            activeProject.connectionGraph || createDefaultConnectionGraph(),
            activeProject.workspace.widgets
          );
          if (res.issues.length === 0) {
            showNotice('ok', 'Connection graph is valid with zero issues.');
          } else {
            showNotice('err', `Connection validation: ${res.issues[0].message} (${res.issues.length} issue(s))`);
          }
        },
      },
      {
        id: 'layout-pack-tightly',
        title: 'Pack Panels Tightly (Remove Gaps)',
        category: 'Layout',
        disabledReason:
          !activeProject || activeProject.workspace.panels.length === 0
            ? 'Add at least one widget first.'
            : undefined,
        run: () =>
          updateActiveProject((p) => ({
            ...p,
            workspace: {
              ...p.workspace,
              gridGap: 0,
              tightLayoutMigrated: true,
              panels: packPanelsTightly(p.workspace.panels, (wId) => {
                const w = p.workspace.widgets[wId];
                const cat = getCatalogItem(w?.type || 'notepad');
                return {
                  widgetType: w?.type || 'notepad',
                  defaultColSpan: cat.defaultColSpan,
                  defaultRowSpan: cat.defaultRowSpan,
                };
              }),
            },
          })),
      },
      {
        id: 'layout-clear',
        title: 'Clear Workspace Widgets',
        category: 'Layout',
        disabledReason:
          !activeProject || activeProject.workspace.panels.length === 0
            ? 'Workspace is already blank.'
            : undefined,
        requiresConfirmation: 'Remove all placed widgets from this workspace? Your source files will be preserved.',
        run: () =>
          updateActiveProject((p) => {
            let nextGraph = p.connectionGraph || createDefaultConnectionGraph();
            for (const wid of Object.keys(p.workspace.widgets)) {
              nextGraph = removeWidgetAndCleanupConnections(nextGraph, wid).graph;
            }
            return {
              ...p,
              workspace: { ...p.workspace, panels: [], widgets: {} },
              connectionGraph: nextGraph,
            };
          }),
      },
      {
        id: 'term-close-all',
        title: 'Close All Terminal Widgets',
        category: 'Terminal',
        disabledReason:
          !activeProject ||
          !Object.values(activeProject.workspace.widgets).some((w) => w.type === 'terminal')
            ? 'No Terminal widget is currently open.'
            : undefined,
        run: () => {
          if (!activeProject) return;
          const termIds = Object.values(activeProject.workspace.widgets)
            .filter((w) => w.type === 'terminal')
            .map((w) => w.id);
          for (const id of termIds) executeCloseWidget(id);
        },
      },
      {
        id: 'theme-light',
        title: 'Switch Theme to Yuzu Light',
        category: 'Settings',
        run: () => updateGlobalSettings((s) => ({ ...s, theme: 'yuzu-light' })),
      },
      {
        id: 'theme-dark',
        title: 'Switch Theme to Yuzu Dark',
        category: 'Settings',
        run: () => updateGlobalSettings((s) => ({ ...s, theme: 'yuzu-dark' })),
      },
      {
        id: 'theme-citrus',
        title: 'Switch Theme to Yuzu Citrus',
        category: 'Settings',
        run: () => updateGlobalSettings((s) => ({ ...s, theme: 'yuzu-citrus' })),
      },
      {
        id: 'proj-save',
        title: 'Save Project Now',
        category: 'Project',
        shortcut: settings.shortcuts['save-project'],
        disabledReason: !activeProject ? 'No active project open.' : undefined,
        run: () => void flushProjectSave(),
      },
      {
        id: 'nav-home',
        title: 'Return to Home / Project Manager',
        category: 'Project',
        run: () => {
          void flushProjectSave();
          setShowThemeStore(false);
          setActiveProjectId(null);
        },
      },
      {
        id: 'theme-store-open',
        title: 'Open Theme Store',
        category: 'Settings',
        shortcut: settings.shortcuts['open-theme-store'],
        run: () => setShowThemeStore(true),
      },
      {
        id: 'backup-export',
        title: 'Export JSON Backup',
        category: 'Settings',
        run: handleExportBackup,
      },
      {
        id: 'exec-stop',
        title: 'Stop Active Execution',
        category: 'Execution',
        disabledReason: executionPhase === 'idle' ? 'No execution is currently running.' : undefined,
        run: handleStopExecution,
      },
      {
        id: 'settings-open',
        title: 'Open Settings Drawer',
        category: 'Settings',
        shortcut: settings.shortcuts['toggle-settings'],
        run: () => setShowGlobalSettings(true),
      },
      {
        id: 'layout-toggle-edit-mode',
        title: settings.workspaceEditMode ? 'Lock Workspace Layout' : 'Enable Workspace Edit Mode',
        category: 'Layout',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => updateGlobalSettings((s) => ({ ...s, workspaceEditMode: !s.workspaceEditMode })),
      },
      {
        id: 'view-toggle-activity-bar',
        title: settings.activityBarVisible ? 'Hide Activity Bar' : 'Show Activity Bar',
        category: 'View',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => updateGlobalSettings((s) => ({ ...s, activityBarVisible: !s.activityBarVisible })),
      },
      {
        id: 'view-toggle-status-bar',
        title: settings.statusBarVisible ? 'Hide Status Bar' : 'Show Status Bar',
        category: 'View',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => updateGlobalSettings((s) => ({ ...s, statusBarVisible: !s.statusBarVisible })),
      },
      {
        id: 'panel-ai',
        title: 'Open Side Panel: AI Assistant',
        category: 'AI & Tools',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () =>
          updateGlobalSettings((s) => ({
            ...s,
            sidePanelOpen: true,
            activeActivitySection: 'ai',
          })),
      },
      {
        id: 'panel-git',
        title: 'Open Side Panel: Git Source Control',
        category: 'AI & Tools',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () =>
          updateGlobalSettings((s) => ({
            ...s,
            sidePanelOpen: true,
            activeActivitySection: 'git',
          })),
      },
      {
        id: 'panel-search',
        title: 'Open Side Panel: Global Search',
        category: 'Editor',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () =>
          updateGlobalSettings((s) => ({
            ...s,
            sidePanelOpen: true,
            activeActivitySection: 'search',
          })),
      },
      {
        id: 'panel-problems',
        title: 'Open Side Panel: Problems & Diagnostics',
        category: 'Execution',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () =>
          updateGlobalSettings((s) => ({
            ...s,
            sidePanelOpen: true,
            activeActivitySection: 'problems',
          })),
      },
      {
        id: 'proj-export-json',
        title: 'Export Active Project JSON',
        category: 'Project',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => activeProject && handleExportProjectJson(activeProject.id),
      },
    ];

    // Switch saved / preset layouts
    for (const lay of allAvailableLayouts) {
      cmds.push({
        id: `apply-layout-${lay.id}`,
        title: `Switch Layout: ${lay.name}`,
        category: 'Layout',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => applySavedLayout(lay, true),
      });
    }

    // Open project files directly
    if (activeProject) {
      for (const f of activeProject.files) {
        cmds.push({
          id: `open-file-${f.id}`,
          title: `Open File: ${f.name}`,
          category: 'Files',
          run: () => jumpToFileLine(f.id, 1),
        });
      }
    }

    // Add quick commands for adding every widget from the catalog
    for (const item of WIDGET_CATALOG) {
      cmds.push({
        id: `add-widget-${item.type}`,
        title: `Add Widget: ${item.name}`,
        category: 'Widgets',
        disabledReason: !activeProject ? 'Open a project first.' : undefined,
        run: () => addWidgetToWorkspace(item.type),
      });
    }

    // Add quick project switchers
    for (const p of projects.filter((pr) => !pr.trashedAt && pr.id !== activeProjectId)) {
      cmds.push({
        id: `switch-proj-${p.id}`,
        title: `Switch Project: ${p.name}`,
        category: 'Project',
        run: () => openProjectById(p.id),
      });
    }

    return cmds;
  }, [
    activeProject,
    activeProjectId,
    allAvailableLayouts,
    executionPhase,
    projects,
    settings,
    runActiveCode,
    handleStopExecution,
    runAllTestCases,
    formatFileById,
    updateGlobalSettings,
    updateActiveProject,
    executeCloseWidget,
    flushProjectSave,
    addWidgetToWorkspace,
    applySavedLayout,
    jumpToFileLine,
    handleExportBackup,
    handleExportProjectJson,
    openProjectById,
    showNotice,
  ]);

  // Dynamic global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const sc = settings.shortcuts;
      if (matchesShortcut(e, sc['command-palette'])) {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      } else if (matchesShortcut(e, sc['save-project'])) {
        e.preventDefault();
        if (activeProject) void flushProjectSave();
      } else if (matchesShortcut(e, sc['run-active'])) {
        if (activeProject) {
          e.preventDefault();
          void runActiveCode(undefined, false);
        }
      } else if (matchesShortcut(e, sc['compile-active'])) {
        if (activeProject) {
          e.preventDefault();
          void runActiveCode('', true);
        }
      } else if (matchesShortcut(e, sc['open-widget-store'])) {
        if (activeProject) {
          e.preventDefault();
          setShowStore((v) => !v);
        }
      } else if (matchesShortcut(e, sc['open-theme-store'])) {
        e.preventDefault();
        setShowThemeStore((v) => !v);
      } else if (matchesShortcut(e, sc['toggle-settings'])) {
        e.preventDefault();
        setShowGlobalSettings((v) => !v);
      } else if (matchesShortcut(e, sc['format-file'])) {
        const fid = activeProject?.activeFileId || activeProject?.files[0]?.id;
        if (fid) {
          e.preventDefault();
          formatFileById(fid);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProject, settings.shortcuts, flushProjectSave, runActiveCode, formatFileById]);

  if (!isLoaded) {
    return (
      <div
        className="h-screen w-screen flex items-center justify-center text-sm font-medium"
        style={{ backgroundColor: 'var(--yuzu-bg)', color: 'var(--yuzu-text-muted)' }}
      >
        Loading YuzuCode workspace...
      </div>
    );
  }

  const ideContext: IdeActionsContext | null = activeProject
    ? {
        project: activeProject,
        allProjects: projects,
        settings,
        isExecuting: executionPhase !== 'idle',
        executionPhase,
        pendingAiSelection,
        setPendingAiSelection,
        updateProject: updateActiveProject,
        updateWidgetState,
        updateGlobalSettings,
        runActiveCode,
        runAllTestCases,
        runStressTest,
        switchProject: openProjectById,
        openInNewEditorWidget,
        jumpToFileLine,
        applySavedLayout,
        createNewFile,
        renameFile,
        deleteFile,
        moveFileOrder,
        formatFileById,
        insertTextIntoActiveEditor,
        registerEditorActions,
        onCursorPositionChange: (line, col) => setCursorPosition({ line, col }),
        onSendSelectionToAi: handleSendSelectionToAi,
        openWidgetSettings: (wId) => {
          setSettingsPanelWidgetId(wId);
          setShowWidgetSettingsPanel(true);
        },
        duplicateWidget,
        closeWidget: requestCloseWidget,
        activeThemeDef: effectiveThemeDef,
        openThemeStore: () => setShowThemeStore(true),
        openGlobalSettings: () => setShowGlobalSettings(true),
        connectionNodeInputs,
        connectionNodeOutputs,
        connectionLogs,
        connectionErrors,
        emitWidgetSignal,
        openConnectionEditor: () => setShowConnectionEditor(true),
        onUpdateConnectionGraph: (nextGraph: ProjectConnectionGraph) =>
          updateActiveProject((p) => ({ ...p, connectionGraph: nextGraph })),
        onTestConnectionNodeOutput: (nodeId, portId, samplePayload) => {
          propagateConnectionNodeOutput(nodeId, portId, samplePayload, undefined, true);
          showNotice('ok', 'Triggered connection test signal downstream.');
        },
        onApplyConnectionTemplate: handleApplyConnectionTemplate,
        onClearConnectionLogsAndErrors: () => {
          setConnectionLogs([]);
          setConnectionErrors([]);
        },
        onSaveProjectNow: () => void flushProjectSave(),
        onNotice: showNotice,
      }
    : null;

  const handleClearExecutionHistoryAll = async () => {
    const cleared = projects.map((p) => ({
      ...p,
      lastExecution: null,
      executionHistory: [],
    }));
    setProjects(cleared);
    for (const p of cleared) {
      await saveProjectToDb(p).catch(() => undefined);
    }
    showNotice('ok', 'Cleared execution history across all projects.');
  };

  const handleResetAllLocalData = async () => {
    try {
      await clearAllIndexedDbData();
      setProjects([]);
      setSettings(DEFAULT_GLOBAL_SETTINGS);
      setActiveProjectId(null);
      setPreviewTheme(null);
      setShowThemeStore(false);
      showNotice('ok', 'All local IndexedDB projects, themes, and settings were reset.');
    } catch (err: unknown) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to reset local data.');
    }
  };

  return (
    <>
      {showThemeStore ? (
        <ThemeStoreView
          settings={settings}
          previewTheme={previewTheme}
          returnLabel={activeProject ? `Back to ${activeProject.name}` : 'Back to Home'}
          onBack={() => setShowThemeStore(false)}
          onStartPreview={(t) => setPreviewTheme(t)}
          onCancelPreview={() => setPreviewTheme(null)}
          onApplyTheme={(t) => {
            setPreviewTheme(null);
            updateGlobalSettings((s) => ({
              ...s,
              theme: t.id,
              installedThemeIds: s.installedThemeIds.includes(t.id)
                ? s.installedThemeIds
                : [...s.installedThemeIds, t.id],
            }));
            showNotice('ok', `Applied theme "${t.name}".`);
          }}
          onInstallTheme={(themeId) => {
            updateGlobalSettings((s) => ({
              ...s,
              installedThemeIds: s.installedThemeIds.includes(themeId)
                ? s.installedThemeIds
                : [...s.installedThemeIds, themeId],
            }));
            showNotice('ok', 'Theme installed.');
          }}
          onToggleFavorite={(themeId) => {
            updateGlobalSettings((s) => ({
              ...s,
              favoriteThemeIds: s.favoriteThemeIds.includes(themeId)
                ? s.favoriteThemeIds.filter((id) => id !== themeId)
                : [...s.favoriteThemeIds, themeId],
            }));
          }}
          onSaveCustomTheme={(customTheme, applyImmediately) => {
            const cleaned: ThemeDefinition = {
              ...customTheme,
              origin: 'custom',
              updatedAt: new Date().toISOString().slice(0, 10),
            };
            if (applyImmediately) setPreviewTheme(null);
            updateGlobalSettings((s) => {
              const exists = s.customThemes.some((t) => t.id === cleaned.id);
              const nextCustom = exists
                ? s.customThemes.map((t) => (t.id === cleaned.id ? cleaned : t))
                : [cleaned, ...s.customThemes];
              return {
                ...s,
                customThemes: nextCustom,
                installedThemeIds: s.installedThemeIds.includes(cleaned.id)
                  ? s.installedThemeIds
                  : [...s.installedThemeIds, cleaned.id],
                theme: applyImmediately ? cleaned.id : s.theme,
              };
            });
            showNotice(
              'ok',
              applyImmediately
                ? `Saved & applied "${cleaned.name}".`
                : `Saved custom theme "${cleaned.name}".`
            );
          }}
          onDeleteCustomTheme={(themeId) => {
            updateGlobalSettings((s) => ({
              ...s,
              customThemes: s.customThemes.filter((t) => t.id !== themeId),
              installedThemeIds: s.installedThemeIds.filter((id) => id !== themeId),
              favoriteThemeIds: s.favoriteThemeIds.filter((id) => id !== themeId),
              theme: s.theme === themeId ? 'yuzu-light' : s.theme,
            }));
            showNotice('ok', 'Custom theme deleted.');
          }}
          onImportTheme={(importedTheme) => {
            updateGlobalSettings((s) => {
              if (importedTheme.origin === 'community') {
                const exists = s.communityThemes.some((t) => t.id === importedTheme.id);
                return {
                  ...s,
                  communityThemes: exists
                    ? s.communityThemes.map((t) => (t.id === importedTheme.id ? importedTheme : t))
                    : [importedTheme, ...s.communityThemes],
                  installedThemeIds: s.installedThemeIds.includes(importedTheme.id)
                    ? s.installedThemeIds
                    : [...s.installedThemeIds, importedTheme.id],
                };
              }
              const asCustom: ThemeDefinition = { ...importedTheme, origin: 'custom' };
              const exists = s.customThemes.some((t) => t.id === asCustom.id);
              return {
                ...s,
                customThemes: exists
                  ? s.customThemes.map((t) => (t.id === asCustom.id ? asCustom : t))
                  : [asCustom, ...s.customThemes],
                installedThemeIds: s.installedThemeIds.includes(asCustom.id)
                  ? s.installedThemeIds
                  : [...s.installedThemeIds, asCustom.id],
              };
            });
            showNotice('ok', `Imported theme "${importedTheme.name}".`);
          }}
          onDeleteCommunityTheme={(themeId) => {
            updateGlobalSettings((s) => ({
              ...s,
              communityThemes: s.communityThemes.filter((t) => t.id !== themeId),
              installedThemeIds: s.installedThemeIds.filter((id) => id !== themeId),
              favoriteThemeIds: s.favoriteThemeIds.filter((id) => id !== themeId),
              theme: s.theme === themeId ? 'yuzu-light' : s.theme,
            }));
            showNotice('ok', 'Imported community theme removed.');
          }}
          onNotice={showNotice}
        />
      ) : !activeProject || !ideContext ? (
        <HomeView
          projects={projects}
          settings={settings}
          onCreateProject={(data) => void handleCreateProject(data)}
          onOpenProject={openProjectById}
          onRenameProject={(pid, name) => void handleRenameProject(pid, name)}
          onDuplicateProject={(pid) => void handleDuplicateProject(pid)}
          onToggleFavoriteProject={(pid) => void handleToggleFavoriteProject(pid)}
          onExportProjectJson={handleExportProjectJson}
          onMoveToTrash={(pid) => void handleMoveToTrash(pid)}
          onRestoreProject={(pid) => void handleRestoreProject(pid)}
          onDeletePermanently={(pid) => void handleDeletePermanently(pid)}
          onEmptyTrash={() => void handleEmptyTrash()}
          onOpenThemeStore={() => setShowThemeStore(true)}
          onOpenSettings={() => setShowGlobalSettings(true)}
        />
      ) : (
        <div
          className="h-dvh w-screen flex flex-col overflow-hidden overscroll-none"
          style={{ backgroundColor: 'var(--yuzu-bg)', color: 'var(--yuzu-text)' }}
        >
          {/* Modular IDE Top Bar */}
          <IdeTopBar
            project={activeProject}
            allProjects={projects}
            settings={settings}
            isExecuting={executionPhase !== 'idle'}
            executionPhase={executionPhase}
            saveStatus={saveStatus}
            onGoHome={() => {
              void flushProjectSave();
              setActiveProjectId(null);
            }}
            onSwitchProject={(pid) => openProjectById(pid)}
            onSaveProject={() => void flushProjectSave()}
            onRunActive={() => void runActiveCode(undefined, false)}
            onCompileOnly={() => void runActiveCode('', true)}
            onStopExecution={handleStopExecution}
            onApplyLayout={(lay) => applySavedLayout(lay, true)}
            onToggleEditMode={() =>
              updateGlobalSettings((s) => ({ ...s, workspaceEditMode: !s.workspaceEditMode }))
            }
            onOpenWidgetStore={() => setShowStore(true)}
            onOpenConnectionEditor={() => setShowConnectionEditor(true)}
            onOpenSettings={() => setShowGlobalSettings(true)}
            onOpenThemeStore={() => setShowThemeStore(true)}
            onOpenCommandPalette={() => setShowCommandPalette(true)}
            onExportProjectJson={() => handleExportProjectJson(activeProject.id)}
            onExportBackupJson={handleExportBackup}
            onUpdateSettings={updateGlobalSettings}
          />

          {/* Main IDE Body: Activity Bar + Resizable Side Panel + Hybrid Widget Canvas */}
          <div className="flex-1 min-h-0 flex overflow-hidden relative">
            <ActivityBarAndSidePanel
              ctx={ideContext}
              onAddWidget={(type) => addWidgetToWorkspace(type)}
              onOpenWidgetStore={() => setShowStore(true)}
              onOpenFullSettings={() => setShowGlobalSettings(true)}
            />

            <div
              className="flex-1 min-w-0 min-h-0 flex overflow-hidden"
              onMouseDown={() => {
                if (settings.sidePanelOpen && !settings.sidePanelPinned && settings.sidePanelAutoHide) {
                  updateGlobalSettings((s) => ({ ...s, sidePanelOpen: false }));
                }
              }}
            >
              <WidgetWorkspace
                workspace={activeProject.workspace}
                editMode={settings.workspaceEditMode}
                selectedWidgetIdForSettings={settingsPanelWidgetId}
                showSettingsPanel={showWidgetSettingsPanel}
                onOpenStore={() => setShowStore(true)}
                onUpdateWorkspace={(nextWs) => {
                  if (settings.autoSaveLayout) {
                    updateActiveProject((p) => ({
                      ...p,
                      workspace: nextWs,
                      connectionGraph: p.connectionGraph?.nodes.length
                        ? syncWidgetTitlesInGraph(p.connectionGraph, nextWs.widgets)
                        : p.connectionGraph,
                    }));
                  } else {
                    setProjects((prev) =>
                      prev.map((p) =>
                        p.id === activeProject.id
                          ? {
                              ...p,
                              workspace: nextWs,
                              connectionGraph: p.connectionGraph?.nodes.length
                                ? syncWidgetTitlesInGraph(p.connectionGraph, nextWs.widgets)
                                : p.connectionGraph,
                              updatedAt: Date.now(),
                            }
                          : p
                      )
                    );
                  }
                }}
                onAddWidgetAt={(type, col, row) => addWidgetToWorkspace(type, col, row)}
                onOpenWidgetSettings={(wId) => {
                  setSettingsPanelWidgetId(wId);
                  setShowWidgetSettingsPanel(true);
                }}
                onCloseSettingsPanel={() => setShowWidgetSettingsPanel(false)}
                onDuplicateWidget={duplicateWidget}
                onCloseWidget={requestCloseWidget}
                renderWidgetBody={(widget) => <WidgetBodyRenderer widget={widget} ctx={ideContext} />}
              />
            </div>
          </div>

          {/* IDE Bottom Status Bar */}
          <IdeStatusBar
            project={activeProject}
            settings={settings}
            activeTheme={effectiveThemeDef}
            cursorPosition={cursorPosition}
            executionPhase={executionPhase}
            saveStatus={saveStatus}
            onCycleCppStandard={(nextStd) => {
              updateActiveProject((p) => ({
                ...p,
                compiler: { ...p.compiler, standard: nextStd },
              }));
              showNotice('ok', `Switched C++ standard to ${nextStd.toUpperCase()}.`);
            }}
            onCycleTabSize={(nextSize) =>
              updateGlobalSettings((s) => ({ ...s, editorTabSize: nextSize }))
            }
            onToggleLineEnding={() =>
              updateActiveProject((p) => ({
                ...p,
                lineEnding: p.lineEnding === 'CRLF' ? 'LF' : 'CRLF',
              }))
            }
            onOpenThemeStore={() => setShowThemeStore(true)}
            onOpenWidgetsPanel={() =>
              updateGlobalSettings((s) => ({
                ...s,
                sidePanelOpen: true,
                activeActivitySection: 'widgets',
              }))
            }
          />

          <WidgetStoreModal
            open={showStore}
            favoriteIds={settings.favoriteWidgetIds}
            addOrder={settings.widgetAddOrder}
            usageCounts={settings.widgetUsageCounts}
            customWidgets={settings.customWidgetDefs}
            onClose={() => setShowStore(false)}
            onAddWidget={(type) => addWidgetToWorkspace(type)}
            onAddCustomWidget={handleAddCustomWidget}
            onCreateCustomWidget={(def) => {
              updateGlobalSettings((s) => ({
                ...s,
                customWidgetDefs: [def, ...s.customWidgetDefs],
              }));
              showNotice('ok', `Created custom widget "${def.name}".`);
            }}
            onDeleteCustomWidget={(id) => {
              updateGlobalSettings((s) => ({
                ...s,
                customWidgetDefs: s.customWidgetDefs.filter((w) => w.id !== id),
              }));
              showNotice('ok', 'Custom widget deleted.');
            }}
            onToggleFavorite={(type) =>
              updateGlobalSettings((s) => ({
                ...s,
                favoriteWidgetIds: s.favoriteWidgetIds.includes(type)
                  ? s.favoriteWidgetIds.filter((id) => id !== type)
                  : [...s.favoriteWidgetIds, type],
              }))
            }
          />

          {/* Full-screen Visual Widget Connection Editor Overlay */}
          {showConnectionEditor && (
            <div className="fixed inset-0 z-40 flex flex-col">
              <ConnectionEditorView
                graph={activeProject.connectionGraph || createDefaultConnectionGraph()}
                workspaceWidgets={activeProject.workspace.widgets}
                templates={settings.connectionTemplates || []}
                nodeInputs={connectionNodeInputs}
                nodeOutputs={connectionNodeOutputs}
                logs={connectionLogs}
                errors={connectionErrors}
                onUpdateGraph={(nextGraph) =>
                  updateActiveProject((p) => ({ ...p, connectionGraph: nextGraph }))
                }
                onTestNodeOutput={(nodeId, portId, samplePayload) => {
                  propagateConnectionNodeOutput(nodeId, portId, samplePayload, undefined, true);
                  showNotice('ok', 'Triggered connection test signal downstream.');
                }}
                onApplyTemplate={handleApplyConnectionTemplate}
                onSaveTemplates={(updater) =>
                  updateGlobalSettings((s) => ({
                    ...s,
                    connectionTemplates: updater(s.connectionTemplates || []),
                  }))
                }
                onClearLogsAndErrors={() => {
                  setConnectionLogs([]);
                  setConnectionErrors([]);
                }}
                onSaveProjectNow={() => void flushProjectSave()}
                onClose={() => setShowConnectionEditor(false)}
                onNotice={showNotice}
              />
            </div>
          )}

          {/* Connected Widget Deletion Confirmation Dialog */}
          <ConfirmDialog
            open={Boolean(pendingDeleteWidgetConfirm)}
            title="Delete Connected Widget?"
            message={
              pendingDeleteWidgetConfirm
                ? `"${pendingDeleteWidgetConfirm.title}" currently has ${pendingDeleteWidgetConfirm.count} active connection(s) in the Widget Connection Graph. Removing this widget will also remove its node and linked connections.`
                : ''
            }
            confirmLabel="Remove Widget & Connections"
            cancelLabel="Cancel"
            danger
            onConfirm={() => {
              if (pendingDeleteWidgetConfirm) {
                executeCloseWidget(pendingDeleteWidgetConfirm.widgetId);
                showNotice('ok', `Removed "${pendingDeleteWidgetConfirm.title}" and cleaned up linked connections.`);
              }
              setPendingDeleteWidgetConfirm(null);
            }}
            onCancel={() => setPendingDeleteWidgetConfirm(null)}
          />
        </div>
      )}

      {/* Unified Command Palette */}
      <CommandPalette
        open={showCommandPalette}
        commands={paletteCommands}
        recentIds={settings.recentCommands}
        onClose={() => setShowCommandPalette(false)}
        onExecute={(cmd) => {
          cmd.run();
          updateGlobalSettings((s) => ({
            ...s,
            recentCommands: [cmd.id, ...s.recentCommands.filter((id) => id !== cmd.id)].slice(0, 8),
          }));
        }}
      />

      {/* Right-Side Slide-In Settings Panel */}
      <SettingsPanel
        open={showGlobalSettings}
        settings={settings}
        projects={projects}
        activeProject={activeProject}
        importError={importError}
        onClose={() => setShowGlobalSettings(false)}
        onUpdateSettings={updateGlobalSettings}
        onOpenThemeStore={() => setShowThemeStore(true)}
        onApplyLayoutPresetToProject={(preset) => {
          if (!activeProject) return;
          const nextWorkspace = buildWorkspaceFromPreset(
            preset,
            activeProject.files,
            settings.defaultWidgetRowHeight
          );
          updateActiveProject((p) => ({ ...p, workspace: nextWorkspace }));
          showNotice('ok', `Applied "${preset}" workspace layout to "${activeProject.name}".`);
        }}
        onApplySavedLayoutToProject={(layout) => applySavedLayout(layout, true)}
        onApplyExecutionDefaultsToProject={() => {
          if (!activeProject) return;
          updateActiveProject((p) => ({
            ...p,
            stdin: settings.defaultStdin,
            compiler: {
              ...p.compiler,
              standard: settings.defaultCppStandard,
              options: settings.defaultCompilerOptions,
              cpuTimeLimitSec: settings.defaultExecutionTimeoutSec,
            },
          }));
          showNotice('ok', `Applied execution defaults to "${activeProject.name}".`);
        }}
        onExportBackup={handleExportBackup}
        onImportBackupFile={handleImportFile}
        onClearExecutionHistory={() => void handleClearExecutionHistoryAll()}
        onEmptyTrash={() => void handleEmptyTrash()}
        onResetAllData={() => void handleResetAllLocalData()}
      />

      {/* Backup Import Overwrite Confirmation Modal */}
      {pendingImportBackup && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-confirm-title"
        >
          <div
            className="w-full max-w-md rounded-none border p-5 flex flex-col gap-3.5 text-xs"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
              color: 'var(--yuzu-text)',
            }}
          >
            <h2 id="import-confirm-title" className="font-display font-bold text-base">
              Overwrite Existing Data?
            </h2>
            <p style={{ color: 'var(--yuzu-text-muted)' }}>
              Importing this backup ({pendingImportBackup.projects.length} project(s)) will{' '}
              <strong>overwrite all existing projects and settings</strong> currently stored in your browser.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingImportBackup(null)}
                className="px-3.5 py-1.5 rounded-none border cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmImportBackup()}
                className="px-3.5 py-1.5 rounded-none font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-red)', color: '#fff' }}
              >
                Overwrite & Import
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-none border shadow-lg flex items-center gap-2 text-xs font-medium"
          style={{
            backgroundColor: toast.kind === 'err' ? 'var(--yuzu-red-soft)' : 'var(--yuzu-surface)',
            borderColor: toast.kind === 'err' ? 'var(--yuzu-red)' : 'var(--yuzu-border)',
            color: toast.kind === 'err' ? 'var(--yuzu-red)' : 'var(--yuzu-text)',
          }}
        >
          {toast.kind === 'err' ? (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--yuzu-green)' }} aria-hidden="true" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </>
  );
}
