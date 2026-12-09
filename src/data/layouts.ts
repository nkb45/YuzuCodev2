import { getCatalogItem, VALID_WIDGET_TYPE_IDS } from './catalog';
import {
  DefaultLayoutPreset,
  GridPanel,
  PanelHeaderMode,
  ProjectFile,
  SavedLayoutDefinition,
  SavedLayoutPanelSlot,
  WidgetInstance,
  WidgetTypeId,
  WorkspaceLayout,
} from '../types';
import { createId } from '../utils/storage';

export const STANDARD_LAYOUT_PRESETS: SavedLayoutDefinition[] = [
  {
    id: 'layout-default',
    name: 'Default',
    description: 'Balanced workspace with File Explorer, Code Editor, and Terminal.',
    presetId: 'default',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 3, rowSpan: 8, widgetTypes: ['file-explorer'] },
      { col: 3, row: 0, colSpan: 9, rowSpan: 5, widgetTypes: ['code-editor'] },
      { col: 3, row: 5, colSpan: 9, rowSpan: 3, widgetTypes: ['terminal'] },
    ],
  },
  {
    id: 'layout-coding',
    name: 'Coding',
    description: 'Focused C++ coding view pairing Code Editor with Outline and Snippets.',
    presetId: 'coding',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 8, rowSpan: 8, widgetTypes: ['code-editor'] },
      { col: 8, row: 0, colSpan: 4, rowSpan: 4, widgetTypes: ['code-outline', 'code-snippets'] },
      { col: 8, row: 4, colSpan: 4, rowSpan: 4, widgetTypes: ['terminal', 'stdout-output'] },
    ],
  },
  {
    id: 'layout-split-editor',
    name: 'Split Editor',
    description: 'Side-by-side dual Code Editors with a compact bottom Terminal.',
    presetId: 'split-editor',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 6, rowSpan: 6, widgetTypes: ['code-editor'] },
      { col: 6, row: 0, colSpan: 6, rowSpan: 6, widgetTypes: ['code-editor'] },
      { col: 0, row: 6, colSpan: 12, rowSpan: 3, widgetTypes: ['terminal', 'diff-viewer'] },
    ],
  },
  {
    id: 'layout-full-stack',
    name: 'Full Stack',
    description: 'Explorer, Code Editor, AI Assistant, Git Client, and Terminal in one cockpit.',
    presetId: 'full-stack',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 3, rowSpan: 5, widgetTypes: ['file-explorer', 'global-search'] },
      { col: 3, row: 0, colSpan: 5, rowSpan: 6, widgetTypes: ['code-editor'] },
      { col: 8, row: 0, colSpan: 4, rowSpan: 6, widgetTypes: ['ai-assistant', 'git-client'] },
      { col: 0, row: 5, colSpan: 3, rowSpan: 4, widgetTypes: ['code-outline'] },
      { col: 3, row: 6, colSpan: 9, rowSpan: 3, widgetTypes: ['terminal'] },
    ],
  },
  {
    id: 'layout-competitive',
    name: 'Competitive Programming',
    description: 'Editor, Test Case Manager, Stdin, Test Results, Verdict, and Output Diff.',
    presetId: 'competitive-programming',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 7, rowSpan: 6, widgetTypes: ['code-editor'] },
      { col: 7, row: 0, colSpan: 5, rowSpan: 4, widgetTypes: ['test-case-manager', 'algorithm-templates'] },
      { col: 7, row: 4, colSpan: 5, rowSpan: 4, widgetTypes: ['test-results', 'output-diff', 'verdict'] },
      { col: 0, row: 6, colSpan: 4, rowSpan: 3, widgetTypes: ['stdin-input', 'random-test'] },
      { col: 4, row: 6, colSpan: 8, rowSpan: 3, widgetTypes: ['terminal', 'runtime-memory'] },
    ],
  },
  {
    id: 'layout-debugging',
    name: 'Debugging',
    description: 'Inspect compiler diagnostics, runtime metrics, history, and diff comparison.',
    presetId: 'debugging',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 7, rowSpan: 5, widgetTypes: ['code-editor'] },
      { col: 7, row: 0, colSpan: 5, rowSpan: 5, widgetTypes: ['debug-information', 'runtime-memory'] },
      { col: 0, row: 5, colSpan: 6, rowSpan: 4, widgetTypes: ['terminal', 'execution-history'] },
      { col: 6, row: 5, colSpan: 6, rowSpan: 4, widgetTypes: ['diff-viewer', 'stdin-input'] },
    ],
  },
  {
    id: 'layout-minimal',
    name: 'Minimal',
    description: 'Distraction-free single full-bleed Code Editor panel.',
    presetId: 'minimal',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [{ col: 0, row: 0, colSpan: 12, rowSpan: 9, widgetTypes: ['code-editor'] }],
  },
  {
    id: 'layout-writing',
    name: 'Writing',
    description: 'Paired Markdown Editor, Live Preview, Study Notes, and Problem TODOs.',
    presetId: 'writing',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 6, rowSpan: 6, widgetTypes: ['markdown-editor'] },
      { col: 6, row: 0, colSpan: 6, rowSpan: 6, widgetTypes: ['markdown-preview'] },
      { col: 0, row: 6, colSpan: 6, rowSpan: 3, widgetTypes: ['study-notes', 'notepad'] },
      { col: 6, row: 6, colSpan: 6, rowSpan: 3, widgetTypes: ['todo-list'] },
    ],
  },
  {
    id: 'layout-testing',
    name: 'Testing',
    description: 'Stress Testing, Random Input Generator, Test Cases, and Output Diff cockpit.',
    presetId: 'testing',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 6, rowSpan: 5, widgetTypes: ['test-case-manager', 'stress-test'] },
      { col: 6, row: 0, colSpan: 6, rowSpan: 5, widgetTypes: ['test-results', 'verdict'] },
      { col: 0, row: 5, colSpan: 6, rowSpan: 4, widgetTypes: ['random-test', 'code-editor'] },
      { col: 6, row: 5, colSpan: 6, rowSpan: 4, widgetTypes: ['output-diff'] },
    ],
  },
  {
    id: 'layout-custom',
    name: 'Custom',
    description: 'Clean starting grid ready for your own customized widget arrangement.',
    presetId: 'custom',
    isBuiltin: true,
    updatedAt: 1764547200000,
    slots: [
      { col: 0, row: 0, colSpan: 8, rowSpan: 6, widgetTypes: ['code-editor'] },
      { col: 8, row: 0, colSpan: 4, rowSpan: 6, widgetTypes: ['ai-assistant', 'notepad'] },
    ],
  },
];

export function mapLegacyPresetToLayoutId(preset: DefaultLayoutPreset): string {
  if (preset === 'blank') return 'layout-minimal';
  if (preset === 'competitive') return 'layout-competitive';
  return 'layout-default';
}

export function buildWorkspaceFromSavedLayout(params: {
  layout: SavedLayoutDefinition;
  files: ProjectFile[];
  rowHeight: number;
  headerMode?: PanelHeaderMode;
  existingWorkspace?: WorkspaceLayout;
  preserveWidgetStates?: boolean;
}): WorkspaceLayout {
  const { layout, files, rowHeight, headerMode = 'standard', existingWorkspace, preserveWidgetStates = true } = params;
  const activeFid = files[0]?.id ?? null;

  // Optionally reuse existing widget states by widget type (non-destructive switching)
  const existingByType = new Map<WidgetTypeId, WidgetInstance[]>();
  if (preserveWidgetStates && existingWorkspace) {
    for (const w of Object.values(existingWorkspace.widgets)) {
      const list = existingByType.get(w.type) || [];
      list.push(w);
      existingByType.set(w.type, list);
    }
  }
  const typeUsageCursor = new Map<WidgetTypeId, number>();

  const panels: GridPanel[] = [];
  const widgets: Record<string, WidgetInstance> = {};

  for (const slot of layout.slots) {
    const slotWidgetIds: string[] = [];
    slot.widgetTypes.forEach((wType, idx) => {
      const cat = getCatalogItem(wType);
      const cursor = typeUsageCursor.get(wType) || 0;
      const pool = existingByType.get(wType) || [];
      const reused = pool[cursor];
      typeUsageCursor.set(wType, cursor + 1);

      const wid = createId('w');
      const baseState: Record<string, unknown> = reused
        ? JSON.parse(JSON.stringify(reused.state))
        : wType === 'code-editor'
        ? { openTabIds: activeFid ? [activeFid] : [], activeTabId: activeFid }
        : {};

      if (wType === 'code-editor' && !Array.isArray(baseState.openTabIds)) {
        baseState.openTabIds = activeFid ? [activeFid] : [];
        baseState.activeTabId = activeFid;
      }

      widgets[wid] = {
        id: wid,
        type: wType,
        customDefId: reused?.customDefId,
        appearance: reused
          ? {
              ...reused.appearance,
              headerMode: reused.appearance.headerMode || headerMode,
            }
          : {
              backgroundColor: '',
              textColor: '',
              borderColor: '',
              borderWidth: 1,
              borderRadius: 0,
              opacity: 1,
              shadow: 'none',
              headerVisible: true,
              headerMode,
              title: slot.titles?.[idx] || cat.name,
              icon: cat.icon,
            },
        state: baseState,
      };
      slotWidgetIds.push(wid);
    });

    if (slotWidgetIds.length > 0) {
      panels.push({
        id: createId('panel'),
        col: Math.max(0, Math.min(11, slot.col)),
        row: Math.max(0, slot.row),
        colSpan: Math.max(1, Math.min(12, slot.colSpan)),
        rowSpan: Math.max(1, Math.min(20, slot.rowSpan)),
        widgetIds: slotWidgetIds,
        activeWidgetId: slotWidgetIds[0],
      });
    }
  }

  return {
    panels,
    widgets,
    gridGap: 0,
    rowHeight: rowHeight || 72,
    tightLayoutMigrated: true,
  };
}

export function extractSavedSlotsFromWorkspace(workspace: WorkspaceLayout): SavedLayoutPanelSlot[] {
  return workspace.panels
    .map((panel) => {
      const validTypes: WidgetTypeId[] = [];
      const titles: string[] = [];
      for (const wid of panel.widgetIds) {
        const w = workspace.widgets[wid];
        if (w) {
          validTypes.push(w.type);
          titles.push(w.appearance.title);
        }
      }
      return {
        col: panel.col,
        row: panel.row,
        colSpan: panel.colSpan,
        rowSpan: panel.rowSpan,
        widgetTypes: validTypes,
        titles,
      };
    })
    .filter((s) => s.widgetTypes.length > 0);
}

export function serializeLayoutJson(layout: SavedLayoutDefinition): string {
  return JSON.stringify(
    {
      app: 'YuzuCode-Layout',
      version: 3,
      layout: {
        ...layout,
        isBuiltin: false,
      },
    },
    null,
    2
  );
}

export function validateImportedLayoutJson(
  raw: unknown
): { valid: true; layout: SavedLayoutDefinition } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Layout JSON must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  const candidate =
    obj.app === 'YuzuCode-Layout' && obj.layout && typeof obj.layout === 'object'
      ? (obj.layout as Record<string, unknown>)
      : obj;

  const rawName = typeof candidate.name === 'string' ? candidate.name.replace(/[<>]/g, '').trim() : '';
  if (!rawName) {
    return { valid: false, error: 'Layout JSON is missing a valid "name".' };
  }
  if (!Array.isArray(candidate.slots) || candidate.slots.length === 0) {
    return { valid: false, error: 'Layout JSON must contain a non-empty "slots" array.' };
  }

  const slots: SavedLayoutPanelSlot[] = [];
  for (const s of candidate.slots) {
    if (!s || typeof s !== 'object') continue;
    const slotObj = s as Record<string, unknown>;
    const rawTypes = Array.isArray(slotObj.widgetTypes) ? slotObj.widgetTypes : [];
    const widgetTypes = rawTypes.filter(
      (t): t is WidgetTypeId => typeof t === 'string' && VALID_WIDGET_TYPE_IDS.has(t as WidgetTypeId)
    );
    if (widgetTypes.length === 0) continue;
    const col = Math.max(0, Math.min(11, Number(slotObj.col) || 0));
    const colSpan = Math.max(2, Math.min(12 - col, Number(slotObj.colSpan) || 4));
    const row = Math.max(0, Number(slotObj.row) || 0);
    const rowSpan = Math.max(2, Math.min(16, Number(slotObj.rowSpan) || 4));
    slots.push({ col, row, colSpan, rowSpan, widgetTypes });
  }

  if (slots.length === 0) {
    return { valid: false, error: 'No valid YuzuCode widgets were found in layout slots.' };
  }

  return {
    valid: true,
    layout: {
      id: createId('layout'),
      name: rawName.slice(0, 60),
      description:
        typeof candidate.description === 'string'
          ? candidate.description.replace(/[<>]/g, '').trim().slice(0, 200)
          : 'Imported custom YuzuCode layout.',
      presetId: 'custom',
      slots,
      isBuiltin: false,
      isFavorite: false,
      updatedAt: Date.now(),
    },
  };
}
