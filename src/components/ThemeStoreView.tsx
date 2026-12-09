import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Eye,
  Heart,
  Palette,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BUILTIN_COMMUNITY_THEMES,
  CUSTOM_THEME_PRESETS,
  deriveAccentTokens,
  getAllAvailableThemes,
  OFFICIAL_THEMES,
} from '../data/themes';
import { GlobalSettings, ThemeColors, ThemeDefinition, ThemeTone } from '../types';
import {
  deriveCustomTheme,
  isValidColorString,
  serializeThemeExportJson,
  validateThemeDefinition,
} from '../utils/themeUtils';

export type ThemeStoreCategory =
  | 'All'
  | 'Official'
  | 'Community'
  | 'Light'
  | 'Dark'
  | 'Colorful'
  | 'My Themes'
  | 'Favorites';

type ThemeStoreSort = 'recommended' | 'name' | 'updated';
type StoreSubView = 'browse' | 'detail' | 'editor';
type EditorTabMode = 'preset' | 'detailed';

interface ThemeStoreViewProps {
  settings: GlobalSettings;
  previewTheme: ThemeDefinition | null;
  returnLabel: string;
  onBack: () => void;
  onStartPreview: (theme: ThemeDefinition) => void;
  onCancelPreview: () => void;
  onApplyTheme: (theme: ThemeDefinition) => void;
  onInstallTheme: (themeId: string) => void;
  onToggleFavorite: (themeId: string) => void;
  onSaveCustomTheme: (theme: ThemeDefinition, applyImmediately?: boolean) => void;
  onDeleteCustomTheme: (themeId: string) => void;
  onImportTheme: (theme: ThemeDefinition) => void;
  onDeleteCommunityTheme: (themeId: string) => void;
  onNotice: (kind: 'ok' | 'err', text: string) => void;
}

const CATEGORIES: ThemeStoreCategory[] = [
  'All',
  'Official',
  'Community',
  'Light',
  'Dark',
  'Colorful',
  'My Themes',
  'Favorites',
];

const DETAILED_COLOR_GROUPS: Array<{
  title: string;
  fields: Array<{ key: keyof ThemeColors; label: string; hint: string }>;
}> = [
  {
    title: 'Workspace Surfaces & Chrome',
    fields: [
      { key: 'background', label: 'Background', hint: 'Main canvas & page backdrop' },
      { key: 'surface', label: 'Surface', hint: 'Panels, cards & widgets' },
      { key: 'surfaceAlt', label: 'Surface Alt', hint: 'Subtle secondary containers' },
      { key: 'border', label: 'Border', hint: 'Hairline dividers & borders' },
      { key: 'text', label: 'Text', hint: 'Primary UI typography' },
      { key: 'textMuted', label: 'Muted Text', hint: 'Secondary labels & captions' },
      { key: 'accent', label: 'Accent', hint: 'Buttons, highlights & focus' },
    ],
  },
  {
    title: 'Editor & Terminal Surfaces',
    fields: [
      { key: 'editorBg', label: 'Editor Background', hint: 'CodeMirror canvas background' },
      { key: 'terminalBg', label: 'Terminal Background', hint: 'Terminal execution output panel' },
    ],
  },
  {
    title: 'C++ Syntax Highlighting',
    fields: [
      { key: 'syntaxKeyword', label: 'Keyword', hint: 'int, return, for, const' },
      { key: 'syntaxString', label: 'String', hint: '"Hello YuzuCode"' },
      { key: 'syntaxComment', label: 'Comment', hint: '// algorithmic notes' },
      { key: 'syntaxFunction', label: 'Function', hint: 'solve, main, sort' },
      { key: 'syntaxVariable', label: 'Variable', hint: 'ans, n, dp' },
    ],
  },
];

function MiniIdePreview({ colors, compact = false }: { colors: ThemeColors; compact?: boolean }) {
  return (
    <div
      className="w-full overflow-hidden border select-none"
      style={{
        backgroundColor: colors.background,
        borderColor: colors.border,
        height: compact ? 132 : 210,
      }}
    >
      {/* Mini Top Header */}
      <div
        className="px-2.5 flex items-center justify-between border-b"
        style={{
          height: compact ? 22 : 28,
          backgroundColor: colors.headerBg,
          borderColor: colors.border,
        }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block w-2.5 h-2.5"
            style={{ backgroundColor: colors.accent }}
          />
          <span
            className="font-display font-bold truncate"
            style={{ color: colors.text, fontSize: compact ? 9 : 11 }}
          >
            YuzuCode · main.cpp
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span
            className="px-1.5 py-0.5 font-semibold"
            style={{
              backgroundColor: colors.green,
              color: '#FFFFFF',
              fontSize: compact ? 7 : 9,
            }}
          >
            Run
          </span>
          <span
            className="px-1.5 py-0.5 border"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
              color: colors.textMuted,
              fontSize: compact ? 7 : 9,
            }}
          >
            Save
          </span>
        </div>
      </div>

      {/* Body Split */}
      <div className="flex" style={{ height: compact ? 110 : 182 }}>
        {/* Left Sidebar */}
        <div
          className="border-r flex flex-col items-center py-2 gap-1.5 shrink-0"
          style={{
            width: compact ? 18 : 26,
            backgroundColor: colors.sidebarBg,
            borderColor: colors.border,
          }}
        >
          <span className="w-2.5 h-2.5" style={{ backgroundColor: colors.accent }} />
          <span className="w-2.5 h-2.5" style={{ backgroundColor: colors.borderStrong }} />
          <span className="w-2.5 h-2.5" style={{ backgroundColor: colors.borderStrong }} />
        </div>

        {/* File Explorer */}
        <div
          className="border-r p-1.5 shrink-0 hidden sm:flex flex-col gap-1"
          style={{
            width: compact ? 64 : 96,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          }}
        >
          <div
            className="font-semibold truncate"
            style={{ color: colors.textMuted, fontSize: compact ? 7 : 9 }}
          >
            FILES
          </div>
          <div
            className="px-1 py-0.5 font-mono truncate"
            style={{
              backgroundColor: colors.accentSoft,
              color: colors.text,
              fontSize: compact ? 8 : 10,
            }}
          >
            main.cpp
          </div>
          <div
            className="px-1 py-0.5 font-mono truncate"
            style={{ color: colors.textMuted, fontSize: compact ? 8 : 10 }}
          >
            utils.hpp
          </div>
        </div>

        {/* Editor + Terminal Split */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div
            className="flex-1 p-2 font-mono leading-snug overflow-hidden"
            style={{
              backgroundColor: colors.editorBg,
              color: colors.text,
              fontSize: compact ? 8.5 : 10.5,
            }}
          >
            <div>
              <span style={{ color: colors.syntaxComment }}>// YuzuCode C++20</span>
            </div>
            <div>
              <span style={{ color: colors.syntaxKeyword }}>int</span>{' '}
              <span style={{ color: colors.syntaxFunction }}>solve</span>
              <span>() &#123;</span>
            </div>
            <div className="pl-3">
              <span style={{ color: colors.syntaxKeyword }}>auto</span>{' '}
              <span style={{ color: colors.syntaxVariable }}>msg</span> ={' '}
              <span style={{ color: colors.syntaxString }}>"AC"</span>;
            </div>
            <div className="pl-3">
              <span style={{ color: colors.syntaxKeyword }}>return</span>{' '}
              <span style={{ color: colors.accent }}>0</span>;
            </div>
            <div>&#125;</div>
          </div>

          <div
            className="px-2 py-1 border-t font-mono truncate shrink-0"
            style={{
              backgroundColor: colors.terminalBg,
              color: colors.terminalText,
              borderColor: colors.border,
              fontSize: compact ? 7.5 : 9.5,
            }}
          >
            $ ./main &rarr; AC (4ms)
          </div>
        </div>
      </div>
    </div>
  );
}

function CodePreviewBlock({ colors }: { colors: ThemeColors }) {
  return (
    <div
      className="border p-3 font-mono text-xs leading-relaxed overflow-x-auto"
      style={{
        backgroundColor: colors.editorBg,
        borderColor: colors.border,
        color: colors.text,
      }}
    >
      <div>
        <span style={{ color: colors.accent }}>#include</span>{' '}
        <span style={{ color: colors.syntaxString }}>&lt;iostream&gt;</span>
      </div>
      <div>
        <span style={{ color: colors.accent }}>#include</span>{' '}
        <span style={{ color: colors.syntaxString }}>&lt;vector&gt;</span>
      </div>
      <div className="mt-1">
        <span style={{ color: colors.syntaxComment }}>// Compute prefix sum in O(N)</span>
      </div>
      <div>
        <span style={{ color: colors.syntaxKeyword }}>int</span>{' '}
        <span style={{ color: colors.syntaxFunction }}>main</span>() &#123;
      </div>
      <div className="pl-4">
        <span style={{ color: colors.syntaxKeyword }}>int</span>{' '}
        <span style={{ color: colors.syntaxVariable }}>total</span> ={' '}
        <span style={{ color: colors.accent }}>42</span>;
      </div>
      <div className="pl-4">
        std::cout &lt;&lt; <span style={{ color: colors.syntaxString }}>"YuzuCode Ready: "</span> &lt;&lt;{' '}
        <span style={{ color: colors.syntaxVariable }}>total</span> &lt;&lt;{' '}
        <span style={{ color: colors.syntaxString }}>"\n"</span>;
      </div>
      <div className="pl-4">
        <span style={{ color: colors.syntaxKeyword }}>return</span>{' '}
        <span style={{ color: colors.accent }}>0</span>;
      </div>
      <div>&#125;</div>
    </div>
  );
}

export function ThemeStoreView({
  settings,
  previewTheme,
  returnLabel,
  onBack,
  onStartPreview,
  onCancelPreview,
  onApplyTheme,
  onInstallTheme,
  onToggleFavorite,
  onSaveCustomTheme,
  onDeleteCustomTheme,
  onImportTheme,
  onDeleteCommunityTheme,
  onNotice,
}: ThemeStoreViewProps) {
  const [subView, setSubView] = useState<StoreSubView>('browse');
  const [category, setCategory] = useState<ThemeStoreCategory>('All');
  const [installedOnly, setInstalledOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<ThemeStoreSort>('recommended');
  const [selectedThemeId, setSelectedThemeId] = useState<string>(settings.theme);
  const [importError, setImportError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Custom Theme Editor State
  const [editorMode, setEditorMode] = useState<EditorTabMode>('preset');
  const [draftTheme, setDraftTheme] = useState<ThemeDefinition>(() =>
    deriveCustomTheme(OFFICIAL_THEMES[0], 'My Yuzu Theme')
  );
  const [liveAppPreviewInEditor, setLiveAppPreviewInEditor] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const editorImportRef = useRef<HTMLInputElement | null>(null);

  const allThemes = useMemo(() => getAllAvailableThemes(settings), [settings]);

  const selectedTheme = useMemo(
    () => allThemes.find((t) => t.id === selectedThemeId) || allThemes[0],
    [allThemes, selectedThemeId]
  );

  // Keep live app preview synced if toggled inside Custom Theme Editor
  useEffect(() => {
    if (subView === 'editor' && liveAppPreviewInEditor) {
      onStartPreview(draftTheme);
    }
  }, [subView, liveAppPreviewInEditor, draftTheme, onStartPreview]);

  const categoryCounts = useMemo(() => {
    return {
      All: allThemes.length,
      Official: allThemes.filter((t) => t.origin === 'official').length,
      Community: allThemes.filter((t) => t.origin === 'community').length,
      Light: allThemes.filter((t) => t.tone === 'light').length,
      Dark: allThemes.filter((t) => t.tone === 'dark').length,
      Colorful: allThemes.filter((t) => t.tone === 'colorful').length,
      'My Themes': allThemes.filter((t) => t.origin === 'custom').length,
      Favorites: allThemes.filter((t) => settings.favoriteThemeIds.includes(t.id)).length,
    };
  }, [allThemes, settings.favoriteThemeIds]);

  const filteredThemes = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = allThemes.filter((t) => {
      if (installedOnly && !settings.installedThemeIds.includes(t.id)) return false;
      if (category === 'Official' && t.origin !== 'official') return false;
      if (category === 'Community' && t.origin !== 'community') return false;
      if (category === 'Light' && t.tone !== 'light') return false;
      if (category === 'Dark' && t.tone !== 'dark') return false;
      if (category === 'Colorful' && t.tone !== 'colorful') return false;
      if (category === 'My Themes' && t.origin !== 'custom') return false;
      if (category === 'Favorites' && !settings.favoriteThemeIds.includes(t.id)) return false;

      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.author.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

    list = [...list];
    if (sortBy === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'updated') {
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } else {
      const rank = (origin: ThemeDefinition['origin']) =>
        origin === 'official' ? 0 : origin === 'custom' ? 1 : 2;
      list.sort((a, b) => {
        const diff = rank(a.origin) - rank(b.origin);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });
    }
    return list;
  }, [allThemes, category, installedOnly, query, sortBy, settings.installedThemeIds, settings.favoriteThemeIds]);

  const openEditorForNew = () => {
    const base = allThemes.find((t) => t.id === settings.theme) || OFFICIAL_THEMES[0];
    setDraftTheme(deriveCustomTheme(base, `Custom Theme ${settings.customThemes.length + 1}`));
    setEditorMode('preset');
    setImportError('');
    setSubView('editor');
  };

  const openEditorForTheme = (theme: ThemeDefinition) => {
    if (theme.origin === 'custom') {
      setDraftTheme({ ...theme, colors: { ...theme.colors } });
    } else {
      // Never modify Official or built-in Community directly: derive editable custom copy
      setDraftTheme(deriveCustomTheme(theme));
    }
    setEditorMode('detailed');
    setImportError('');
    setSubView('editor');
  };

  const handleExportThemeJson = (theme: ThemeDefinition) => {
    const json = serializeThemeExportJson(theme);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${theme.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'yuzucode-theme'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotice('ok', `Exported "${theme.name}" as JSON.`);
  };

  const handleImportJsonFile = (file: File, target: 'store' | 'editor') => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const res = validateThemeDefinition(parsed);
        if (!res.valid) {
          setImportError(res.error);
          onNotice('err', res.error);
          return;
        }
        setImportError('');
        if (target === 'editor') {
          const customCopy: ThemeDefinition = {
            ...res.theme,
            origin: 'custom',
            author: res.theme.author || 'You',
          };
          setDraftTheme(customCopy);
          onNotice('ok', `Loaded "${customCopy.name}" into Custom Theme Editor.`);
        } else {
          onImportTheme(res.theme);
          setSelectedThemeId(res.theme.id);
          setCategory(res.theme.origin === 'community' ? 'Community' : 'My Themes');
          setSubView('detail');
        }
      } catch {
        const msg = 'Invalid JSON file. Could not parse theme.';
        setImportError(msg);
        onNotice('err', msg);
      }
    };
    reader.readAsText(file);
  };

  const updateDraftColor = (key: keyof ThemeColors, value: string) => {
    setDraftTheme((prev) => {
      const nextColors = { ...prev.colors, [key]: value };
      if (key === 'accent') {
        nextColors.accentHover = value;
        const derived = deriveAccentTokens(value);
        if (derived) {
          nextColors.accentSoft = derived.accentSoft;
          nextColors.accentText = derived.accentText;
        }
      }
      if (key === 'surface') {
        nextColors.headerBg = value;
      }
      return {
        ...prev,
        updatedAt: new Date().toISOString().slice(0, 10),
        colors: nextColors,
      };
    });
  };

  const isBuiltinCommunity = (id: string) => BUILTIN_COMMUNITY_THEMES.some((t) => t.id === id);

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--yuzu-bg)', color: 'var(--yuzu-text)' }}
    >
      {/* Live Preview Banner */}
      {previewTheme && (
        <div
          role="status"
          className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--yuzu-accent-soft)',
            borderColor: 'var(--yuzu-accent)',
            color: 'var(--yuzu-text)',
          }}
        >
          <div className="flex items-center gap-2 font-medium">
            <Eye className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
            <span>
              Live Preview Active: <strong>{previewTheme.name}</strong> ({previewTheme.origin})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (previewTheme.origin === 'custom') {
                  onSaveCustomTheme(previewTheme, true);
                } else {
                  onApplyTheme(previewTheme);
                }
                setLiveAppPreviewInEditor(false);
              }}
              className="px-3 py-1 font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              Apply & Keep
            </button>
            <button
              type="button"
              onClick={() => {
                setLiveAppPreviewInEditor(false);
                onCancelPreview();
              }}
              className="px-3 py-1 border font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              Cancel Preview
            </button>
          </div>
        </div>
      )}

      {/* Store Top Header */}
      <header
        className="px-4 md:px-6 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{
          backgroundColor: 'var(--yuzu-header-bg)',
          borderColor: 'var(--yuzu-border)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2.5 md:gap-3 min-w-0 w-full md:w-auto">
          <button
            type="button"
            onClick={() => {
              if (subView !== 'browse') {
                setLiveAppPreviewInEditor(false);
                setSubView('browse');
              } else {
                onBack();
              }
            }}
            className="px-2.5 py-1.5 border text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
            }}
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            {subView === 'browse' ? returnLabel : 'All Themes'}
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="font-display font-bold text-base md:text-lg truncate">
              {subView === 'editor'
                ? 'Custom Theme Editor'
                : subView === 'detail' && selectedTheme
                ? selectedTheme.name
                : 'Theme Store'}
            </h1>
            <p className="text-xs truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
              {subView === 'editor'
                ? 'Design themes with curated presets or fine-tune all 14 UI and C++ syntax tokens.'
                : 'Explore Official, Community, and Custom themes with live IDE preview and JSON portability.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {subView !== 'editor' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSubView('browse');
                  setInstalledOnly((v) => !v);
                }}
                aria-pressed={installedOnly}
                className="px-3 py-1.5 border text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: installedOnly ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface)',
                  borderColor: installedOnly ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  color: installedOnly ? 'var(--yuzu-accent)' : 'var(--yuzu-text)',
                }}
              >
                Installed ({settings.installedThemeIds.length})
              </button>

              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportJsonFile(f, 'store');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="px-3 py-1.5 border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--yuzu-surface)',
                  borderColor: 'var(--yuzu-border)',
                }}
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Import JSON
              </button>

              <button
                type="button"
                onClick={openEditorForNew}
                className="px-3.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--yuzu-accent)',
                  color: 'var(--yuzu-accent-text)',
                }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Create Custom Theme
              </button>
            </>
          )}
        </div>
      </header>

      {importError && (
        <div
          role="alert"
          className="px-4 md:px-6 py-2 border-b flex items-center justify-between text-xs shrink-0"
          style={{
            backgroundColor: 'var(--yuzu-red-soft)',
            borderColor: 'var(--yuzu-red)',
            color: 'var(--yuzu-red)',
          }}
        >
          <span>{importError}</span>
          <button type="button" onClick={() => setImportError('')} className="p-0.5 cursor-pointer">
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUBVIEW 1: BROWSE CATALOG                                    */}
      {/* ============================================================ */}
      {subView === 'browse' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Search & Sort Toolbar */}
          <div
            className="px-4 md:px-6 py-2.5 border-b flex flex-wrap items-center gap-3 shrink-0"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
            }}
          >
            <div className="relative flex-1 min-w-52">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--yuzu-text-subtle)' }}
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search themes by name, author, or tag..."
                aria-label="Search themes"
                className="w-full pl-8 pr-3 py-1.5 border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--yuzu-bg)',
                  borderColor: 'var(--yuzu-border)',
                }}
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <ArrowUpDown className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-text-muted)' }} aria-hidden="true" />
              <label htmlFor="theme-sort-select" className="sr-only">
                Sort themes
              </label>
              <select
                id="theme-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ThemeStoreSort)}
                className="px-2.5 py-1.5 border text-xs outline-none cursor-pointer"
                style={{
                  backgroundColor: 'var(--yuzu-bg)',
                  borderColor: 'var(--yuzu-border)',
                }}
              >
                <option value="recommended">Sort: Recommended</option>
                <option value="name">Sort: Name</option>
                <option value="updated">Sort: Recently Updated</option>
              </select>
            </div>
          </div>

          {/* Categories + Theme Grid Body */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
            {/* Categories Sidebar (horizontal on mobile, vertical sidebar on md+) */}
            <nav
              className="md:w-56 border-b md:border-b-0 md:border-r p-2 md:p-3 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto shrink-0 text-xs"
              style={{
                backgroundColor: 'var(--yuzu-surface-alt)',
                borderColor: 'var(--yuzu-border)',
              }}
              aria-label="Theme categories"
            >
              {CATEGORIES.map((cat) => {
                const isSelected = category === cat;
                const count = categoryCounts[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className="px-3 py-2 text-left font-medium cursor-pointer flex items-center justify-between gap-2 shrink-0 whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? 'var(--yuzu-surface)' : 'transparent',
                      color: isSelected ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                      borderLeft: isSelected ? '2px solid var(--yuzu-accent)' : '2px solid transparent',
                    }}
                  >
                    <span>{cat}</span>
                    <span className="tabular-nums text-[11px]">{count}</span>
                  </button>
                );
              })}
            </nav>

            {/* Cards Grid */}
            <main className="flex-1 overflow-y-auto p-4 md:p-6">
              {filteredThemes.length === 0 ? (
                <div
                  className="border p-12 text-center flex flex-col items-center gap-3"
                  style={{
                    backgroundColor: 'var(--yuzu-surface)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                >
                  <Palette className="w-8 h-8" style={{ color: 'var(--yuzu-text-subtle)' }} aria-hidden="true" />
                  <div className="font-display font-semibold text-sm">
                    No themes match your filter
                  </div>
                  <p className="text-xs max-w-md" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Try clearing your search query, switching categories, or create a brand new custom theme.
                  </p>
                  <button
                    type="button"
                    onClick={openEditorForNew}
                    className="px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--yuzu-accent)',
                      color: 'var(--yuzu-accent-text)',
                    }}
                  >
                    Create Custom Theme
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-6xl mx-auto">
                  {filteredThemes.map((theme) => {
                    const isInstalled = settings.installedThemeIds.includes(theme.id);
                    const isActive = settings.theme === theme.id;
                    const isFav = settings.favoriteThemeIds.includes(theme.id);
                    const isPreviewing = previewTheme?.id === theme.id;

                    return (
                      <article
                        key={theme.id}
                        className="border flex flex-col justify-between transition-colors"
                        style={{
                          backgroundColor: 'var(--yuzu-surface)',
                          borderColor: isActive
                            ? 'var(--yuzu-accent)'
                            : isPreviewing
                            ? 'var(--yuzu-accent)'
                            : 'var(--yuzu-border)',
                        }}
                      >
                        {/* Preview Thumbnail */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedThemeId(theme.id);
                            setSubView('detail');
                          }}
                          className="text-left p-3 pb-0 cursor-pointer block w-full group"
                        >
                          <MiniIdePreview colors={theme.colors} compact />
                          <div className="pt-3 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h2 className="font-display font-bold text-sm truncate group-hover:underline">
                                {theme.name}
                              </h2>
                              <div
                                className="text-[11px] mt-0.5 flex items-center gap-1.5 flex-wrap"
                                style={{ color: 'var(--yuzu-text-muted)' }}
                              >
                                <span>by {theme.author}</span>
                                <span aria-hidden="true">·</span>
                                <span className="capitalize">{theme.origin}</span>
                                <span aria-hidden="true">·</span>
                                <span className="capitalize">{theme.tone}</span>
                              </div>
                            </div>
                            {/* Color Swatch Strip */}
                            <div className="flex items-center shrink-0 border" style={{ borderColor: 'var(--yuzu-border)' }}>
                              <span className="w-3 h-3" style={{ backgroundColor: theme.colors.background }} />
                              <span className="w-3 h-3" style={{ backgroundColor: theme.colors.surface }} />
                              <span className="w-3 h-3" style={{ backgroundColor: theme.colors.accent }} />
                            </div>
                          </div>
                          <p
                            className="text-[11px] mt-2 line-clamp-2 min-h-[2rem]"
                            style={{ color: 'var(--yuzu-text-subtle)' }}
                          >
                            {theme.description}
                          </p>
                        </button>

                        {/* Card Footer Actions */}
                        <div
                          className="mt-3 px-3 py-2.5 border-t flex items-center justify-between gap-2"
                          style={{
                            borderColor: 'var(--yuzu-border)',
                            backgroundColor: 'var(--yuzu-surface-alt)',
                          }}
                        >
                          <div className="text-[11px] font-medium tabular-nums" style={{ color: isActive ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)' }}>
                            {isActive ? 'Active' : isInstalled ? 'Installed' : `v${theme.version}`}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(theme.id)}
                              aria-label={isFav ? `Remove ${theme.name} from favorites` : `Favorite ${theme.name}`}
                              className="p-1.5 border cursor-pointer"
                              style={{
                                backgroundColor: 'var(--yuzu-surface)',
                                borderColor: 'var(--yuzu-border)',
                                color: isFav ? 'var(--yuzu-red)' : 'var(--yuzu-text-subtle)',
                              }}
                            >
                              <Heart className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => (isPreviewing ? onCancelPreview() : onStartPreview(theme))}
                              className="px-2 py-1 border text-[11px] font-medium cursor-pointer flex items-center gap-1"
                              style={{
                                backgroundColor: isPreviewing ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface)',
                                borderColor: isPreviewing ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                              }}
                            >
                              <Eye className="w-3 h-3" aria-hidden="true" />
                              {isPreviewing ? 'Stop' : 'Preview'}
                            </button>

                            <button
                              type="button"
                              onClick={() => onApplyTheme(theme)}
                              disabled={isActive && !previewTheme}
                              className="px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              style={{
                                backgroundColor: isActive ? 'var(--yuzu-surface)' : 'var(--yuzu-accent)',
                                color: isActive ? 'var(--yuzu-text)' : 'var(--yuzu-accent-text)',
                                border: isActive ? '1px solid var(--yuzu-border)' : 'none',
                              }}
                            >
                              {isActive ? 'Applied' : isInstalled ? 'Apply' : 'Install'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </main>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUBVIEW 2: THEME DETAIL SCREEN                               */}
      {/* ============================================================ */}
      {subView === 'detail' && selectedTheme && (
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <div className="max-w-5xl mx-auto flex flex-col gap-6">
            {/* Summary Header Card */}
            <section
              className="border p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
                  <span className="font-semibold capitalize" style={{ color: 'var(--yuzu-accent)' }}>
                    {selectedTheme.origin} Theme
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{selectedTheme.tone}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">v{selectedTheme.version}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Updated {selectedTheme.updatedAt}</span>
                </div>
                <h2 className="font-display font-bold text-xl">{selectedTheme.name}</h2>
                <p className="text-xs max-w-2xl" style={{ color: 'var(--yuzu-text-muted)' }}>
                  {selectedTheme.description} — Author: <strong style={{ color: 'var(--yuzu-text)' }}>{selectedTheme.author}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleFavorite(selectedTheme.id)}
                  className="px-3 py-2 border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                >
                  <Heart
                    className="w-3.5 h-3.5"
                    style={{ color: settings.favoriteThemeIds.includes(selectedTheme.id) ? 'var(--yuzu-red)' : 'var(--yuzu-text-muted)' }}
                    fill={settings.favoriteThemeIds.includes(selectedTheme.id) ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                  {settings.favoriteThemeIds.includes(selectedTheme.id) ? 'Favorited' : 'Favorite'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    previewTheme?.id === selectedTheme.id
                      ? onCancelPreview()
                      : onStartPreview(selectedTheme)
                  }
                  className="px-3 py-2 border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor:
                      previewTheme?.id === selectedTheme.id ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                    borderColor:
                      previewTheme?.id === selectedTheme.id ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  {previewTheme?.id === selectedTheme.id ? 'Cancel Preview' : 'Live Preview'}
                </button>

                {!settings.installedThemeIds.includes(selectedTheme.id) && (
                  <button
                    type="button"
                    onClick={() => onInstallTheme(selectedTheme.id)}
                    className="px-3.5 py-2 border text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--yuzu-bg)',
                      borderColor: 'var(--yuzu-border)',
                    }}
                  >
                    Install Only
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onApplyTheme(selectedTheme)}
                  className="px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--yuzu-accent)',
                    color: 'var(--yuzu-accent-text)',
                  }}
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {settings.theme === selectedTheme.id
                    ? 'Active Theme'
                    : settings.installedThemeIds.includes(selectedTheme.id)
                    ? 'Apply Theme'
                    : 'Install & Apply'}
                </button>
              </div>
            </section>

            {/* Full IDE Preview + Editor Code Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                className="border p-4 flex flex-col gap-3"
                style={{
                  backgroundColor: 'var(--yuzu-surface)',
                  borderColor: 'var(--yuzu-border)',
                }}
              >
                <div className="text-xs font-semibold">Full IDE Preview</div>
                <MiniIdePreview colors={selectedTheme.colors} />
              </div>

              <div
                className="border p-4 flex flex-col gap-3"
                style={{
                  backgroundColor: 'var(--yuzu-surface)',
                  borderColor: 'var(--yuzu-border)',
                }}
              >
                <div className="text-xs font-semibold">Editor Code Preview (C++20)</div>
                <CodePreviewBlock colors={selectedTheme.colors} />
              </div>
            </div>

            {/* Color Palette Breakdown */}
            <section
              className="border p-4 space-y-3"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <div className="text-xs font-semibold">Color Palette Tokens</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 text-[11px]">
                {(
                  [
                    ['Background', selectedTheme.colors.background],
                    ['Surface', selectedTheme.colors.surface],
                    ['Border', selectedTheme.colors.border],
                    ['Text', selectedTheme.colors.text],
                    ['Accent', selectedTheme.colors.accent],
                    ['Editor BG', selectedTheme.colors.editorBg],
                    ['Terminal BG', selectedTheme.colors.terminalBg],
                    ['Keyword', selectedTheme.colors.syntaxKeyword],
                    ['String', selectedTheme.colors.syntaxString],
                    ['Comment', selectedTheme.colors.syntaxComment],
                    ['Function', selectedTheme.colors.syntaxFunction],
                    ['Variable', selectedTheme.colors.syntaxVariable],
                    ['Green', selectedTheme.colors.green],
                    ['Red', selectedTheme.colors.red],
                  ] as Array<[string, string]>
                ).map(([label, hex]) => (
                  <div
                    key={label}
                    className="border p-2 flex flex-col gap-1.5"
                    style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                  >
                    <div className="h-6 border" style={{ backgroundColor: hex, borderColor: 'var(--yuzu-border)' }} />
                    <div className="font-semibold truncate">{label}</div>
                    <div className="font-mono text-[10px] truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
                      {hex}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Secondary Actions: Derive / Edit / Export / Delete */}
            <section
              className="border p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{
                backgroundColor: 'var(--yuzu-surface-alt)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <div style={{ color: 'var(--yuzu-text-muted)' }}>
                {selectedTheme.origin === 'official'
                  ? 'Official themes cannot be overwritten directly. Derive a Custom theme to personalize every color.'
                  : selectedTheme.origin === 'community'
                  ? 'Community theme — export as JSON or fork into your personal Custom themes.'
                  : 'Your custom theme — edit tokens, duplicate, export JSON, or delete.'}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditorForTheme(selectedTheme)}
                  className="px-3 py-1.5 border font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--yuzu-surface)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  {selectedTheme.origin === 'custom' ? 'Edit in Custom Editor' : 'Derive Custom Theme'}
                </button>

                <button
                  type="button"
                  onClick={() => handleExportThemeJson(selectedTheme)}
                  className="px-3 py-1.5 border font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--yuzu-surface)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export JSON
                </button>

                {(selectedTheme.origin === 'custom' ||
                  (selectedTheme.origin === 'community' && !isBuiltinCommunity(selectedTheme.id))) && (
                  <>
                    {confirmDeleteId === selectedTheme.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedTheme.origin === 'custom') {
                              onDeleteCustomTheme(selectedTheme.id);
                            } else {
                              onDeleteCommunityTheme(selectedTheme.id);
                            }
                            setConfirmDeleteId(null);
                            setSubView('browse');
                          }}
                          className="px-3 py-1.5 font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--yuzu-red)', color: '#FFFFFF' }}
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 border cursor-pointer"
                          style={{ borderColor: 'var(--yuzu-border)' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedTheme.id)}
                        className="px-3 py-1.5 border font-medium flex items-center gap-1.5 cursor-pointer"
                        style={{
                          borderColor: 'var(--yuzu-red)',
                          color: 'var(--yuzu-red)',
                          backgroundColor: 'var(--yuzu-surface)',
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        </main>
      )}

      {/* ============================================================ */}
      {/* SUBVIEW 3: CUSTOM THEME EDITOR                               */}
      {/* ============================================================ */}
      {subView === 'editor' && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Column: Controls */}
          <div className="flex-1 min-w-0 overflow-y-auto p-4 md:p-6 space-y-5">
            {/* Toolbar Actions */}
            <div
              className="border p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const base = OFFICIAL_THEMES[0];
                    setDraftTheme(deriveCustomTheme(base, `Custom Theme ${settings.customThemes.length + 1}`));
                  }}
                  className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  New
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setDraftTheme((prev) => deriveCustomTheme(prev, `${prev.name} (Copy)`))
                  }
                  className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Duplicate
                </button>

                <input
                  ref={editorImportRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportJsonFile(f, 'editor');
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => editorImportRef.current?.click()}
                  className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Import JSON
                </button>

                <button
                  type="button"
                  onClick={() => handleExportThemeJson(draftTheme)}
                  className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export JSON
                </button>

                {settings.customThemes.some((t) => t.id === draftTheme.id) && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteCustomTheme(draftTheme.id);
                      setLiveAppPreviewInEditor(false);
                      onCancelPreview();
                      setSubView('browse');
                    }}
                    className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                    style={{ borderColor: 'var(--yuzu-red)', color: 'var(--yuzu-red)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Delete
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (liveAppPreviewInEditor) {
                      setLiveAppPreviewInEditor(false);
                      onCancelPreview();
                    } else {
                      setLiveAppPreviewInEditor(true);
                      onStartPreview(draftTheme);
                    }
                  }}
                  className="px-2.5 py-1.5 border font-medium flex items-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: liveAppPreviewInEditor ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                    borderColor: liveAppPreviewInEditor ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  {liveAppPreviewInEditor ? 'Cancel Live Preview' : 'Preview on App'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSaveCustomTheme(draftTheme, false);
                    setSelectedThemeId(draftTheme.id);
                  }}
                  className="px-3 py-1.5 border font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                >
                  Save
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLiveAppPreviewInEditor(false);
                    onSaveCustomTheme(draftTheme, true);
                    setSelectedThemeId(draftTheme.id);
                    setSubView('detail');
                  }}
                  className="px-3.5 py-1.5 font-semibold flex items-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--yuzu-accent)',
                    color: 'var(--yuzu-accent-text)',
                  }}
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Save & Apply
                </button>
              </div>
            </div>

            {/* Metadata Form */}
            <div
              className="border p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <div>
                <label htmlFor="custom-theme-name" className="block font-semibold mb-1">
                  Theme Name
                </label>
                <input
                  id="custom-theme-name"
                  type="text"
                  value={draftTheme.name}
                  onChange={(e) => setDraftTheme((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border outline-none"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                />
              </div>

              <div>
                <label htmlFor="custom-theme-tone" className="block font-semibold mb-1">
                  Theme Type
                </label>
                <select
                  id="custom-theme-tone"
                  value={draftTheme.tone}
                  onChange={(e) => setDraftTheme((p) => ({ ...p, tone: e.target.value as ThemeTone }))}
                  className="w-full px-2.5 py-1.5 border outline-none cursor-pointer"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="colorful">Colorful</option>
                </select>
              </div>

              <div>
                <label htmlFor="custom-theme-desc" className="block font-semibold mb-1">
                  Description
                </label>
                <input
                  id="custom-theme-desc"
                  type="text"
                  value={draftTheme.description}
                  onChange={(e) => setDraftTheme((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border outline-none"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                />
              </div>
            </div>

            {/* Mode Tabs: Preset Mode vs Detailed Edit Mode */}
            <div
              className="flex border-b text-xs font-semibold"
              style={{ borderColor: 'var(--yuzu-border)' }}
            >
              <button
                type="button"
                onClick={() => setEditorMode('preset')}
                className="px-4 py-2 border-b-2 flex items-center gap-1.5 cursor-pointer"
                style={{
                  borderColor: editorMode === 'preset' ? 'var(--yuzu-accent)' : 'transparent',
                  color: editorMode === 'preset' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                A. Preset Mode
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('detailed')}
                className="px-4 py-2 border-b-2 flex items-center gap-1.5 cursor-pointer"
                style={{
                  borderColor: editorMode === 'detailed' ? 'var(--yuzu-accent)' : 'transparent',
                  color: editorMode === 'detailed' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                }}
              >
                <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                B. Detailed Edit Mode (14 Tokens)
              </button>
            </div>

            {/* Mode Content */}
            {editorMode === 'preset' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                {CUSTOM_THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setDraftTheme((prev) => ({
                        ...prev,
                        tone: preset.tone,
                        colors: { ...preset.colors },
                        updatedAt: new Date().toISOString().slice(0, 10),
                      }))
                    }
                    className="border p-3 text-left flex flex-col gap-2 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: 'var(--yuzu-surface)',
                      borderColor:
                        draftTheme.colors.background === preset.colors.background &&
                        draftTheme.colors.accent === preset.colors.accent
                          ? 'var(--yuzu-accent)'
                          : 'var(--yuzu-border)',
                    }}
                  >
                    <div className="flex h-7 border" style={{ borderColor: 'var(--yuzu-border)' }}>
                      <span className="flex-1" style={{ backgroundColor: preset.colors.background }} />
                      <span className="flex-1" style={{ backgroundColor: preset.colors.surface }} />
                      <span className="flex-1" style={{ backgroundColor: preset.colors.accent }} />
                      <span className="flex-1" style={{ backgroundColor: preset.colors.editorBg }} />
                      <span className="flex-1" style={{ backgroundColor: preset.colors.terminalBg }} />
                    </div>
                    <div>
                      <div className="font-semibold">{preset.name}</div>
                      <div className="text-[11px] capitalize" style={{ color: 'var(--yuzu-text-muted)' }}>
                        {preset.tone} base
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-5">
                {DETAILED_COLOR_GROUPS.map((group) => (
                  <section
                    key={group.title}
                    className="border p-4 space-y-3"
                    style={{
                      backgroundColor: 'var(--yuzu-surface)',
                      borderColor: 'var(--yuzu-border)',
                    }}
                  >
                    <h3 className="font-display font-semibold text-xs">{group.title}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {group.fields.map((field) => {
                        const currentVal = draftTheme.colors[field.key];
                        const colorPickerVal = /^#[0-9a-fA-F]{6}$/.test(currentVal) ? currentVal : '#D97706';
                        const valid = isValidColorString(currentVal);
                        return (
                          <div
                            key={field.key}
                            className="border p-2.5 flex items-center justify-between gap-2"
                            style={{
                              backgroundColor: 'var(--yuzu-bg)',
                              borderColor: valid ? 'var(--yuzu-border)' : 'var(--yuzu-red)',
                            }}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold truncate">{field.label}</div>
                              <div className="text-[11px] truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
                                {field.hint}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="color"
                                aria-label={`${field.label} color picker`}
                                value={colorPickerVal}
                                onChange={(e) => updateDraftColor(field.key, e.target.value)}
                                className="w-7 h-7 border cursor-pointer p-0"
                                style={{ borderColor: 'var(--yuzu-border)' }}
                              />
                              <input
                                type="text"
                                aria-label={`${field.label} hex value`}
                                value={currentVal}
                                onChange={(e) => updateDraftColor(field.key, e.target.value)}
                                className="w-24 px-2 py-1 border font-mono text-[11px] outline-none"
                                style={{
                                  backgroundColor: 'var(--yuzu-surface)',
                                  borderColor: valid ? 'var(--yuzu-border)' : 'var(--yuzu-red)',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Live Theme Preview */}
          <aside
            className="lg:w-96 border-t lg:border-t-0 lg:border-l p-4 flex flex-col gap-4 overflow-y-auto shrink-0"
            style={{
              backgroundColor: 'var(--yuzu-surface-alt)',
              borderColor: 'var(--yuzu-border)',
            }}
            aria-label="Real-time custom theme preview"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-display font-bold">Real-Time Theme Preview</span>
              <span className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                {draftTheme.name || 'Untitled'}
              </span>
            </div>

            <MiniIdePreview colors={draftTheme.colors} />
            <CodePreviewBlock colors={draftTheme.colors} />

            <div
              className="border p-3 text-[11px] space-y-1.5"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
                color: 'var(--yuzu-text-muted)',
              }}
            >
              <div className="font-semibold" style={{ color: 'var(--yuzu-text)' }}>
                Theme Tips
              </div>
              <p>
                Official themes stay protected; saving creates or updates your Custom theme entry in local IndexedDB storage.
              </p>
              <p>
                Toggle <strong>Preview on App</strong> to inspect your palette live across the entire YuzuCode IDE before saving.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
