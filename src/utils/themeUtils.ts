import { OFFICIAL_THEMES } from '../data/themes';
import {
  AppearanceOverrides,
  ShortcutActionId,
  ShortcutBindingMap,
  ThemeColors,
  ThemeDefinition,
  ThemeOrigin,
  ThemeTone,
} from '../types';

export const DEFAULT_APPEARANCE_OVERRIDES: AppearanceOverrides = {
  accentColor: '',
  backgroundColor: '',
  surfaceColor: '',
  borderColor: '',
  textColor: '',
  uiDensity: 'comfortable',
  borderRadius: 0,
  animationsEnabled: true,
};

export const DEFAULT_SHORTCUTS: ShortcutBindingMap = {
  'run-active': 'Ctrl+Enter',
  'compile-active': 'Ctrl+Shift+B',
  'save-project': 'Ctrl+S',
  'command-palette': 'Ctrl+Shift+P',
  'open-widget-store': 'Ctrl+Shift+W',
  'open-theme-store': 'Ctrl+Shift+T',
  'toggle-settings': 'Ctrl+,',
  'format-file': 'Ctrl+Shift+F',
};

export interface ShortcutMetaItem {
  id: ShortcutActionId;
  label: string;
  description: string;
}

export const SHORTCUT_META: ShortcutMetaItem[] = [
  { id: 'run-active', label: 'Run Active File', description: 'Compile and execute the active C++ file.' },
  { id: 'compile-active', label: 'Compile Only (Build)', description: 'Check compilation without executing.' },
  { id: 'save-project', label: 'Save Project', description: 'Flush current project changes to IndexedDB.' },
  { id: 'command-palette', label: 'Command Palette', description: 'Open fuzzy-search command launcher.' },
  { id: 'open-widget-store', label: 'Open Widget Store', description: 'Browse and add IDE widgets.' },
  { id: 'open-theme-store', label: 'Open Theme Store', description: 'Browse, preview, and edit themes.' },
  { id: 'toggle-settings', label: 'Open Settings Panel', description: 'Slide open the YuzuCode Settings drawer.' },
  { id: 'format-file', label: 'Format Active C++ File', description: 'Re-indent and format the active source file.' },
];

export type SettingsCategoryId =
  | 'appearance'
  | 'editor'
  | 'workspace'
  | 'shortcuts'
  | 'execution'
  | 'storage'
  | 'about';

export interface SettingsSearchItem {
  id: string;
  category: SettingsCategoryId;
  title: string;
  keywords: string;
  targetElementId: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchItem[] = [
  { id: 'set-theme', category: 'appearance', title: 'Active Theme & Theme Store', keywords: 'theme color dark light citrus store', targetElementId: 'setting-appearance-theme' },
  { id: 'set-accent', category: 'appearance', title: 'Accent Color Override', keywords: 'accent color orange primary hex', targetElementId: 'setting-appearance-colors' },
  { id: 'set-surface', category: 'appearance', title: 'UI Background, Panel Surface, Border & Text Colors', keywords: 'background surface panel border text color', targetElementId: 'setting-appearance-colors' },
  { id: 'set-density', category: 'appearance', title: 'UI Density, Border Radius & Animations', keywords: 'density compact spacious radius rounded corners animation motion', targetElementId: 'setting-appearance-layout' },
  { id: 'set-font', category: 'editor', title: 'Editor Font Family, Font Size & Line Height', keywords: 'font family size line height monospace jetbrains', targetElementId: 'setting-editor-typography' },
  { id: 'set-indent', category: 'editor', title: 'Indent Width (Tab Size) & Auto Indent', keywords: 'indent tab spaces auto indent', targetElementId: 'setting-editor-behavior' },
  { id: 'set-editor-toggles', category: 'editor', title: 'Minimap, Word Wrap, Line Numbers, Active Line, Bracket Matching', keywords: 'minimap word wrap line numbers active line bracket matching', targetElementId: 'setting-editor-toggles' },
  { id: 'set-ws-preset', category: 'workspace', title: 'Default Layout & Initial Widget Arrangement', keywords: 'layout preset blank standard competitive widget arrangement', targetElementId: 'setting-workspace-layout' },
  { id: 'set-ws-size', category: 'workspace', title: 'Default Widget Size & Sidebar Initial State', keywords: 'widget size row height sidebar expanded collapsed', targetElementId: 'setting-workspace-geometry' },
  { id: 'set-ws-startup', category: 'workspace', title: 'Startup Screen & Auto-save Layout', keywords: 'startup home last project autosave layout', targetElementId: 'setting-workspace-startup' },
  { id: 'set-shortcuts', category: 'shortcuts', title: 'Keyboard Shortcuts & Key Rebinding', keywords: 'keyboard shortcut keybinding hotkey reset', targetElementId: 'setting-shortcuts-list' },
  { id: 'set-exec-std', category: 'execution', title: 'Default C++ Standard & Compiler Options', keywords: 'c++17 c++20 c++23 compiler options flags o2 wall', targetElementId: 'setting-execution-compiler' },
  { id: 'set-exec-runtime', category: 'execution', title: 'Execution Timeout & Default Stdin', keywords: 'timeout seconds stdin standard input judge0', targetElementId: 'setting-execution-runtime' },
  { id: 'set-storage-auto', category: 'storage', title: 'Auto Save & Save Interval', keywords: 'autosave interval seconds indexeddb', targetElementId: 'setting-storage-autosave' },
  { id: 'set-storage-backup', category: 'storage', title: 'Backup Export & Import JSON', keywords: 'backup export import json restore', targetElementId: 'setting-storage-backup' },
  { id: 'set-storage-usage', category: 'storage', title: 'Storage Usage & Data Management', keywords: 'storage usage quota clear history trash reset', targetElementId: 'setting-storage-usage' },
  { id: 'set-about', category: 'about', title: 'Version, Changelog, License & Credits', keywords: 'version changelog license apache credits about', targetElementId: 'setting-about-info' },
];

export function searchSettingsItems(query: string): SettingsSearchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return SETTINGS_SEARCH_INDEX.filter(
    (item) => item.title.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q)
  );
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGBA_COLOR_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/;

/**
 * Strictly validates CSS color strings (hex or rgb/rgba only).
 * Prevents any CSS injection or executable content.
 */
export function isValidColorString(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 48) return false;
  if (HEX_COLOR_RE.test(trimmed)) return true;
  const m = RGBA_COLOR_RE.exec(trimmed);
  if (!m) return false;
  const r = Number(m[1]);
  const g = Number(m[2]);
  const b = Number(m[3]);
  return r >= 0 && r <= 255 && g >= 0 && g <= 255 && b >= 0 && b <= 255;
}

const COLOR_KEYS: Array<keyof ThemeColors> = [
  'background',
  'surface',
  'surfaceAlt',
  'surfaceHover',
  'border',
  'borderStrong',
  'text',
  'textMuted',
  'textSubtle',
  'accent',
  'accentHover',
  'accentSoft',
  'accentText',
  'sidebarBg',
  'headerBg',
  'editorBg',
  'terminalBg',
  'terminalText',
  'green',
  'red',
  'syntaxKeyword',
  'syntaxString',
  'syntaxComment',
  'syntaxFunction',
  'syntaxVariable',
];

function sanitizeText(val: unknown, fallback: string, maxLen = 180): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[<>]/g, '').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

/**
 * Strictly validates an untrusted JSON payload into a safe ThemeDefinition.
 * Rejects malformed schemas, invalid colors, or non-JSON artifacts.
 */
export function validateThemeDefinition(
  raw: unknown
): { valid: true; theme: ThemeDefinition } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Theme JSON must be a valid object.' };
  }

  const root = raw as Record<string, unknown>;
  const candidate =
    root.app === 'YuzuCode-Theme' && root.theme && typeof root.theme === 'object'
      ? (root.theme as Record<string, unknown>)
      : root;

  const name = sanitizeText(candidate.name, '', 60);
  if (!name) {
    return { valid: false, error: 'Theme JSON is missing a valid "name" string.' };
  }

  if (!candidate.colors || typeof candidate.colors !== 'object' || Array.isArray(candidate.colors)) {
    return { valid: false, error: 'Theme JSON is missing the "colors" palette object.' };
  }

  const rawColors = candidate.colors as Record<string, unknown>;
  const requiredCore: Array<keyof ThemeColors> = ['background', 'surface', 'border', 'text', 'accent'];
  for (const reqKey of requiredCore) {
    if (!isValidColorString(rawColors[reqKey])) {
      return {
        valid: false,
        error: `Invalid or missing color value for "${reqKey}". Use #RRGGBB or rgba(...).`,
      };
    }
  }

  const fallbackPalette = OFFICIAL_THEMES[0].colors;
  const safeColors = { ...fallbackPalette };

  for (const key of COLOR_KEYS) {
    const val = rawColors[key];
    if (val !== undefined) {
      if (!isValidColorString(val)) {
        return {
          valid: false,
          error: `Invalid color format for "${key}". Only hex (#RRGGBB) or rgb/rgba values are allowed.`,
        };
      }
      safeColors[key] = val.trim();
    } else {
      // Derive sensible fallbacks from core fields when optional tokens are omitted
      if (key === 'surfaceAlt' || key === 'sidebarBg' || key === 'headerBg') {
        safeColors[key] = safeColors.surface;
      } else if (key === 'surfaceHover' || key === 'borderStrong') {
        safeColors[key] = safeColors.border;
      } else if (key === 'editorBg') {
        safeColors[key] = safeColors.surface;
      } else if (key === 'accentHover') {
        safeColors[key] = safeColors.accent;
      } else if (key === 'textMuted' || key === 'textSubtle') {
        safeColors[key] = safeColors.text;
      } else if (key === 'syntaxVariable') {
        safeColors[key] = safeColors.text;
      }
    }
  }

  const rawOrigin = candidate.origin;
  const origin: ThemeOrigin =
    rawOrigin === 'community' ? 'community' : 'custom';

  const rawTone = candidate.tone;
  const tone: ThemeTone =
    rawTone === 'light' || rawTone === 'dark' || rawTone === 'colorful' ? rawTone : 'light';

  const rawId = typeof candidate.id === 'string' ? candidate.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const safeId =
    rawId && !['yuzu-light', 'yuzu-dark', 'yuzu-citrus'].includes(rawId)
      ? rawId
      : `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const tags = Array.isArray(candidate.tags)
    ? candidate.tags
        .filter((t): t is string => typeof t === 'string')
        .map((t) => sanitizeText(t, '', 24))
        .filter(Boolean)
        .slice(0, 8)
    : [origin, tone];

  return {
    valid: true,
    theme: {
      id: safeId,
      name,
      author: sanitizeText(candidate.author, 'Local User', 48),
      description: sanitizeText(candidate.description, 'Imported YuzuCode theme.', 240),
      origin,
      tone,
      version: sanitizeText(candidate.version, '1.0.0', 20),
      updatedAt: sanitizeText(candidate.updatedAt, new Date().toISOString().slice(0, 10), 20),
      tags,
      colors: safeColors,
    },
  };
}

/**
 * Derives an editable custom theme from any existing Official, Community, or Custom theme
 * without mutating the source theme.
 */
export function deriveCustomTheme(
  source: ThemeDefinition,
  customName?: string,
  newId?: string
): ThemeDefinition {
  const id = newId || `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...source,
    id,
    name: customName?.trim() || `${source.name} (Custom)`,
    author: 'You',
    origin: 'custom',
    version: '1.0.0',
    updatedAt: new Date().toISOString().slice(0, 10),
    tags: Array.from(new Set([...source.tags.filter((t) => t !== 'official'), 'custom'])),
    colors: { ...source.colors },
    derivedFromId: source.id,
  };
}

export function serializeThemeExportJson(theme: ThemeDefinition): string {
  return JSON.stringify(
    {
      app: 'YuzuCode-Theme',
      version: 1,
      theme: {
        ...theme,
        origin: theme.origin === 'official' ? 'custom' : theme.origin,
      },
    },
    null,
    2
  );
}

/**
 * Normalizes a KeyboardEvent into a canonical shortcut string (e.g., "Ctrl+Shift+P").
 * Returns null if only modifier keys were pressed.
 */
export function formatKeyboardEventToShortcut(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): string | null {
  const rawKey = e.key;
  if (!rawKey) return null;
  if (['Control', 'Meta', 'Shift', 'Alt'].includes(rawKey)) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  let normalizedKey = rawKey;
  if (rawKey === ' ') normalizedKey = 'Space';
  else if (rawKey.length === 1) normalizedKey = rawKey.toUpperCase();

  if (parts.length === 0 && normalizedKey.length === 1) {
    // Require modifier for plain single characters so normal typing isn't hijacked
    return null;
  }

  parts.push(normalizedKey);
  return parts.join('+');
}

export function matchesShortcut(
  e: {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  },
  binding: string
): boolean {
  if (!binding) return false;
  const formatted = formatKeyboardEventToShortcut(e);
  if (!formatted) return false;
  return formatted.toLowerCase() === binding.trim().toLowerCase();
}
