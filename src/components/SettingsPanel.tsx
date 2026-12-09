import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Cpu,
  Database,
  Download,
  Info,
  Keyboard,
  LayoutTemplate,
  Palette,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { STANDARD_LAYOUT_PRESETS } from '../data/layouts';
import { getAllAvailableThemes } from '../data/themes';
import {
  AppearanceOverrides,
  CppStandard,
  DefaultLayoutPreset,
  GlobalSettings,
  PanelHeaderMode,
  ProjectData,
  SavedLayoutDefinition,
  ShortcutActionId,
  StartupScreen,
  UiDensity,
} from '../types';
import { DEFAULT_GLOBAL_SETTINGS, estimateStorageFootprint } from '../utils/storage';
import {
  DEFAULT_APPEARANCE_OVERRIDES,
  DEFAULT_SHORTCUTS,
  findShortcutConflicts,
  formatKeyboardEventToShortcut,
  searchSettingsItems,
  serializeShortcutsJson,
  SettingsCategoryId,
  SHORTCUT_META,
  validateShortcutsJson,
} from '../utils/themeUtils';

interface SettingsPanelProps {
  open: boolean;
  settings: GlobalSettings;
  projects: ProjectData[];
  activeProject: ProjectData | null;
  importError: string;
  onClose: () => void;
  onUpdateSettings: (updater: (prev: GlobalSettings) => GlobalSettings) => void;
  onOpenThemeStore: () => void;
  onApplyLayoutPresetToProject: (preset: DefaultLayoutPreset) => void;
  onApplySavedLayoutToProject?: (layout: SavedLayoutDefinition) => void;
  onApplyExecutionDefaultsToProject: () => void;
  onExportBackup: () => void;
  onImportBackupFile: (file: File) => void;
  onClearExecutionHistory: () => void;
  onEmptyTrash: () => void;
  onResetAllData: () => void;
}

const CATEGORIES: Array<{
  id: SettingsCategoryId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'appearance', label: 'Appearance', Icon: Palette },
  { id: 'editor', label: 'Editor', Icon: Code2 },
  { id: 'workspace', label: 'Workspace', Icon: LayoutTemplate },
  { id: 'shortcuts', label: 'Keyboard & Shortcuts', Icon: Keyboard },
  { id: 'execution', label: 'Execution', Icon: Cpu },
  { id: 'storage', label: 'Storage & Backup', Icon: Database },
  { id: 'about', label: 'About', Icon: Info },
];

const FONT_OPTIONS = [
  { label: 'JetBrains Mono (Default)', value: "'JetBrains Mono', ui-monospace, monospace" },
  { label: 'System Monospace', value: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' },
  { label: 'Fira Code / Monospace', value: "'Fira Code', ui-monospace, monospace" },
  { label: 'IBM Plex Mono', value: "'IBM Plex Mono', ui-monospace, monospace" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SettingsPanel({
  open,
  settings,
  projects,
  activeProject,
  importError,
  onClose,
  onUpdateSettings,
  onOpenThemeStore,
  onApplyLayoutPresetToProject,
  onApplySavedLayoutToProject,
  onApplyExecutionDefaultsToProject,
  onExportBackup,
  onImportBackupFile,
  onClearExecutionHistory,
  onEmptyTrash,
  onResetAllData,
}: SettingsPanelProps) {
  const [category, setCategory] = useState<SettingsCategoryId>('appearance');
  const [searchQuery, setSearchQuery] = useState('');
  const [shortcutFilter, setShortcutFilter] = useState('');
  const [shortcutNotice, setShortcutNotice] = useState('');
  const [recordingActionId, setRecordingActionId] = useState<ShortcutActionId | null>(null);
  const [highlightSectionId, setHighlightSectionId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<'category' | 'all-settings' | 'wipe-data' | 'clear-history' | 'empty-trash' | null>(null);
  const [storageStats, setStorageStats] = useState<{
    jsonBytes: number;
    browserUsageBytes: number | null;
    browserQuotaBytes: number | null;
  } | null>(null);

  const [appearanceSnapshot, setAppearanceSnapshot] = useState<{
    theme: string;
    appearance: AppearanceOverrides;
  } | null>(null);

  const importFileRef = useRef<HTMLInputElement | null>(null);
  const shortcutImportRef = useRef<HTMLInputElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setAppearanceSnapshot({
        theme: settings.theme,
        appearance: { ...settings.appearance },
      });
      setShortcutNotice('');
    } else {
      setAppearanceSnapshot(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const appearanceDirty = useMemo(() => {
    if (!appearanceSnapshot) return false;
    return (
      appearanceSnapshot.theme !== settings.theme ||
      JSON.stringify(appearanceSnapshot.appearance) !== JSON.stringify(settings.appearance)
    );
  }, [appearanceSnapshot, settings.theme, settings.appearance]);

  // Close with Escape (unless currently capturing a keyboard shortcut)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingActionId) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, recordingActionId, onClose]);

  // Listen for next key combo while recording a shortcut
  useEffect(() => {
    if (!open || !recordingActionId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingActionId(null);
        return;
      }
      const combo = formatKeyboardEventToShortcut(e);
      if (!combo) return;
      onUpdateSettings((s) => ({
        ...s,
        shortcuts: { ...s.shortcuts, [recordingActionId]: combo },
      }));
      setRecordingActionId(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, recordingActionId, onUpdateSettings]);

  // Compute live IndexedDB / local footprint when Storage tab or drawer opens
  useEffect(() => {
    if (!open || category !== 'storage') return;
    let active = true;
    void estimateStorageFootprint(projects, settings).then((stats) => {
      if (active) setStorageStats(stats);
    });
    return () => {
      active = false;
    };
  }, [open, category, projects, settings]);

  const installedThemes = useMemo(() => {
    const all = getAllAvailableThemes(settings);
    return all.filter((t) => settings.installedThemeIds.includes(t.id));
  }, [settings]);

  const searchResults = useMemo(() => searchSettingsItems(searchQuery), [searchQuery]);

  const filteredShortcuts = useMemo(() => {
    const q = shortcutFilter.trim().toLowerCase();
    if (!q) return SHORTCUT_META;
    return SHORTCUT_META.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (settings.shortcuts[item.id] || '').toLowerCase().includes(q)
    );
  }, [shortcutFilter, settings.shortcuts]);

  const shortcutConflicts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const val of Object.values(settings.shortcuts)) {
      const k = val.trim().toLowerCase();
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return counts;
  }, [settings.shortcuts]);

  const jumpToSearchResult = (targetCategory: SettingsCategoryId, targetElementId: string) => {
    setCategory(targetCategory);
    setSearchQuery('');
    setHighlightSectionId(targetElementId);
    window.setTimeout(() => {
      const el = document.getElementById(targetElementId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
    window.setTimeout(() => {
      setHighlightSectionId((curr) => (curr === targetElementId ? null : curr));
    }, 1800);
  };

  const resetCurrentCategory = () => {
    onUpdateSettings((prev) => {
      if (category === 'appearance') {
        return {
          ...prev,
          theme: DEFAULT_GLOBAL_SETTINGS.theme,
          appearance: { ...DEFAULT_APPEARANCE_OVERRIDES },
        };
      }
      if (category === 'editor') {
        return {
          ...prev,
          editorFontFamily: DEFAULT_GLOBAL_SETTINGS.editorFontFamily,
          editorFontSize: DEFAULT_GLOBAL_SETTINGS.editorFontSize,
          editorLineHeight: DEFAULT_GLOBAL_SETTINGS.editorLineHeight,
          editorTabSize: DEFAULT_GLOBAL_SETTINGS.editorTabSize,
          editorMinimap: DEFAULT_GLOBAL_SETTINGS.editorMinimap,
          editorWordWrap: DEFAULT_GLOBAL_SETTINGS.editorWordWrap,
          editorLineNumbers: DEFAULT_GLOBAL_SETTINGS.editorLineNumbers,
          editorHighlightActiveLine: DEFAULT_GLOBAL_SETTINGS.editorHighlightActiveLine,
          editorAutoIndent: DEFAULT_GLOBAL_SETTINGS.editorAutoIndent,
          editorBracketMatching: DEFAULT_GLOBAL_SETTINGS.editorBracketMatching,
        };
      }
      if (category === 'workspace') {
        return {
          ...prev,
          defaultLayoutPreset: DEFAULT_GLOBAL_SETTINGS.defaultLayoutPreset,
          defaultLayoutId: DEFAULT_GLOBAL_SETTINGS.defaultLayoutId,
          defaultWidgetRowHeight: DEFAULT_GLOBAL_SETTINGS.defaultWidgetRowHeight,
          sidebarDefaultExpanded: DEFAULT_GLOBAL_SETTINGS.sidebarDefaultExpanded,
          activityBarVisible: DEFAULT_GLOBAL_SETTINGS.activityBarVisible,
          statusBarVisible: DEFAULT_GLOBAL_SETTINGS.statusBarVisible,
          sidePanelPinned: DEFAULT_GLOBAL_SETTINGS.sidePanelPinned,
          sidePanelAutoHide: DEFAULT_GLOBAL_SETTINGS.sidePanelAutoHide,
          sidePanelWidth: DEFAULT_GLOBAL_SETTINGS.sidePanelWidth,
          defaultPanelHeaderMode: DEFAULT_GLOBAL_SETTINGS.defaultPanelHeaderMode,
          workspaceEditMode: DEFAULT_GLOBAL_SETTINGS.workspaceEditMode,
          aiIncludeSurroundingContext: DEFAULT_GLOBAL_SETTINGS.aiIncludeSurroundingContext,
          aiRequireReviewConfirm: DEFAULT_GLOBAL_SETTINGS.aiRequireReviewConfirm,
          startupScreen: DEFAULT_GLOBAL_SETTINGS.startupScreen,
          autoSaveLayout: DEFAULT_GLOBAL_SETTINGS.autoSaveLayout,
        };
      }
      if (category === 'shortcuts') {
        return {
          ...prev,
          shortcuts: { ...DEFAULT_SHORTCUTS },
        };
      }
      if (category === 'execution') {
        return {
          ...prev,
          defaultCppStandard: DEFAULT_GLOBAL_SETTINGS.defaultCppStandard,
          defaultCompilerOptions: DEFAULT_GLOBAL_SETTINGS.defaultCompilerOptions,
          defaultExecutionTimeoutSec: DEFAULT_GLOBAL_SETTINGS.defaultExecutionTimeoutSec,
          defaultStdin: DEFAULT_GLOBAL_SETTINGS.defaultStdin,
        };
      }
      if (category === 'storage') {
        return {
          ...prev,
          autoSaveEnabled: DEFAULT_GLOBAL_SETTINGS.autoSaveEnabled,
          autoSaveIntervalSec: DEFAULT_GLOBAL_SETTINGS.autoSaveIntervalSec,
        };
      }
      return prev;
    });
    setConfirmReset(null);
  };

  if (!open) return null;

  const activeProjectsCount = projects.filter((p) => p.trashedAt === null).length;
  const trashedCount = projects.filter((p) => p.trashedAt !== null).length;
  const totalFilesCount = projects.reduce((acc, p) => acc + p.files.length, 0);
  const totalExecCount = projects.reduce((acc, p) => acc + p.executionHistory.length, 0);

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="settings-drawer-title">
      {/* Subtle scrim so background IDE remains clearly visible for live preview */}
      <div
        className="flex-1 bg-black/20"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right-Side Slide-In Settings Panel */}
      <aside
        className="w-full md:w-[700px] lg:w-[740px] h-full border-l shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--yuzu-surface)',
          borderColor: 'var(--yuzu-border)',
          color: 'var(--yuzu-text)',
        }}
      >
        {/* Top Header */}
        <div
          className="px-4 md:px-5 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            backgroundColor: 'var(--yuzu-header-bg)',
            borderColor: 'var(--yuzu-border)',
          }}
        >
          <div className="min-w-0">
            <h2 id="settings-drawer-title" className="font-display font-bold text-base">
              Settings
            </h2>
            <p className="text-[11px] truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
              Changes apply live to your IDE canvas and persist to local IndexedDB.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmReset('all-settings')}
              className="px-2.5 py-1 border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
                color: 'var(--yuzu-text-muted)',
              }}
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset All
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Settings"
              className="p-1.5 border cursor-pointer"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
                color: 'var(--yuzu-text-muted)',
              }}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Settings Search Bar */}
        <div
          className="px-4 md:px-5 py-2.5 border-b relative shrink-0"
          style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-surface)' }}
        >
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--yuzu-text-subtle)' }}
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings (e.g. font, radius, shortcut, timeout, backup)..."
              aria-label="Search settings"
              className="w-full pl-8 pr-8 py-1.5 border text-xs outline-none"
              style={{
                backgroundColor: 'var(--yuzu-bg)',
                borderColor: 'var(--yuzu-border)',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear settings search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 cursor-pointer"
                style={{ color: 'var(--yuzu-text-muted)' }}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Search Results Popover */}
          {searchQuery.trim().length > 0 && (
            <div
              className="absolute left-4 right-4 md:left-5 md:right-5 top-full z-30 border shadow-lg max-h-60 overflow-y-auto"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              {searchResults.length === 0 ? (
                <div className="p-3 text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
                  No settings match "{searchQuery}".
                </div>
              ) : (
                searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => jumpToSearchResult(res.category, res.targetElementId)}
                    className="w-full px-3 py-2 text-left border-b last:border-b-0 flex items-center justify-between gap-2 text-xs hover:bg-black/5 cursor-pointer"
                    style={{ borderColor: 'var(--yuzu-border)' }}
                  >
                    <span className="font-medium">{res.title}</span>
                    <span className="text-[11px] capitalize" style={{ color: 'var(--yuzu-accent)' }}>
                      {res.category}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Inline Confirmation Banner */}
        {confirmReset && (
          <div
            role="alert"
            className="px-4 md:px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
            style={{
              backgroundColor: 'var(--yuzu-red-soft)',
              borderColor: 'var(--yuzu-red)',
              color: 'var(--yuzu-text)',
            }}
          >
            <span className="font-medium">
              {confirmReset === 'category'
                ? `Reset all settings in "${CATEGORIES.find((c) => c.id === category)?.label}" to defaults?`
                : confirmReset === 'all-settings'
                ? 'Reset ALL settings (Appearance, Editor, Workspace, Shortcuts, Execution) to defaults?'
                : confirmReset === 'clear-history'
                ? `Clear ${totalExecCount} execution history records across all projects?`
                : confirmReset === 'empty-trash'
                ? `Permanently delete ${trashedCount} trashed project(s)?`
                : 'Permanently delete ALL local projects, custom themes, and settings?'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (confirmReset === 'category') resetCurrentCategory();
                  else if (confirmReset === 'all-settings') {
                    onUpdateSettings((prev) => ({
                      ...DEFAULT_GLOBAL_SETTINGS,
                      installedThemeIds: prev.installedThemeIds,
                      favoriteThemeIds: prev.favoriteThemeIds,
                      customThemes: prev.customThemes,
                      communityThemes: prev.communityThemes,
                      lastActiveProjectId: prev.lastActiveProjectId,
                    }));
                    setConfirmReset(null);
                  } else if (confirmReset === 'clear-history') {
                    onClearExecutionHistory();
                    setConfirmReset(null);
                  } else if (confirmReset === 'empty-trash') {
                    onEmptyTrash();
                    setConfirmReset(null);
                  } else if (confirmReset === 'wipe-data') {
                    onResetAllData();
                    setConfirmReset(null);
                  }
                }}
                className="px-2.5 py-1 font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-red)', color: '#FFFFFF' }}
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(null)}
                className="px-2.5 py-1 border cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Drawer Body: Category Rail + Settings Content */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Categories Navigation */}
          <nav
            className="md:w-48 border-b md:border-b-0 md:border-r p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto shrink-0 text-xs"
            style={{
              backgroundColor: 'var(--yuzu-surface-alt)',
              borderColor: 'var(--yuzu-border)',
            }}
            aria-label="Settings categories"
          >
            {CATEGORIES.map(({ id, label, Icon }) => {
              const active = category === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCategory(id)}
                  className="px-2.5 py-2 text-left font-medium flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--yuzu-surface)' : 'transparent',
                    color: active ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                    borderLeft: active ? '2px solid var(--yuzu-accent)' : '2px solid transparent',
                  }}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Settings Form Area */}
          <div ref={contentScrollRef} className="flex-1 overflow-y-auto p-4 md:p-5 space-y-5 text-xs">
            {/* Category Header + Reset Category Button */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--yuzu-border)' }}>
              <h3 className="font-display font-bold text-sm">
                {CATEGORIES.find((c) => c.id === category)?.label}
              </h3>
              {category !== 'about' && (
                <button
                  type="button"
                  onClick={() => setConfirmReset('category')}
                  className="px-2 py-1 border text-[11px] flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-text-muted)' }}
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset Category
                </button>
              )}
            </div>

            {/* ================= 1. APPEARANCE ================= */}
            {category === 'appearance' && (
              <div className="space-y-5">
                {appearanceDirty && appearanceSnapshot && (
                  <div
                    role="status"
                    className="border p-2.5 flex flex-wrap items-center justify-between gap-2"
                    style={{
                      backgroundColor: 'var(--yuzu-accent-soft)',
                      borderColor: 'var(--yuzu-accent)',
                    }}
                  >
                    <span className="font-medium text-[11px]">
                      Live Appearance Preview Active — Keep changes or cancel to revert.
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setAppearanceSnapshot({
                            theme: settings.theme,
                            appearance: { ...settings.appearance },
                          })
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
                      >
                        Apply Preview
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings((s) => ({
                            ...s,
                            theme: appearanceSnapshot.theme,
                            appearance: { ...appearanceSnapshot.appearance },
                          }))
                        }
                        className="px-2.5 py-1 border text-[11px] font-medium cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                      >
                        Cancel & Revert
                      </button>
                    </div>
                  </div>
                )}

                <section
                  id="setting-appearance-theme"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-appearance-theme' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">Active Theme</div>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        Switch between installed themes or open the Theme Store.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenThemeStore();
                      }}
                      className="px-3 py-1.5 font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                      style={{
                        backgroundColor: 'var(--yuzu-accent)',
                        color: 'var(--yuzu-accent-text)',
                      }}
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      Theme Store
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {installedThemes.map((t) => {
                      const active = settings.theme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onUpdateSettings((s) => ({ ...s, theme: t.id }))}
                          className="p-2.5 border text-left flex items-center justify-between gap-2 cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface)',
                            borderColor: active ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{t.name}</div>
                            <div className="text-[11px] capitalize" style={{ color: 'var(--yuzu-text-muted)' }}>
                              {t.origin} · {t.tone}
                            </div>
                          </div>
                          <div className="flex border shrink-0" style={{ borderColor: 'var(--yuzu-border)' }}>
                            <span className="w-3 h-4" style={{ backgroundColor: t.colors.background }} />
                            <span className="w-3 h-4" style={{ backgroundColor: t.colors.surface }} />
                            <span className="w-3 h-4" style={{ backgroundColor: t.colors.accent }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section
                  id="setting-appearance-colors"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-appearance-colors' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <div className="font-semibold">Color Overrides (UI, Sidebar, Editor & Terminal)</div>
                    <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                      Fine-tune individual tokens on top of the active theme, or leave Auto.
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(() => {
                      const availableThemesList = getAllAvailableThemes(settings);
                      const activeThemeColors =
                        availableThemesList.find((t) => t.id === settings.theme)?.colors ||
                        availableThemesList[0]?.colors;
                      const tokenItems = [
                        { key: 'accentColor', label: 'Accent Color', fallback: activeThemeColors?.accent || '#D97706' },
                        { key: 'backgroundColor', label: 'UI Background', fallback: activeThemeColors?.background || '#FCFBF7' },
                        { key: 'surfaceColor', label: 'Panel Surface', fallback: activeThemeColors?.surface || '#FFFFFF' },
                        { key: 'sidebarBgColor', label: 'Sidebar Background', fallback: activeThemeColors?.sidebarBg || '#F3EFE1' },
                        { key: 'editorBgColor', label: 'Editor Background', fallback: activeThemeColors?.editorBg || '#FFFFFF' },
                        { key: 'terminalBgColor', label: 'Terminal Background', fallback: activeThemeColors?.terminalBg || '#161A15' },
                        { key: 'borderColor', label: 'Border Color', fallback: activeThemeColors?.border || '#E2DBC5' },
                        { key: 'textColor', label: 'Text Color', fallback: activeThemeColors?.text || '#1B211A' },
                      ] as const;
                      return tokenItems.map((item) => {
                        const val = settings.appearance[item.key] || '';
                        const pickerVal = /^#[0-9a-fA-F]{6}$/.test(val)
                          ? val
                          : /^#[0-9a-fA-F]{6}$/.test(item.fallback)
                          ? item.fallback
                          : '#D97706';
                      return (
                        <div
                          key={item.key}
                          className="border p-2 flex items-center justify-between gap-2"
                          style={{
                            backgroundColor: 'var(--yuzu-surface)',
                            borderColor: 'var(--yuzu-border)',
                          }}
                        >
                          <span className="font-medium truncate">{item.label}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="color"
                              aria-label={`${item.label} override picker`}
                              value={pickerVal}
                              onChange={(e) =>
                                onUpdateSettings((s) => ({
                                  ...s,
                                  appearance: { ...s.appearance, [item.key]: e.target.value },
                                }))
                              }
                              className="w-6 h-6 border cursor-pointer p-0"
                              style={{ borderColor: 'var(--yuzu-border)' }}
                            />
                            <span className="font-mono text-[11px] w-16 truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
                              {val || 'Auto'}
                            </span>
                            {val && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSettings((s) => ({
                                    ...s,
                                    appearance: { ...s.appearance, [item.key]: '' },
                                  }))
                                }
                                className="px-1.5 py-0.5 border text-[10px] cursor-pointer"
                                style={{ borderColor: 'var(--yuzu-border)' }}
                              >
                                Auto
                              </button>
                            )}
                          </div>
                        </div>
                      );
                      });
                    })()}
                  </div>
                </section>

                <section
                  id="setting-appearance-layout"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-appearance-layout' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <div className="font-semibold mb-1.5">UI Density</div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['compact', 'comfortable', 'spacious'] as UiDensity[]).map((density) => (
                        <button
                          key={density}
                          type="button"
                          onClick={() =>
                            onUpdateSettings((s) => ({
                              ...s,
                              appearance: { ...s.appearance, uiDensity: density },
                            }))
                          }
                          className="py-1.5 px-2.5 border font-medium capitalize cursor-pointer"
                          style={{
                            backgroundColor:
                              settings.appearance.uiDensity === density
                                ? 'var(--yuzu-accent-soft)'
                                : 'var(--yuzu-surface)',
                            borderColor:
                              settings.appearance.uiDensity === density
                                ? 'var(--yuzu-accent)'
                                : 'var(--yuzu-border)',
                          }}
                        >
                          {density}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="set-border-radius" className="block font-semibold mb-1 tabular-nums">
                        Border Radius ({settings.appearance.borderRadius}px{settings.appearance.borderRadius === 0 ? ' — Crisp Square' : ''})
                      </label>
                      <input
                        id="set-border-radius"
                        type="range"
                        min={0}
                        max={16}
                        step={1}
                        value={settings.appearance.borderRadius}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, borderRadius: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <label htmlFor="set-panel-gap" className="block font-semibold mb-1 tabular-nums">
                        Panel Gap ({settings.appearance.panelGap ?? 0}px)
                      </label>
                      <input
                        id="set-panel-gap"
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        value={settings.appearance.panelGap ?? 0}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, panelGap: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <label htmlFor="set-spacing-scale" className="block font-semibold mb-1 tabular-nums">
                        Spacing Scale ({(settings.appearance.spacingScale ?? 1).toFixed(2)}x)
                      </label>
                      <input
                        id="set-spacing-scale"
                        type="range"
                        min={0.8}
                        max={1.3}
                        step={0.05}
                        value={settings.appearance.spacingScale ?? 1}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, spacingScale: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <label htmlFor="set-border-width" className="block font-semibold mb-1 tabular-nums">
                        Border Thickness ({settings.appearance.borderWidth ?? 1}px)
                      </label>
                      <input
                        id="set-border-width"
                        type="range"
                        min={0}
                        max={3}
                        step={1}
                        value={settings.appearance.borderWidth ?? 1}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, borderWidth: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="set-button-size" className="block font-semibold mb-1">
                        Button Size
                      </label>
                      <select
                        id="set-button-size"
                        value={settings.appearance.buttonSize || 'md'}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, buttonSize: e.target.value as 'sm' | 'md' | 'lg' },
                          }))
                        }
                        className="w-full px-2 py-1.5 border outline-none cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                      >
                        <option value="sm">Small (Compact)</option>
                        <option value="md">Medium (Default)</option>
                        <option value="lg">Large (Touch Friendly)</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="set-shadow-level" className="block font-semibold mb-1">
                        Surface Shadow
                      </label>
                      <select
                        id="set-shadow-level"
                        value={settings.appearance.shadowLevel || 'none'}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, shadowLevel: e.target.value as 'none' | 'sm' | 'md' },
                          }))
                        }
                        className="w-full px-2 py-1.5 border outline-none cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                      >
                        <option value="none">None (Flat Crisp)</option>
                        <option value="sm">Subtle</option>
                        <option value="md">Medium Elevation</option>
                      </select>
                    </div>
                  </div>
                </section>

                <section
                  id="setting-appearance-typography"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-appearance-typography' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div className="font-semibold">UI Typography</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="set-ui-font" className="block font-semibold mb-1">
                        UI Font Family
                      </label>
                      <select
                        id="set-ui-font"
                        value={settings.appearance.uiFontFamily || "'DM Sans', system-ui, -apple-system, sans-serif"}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, uiFontFamily: e.target.value },
                          }))
                        }
                        className="w-full px-2 py-1.5 border outline-none cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                      >
                        <option value="'DM Sans', system-ui, -apple-system, sans-serif">DM Sans (Default)</option>
                        <option value="'Plus Jakarta Sans', system-ui, sans-serif">Plus Jakarta Sans</option>
                        <option value="system-ui, -apple-system, sans-serif">System Sans</option>
                        <option value="'JetBrains Mono', ui-monospace, monospace">JetBrains Mono</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="set-ui-weight" className="block font-semibold mb-1">
                        UI Font Weight ({settings.appearance.uiFontWeight ?? 400})
                      </label>
                      <select
                        id="set-ui-weight"
                        value={settings.appearance.uiFontWeight ?? 400}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, uiFontWeight: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2 py-1.5 border outline-none cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                      >
                        <option value={400}>400 Regular</option>
                        <option value={500}>500 Medium</option>
                        <option value={600}>600 Semibold</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="set-ui-fontsize" className="block font-semibold mb-1 tabular-nums">
                        UI Font Size ({settings.appearance.uiFontSize ?? 13}px)
                      </label>
                      <input
                        id="set-ui-fontsize"
                        type="range"
                        min={11}
                        max={16}
                        step={1}
                        value={settings.appearance.uiFontSize ?? 13}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, uiFontSize: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <label htmlFor="set-ui-lineheight" className="block font-semibold mb-1 tabular-nums">
                        UI Line Height ({(settings.appearance.uiLineHeight ?? 1.5).toFixed(2)})
                      </label>
                      <input
                        id="set-ui-lineheight"
                        type="range"
                        min={1.3}
                        max={1.8}
                        step={0.05}
                        value={settings.appearance.uiLineHeight ?? 1.5}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            appearance: { ...s.appearance, uiLineHeight: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                </section>

                <section
                  id="setting-appearance-motion"
                  className="border p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-appearance-motion' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div className="font-semibold">Motion & Animations</div>
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <div className="font-medium">UI Animations</div>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        Smooth transitions for drawers, tabs, and hover interactions.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.appearance.animationsEnabled}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          appearance: { ...s.appearance, animationsEnabled: e.target.checked },
                        }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <div className="font-medium">Panel Docking & Resize Animations</div>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        Animate side panels and docked grid transitions.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.appearance.panelAnimationsEnabled !== false}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          appearance: { ...s.appearance, panelAnimationsEnabled: e.target.checked },
                        }))
                      }
                    />
                  </label>
                  <div>
                    <label htmlFor="set-anim-speed" className="block font-semibold mb-1 tabular-nums">
                      Animation Duration ({settings.appearance.animationSpeedMs ?? 160}ms)
                    </label>
                    <input
                      id="set-anim-speed"
                      type="range"
                      min={0}
                      max={320}
                      step={20}
                      value={settings.appearance.animationSpeedMs ?? 160}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          appearance: { ...s.appearance, animationSpeedMs: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                </section>
              </div>
            )}

            {/* ================= 2. EDITOR ================= */}
            {category === 'editor' && (
              <div className="space-y-4">
                <section
                  id="setting-editor-typography"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-editor-typography' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <label htmlFor="set-editor-font" className="block font-semibold mb-1">
                      Font Family
                    </label>
                    <select
                      id="set-editor-font"
                      value={settings.editorFontFamily}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({ ...s, editorFontFamily: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="set-editor-fontsize" className="block font-semibold mb-1 tabular-nums">
                        Font Size ({settings.editorFontSize}px)
                      </label>
                      <input
                        id="set-editor-fontsize"
                        type="range"
                        min={11}
                        max={20}
                        value={settings.editorFontSize}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({ ...s, editorFontSize: Number(e.target.value) }))
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <label htmlFor="set-editor-lineheight" className="block font-semibold mb-1 tabular-nums">
                        Line Height ({settings.editorLineHeight.toFixed(2)})
                      </label>
                      <input
                        id="set-editor-lineheight"
                        type="range"
                        min={1.2}
                        max={2.0}
                        step={0.05}
                        value={settings.editorLineHeight}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({ ...s, editorLineHeight: Number(e.target.value) }))
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                </section>

                <section
                  id="setting-editor-behavior"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-editor-behavior' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <label htmlFor="set-editor-tabsize" className="block font-semibold mb-1">
                      Indent Width (Tab Size)
                    </label>
                    <select
                      id="set-editor-tabsize"
                      value={settings.editorTabSize}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({ ...s, editorTabSize: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      <option value={2}>2 spaces</option>
                      <option value={4}>4 spaces</option>
                    </select>
                  </div>
                </section>

                <section
                  id="setting-editor-toggles"
                  className="border p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-editor-toggles' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  {(
                    [
                      { key: 'editorMinimap', label: 'Minimap', desc: 'Display clickable overview minimap beside the C++ editor.' },
                      { key: 'editorWordWrap', label: 'Word Wrap', desc: 'Wrap long C++ lines to fit panel width.' },
                      { key: 'editorLineNumbers', label: 'Line Numbers', desc: 'Show line numbers in the left editor gutter.' },
                      { key: 'editorHighlightActiveLine', label: 'Highlight Active Line', desc: 'Tint the active cursor row and gutter line.' },
                      { key: 'editorAutoIndent', label: 'Auto Indent', desc: 'Automatically indent on Enter and brace insertion.' },
                      { key: 'editorBracketMatching', label: 'Bracket Matching', desc: 'Highlight matching (), [], and {} pairs near cursor.' },
                    ] as const
                  ).map((item) => (
                    <label key={item.key} className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                      <div>
                        <div className="font-semibold">{item.label}</div>
                        <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                          {item.desc}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings[item.key]}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({ ...s, [item.key]: e.target.checked }))
                        }
                      />
                    </label>
                  ))}
                </section>
              </div>
            )}

            {/* ================= 3. WORKSPACE ================= */}
            {category === 'workspace' && (
              <div className="space-y-4">
                <section
                  id="setting-workspace-layout"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-workspace-layout' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <div className="font-semibold">Default Layout Preset (10 Built-in + Custom)</div>
                    <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                      Select the default workspace layout for new projects, or apply any preset to the active project.
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[...STANDARD_LAYOUT_PRESETS, ...settings.customLayouts].map((preset) => {
                      const selected = (settings.defaultLayoutId || 'layout-default') === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className="p-2.5 border flex flex-col justify-between gap-2"
                          style={{
                            backgroundColor: selected ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface)',
                            borderColor: selected ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                          }}
                        >
                          <div>
                            <div className="font-semibold flex items-center justify-between gap-1">
                              <span className="truncate">{preset.name}</span>
                              <span className="text-[10px] font-normal" style={{ color: 'var(--yuzu-text-muted)' }}>
                                {preset.slots.length} panels
                              </span>
                            </div>
                            <div className="text-[11px] line-clamp-2 mt-0.5" style={{ color: 'var(--yuzu-text-muted)' }}>
                              {preset.description}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSettings((s) => ({
                                  ...s,
                                  defaultLayoutId: preset.id,
                                  defaultLayoutPreset:
                                    preset.id === 'layout-minimal'
                                      ? 'blank'
                                      : preset.id === 'layout-competitive'
                                      ? 'competitive'
                                      : 'standard-cpp',
                                }))
                              }
                              className="px-2 py-1 border text-[11px] font-medium cursor-pointer"
                              style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                            >
                              {selected ? 'Default' : 'Set Default'}
                            </button>
                            {activeProject && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (onApplySavedLayoutToProject) {
                                    onApplySavedLayoutToProject(preset);
                                  } else {
                                    onApplyLayoutPresetToProject(settings.defaultLayoutPreset);
                                  }
                                }}
                                className="px-2 py-1 text-[11px] font-semibold cursor-pointer"
                                style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
                              >
                                Apply Now
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <label htmlFor="set-panel-headermode" className="block font-semibold mb-1">
                      Default Panel Header Mode
                    </label>
                    <select
                      id="set-panel-headermode"
                      value={settings.defaultPanelHeaderMode}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          defaultPanelHeaderMode: e.target.value as PanelHeaderMode,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      <option value="standard">Standard (Full Tab & Action Bar)</option>
                      <option value="compact">Compact (Slim Header)</option>
                      <option value="minimal">Minimal (Ultra-Compact Bar)</option>
                    </select>
                  </div>
                </section>

                <section
                  id="setting-workspace-geometry"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-workspace-geometry' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="set-ws-rowheight" className="block font-semibold mb-1 tabular-nums">
                        Widget Row Height ({settings.defaultWidgetRowHeight}px)
                      </label>
                      <input
                        id="set-ws-rowheight"
                        type="range"
                        min={48}
                        max={110}
                        step={4}
                        value={settings.defaultWidgetRowHeight}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            defaultWidgetRowHeight: Number(e.target.value),
                          }))
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <label htmlFor="set-ws-sidepanel-w" className="block font-semibold mb-1 tabular-nums">
                        Side Panel Width ({settings.sidePanelWidth}px)
                      </label>
                      <input
                        id="set-ws-sidepanel-w"
                        type="range"
                        min={220}
                        max={520}
                        step={8}
                        value={settings.sidePanelWidth}
                        onChange={(e) =>
                          onUpdateSettings((s) => ({
                            ...s,
                            sidePanelWidth: Number(e.target.value),
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    {(
                      [
                        { key: 'activityBarVisible', label: 'Show Activity Bar', desc: 'Display the left vertical icon navigation strip.' },
                        { key: 'statusBarVisible', label: 'Show Status Bar', desc: 'Display the bottom status bar with Ln/Col, C++ standard, and theme.' },
                        { key: 'sidePanelPinned', label: 'Pin Side Panel (Dock Mode)', desc: 'Dock Side Panel beside the grid instead of floating over it.' },
                        { key: 'sidePanelAutoHide', label: 'Auto-Hide Unpinned Side Panel', desc: 'Automatically collapse the Side Panel when clicking the workspace canvas.' },
                        { key: 'workspaceEditMode', label: 'Workspace Edit Mode', desc: 'Show drag handles, resize grips, and 5-zone docking overlays.' },
                        { key: 'aiIncludeSurroundingContext', label: 'AI: Include Full File Context', desc: 'Send surrounding C++ file lines along with selected code to AI.' },
                        { key: 'aiRequireReviewConfirm', label: 'AI: Require Apply Confirmation', desc: 'Preview proposed AI code or layouts before applying to workspace.' },
                      ] as const
                    ).map((item) => (
                      <label key={item.key} className="flex items-center justify-between gap-2 cursor-pointer">
                        <div>
                          <div className="font-semibold">{item.label}</div>
                          <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                            {item.desc}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(settings[item.key])}
                          onChange={(e) =>
                            onUpdateSettings((s) => ({ ...s, [item.key]: e.target.checked }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                </section>

                <section
                  id="setting-workspace-startup"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-workspace-startup' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <label htmlFor="set-ws-startup" className="block font-semibold mb-1">
                      Startup Screen
                    </label>
                    <select
                      id="set-ws-startup"
                      value={settings.startupScreen}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          startupScreen: e.target.value as StartupScreen,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      <option value="home">Home (Project Workspace Directory)</option>
                      <option value="last-project">Last Opened Project</option>
                    </select>
                  </div>

                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <div className="font-semibold">Auto-Save Widget Layout</div>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        Automatically persist drag, resize, and 5-zone dock adjustments to IndexedDB.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.autoSaveLayout}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({ ...s, autoSaveLayout: e.target.checked }))
                      }
                    />
                  </label>
                </section>
              </div>
            )}

            {/* ================= 4. KEYBOARD & SHORTCUTS ================= */}
            {category === 'shortcuts' && (() => {
              const conflictGroups = findShortcutConflicts(settings.shortcuts);
              const conflictKeys = Object.keys(conflictGroups);
              return (
                <div id="setting-shortcuts-list" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={shortcutFilter}
                      onChange={(e) => setShortcutFilter(e.target.value)}
                      placeholder="Filter shortcuts..."
                      aria-label="Filter keyboard shortcuts"
                      className="flex-1 min-w-40 px-2.5 py-1.5 border outline-none"
                      style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                    />
                    <input
                      ref={shortcutImportRef}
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
                            const res = validateShortcutsJson(parsed);
                            if (!res.valid) {
                              setShortcutNotice(res.error);
                              return;
                            }
                            onUpdateSettings((s) => ({ ...s, shortcuts: res.shortcuts }));
                            setShortcutNotice('Imported keyboard shortcuts.');
                          } catch {
                            setShortcutNotice('Invalid JSON file.');
                          }
                        };
                        reader.readAsText(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => shortcutImportRef.current?.click()}
                      className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                    >
                      <Upload className="w-3 h-3" aria-hidden="true" />
                      Import
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const json = serializeShortcutsJson(settings.shortcuts);
                        const blob = new Blob([json], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'yuzucode-shortcuts.json';
                        a.click();
                        URL.revokeObjectURL(url);
                        setShortcutNotice('Exported shortcuts JSON.');
                      }}
                      className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                      style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSettings((s) => ({ ...s, shortcuts: { ...DEFAULT_SHORTCUTS } }));
                        setShortcutNotice('Shortcuts restored to defaults.');
                      }}
                      className="px-2.5 py-1.5 border font-medium cursor-pointer"
                      style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                    >
                      Reset Defaults
                    </button>
                  </div>

                  {shortcutNotice && (
                    <div
                      className="p-2 border text-[11px]"
                      style={{ borderColor: 'var(--yuzu-accent)', backgroundColor: 'var(--yuzu-accent-soft)' }}
                    >
                      {shortcutNotice}
                    </div>
                  )}

                  {conflictKeys.length > 0 && (
                    <div
                      role="alert"
                      className="p-2.5 border text-[11px] space-y-1"
                      style={{
                        borderColor: 'var(--yuzu-red)',
                        backgroundColor: 'var(--yuzu-red-soft)',
                        color: 'var(--yuzu-red)',
                      }}
                    >
                      <div className="font-semibold">Duplicate Keyboard Shortcut Conflicts Detected:</div>
                      {conflictKeys.map((combo) => (
                        <div key={combo} className="font-mono">
                          {combo}: {conflictGroups[combo].join(', ')}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="border divide-y" style={{ borderColor: 'var(--yuzu-border)' }}>
                    {filteredShortcuts.map((item) => {
                      const binding = settings.shortcuts[item.id] || DEFAULT_SHORTCUTS[item.id];
                      const isRecording = recordingActionId === item.id;
                      const hasConflict = (shortcutConflicts.get(binding.trim().toLowerCase()) || 0) > 1;
                      return (
                        <div
                          key={item.id}
                          className="p-3 flex items-center justify-between gap-3"
                          style={{
                            backgroundColor: isRecording ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                            borderColor: 'var(--yuzu-border)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold flex items-center gap-2">
                              <span>{item.label}</span>
                              {hasConflict && (
                                <span className="text-[10px] font-medium" style={{ color: 'var(--yuzu-red)' }}>
                                  Conflict
                                </span>
                              )}
                            </div>
                            <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                              {item.description}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <kbd
                              className="px-2 py-1 border font-mono text-[11px]"
                              style={{
                                backgroundColor: 'var(--yuzu-surface)',
                                borderColor: hasConflict ? 'var(--yuzu-red)' : 'var(--yuzu-border)',
                              }}
                            >
                              {isRecording ? 'Press keys...' : binding}
                            </kbd>
                            <button
                              type="button"
                              onClick={() =>
                                setRecordingActionId((curr) => (curr === item.id ? null : item.id))
                              }
                              className="px-2.5 py-1 border font-medium cursor-pointer"
                              style={{
                                backgroundColor: isRecording ? 'var(--yuzu-accent)' : 'var(--yuzu-surface)',
                                color: isRecording ? 'var(--yuzu-accent-text)' : 'var(--yuzu-text)',
                                borderColor: isRecording ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                              }}
                            >
                              {isRecording ? 'Cancel' : 'Rebind'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* ================= 5. EXECUTION ================= */}
            {category === 'execution' && (
              <div className="space-y-4">
                <section
                  id="setting-execution-compiler"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-execution-compiler' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <label htmlFor="set-exec-std" className="block font-semibold mb-1">
                      Default C++ Standard
                    </label>
                    <select
                      id="set-exec-std"
                      value={settings.defaultCppStandard}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          defaultCppStandard: e.target.value as CppStandard,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      <option value="cpp17">C++17 (GNU G++17)</option>
                      <option value="cpp20">C++20 (GNU G++20)</option>
                      <option value="cpp23">C++23 (GNU G++23)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="set-exec-opts" className="block font-semibold mb-1">
                      Default Compiler Options
                    </label>
                    <input
                      id="set-exec-opts"
                      type="text"
                      value={settings.defaultCompilerOptions}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({ ...s, defaultCompilerOptions: e.target.value }))
                      }
                      placeholder="-O2 -Wall -Wextra"
                      className="w-full px-2.5 py-1.5 border font-mono outline-none"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    />
                  </div>
                </section>

                <section
                  id="setting-execution-runtime"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-execution-runtime' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <label htmlFor="set-exec-timeout" className="block font-semibold mb-1 tabular-nums">
                      Default Execution Timeout ({settings.defaultExecutionTimeoutSec} sec)
                    </label>
                    <input
                      id="set-exec-timeout"
                      type="range"
                      min={1}
                      max={10}
                      step={1}
                      value={settings.defaultExecutionTimeoutSec}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          defaultExecutionTimeoutSec: Number(e.target.value),
                        }))
                      }
                      className="w-full"
                    />
                  </div>

                  <div>
                    <label htmlFor="set-exec-stdin" className="block font-semibold mb-1">
                      Default Standard Input (stdin) for New Projects
                    </label>
                    <textarea
                      id="set-exec-stdin"
                      rows={3}
                      value={settings.defaultStdin}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({ ...s, defaultStdin: e.target.value }))
                      }
                      placeholder="Optional default stdin template..."
                      className="w-full px-2.5 py-1.5 border font-mono outline-none resize-y"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!activeProject}
                    onClick={onApplyExecutionDefaultsToProject}
                    className="px-3 py-1.5 border font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                  >
                    {activeProject
                      ? `Apply Execution Defaults to "${activeProject.name}"`
                      : 'Open a project to apply immediately'}
                  </button>
                </section>
              </div>
            )}

            {/* ================= 6. STORAGE & BACKUP ================= */}
            {category === 'storage' && (
              <div className="space-y-4">
                <section
                  id="setting-storage-autosave"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-storage-autosave' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <div className="font-semibold">Automatic IndexedDB Save</div>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        Debounced background persistence while editing C++ code or test cases.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.autoSaveEnabled}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({ ...s, autoSaveEnabled: e.target.checked }))
                      }
                    />
                  </label>

                  <div>
                    <label htmlFor="set-storage-interval" className="block font-semibold mb-1 tabular-nums">
                      Save Interval ({settings.autoSaveIntervalSec}s)
                    </label>
                    <input
                      id="set-storage-interval"
                      type="range"
                      min={1}
                      max={30}
                      step={1}
                      disabled={!settings.autoSaveEnabled}
                      value={settings.autoSaveIntervalSec}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({ ...s, autoSaveIntervalSec: Number(e.target.value) }))
                      }
                      className="w-full"
                    />
                  </div>
                </section>

                <section
                  id="setting-storage-backup"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-storage-backup' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div>
                    <div className="font-semibold">JSON Backup Export & Import</div>
                    <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                      Includes all projects, source files, custom themes, keybindings, and widget layouts.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onExportBackup}
                      className="px-3 py-1.5 border font-medium flex items-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Export JSON Backup
                    </button>

                    <input
                      ref={importFileRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onImportBackupFile(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => importFileRef.current?.click()}
                      className="px-3 py-1.5 font-semibold flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--yuzu-accent)',
                        color: 'var(--yuzu-accent-text)',
                      }}
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      Import JSON Backup
                    </button>
                  </div>
                  {importError && (
                    <p className="text-[11px]" style={{ color: 'var(--yuzu-red)' }}>
                      {importError}
                    </p>
                  )}
                </section>

                <section
                  id="setting-storage-usage"
                  className="border p-3.5 space-y-3"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: highlightSectionId === 'setting-storage-usage' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <div className="font-semibold">Local IndexedDB Usage & Data Management</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                    <div className="border p-2" style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>Active Projects</div>
                      <div className="font-display font-bold text-sm">{activeProjectsCount}</div>
                    </div>
                    <div className="border p-2" style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>Source Files</div>
                      <div className="font-display font-bold text-sm">{totalFilesCount}</div>
                    </div>
                    <div className="border p-2" style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>Custom Themes</div>
                      <div className="font-display font-bold text-sm">{settings.customThemes.length}</div>
                    </div>
                    <div className="border p-2" style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>Data Footprint</div>
                      <div className="font-display font-bold text-sm">
                        {storageStats ? formatBytes(storageStats.jsonBytes) : '—'}
                      </div>
                    </div>
                  </div>
                  {storageStats?.browserUsageBytes !== null && storageStats?.browserQuotaBytes && (
                    <div className="text-[11px] tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                      Browser Origin Storage: {formatBytes(storageStats.browserUsageBytes)} used of{' '}
                      {formatBytes(storageStats.browserQuotaBytes)} quota
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={totalExecCount === 0}
                      onClick={() => setConfirmReset('clear-history')}
                      className="px-2.5 py-1.5 border font-medium cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      Clear Execution History ({totalExecCount})
                    </button>
                    <button
                      type="button"
                      disabled={trashedCount === 0}
                      onClick={() => setConfirmReset('empty-trash')}
                      className="px-2.5 py-1.5 border font-medium cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                    >
                      Empty Trash ({trashedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset('wipe-data')}
                      className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--yuzu-surface)',
                        borderColor: 'var(--yuzu-red)',
                        color: 'var(--yuzu-red)',
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Reset All Local Data
                    </button>
                  </div>
                </section>
              </div>
            )}

            {/* ================= 7. ABOUT ================= */}
            {category === 'about' && (
              <div id="setting-about-info" className="space-y-4">
                <section
                  className="border p-4 space-y-3"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <div className="flex items-center gap-3">
                    <div className="dark:bg-[#FAF7EE] dark:px-2 dark:py-1 inline-flex">
                      <img
                        src="/assets/aistudio/yuzucode-logo__1__20246843.png"
                        alt="YuzuCode"
                        className="h-7 w-auto object-contain block"
                      />
                    </div>
                    <div>
                      <div className="font-display font-bold text-sm">YuzuCode 3.0.0</div>
                      <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        Build Your Own Workspace · Modular C++ IDE, 5-Zone Docking, Git & Gemini AI
                      </div>
                    </div>
                  </div>
                </section>

                <section
                  className="border p-4 space-y-2"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <div className="font-semibold">Changelog — v3.0.0</div>
                  <ul className="space-y-1 text-[11px] list-disc pl-4" style={{ color: 'var(--yuzu-text-muted)' }}>
                    <li>Redesigned IDE Shell with Top Bar, 10-section Activity Bar, Resizable/Pinnable Side Panel, and clickable Status Bar.</li>
                    <li>Upgraded Widget Workspace with Edit Mode, 5-Zone Visual Docking (Left/Right/Top/Bottom/Center Tab), Maximize, Minimize, Lock, and Pin.</li>
                    <li>Added 10 Standard Layout Presets, non-destructive Layout Manager, custom layout JSON Import/Export, and Custom Widget Creator.</li>
                    <li>Added AI Assistant & AI Layout Generator, Global Search, Code Outline, Side-by-Side Diff Viewer, and sandboxed Git Client.</li>
                    <li>Expanded Appearance customization (Sidebar/Editor/Terminal overrides, UI Typography, Gap/Spacing/Shadow, Live Preview/Revert) and Shortcut Import/Export.</li>
                  </ul>
                </section>

                <section
                  className="border p-4 space-y-1.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: 'var(--yuzu-border)',
                    color: 'var(--yuzu-text-muted)',
                  }}
                >
                  <div className="font-semibold" style={{ color: 'var(--yuzu-text)' }}>
                    License & Credits
                  </div>
                  <p>Licensed under Apache-2.0. Built with React, TypeScript, Express, CodeMirror 6, and Lucide Icons.</p>
                  <p>YuzuCode C++ Execution powered by Judge0 CE proxy.</p>
                </section>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
