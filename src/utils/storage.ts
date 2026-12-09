import { DEFAULT_SNIPPETS } from '../data/catalog';
import {
  BackupPayload,
  CppStandard,
  GlobalSettings,
  ProjectData,
  ProjectType,
} from '../types';
import { DEFAULT_APPEARANCE_OVERRIDES, DEFAULT_SHORTCUTS, validateThemeDefinition } from './themeUtils';

const DB_NAME = 'yuzucode_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_SETTINGS = 'settings';
const SETTINGS_KEY = 'global_settings';

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  theme: 'yuzu-light',
  installedThemeIds: ['yuzu-light', 'yuzu-dark', 'yuzu-citrus'],
  favoriteThemeIds: ['yuzu-light', 'yuzu-citrus'],
  customThemes: [],
  communityThemes: [],
  appearance: { ...DEFAULT_APPEARANCE_OVERRIDES },
  fileExplorerMode: 'widget',
  editorFontFamily: "'JetBrains Mono', ui-monospace, monospace",
  editorFontSize: 13,
  editorLineHeight: 1.5,
  editorMinimap: true,
  editorWordWrap: false,
  editorTabSize: 4,
  editorLineNumbers: true,
  editorHighlightActiveLine: true,
  editorAutoIndent: true,
  editorBracketMatching: true,
  defaultLayoutPreset: 'standard-cpp',
  defaultWidgetRowHeight: 72,
  sidebarDefaultExpanded: false,
  startupScreen: 'home',
  lastActiveProjectId: null,
  autoSaveLayout: true,
  defaultCppStandard: 'cpp20',
  defaultCompilerOptions: '-O2 -Wall',
  defaultExecutionTimeoutSec: 2,
  defaultStdin: '',
  autoSaveEnabled: true,
  autoSaveIntervalSec: 3,
  shortcuts: { ...DEFAULT_SHORTCUTS },
  favoriteWidgetIds: ['code-editor', 'terminal', 'test-case-manager'],
  recentCommands: [],
  widgetAddOrder: [],
};

export function mergeGlobalSettings(raw?: Partial<GlobalSettings> | null): GlobalSettings {
  const src = raw && typeof raw === 'object' ? raw : {};
  const officialIds = ['yuzu-light', 'yuzu-dark', 'yuzu-citrus'];
  const installedSet = new Set<string>([
    ...officialIds,
    ...(Array.isArray(src.installedThemeIds)
      ? src.installedThemeIds.filter((id): id is string => typeof id === 'string')
      : []),
  ]);

  const customThemes = Array.isArray(src.customThemes)
    ? src.customThemes
        .map((t) => validateThemeDefinition(t))
        .filter((r): r is { valid: true; theme: GlobalSettings['customThemes'][number] } => r.valid)
        .map((r) => ({ ...r.theme, origin: 'custom' as const }))
    : [];

  const communityThemes = Array.isArray(src.communityThemes)
    ? src.communityThemes
        .map((t) => validateThemeDefinition(t))
        .filter((r): r is { valid: true; theme: GlobalSettings['communityThemes'][number] } => r.valid)
        .map((r) => ({ ...r.theme, origin: 'community' as const }))
    : [];

  return {
    ...DEFAULT_GLOBAL_SETTINGS,
    ...src,
    installedThemeIds: Array.from(installedSet),
    favoriteThemeIds: Array.isArray(src.favoriteThemeIds)
      ? src.favoriteThemeIds.filter((id): id is string => typeof id === 'string')
      : [...DEFAULT_GLOBAL_SETTINGS.favoriteThemeIds],
    customThemes,
    communityThemes,
    appearance: {
      ...DEFAULT_APPEARANCE_OVERRIDES,
      ...(src.appearance && typeof src.appearance === 'object' ? src.appearance : {}),
    },
    shortcuts: {
      ...DEFAULT_SHORTCUTS,
      ...(src.shortcuts && typeof src.shortcuts === 'object' ? src.shortcuts : {}),
    },
    favoriteWidgetIds: Array.isArray(src.favoriteWidgetIds)
      ? src.favoriteWidgetIds
      : [...DEFAULT_GLOBAL_SETTINGS.favoriteWidgetIds],
    recentCommands: Array.isArray(src.recentCommands) ? src.recentCommands : [],
    widgetAddOrder: Array.isArray(src.widgetAddOrder) ? src.widgetAddOrder : [],
  };
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyProject(params: {
  name: string;
  description: string;
  type: ProjectType;
  icon: string;
  color: string;
  tags: string[];
  compilerDefaults?: {
    standard?: CppStandard;
    options?: string;
    cpuTimeLimitSec?: number;
    stdin?: string;
  };
  defaultRowHeight?: number;
}): ProjectData {
  const now = Date.now();
  const initialFiles =
    params.type === 'single-file'
      ? [
          {
            id: createId('file'),
            name: 'main.cpp',
            content: '',
            order: 0,
            updatedAt: now,
          },
        ]
      : [];

  return {
    id: createId('proj'),
    name: params.name.trim(),
    description: params.description.trim(),
    type: params.type,
    icon: params.icon || 'FolderCode',
    color: params.color || '#D97706',
    tags: params.tags.filter(Boolean),
    createdAt: now,
    updatedAt: now,
    trashedAt: null,
    files: initialFiles,
    activeFileId: initialFiles[0]?.id ?? null,
    workspace: {
      panels: [],
      widgets: {},
      gridGap: 0,
      rowHeight: params.defaultRowHeight || 72,
      tightLayoutMigrated: true,
    },
    stdin: params.compilerDefaults?.stdin ?? '',
    compiler: {
      standard: params.compilerDefaults?.standard ?? 'cpp20',
      options: params.compilerDefaults?.options ?? '-O2 -Wall',
      cpuTimeLimitSec: params.compilerDefaults?.cpuTimeLimitSec ?? 2,
      memoryLimitKb: 262144,
    },
    testCases: [],
    lastTestResults: [],
    lastExecution: null,
    executionHistory: [],
    snippets: [...DEFAULT_SNIPPETS],
    problems: [],
    activeProblemId: null,
    sharedMarkdown: '',
    todos: [],
    studyNotes: [],
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
}

export async function loadAllProjects(): Promise<ProjectData[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => {
      db.close();
      const rows = Array.isArray(req.result) ? (req.result as ProjectData[]) : [];
      const migrated = rows.map((p) => {
        if (!p.workspace || p.workspace.tightLayoutMigrated) return p;
        return {
          ...p,
          workspace: {
            ...p.workspace,
            gridGap: 0,
            tightLayoutMigrated: true,
          },
        };
      });
      resolve(migrated);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to read projects from IndexedDB.'));
    };
  });
}

export async function saveProjectToDb(project: ProjectData): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    const store = tx.objectStore(STORE_PROJECTS);
    store.put(project);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save project to IndexedDB.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('IndexedDB transaction aborted.'));
    };
  });
}

export async function deleteProjectFromDb(projectId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(projectId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete project from IndexedDB.'));
    };
  });
}

export async function loadGlobalSettings(): Promise<GlobalSettings> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).get(SETTINGS_KEY);
    req.onsuccess = () => {
      db.close();
      const raw = req.result as { id: string; value?: Partial<GlobalSettings> } | undefined;
      resolve(mergeGlobalSettings(raw?.value));
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to load settings from IndexedDB.'));
    };
  });
}

export async function saveGlobalSettings(settings: GlobalSettings): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ id: SETTINGS_KEY, value: settings });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save settings to IndexedDB.'));
    };
  });
}

export async function replaceAllBackupData(payload: BackupPayload): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_SETTINGS], 'readwrite');
    const projStore = tx.objectStore(STORE_PROJECTS);
    projStore.clear();
    for (const p of payload.projects) {
      projStore.put(p);
    }
    tx.objectStore(STORE_SETTINGS).put({
      id: SETTINGS_KEY,
      value: mergeGlobalSettings(payload.settings),
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to import backup into IndexedDB.'));
    };
  });
}

export async function clearAllIndexedDbData(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_SETTINGS], 'readwrite');
    tx.objectStore(STORE_PROJECTS).clear();
    tx.objectStore(STORE_SETTINGS).put({ id: SETTINGS_KEY, value: DEFAULT_GLOBAL_SETTINGS });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to reset IndexedDB storage.'));
    };
  });
}

export async function estimateStorageFootprint(
  projects: ProjectData[],
  settings: GlobalSettings
): Promise<{ jsonBytes: number; browserUsageBytes: number | null; browserQuotaBytes: number | null }> {
  const jsonBytes = new Blob([JSON.stringify({ projects, settings })]).size;
  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      browserUsageBytes = typeof est.usage === 'number' ? est.usage : null;
      browserQuotaBytes = typeof est.quota === 'number' ? est.quota : null;
    } catch {
      // ignore unsupported storage estimation
    }
  }
  return { jsonBytes, browserUsageBytes, browserQuotaBytes };
}

export function validateBackupPayload(raw: unknown): { valid: true; data: BackupPayload } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Backup file must be a valid JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'YuzuCode' || !Array.isArray(obj.projects)) {
    return { valid: false, error: 'Invalid YuzuCode backup format: missing app identifier or projects array.' };
  }
  for (const p of obj.projects) {
    if (!p || typeof p !== 'object' || typeof (p as ProjectData).id !== 'string' || typeof (p as ProjectData).name !== 'string') {
      return { valid: false, error: 'Backup contains malformed project entries.' };
    }
  }
  const settingsObj = obj.settings && typeof obj.settings === 'object' ? (obj.settings as Partial<GlobalSettings>) : {};
  return {
    valid: true,
    data: {
      app: 'YuzuCode',
      version: 2,
      exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
      settings: mergeGlobalSettings(settingsObj),
      projects: obj.projects as ProjectData[],
    },
  };
}
