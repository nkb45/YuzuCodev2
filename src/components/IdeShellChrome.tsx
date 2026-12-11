import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Boxes,
  ChevronDown,
  Command,
  Download,
  FileSearch,
  FolderTree,
  GitBranch,
  Home,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Play,
  Plus,
  Save,
  Settings,
  Square,
  Unlock,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import { getCatalogItem, WIDGET_CATALOG } from '../data/catalog';
import { STANDARD_LAYOUT_PRESETS } from '../data/layouts';
import {
  ActivitySectionId,
  CppStandard,
  GlobalSettings,
  ProjectData,
  SavedLayoutDefinition,
  ThemeDefinition,
  WidgetTypeId,
} from '../types';
import { packPanelsTightly } from '../utils/cppUtils';
import { AiAssistantWidget, GitClientWidget, GlobalSearchWidget } from './AdvancedWidgets';
import { FileExplorerView } from './FileExplorerView';
import { IconResolver } from './IconResolver';
import {
  Button,
  Dropdown,
  IconButton,
  Tooltip,
} from './ui';
import type { IdeActionsContext } from './WidgetsContent';

/* ------------------------------------------------------------------ */
/* 1. IDE Top Header Bar                                              */
/* ------------------------------------------------------------------ */

export interface IdeTopBarProps {
  project: ProjectData;
  allProjects: ProjectData[];
  settings: GlobalSettings;
  isExecuting: boolean;
  executionPhase: 'idle' | 'compiling' | 'running';
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  onGoHome: () => void;
  onSwitchProject: (projectId: string) => void;
  onSaveProject: () => void;
  onRunActive: () => void;
  onCompileOnly: () => void;
  onStopExecution: () => void;
  onApplyLayout: (layout: SavedLayoutDefinition) => void;
  onToggleEditMode: () => void;
  onOpenWidgetStore: () => void;
  onOpenConnectionEditor: () => void;
  onOpenSettings: () => void;
  onOpenThemeStore: () => void;
  onOpenCommandPalette: () => void;
  onExportProjectJson: () => void;
  onExportBackupJson: () => void;
  onUpdateSettings: (updater: (prev: GlobalSettings) => GlobalSettings) => void;
}

export function IdeTopBar({
  project,
  allProjects,
  settings,
  isExecuting,
  executionPhase,
  saveStatus,
  onGoHome,
  onSwitchProject,
  onSaveProject,
  onRunActive,
  onCompileOnly,
  onStopExecution,
  onApplyLayout,
  onToggleEditMode,
  onOpenWidgetStore,
  onOpenConnectionEditor,
  onOpenSettings,
  onOpenThemeStore,
  onOpenCommandPalette,
  onExportProjectJson,
  onExportBackupJson,
  onUpdateSettings,
}: IdeTopBarProps) {
  const activeFile = project.files.find((f) => f.id === project.activeFileId) || project.files[0] || null;
  const availableLayouts = useMemo(
    () => [...STANDARD_LAYOUT_PRESETS, ...settings.customLayouts],
    [settings.customLayouts]
  );
  const currentLayout =
    availableLayouts.find((l) => l.id === project.activeLayoutId) || STANDARD_LAYOUT_PRESETS[0];

  const activeProjects = useMemo(
    () => allProjects.filter((p) => p.trashedAt === null),
    [allProjects]
  );

  return (
    <header
      className="h-11 px-2.5 border-b flex items-center justify-between gap-2 shrink-0 select-none"
      style={{
        backgroundColor: 'var(--yuzu-header-bg)',
        borderColor: 'var(--yuzu-border)',
        color: 'var(--yuzu-text)',
      }}
    >
      {/* Left: Brand, Home, Project Switcher & Active File */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onGoHome}
          title="Back to Home"
          aria-label="Back to Home"
          className="px-1.5 py-1 border flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
          style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}
        >
          <Home className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
        </button>

        <div className="hidden sm:inline-flex items-center shrink-0 dark:bg-[#FAF7EE] dark:px-1.5 dark:py-0.5">
          <img
            src="/assets/aistudio/yuzucode-logo__1__20246843.png"
            alt="YuzuCode"
            className="h-5 w-auto object-contain block"
          />
        </div>

        <Dropdown
          align="left"
          widthClass="w-60"
          trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                className="px-2 py-1 border flex items-center gap-1.5 text-xs font-semibold max-w-[115px] sm:max-w-[190px] cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}
              >
              <IconResolver name={project.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: project.color }} />
              <span className="truncate">{project.name}</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-60" aria-hidden="true" />
            </button>
          )}
          items={activeProjects.map((p) => ({
            id: p.id,
            label: p.name,
            description: `${p.files.length} file(s) · ${p.type}`,
          }))}
          onSelect={(pid) => {
            if (pid !== project.id) onSwitchProject(pid);
          }}
        />

        {activeFile && (
          <span
            className="hidden lg:inline-block font-mono text-[11px] truncate max-w-[140px]"
            style={{ color: 'var(--yuzu-text-muted)' }}
          >
            / {activeFile.name}
          </span>
        )}

        <span
          className="hidden md:inline-block text-[11px] tabular-nums whitespace-nowrap"
          style={{
            color:
              saveStatus === 'error'
                ? 'var(--yuzu-red)'
                : saveStatus === 'saving'
                ? 'var(--yuzu-accent)'
                : 'var(--yuzu-text-subtle)',
          }}
        >
          {saveStatus === 'saving'
            ? 'Saving...'
            : saveStatus === 'error'
            ? 'Save Error'
            : saveStatus === 'saved'
            ? 'Saved'
            : ''}
        </span>
      </div>

      {/* Center / Right Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <Button size="xs" variant="secondary" onClick={onSaveProject} title={`Save (${settings.shortcuts['save-project']})`}>
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden xl:inline">Save</span>
        </Button>

        {isExecuting ? (
          <Button
            size="xs"
            variant="danger"
            onClick={onStopExecution}
            title="Stop Active Execution"
          >
            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>Stop ({executionPhase})</span>
          </Button>
        ) : (
          <>
            <Button
              size="xs"
              variant="secondary"
              onClick={onCompileOnly}
              title={`Compile Only (${settings.shortcuts['compile-active']})`}
              className="hidden md:inline-flex"
            >
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Build</span>
            </Button>
            <Button
              size="xs"
              variant="primary"
              onClick={onRunActive}
              title={`Run Active File (${settings.shortcuts['run-active']})`}
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Run</span>
            </Button>
          </>
        )}

        {/* Quick Layout Preset Selector */}
        <Dropdown
          align="right"
          widthClass="w-64"
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              aria-label="Switch workspace layout"
              title="Quick Switch Workspace Layout"
              className="px-2 py-1 border flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}
            >
              <LayoutGrid className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
              <span className="hidden md:inline truncate max-w-[110px]">{currentLayout.name}</span>
              <ChevronDown className="w-3 h-3 opacity-60" aria-hidden="true" />
            </button>
          )}
          items={availableLayouts.map((l) => ({
            id: l.id,
            label: l.name,
            description: l.isBuiltin ? l.description : `Custom · ${l.slots.length} panels`,
          }))}
          onSelect={(lid) => {
            const found = availableLayouts.find((l) => l.id === lid);
            if (found) onApplyLayout(found);
          }}
        />

        {/* Workspace Edit Mode Toggle */}
        <Button
          size="xs"
          variant="secondary"
          active={settings.workspaceEditMode}
          onClick={onToggleEditMode}
          title={settings.workspaceEditMode ? 'Lock Workspace Layout' : 'Enable Workspace Edit Mode (Drag, Resize & 5-Zone Dock)'}
        >
          {settings.workspaceEditMode ? (
            <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span className="hidden lg:inline">{settings.workspaceEditMode ? 'Editing' : 'Edit Layout'}</span>
        </Button>

        {/* Widget Store */}
        <Button
          size="xs"
          variant="secondary"
          onClick={onOpenWidgetStore}
          title={`Widget Store (${settings.shortcuts['open-widget-store']})`}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Widgets</span>
        </Button>

        {/* Widget Connection Editor */}
        <Button
          size="xs"
          variant="secondary"
          onClick={onOpenConnectionEditor}
          title="Open Widget Connection Editor (Workflow & Data Wiring)"
        >
          <Workflow className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
          <span className="hidden sm:inline">Connections</span>
        </Button>

        {/* Settings */}
        <IconButton
          label="Open Settings"
          title={`Settings (${settings.shortcuts['toggle-settings']})`}
          onClick={onOpenSettings}
        >
          <Settings className="w-4 h-4" aria-hidden="true" />
        </IconButton>

        {/* More Menu */}
        <Dropdown
          align="right"
          widthClass="w-56"
          trigger={({ toggle }) => (
            <IconButton label="More workspace actions" onClick={toggle}>
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </IconButton>
          )}
          items={[
            {
              id: 'cmd-palette',
              label: 'Command Palette',
              description: settings.shortcuts['command-palette'],
              icon: <Command className="w-3.5 h-3.5" />,
            },
            {
              id: 'connection-editor',
              label: 'Widget Connection Editor',
              description: 'Visual node wiring & workflows',
              icon: <Workflow className="w-3.5 h-3.5" />,
            },
            {
              id: 'theme-store',
              label: 'Theme Store',
              description: 'Browse, preview & create themes',
              icon: <Palette className="w-3.5 h-3.5" />,
            },
            {
              id: 'toggle-activity',
              label: settings.activityBarVisible ? 'Hide Activity Bar' : 'Show Activity Bar',
            },
            {
              id: 'toggle-status',
              label: settings.statusBarVisible ? 'Hide Status Bar' : 'Show Status Bar',
            },
            {
              id: 'export-project',
              label: 'Export Project JSON',
              icon: <Download className="w-3.5 h-3.5" />,
            },
            {
              id: 'export-backup',
              label: 'Export Full Backup JSON',
              icon: <Download className="w-3.5 h-3.5" />,
            },
            {
              id: 'go-home',
              label: 'Back to Home',
              icon: <Home className="w-3.5 h-3.5" />,
            },
          ]}
          onSelect={(actId) => {
            if (actId === 'cmd-palette') onOpenCommandPalette();
            else if (actId === 'connection-editor') onOpenConnectionEditor();
            else if (actId === 'theme-store') onOpenThemeStore();
            else if (actId === 'toggle-activity')
              onUpdateSettings((s) => ({ ...s, activityBarVisible: !s.activityBarVisible }));
            else if (actId === 'toggle-status')
              onUpdateSettings((s) => ({ ...s, statusBarVisible: !s.statusBarVisible }));
            else if (actId === 'export-project') onExportProjectJson();
            else if (actId === 'export-backup') onExportBackupJson();
            else if (actId === 'go-home') onGoHome();
          }}
        />
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Activity Bar & Resizable / Pinnable Side Panel                  */
/* ------------------------------------------------------------------ */

const ACTIVITY_ITEMS: Array<{
  id: ActivitySectionId | 'theme-store';
  label: string;
  icon: React.ReactNode;
  isAction?: boolean;
}> = [
  { id: 'explorer', label: 'File Explorer', icon: <FolderTree className="w-4 h-4" /> },
  { id: 'search', label: 'Global Search', icon: <FileSearch className="w-4 h-4" /> },
  { id: 'widgets', label: 'Widgets', icon: <Boxes className="w-4 h-4" /> },
  { id: 'problems', label: 'Problems & Diagnostics', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'theme-store', label: 'Theme Store', icon: <Palette className="w-4 h-4" />, isAction: true },
  { id: 'git', label: 'Git Source Control', icon: <GitBranch className="w-4 h-4" /> },
  { id: 'ai', label: 'AI Assistant', icon: <Bot className="w-4 h-4" /> },
  { id: 'settings', label: 'Quick Settings', icon: <Settings className="w-4 h-4" /> },
];

export function ActivityBarAndSidePanel({
  ctx,
  onAddWidget,
  onOpenWidgetStore,
  onOpenFullSettings,
}: {
  ctx: IdeActionsContext;
  onAddWidget: (type: WidgetTypeId) => void;
  onOpenWidgetStore: () => void;
  onOpenFullSettings: () => void;
}) {
  const { settings, project } = ctx;
  const [resizingWidth, setResizingWidth] = useState(false);

  // Drag-resize Side Panel width
  useEffect(() => {
    if (!resizingWidth) return;
    const onMove = (e: MouseEvent) => {
      const offset = settings.activityBarVisible ? 44 : 0;
      const nextW = Math.max(220, Math.min(520, e.clientX - offset));
      ctx.updateGlobalSettings((s) => ({ ...s, sidePanelWidth: nextW }));
    };
    const onUp = () => setResizingWidth(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingWidth, settings.activityBarVisible, ctx]);

  const handleSelectActivity = (id: ActivitySectionId | 'theme-store') => {
    if (id === 'theme-store') {
      ctx.openThemeStore();
      return;
    }
    if (settings.sidePanelOpen && settings.activeActivitySection === id) {
      ctx.updateGlobalSettings((s) => ({ ...s, sidePanelOpen: false }));
    } else {
      ctx.updateGlobalSettings((s) => ({
        ...s,
        sidePanelOpen: true,
        activeActivitySection: id,
      }));
    }
  };

  const activeMeta = ACTIVITY_ITEMS.find((a) => a.id === settings.activeActivitySection) || ACTIVITY_ITEMS[0];

  if (!settings.activityBarVisible && !settings.sidePanelOpen) {
    return null;
  }

  return (
    <div className="flex h-full shrink-0 relative z-20">
      {/* Narrow Activity Bar */}
      {settings.activityBarVisible && (
        <nav
          aria-label="Workspace Activity Bar"
          className="w-11 h-full border-r flex flex-col items-center py-1.5 gap-1 shrink-0"
          style={{
            backgroundColor: 'var(--yuzu-sidebar-bg)',
            borderColor: 'var(--yuzu-border)',
          }}
        >
          {ACTIVITY_ITEMS.map((item) => {
            const isActive = !item.isAction && settings.sidePanelOpen && settings.activeActivitySection === item.id;
            return (
              <Tooltip key={item.id} content={item.label} side="right">
                <button
                  type="button"
                  aria-label={item.label}
                  aria-pressed={item.isAction ? undefined : isActive}
                  onClick={() => handleSelectActivity(item.id)}
                  className="w-9 h-9 flex items-center justify-center relative cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                  style={{
                    color: isActive ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)',
                    backgroundColor: isActive ? 'var(--yuzu-surface)' : 'transparent',
                    borderLeft: isActive ? '2px solid var(--yuzu-accent)' : '2px solid transparent',
                  }}
                >
                  {item.icon}
                </button>
              </Tooltip>
            );
          })}
        </nav>
      )}

      {/* Resizable Side Panel */}
      {settings.sidePanelOpen && (
          <aside
            aria-label={activeMeta.label}
            className={`h-full border-r flex flex-col shrink-0 relative ${
              !settings.sidePanelPinned
                ? 'absolute left-11 top-0 bottom-0 z-30 shadow-xl'
                : 'max-md:absolute max-md:left-11 max-md:top-0 max-md:bottom-0 max-md:z-30 max-md:shadow-xl'
            }`}
            style={{
              width: `${Math.max(220, Math.min(520, settings.sidePanelWidth || 280))}px`,
              maxWidth: 'calc(100vw - 44px)',
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
              color: 'var(--yuzu-text)',
            }}
          >
          {/* Side Panel Header */}
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
            style={{ backgroundColor: 'var(--yuzu-header-bg)', borderColor: 'var(--yuzu-border)' }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span style={{ color: 'var(--yuzu-accent)' }}>{activeMeta.icon}</span>
              <h2 className="font-display font-bold text-xs truncate">{activeMeta.label}</h2>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <IconButton
                size="xs"
                active={settings.sidePanelPinned}
                label={settings.sidePanelPinned ? 'Unpin Side Panel (Overlay Mode)' : 'Pin Side Panel (Dock Mode)'}
                onClick={() =>
                  ctx.updateGlobalSettings((s) => ({ ...s, sidePanelPinned: !s.sidePanelPinned }))
                }
              >
                {settings.sidePanelPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
              </IconButton>
              <IconButton
                size="xs"
                active={settings.sidePanelAutoHide}
                label={settings.sidePanelAutoHide ? 'Disable Auto-Hide' : 'Enable Auto-Hide on Canvas Click'}
                onClick={() =>
                  ctx.updateGlobalSettings((s) => ({ ...s, sidePanelAutoHide: !s.sidePanelAutoHide }))
                }
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                size="xs"
                label="Close Side Panel"
                onClick={() => ctx.updateGlobalSettings((s) => ({ ...s, sidePanelOpen: false }))}
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          </div>

          {/* Side Panel Body */}
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
            {settings.activeActivitySection === 'explorer' && (
              <FileExplorerView
                files={project.files}
                activeFileId={project.activeFileId}
                projectType={project.type}
                onSelectFile={(fileId) => ctx.jumpToFileLine(fileId, 1)}
                onOpenInNewEditor={ctx.openInNewEditorWidget}
                onCreateFile={ctx.createNewFile}
                onRenameFile={ctx.renameFile}
                onDeleteFile={ctx.deleteFile}
                onMoveFileOrder={ctx.moveFileOrder}
              />
            )}

            {settings.activeActivitySection === 'search' && <GlobalSearchWidget ctx={ctx} />}
            {settings.activeActivitySection === 'git' && <GitClientWidget ctx={ctx} />}
            {settings.activeActivitySection === 'ai' && <AiAssistantWidget ctx={ctx} />}

            {settings.activeActivitySection === 'widgets' && (
              <div className="h-full overflow-y-auto p-3 space-y-3 text-xs">
                <Button variant="primary" className="w-full" onClick={onOpenWidgetStore}>
                  <Plus className="w-3.5 h-3.5" />
                  Open Full Widget Store
                </Button>

                <div>
                  <div className="font-semibold text-[11px] mb-1.5" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Active Widgets in Workspace ({Object.keys(project.workspace.widgets).length})
                  </div>
                  <div className="space-y-1">
                    {Object.values(project.workspace.widgets).map((w) => (
                      <div
                        key={w.id}
                        className="p-2 border flex items-center justify-between gap-2"
                        style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <IconResolver name={w.appearance.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--yuzu-accent)' }} />
                          <span className="truncate font-medium">{w.appearance.title}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <IconButton size="xs" label={`Settings for ${w.appearance.title}`} onClick={() => ctx.openWidgetSettings(w.id)}>
                            <Settings className="w-3 h-3" />
                          </IconButton>
                          <IconButton size="xs" tone="danger" label={`Close ${w.appearance.title}`} onClick={() => ctx.closeWidget(w.id)}>
                            <X className="w-3 h-3" />
                          </IconButton>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-[11px] mb-1.5" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Quick Add Widgets
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    {WIDGET_CATALOG.slice(0, 12).map((item) => (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => onAddWidget(item.type)}
                        className="px-2.5 py-1.5 border text-left flex items-center justify-between gap-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                        style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <IconResolver name={item.icon} className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-accent)' }} />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <Plus className="w-3 h-3 shrink-0 opacity-60" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {settings.activeActivitySection === 'problems' && (
              <div className="h-full overflow-y-auto p-3 space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="font-semibold text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Last Compiler / Runtime Diagnostics
                  </div>
                  {!project.lastExecution || project.lastExecution.errorType === 'none' ? (
                    <div
                      className="p-2.5 border text-[11px]"
                      style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                    >
                      No compiler or runtime errors recorded in latest execution.
                    </div>
                  ) : (
                    <div
                      className="p-2.5 border space-y-1"
                      style={{ borderColor: 'var(--yuzu-red)', backgroundColor: 'var(--yuzu-red-soft)' }}
                    >
                      <div className="font-semibold" style={{ color: 'var(--yuzu-red)' }}>
                        {project.lastExecution.statusDescription}
                      </div>
                      <pre className="font-mono text-[11px] whitespace-pre-wrap break-words">
                        {project.lastExecution.compileOutput || project.lastExecution.stderr}
                      </pre>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Project Problems ({project.problems.length})
                  </div>
                  {project.problems.length === 0 ? (
                    <Button size="xs" variant="secondary" onClick={() => onAddWidget('problem-manager')}>
                      <Plus className="w-3 h-3" />
                      Add Problem Manager Widget
                    </Button>
                  ) : (
                    project.problems.map((prob) => (
                      <button
                        key={prob.id}
                        type="button"
                        onClick={() => ctx.jumpToFileLine(prob.codeFileId, 1)}
                        className="w-full p-2 border text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                        style={{
                          borderColor:
                            project.activeProblemId === prob.id ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                          backgroundColor: 'var(--yuzu-bg)',
                        }}
                      >
                        <div className="font-semibold truncate">{prob.title}</div>
                        <div className="text-[11px] tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                          TL {prob.timeLimitMs}ms · ML {Math.round(prob.memoryLimitKb / 1024)}MB
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {settings.activeActivitySection === 'settings' && (
              <div className="h-full overflow-y-auto p-3 space-y-3 text-xs">
                <Button variant="primary" className="w-full" onClick={onOpenFullSettings}>
                  <Settings className="w-3.5 h-3.5" />
                  Open Full Settings Drawer
                </Button>

                <div className="border p-2.5 space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
                  <div className="font-semibold text-[11px]">Quick Workspace Controls</div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Workspace Edit Mode</span>
                    <input
                      type="checkbox"
                      checked={settings.workspaceEditMode}
                      onChange={(e) =>
                        ctx.updateGlobalSettings((s) => ({ ...s, workspaceEditMode: e.target.checked }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Show Status Bar</span>
                    <input
                      type="checkbox"
                      checked={settings.statusBarVisible}
                      onChange={(e) =>
                        ctx.updateGlobalSettings((s) => ({ ...s, statusBarVisible: e.target.checked }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Editor Minimap</span>
                    <input
                      type="checkbox"
                      checked={settings.editorMinimap}
                      onChange={(e) =>
                        ctx.updateGlobalSettings((s) => ({ ...s, editorMinimap: e.target.checked }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Word Wrap</span>
                    <input
                      type="checkbox"
                      checked={settings.editorWordWrap}
                      onChange={(e) =>
                        ctx.updateGlobalSettings((s) => ({ ...s, editorWordWrap: e.target.checked }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Animations Enabled</span>
                    <input
                      type="checkbox"
                      checked={settings.appearance.animationsEnabled}
                      onChange={(e) =>
                        ctx.updateGlobalSettings((s) => ({
                          ...s,
                          appearance: { ...s.appearance, animationsEnabled: e.target.checked },
                        }))
                      }
                    />
                  </label>
                </div>

                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() =>
                    ctx.updateProject((p) => ({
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
                    }))
                  }
                >
                  Pack All Panels Tightly
                </Button>
              </div>
            )}
          </div>

          {/* Right Resize Border */}
          <div
            role="separator"
            aria-label="Resize Side Panel"
            onMouseDown={(e) => {
              e.preventDefault();
              setResizingWidth(true);
            }}
            className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[var(--yuzu-accent)]"
          />
        </aside>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. IDE Bottom Status Bar                                           */
/* ------------------------------------------------------------------ */

export function IdeStatusBar({
  project,
  settings,
  activeTheme,
  cursorPosition,
  executionPhase,
  saveStatus,
  onCycleCppStandard,
  onCycleTabSize,
  onToggleLineEnding,
  onOpenThemeStore,
  onOpenWidgetsPanel,
}: {
  project: ProjectData;
  settings: GlobalSettings;
  activeTheme: ThemeDefinition;
  cursorPosition: { line: number; col: number };
  executionPhase: 'idle' | 'compiling' | 'running';
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  onCycleCppStandard: (next: CppStandard) => void;
  onCycleTabSize: (next: number) => void;
  onToggleLineEnding: () => void;
  onOpenThemeStore: () => void;
  onOpenWidgetsPanel: () => void;
}) {
  if (!settings.statusBarVisible) return null;

  const activeFile = project.files.find((f) => f.id === project.activeFileId) || project.files[0] || null;
  const lineEnding = project.lineEnding || 'LF';
  const lastExec = project.lastExecution;

  const nextStd: Record<CppStandard, CppStandard> = {
    cpp17: 'cpp20',
    cpp20: 'cpp23',
    cpp23: 'cpp17',
  };

  return (
    <footer
      aria-label="IDE Status Bar"
      className="h-6 px-3 border-t flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums shrink-0 select-none overflow-x-auto"
      style={{
        backgroundColor: 'var(--yuzu-header-bg)',
        borderColor: 'var(--yuzu-border)',
        color: 'var(--yuzu-text-muted)',
      }}
    >
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <span className="font-semibold truncate max-w-[160px]" style={{ color: 'var(--yuzu-text)' }}>
          {activeFile ? activeFile.name : 'No file open'}
        </span>
        <button
          type="button"
          onClick={onOpenWidgetsPanel}
          className="hover:underline cursor-pointer"
          title="Open Widgets Panel"
        >
          {Object.keys(project.workspace.widgets).length} widget(s)
        </button>
        <span>
          {executionPhase !== 'idle'
            ? `${executionPhase}...`
            : lastExec
            ? `${lastExec.errorType === 'none' ? 'OK' : lastExec.errorType} · ${lastExec.executionTimeMs}ms`
            : 'Ready'}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span>
          Ln {cursorPosition.line}, Col {cursorPosition.col}
        </span>
        <button
          type="button"
          onClick={() => onCycleTabSize(settings.editorTabSize === 4 ? 2 : 4)}
          className="hover:underline cursor-pointer"
          title="Click to toggle tab width (2 / 4)"
        >
          Spaces: {settings.editorTabSize}
        </button>
        <span>UTF-8</span>
        <button
          type="button"
          onClick={onToggleLineEnding}
          className="hover:underline cursor-pointer"
          title="Click to toggle line ending (LF / CRLF)"
        >
          {lineEnding}
        </button>
        <button
          type="button"
          onClick={() => onCycleCppStandard(nextStd[project.compiler.standard])}
          className="hover:underline font-semibold cursor-pointer"
          style={{ color: 'var(--yuzu-accent)' }}
          title="Click to cycle C++ standard (C++17 / C++20 / C++23)"
        >
          {project.compiler.standard.toUpperCase()}
        </button>
        <button
          type="button"
          onClick={onOpenThemeStore}
          className="hover:underline cursor-pointer"
          title="Open Theme Store"
        >
          Theme: {activeTheme.name}
        </button>
        <span>
          {saveStatus === 'saving' ? 'Saving' : saveStatus === 'error' ? 'Save Error' : 'Synced'}
        </span>
      </div>
    </footer>
  );
}
