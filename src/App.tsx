import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Command as CommandIcon,
  Home,
  LayoutGrid,
  Palette,
  Play,
  Save,
  Settings,
} from 'lucide-react';
import { CommandPalette, PaletteCommand } from './components/CommandPalette';
import { HomeView } from './components/HomeView';
import { SettingsPanel } from './components/SettingsPanel';
import { ThemeStoreView } from './components/ThemeStoreView';
import { IdeActionsContext, WidgetBodyRenderer } from './components/WidgetsContent';
import { WidgetStoreModal } from './components/WidgetStoreModal';
import { WidgetWorkspace } from './components/WidgetWorkspace';
import { getCatalogItem, WIDGET_CATALOG } from './data/catalog';
import { applyThemeToDocument, resolveEffectiveTheme } from './data/themes';
import {
  BackupPayload,
  DefaultLayoutPreset,
  ExecutionRecord,
  GlobalSettings,
  GridPanel,
  ProjectData,
  ProjectFile,
  ProjectType,
  TestCaseResult,
  ThemeDefinition,
  WidgetInstance,
  WidgetTypeId,
  WorkspaceLayout,
} from './types';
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
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [showStore, setShowStore] = useState(false);
  const [showThemeStore, setShowThemeStore] = useState(false);
  const [showGlobalSettings, setShowGlobalSettings] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<ThemeDefinition | null>(null);

  const [settingsPanelWidgetId, setSettingsPanelWidgetId] = useState<string | null>(null);
  const [showWidgetSettingsPanel, setShowWidgetSettingsPanel] = useState(false);

  const [executionPhase, setExecutionPhase] = useState<'idle' | 'compiling' | 'running'>('idle');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingImportBackup, setPendingImportBackup] = useState<BackupPayload | null>(null);
  const [importError, setImportError] = useState('');

  const editorActionsRef = useRef<Record<string, { insertText: (t: string) => void; openSearch: () => void }>>({});
  const autosaveTimerRef = useRef<number | null>(null);
  const dirtyProjectRef = useRef<ProjectData | null>(null);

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
        setSidebarExpanded(loadedSettings.sidebarDefaultExpanded);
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

  const openProjectById = useCallback(
    (pid: string) => {
      setActiveProjectId(pid);
      setSidebarExpanded(settings.sidebarDefaultExpanded);
      setShowWidgetSettingsPanel(false);
      setSettingsPanelWidgetId(null);
      updateGlobalSettings((s) => ({ ...s, lastActiveProjectId: pid }));
    },
    [settings.sidebarDefaultExpanded, updateGlobalSettings]
  );

  // Configurable debounced auto-save for project edits
  const scheduleProjectSave = useCallback(
    (projectToSave: ProjectData) => {
      dirtyProjectRef.current = projectToSave;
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
          })
          .catch((err) => {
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
      try {
        await saveProjectToDb(target);
        dirtyProjectRef.current = null;
        if (!explicitProject) {
          showNotice('ok', 'Project saved to IndexedDB.');
        }
      } catch (err: unknown) {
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

  const buildWorkspaceFromPreset = useCallback(
    (preset: DefaultLayoutPreset, files: ProjectFile[], rowHeight: number): WorkspaceLayout => {
      const types: WidgetTypeId[] =
        preset === 'standard-cpp'
          ? ['file-explorer', 'code-editor', 'terminal']
          : preset === 'competitive'
          ? ['code-editor', 'test-case-manager', 'terminal', 'stdin-input', 'test-results']
          : [];

      let panels: GridPanel[] = [];
      const widgets: Record<string, WidgetInstance> = {};
      const activeFid = files[0]?.id ?? null;

      for (const wType of types) {
        const cat = getCatalogItem(wType);
        const wid = createId('w');
        const state: Record<string, unknown> =
          wType === 'code-editor'
            ? { openTabIds: activeFid ? [activeFid] : [], activeTabId: activeFid }
            : {};
        widgets[wid] = {
          id: wid,
          type: wType,
          appearance: {
            backgroundColor: '',
            textColor: '',
            borderColor: '',
            borderWidth: 1,
            borderRadius: 0,
            opacity: 1,
            shadow: 'none',
            headerVisible: true,
            title: cat.name,
            icon: cat.icon,
          },
          state,
        };
        panels = addPanelTiled(panels, {
          panelId: createId('panel'),
          widgetId: wid,
          widgetType: wType,
          defaultColSpan: cat.defaultColSpan,
          defaultRowSpan: cat.defaultRowSpan,
          totalCols: 12,
        });
      }

      return {
        panels,
        widgets,
        gridGap: 0,
        rowHeight,
        tightLayoutMigrated: true,
      };
    },
    []
  );

  // Project Management handlers
  const handleCreateProject = async (data: {
    name: string;
    description: string;
    type: ProjectType;
    icon: string;
    color: string;
    tags: string[];
  }) => {
    const baseProj = createEmptyProject({
      ...data,
      compilerDefaults: {
        standard: settings.defaultCppStandard,
        options: settings.defaultCompilerOptions,
        cpuTimeLimitSec: settings.defaultExecutionTimeoutSec,
        stdin: settings.defaultStdin,
      },
      defaultRowHeight: settings.defaultWidgetRowHeight,
    });
    const workspace = buildWorkspaceFromPreset(
      settings.defaultLayoutPreset,
      baseProj.files,
      settings.defaultWidgetRowHeight
    );
    const proj: ProjectData = { ...baseProj, workspace };

    setProjects((prev) => [proj, ...prev]);
    try {
      await saveProjectToDb(proj);
      showNotice('ok', `Created project "${proj.name}".`);
    } catch (err: unknown) {
      showNotice('err', `Failed to save project: ${err instanceof Error ? err.message : 'IndexedDB error'}`);
    }
  };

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
          title: cat.name,
          icon: cat.icon,
        },
        state: baseState,
      };
    },
    [activeProject]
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
      }));
    },
    [activeProject, createWidgetInstance, updateActiveProject, updateGlobalSettings]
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

  const closeWidget = useCallback(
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
        return {
          ...p,
          workspace: { ...p.workspace, widgets: nextWidgets, panels: finalPanels },
        };
      });
      if (settingsPanelWidgetId === widgetId) {
        setShowWidgetSettingsPanel(false);
        setSettingsPanelWidgetId(null);
      }
    },
    [updateActiveProject, settingsPanelWidgetId]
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
    },
    [updateActiveProject]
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
    (widgetId: string, actions: { insertText: (txt: string) => void; openSearch: () => void }) => {
      editorActionsRef.current[widgetId] = actions;
    },
    []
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

  // Judge0 CE Execution Engine (Backend Proxy)
  const callJudge0Endpoint = useCallback(
    async (
      sourceCode: string,
      stdin: string,
      compileOnly: boolean,
      projSnapshot: ProjectData
    ): Promise<ExecutionRecord> => {
      const endpoint = compileOnly ? '/api/judge0/compile' : '/api/judge0/run';
      const activeFile =
        projSnapshot.files.find((f) => f.id === projSnapshot.activeFileId) || projSnapshot.files[0];

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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

      setExecutionPhase(compileOnly ? 'compiling' : 'compiling');
      const timer = window.setTimeout(() => {
        if (!compileOnly) setExecutionPhase('running');
      }, 450);

      try {
        const stdinToUse = customStdin !== undefined ? customStdin : activeProject.stdin;
        const record = await callJudge0Endpoint(activeFile.content, stdinToUse, compileOnly, activeProject);
        updateActiveProject((p) => ({
          ...p,
          lastExecution: record,
          executionHistory: [record, ...p.executionHistory].slice(0, 50),
        }));
        if (record.errorType !== 'none') {
          showNotice('err', record.statusDescription);
        }
        return record;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Network error calling Judge0 proxy.';
        showNotice('err', msg);
        return null;
      } finally {
        window.clearTimeout(timer);
        setExecutionPhase('idle');
      }
    },
    [activeProject, callJudge0Endpoint, showNotice, updateActiveProject]
  );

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

      setExecutionPhase('running');
      const results: TestCaseResult[] = [];
      const timeLimitMs = activeProject.compiler.cpuTimeLimitSec * 1000;

      try {
        for (const tc of cases) {
          const rec = await callJudge0Endpoint(activeFile.content, tc.input, false, activeProject);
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

        updateActiveProject((p) => ({
          ...p,
          lastTestResults: results,
        }));
      } finally {
        setExecutionPhase('idle');
      }
    },
    [activeProject, callJudge0Endpoint, showNotice, updateActiveProject]
  );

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
          updateActiveProject((p) => ({
            ...p,
            workspace: { ...p.workspace, panels: [], widgets: {} },
          })),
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
          for (const id of termIds) closeWidget(id);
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
        id: 'settings-open',
        title: 'Open Settings Drawer',
        category: 'Settings',
        shortcut: settings.shortcuts['toggle-settings'],
        run: () => setShowGlobalSettings(true),
      },
    ];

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
    projects,
    settings,
    runActiveCode,
    runAllTestCases,
    formatFileById,
    updateGlobalSettings,
    updateActiveProject,
    closeWidget,
    flushProjectSave,
    addWidgetToWorkspace,
    handleExportBackup,
    openProjectById,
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
        updateProject: updateActiveProject,
        updateWidgetState,
        updateGlobalSettings,
        runActiveCode,
        runAllTestCases,
        runStressTest,
        switchProject: openProjectById,
        openInNewEditorWidget,
        createNewFile,
        renameFile,
        deleteFile,
        moveFileOrder,
        formatFileById,
        insertTextIntoActiveEditor,
        registerEditorActions,
        openWidgetSettings: (wId) => {
          setSettingsPanelWidgetId(wId);
          setShowWidgetSettingsPanel(true);
        },
        duplicateWidget,
        closeWidget,
        activeThemeDef: effectiveThemeDef,
        openThemeStore: () => setShowThemeStore(true),
        openGlobalSettings: () => setShowGlobalSettings(true),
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
          onMoveToTrash={(pid) => void handleMoveToTrash(pid)}
          onRestoreProject={(pid) => void handleRestoreProject(pid)}
          onDeletePermanently={(pid) => void handleDeletePermanently(pid)}
          onEmptyTrash={() => void handleEmptyTrash()}
          onOpenThemeStore={() => setShowThemeStore(true)}
          onOpenSettings={() => setShowGlobalSettings(true)}
        />
      ) : (
        <div
          className="h-screen w-screen flex flex-col overflow-hidden"
          style={{ backgroundColor: 'var(--yuzu-bg)', color: 'var(--yuzu-text)' }}
        >
          {/* IDE Top Header */}
          <header
            className="h-12 px-4 border-b flex items-center justify-between gap-4 shrink-0"
            style={{ backgroundColor: 'var(--yuzu-header-bg)', borderColor: 'var(--yuzu-border)' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="dark:bg-[#FAF7EE] dark:px-1.5 dark:py-0.5 rounded-none flex items-center shrink-0">
                <img
                  src="/assets/aistudio/yuzucode-logo__1__20246843.png"
                  alt="YuzuCode"
                  className="h-6 w-auto object-contain block"
                />
              </div>
              <span className="text-xs" style={{ color: 'var(--yuzu-border-strong)' }} aria-hidden="true">
                |
              </span>
              <span className="font-display font-bold text-sm truncate">{activeProject.name}</span>
              <span className="text-xs hidden sm:inline" style={{ color: 'var(--yuzu-text-muted)' }}>
                · {activeProject.compiler.standard.toUpperCase()}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {executionPhase !== 'idle' && (
                <span className="text-xs font-medium px-2 py-1 rounded-none" style={{ backgroundColor: 'var(--yuzu-accent-soft)', color: 'var(--yuzu-accent)' }}>
                  {executionPhase === 'compiling' ? 'Compiling...' : 'Running...'}
                </span>
              )}

              <button
                type="button"
                disabled={executionPhase !== 'idle'}
                onClick={() => void runActiveCode(undefined, false)}
                className="px-3.5 py-1.5 rounded-none text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                style={{ backgroundColor: 'var(--yuzu-green)', color: '#FFFFFF' }}
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Run
              </button>

              <button
                type="button"
                onClick={() => void flushProjectSave()}
                className="px-2.5 py-1.5 rounded-none border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                Save
              </button>
            </div>
          </header>

          {/* Main IDE Body */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* Left Persistent Expandable Sidebar */}
            <aside
              aria-label="IDE Primary Sidebar"
              className={`h-full border-r flex flex-col justify-between py-2 shrink-0 transition-all duration-150 ${
                sidebarExpanded ? 'w-48' : 'w-12'
              }`}
              style={{
                backgroundColor: 'var(--yuzu-sidebar-bg)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <div className="flex flex-col gap-1 px-1.5">
                <button
                  type="button"
                  onClick={() => setSidebarExpanded((e) => !e)}
                  aria-expanded={sidebarExpanded}
                  aria-label={sidebarExpanded ? 'Collapse Sidebar' : 'Expand Sidebar'}
                  className="h-9 px-2 rounded-none flex items-center gap-2.5 text-xs font-medium cursor-pointer hover:bg-black/5"
                  style={{ color: 'var(--yuzu-text-muted)' }}
                >
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 transition-transform ${sidebarExpanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  {sidebarExpanded && <span className="truncate">Collapse</span>}
                </button>

                <button
                  type="button"
                  onClick={() => setShowStore(true)}
                  aria-label="Widget Store"
                  className="h-9 px-2 rounded-none flex items-center gap-2.5 text-xs font-medium cursor-pointer hover:bg-black/5"
                >
                  <LayoutGrid className="w-4 h-4 shrink-0" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
                  {sidebarExpanded && <span className="truncate">Widget Store</span>}
                </button>

                <button
                  type="button"
                  onClick={() => setShowThemeStore(true)}
                  aria-label="Theme Store"
                  className="h-9 px-2 rounded-none flex items-center gap-2.5 text-xs font-medium cursor-pointer hover:bg-black/5"
                >
                  <Palette className="w-4 h-4 shrink-0" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
                  {sidebarExpanded && <span className="truncate">Theme Store</span>}
                </button>

                <button
                  type="button"
                  onClick={() => setShowCommandPalette(true)}
                  aria-label="Command Palette"
                  className="h-9 px-2 rounded-none flex items-center gap-2.5 text-xs font-medium cursor-pointer hover:bg-black/5"
                >
                  <CommandIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {sidebarExpanded && <span className="truncate">Command Palette</span>}
                </button>

                <button
                  type="button"
                  onClick={() => setShowGlobalSettings(true)}
                  aria-label="Settings"
                  className="h-9 px-2 rounded-none flex items-center gap-2.5 text-xs font-medium cursor-pointer hover:bg-black/5"
                >
                  <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {sidebarExpanded && <span className="truncate">Settings</span>}
                </button>
              </div>

              <div className="px-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void flushProjectSave();
                    setActiveProjectId(null);
                  }}
                  aria-label="Home"
                  className="w-full h-9 px-2 rounded-none flex items-center gap-2.5 text-xs font-medium cursor-pointer hover:bg-black/5"
                >
                  <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {sidebarExpanded && <span className="truncate">Home</span>}
                </button>
              </div>
            </aside>

            {/* Hybrid Widget Workspace */}
            <WidgetWorkspace
              workspace={activeProject.workspace}
              selectedWidgetIdForSettings={settingsPanelWidgetId}
              showSettingsPanel={showWidgetSettingsPanel}
              onOpenStore={() => setShowStore(true)}
              onUpdateWorkspace={(nextWs) => {
                if (settings.autoSaveLayout) {
                  updateActiveProject((p) => ({ ...p, workspace: nextWs }));
                } else {
                  setProjects((prev) =>
                    prev.map((p) =>
                      p.id === activeProject.id ? { ...p, workspace: nextWs, updatedAt: Date.now() } : p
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
              onCloseWidget={closeWidget}
              renderWidgetBody={(widget) => <WidgetBodyRenderer widget={widget} ctx={ideContext} />}
            />
          </div>

          <WidgetStoreModal
            open={showStore}
            favoriteIds={settings.favoriteWidgetIds}
            addOrder={settings.widgetAddOrder}
            onClose={() => setShowStore(false)}
            onAddWidget={(type) => addWidgetToWorkspace(type)}
            onToggleFavorite={(type) =>
              updateGlobalSettings((s) => ({
                ...s,
                favoriteWidgetIds: s.favoriteWidgetIds.includes(type)
                  ? s.favoriteWidgetIds.filter((id) => id !== type)
                  : [...s.favoriteWidgetIds, type],
              }))
            }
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
