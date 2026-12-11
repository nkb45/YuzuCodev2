export type BuiltInThemeId = 'yuzu-light' | 'yuzu-dark' | 'yuzu-citrus';
export type ThemeId = string;

export type ThemeOrigin = 'official' | 'community' | 'custom';
export type ThemeTone = 'light' | 'dark' | 'colorful';
export type UiDensity = 'compact' | 'comfortable' | 'spacious';
export type StartupScreen = 'home' | 'last-project';
export type DefaultLayoutPreset = 'blank' | 'standard-cpp' | 'competitive';

export type LayoutPresetId =
  | 'default'
  | 'coding'
  | 'split-editor'
  | 'full-stack'
  | 'competitive-programming'
  | 'debugging'
  | 'minimal'
  | 'writing'
  | 'testing'
  | 'custom';

export type ActivitySectionId =
  | 'explorer'
  | 'search'
  | 'widgets'
  | 'problems'
  | 'git'
  | 'ai'
  | 'settings';

export type PanelHeaderMode = 'standard' | 'compact' | 'minimal';
export type LineEnding = 'LF' | 'CRLF';
export type ProjectTemplateKind = 'empty' | 'hello-world' | 'competitive';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  surfaceHover: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentText: string;
  sidebarBg: string;
  headerBg: string;
  editorBg: string;
  terminalBg: string;
  terminalText: string;
  green: string;
  red: string;
  syntaxKeyword: string;
  syntaxString: string;
  syntaxComment: string;
  syntaxFunction: string;
  syntaxVariable: string;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  author: string;
  description: string;
  origin: ThemeOrigin;
  tone: ThemeTone;
  version: string;
  updatedAt: string;
  tags: string[];
  colors: ThemeColors;
  derivedFromId?: string;
}

export interface AppearanceOverrides {
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  borderColor: string;
  textColor: string;
  sidebarBgColor?: string;
  editorBgColor?: string;
  terminalBgColor?: string;
  uiDensity: UiDensity;
  borderRadius: number;
  animationsEnabled: boolean;
  panelGap?: number;
  spacingScale?: number;
  buttonSize?: 'sm' | 'md' | 'lg';
  borderWidth?: number;
  shadowLevel?: 'none' | 'sm' | 'md';
  uiFontFamily?: string;
  uiFontSize?: number;
  uiLineHeight?: number;
  uiFontWeight?: number;
  animationSpeedMs?: number;
  panelAnimationsEnabled?: boolean;
}

export type ShortcutActionId =
  | 'run-active'
  | 'compile-active'
  | 'save-project'
  | 'command-palette'
  | 'open-widget-store'
  | 'open-theme-store'
  | 'toggle-settings'
  | 'format-file';

export type ShortcutBindingMap = Record<ShortcutActionId, string>;

export type ProjectType = 'single-file' | 'multi-file';

export type CppStandard = 'cpp17' | 'cpp20' | 'cpp23';

export type FileExplorerMode = 'fixed' | 'widget';

export type WidgetCategory =
  | 'Editor & Code'
  | 'Execution & Development'
  | 'Competitive Programming'
  | 'AI & Git'
  | 'Notes & Documents'
  | 'Utilities'
  | 'Widget Management'
  | 'Favorites';

export type WidgetTypeId =
  // A. Editor & Code
  | 'code-editor'
  | 'file-explorer'
  | 'code-snippets'
  | 'algorithm-templates'
  | 'global-search'
  | 'code-outline'
  | 'diff-viewer'
  // B. Execution & Development
  | 'terminal'
  | 'stdin-input'
  | 'stdout-output'
  | 'compiler-settings'
  | 'execution-history'
  | 'runtime-memory'
  | 'debug-information'
  // C. Competitive Programming
  | 'test-case-manager'
  | 'test-results'
  | 'verdict'
  | 'output-diff'
  | 'random-test'
  | 'stress-test'
  | 'problem-manager'
  // D. AI & Git
  | 'ai-assistant'
  | 'git-client'
  // E. Notes & Documents
  | 'notepad'
  | 'markdown-editor'
  | 'markdown-preview'
  | 'todo-list'
  | 'study-notes'
  // F. Utilities
  | 'calculator'
  | 'char-line-counter'
  | 'color-picker'
  | 'clock'
  | 'unit-converter'
  // G. Widget Management
  | 'widget-settings'
  | 'appearance-customization'
  | 'layout-settings'
  | 'widget-list'
  | 'connection-editor'
  // H. Custom User Widgets
  | 'custom-widget';

export interface CustomWidgetDefinition {
  id: string;
  name: string;
  description: string;
  category: Exclude<WidgetCategory, 'Favorites'>;
  icon: string;
  template: 'note' | 'checklist' | 'snippet-pad';
  defaultContent: string;
  defaultColSpan: number;
  defaultRowSpan: number;
}

export interface ProjectFile {
  id: string;
  name: string;
  content: string;
  order: number;
  updatedAt: number;
  problemId?: string;
}

export interface WidgetAppearance {
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  opacity: number;
  shadow: 'none' | 'sm' | 'md' | 'lg';
  headerVisible: boolean;
  headerMode?: PanelHeaderMode;
  density?: UiDensity;
  pinned?: boolean;
  locked?: boolean;
  minimized?: boolean;
  autoSave?: boolean;
  fontSize?: number;
  title: string;
  icon: string;
}

export interface WidgetInstance {
  id: string;
  type: WidgetTypeId;
  customDefId?: string;
  appearance: WidgetAppearance;
  state: Record<string, unknown>;
}

export interface GridPanel {
  id: string;
  col: number; // 0..11
  row: number; // 0-indexed row
  colSpan: number; // 1..12
  rowSpan: number; // 1..12
  widgetIds: string[]; // 1 widget = normal panel; >1 = tabbed panel
  activeWidgetId: string;
}

export interface WorkspaceLayout {
  panels: GridPanel[];
  widgets: Record<string, WidgetInstance>;
  gridGap: number;
  rowHeight: number;
  tightLayoutMigrated?: boolean;
}

export interface SavedLayoutPanelSlot {
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
  widgetTypes: WidgetTypeId[];
  titles?: string[];
}

export interface SavedLayoutDefinition {
  id: string;
  name: string;
  description: string;
  presetId: LayoutPresetId;
  slots: SavedLayoutPanelSlot[];
  isBuiltin?: boolean;
  isFavorite?: boolean;
  updatedAt: number;
}

export interface TestCase {
  id: string;
  name: string;
  input: string;
  expectedOutput: string;
  problemId?: string;
}

export type JudgeVerdict = 'AC' | 'WA' | 'TLE' | 'RE' | 'CE' | 'PENDING' | 'ERR';

export interface TestCaseResult {
  testCaseId: string;
  testCaseName: string;
  verdict: JudgeVerdict;
  actualOutput: string;
  expectedOutput: string;
  stderr: string;
  compileOutput: string;
  executionTimeMs: number;
  memoryUsageKb: number;
  exitCode: number | null;
}

export interface ExecutionRecord {
  id: string;
  timestamp: number;
  fileName: string;
  cppStandard: CppStandard;
  compilerOptions: string;
  stdin: string;
  stdout: string;
  stderr: string;
  compileOutput: string;
  statusDescription: string;
  errorType: string;
  executionTimeMs: number;
  memoryUsageKb: number;
  exitCode: number | null;
  compilerName?: string;
  compilerFlags?: string;
  note?: string;
}

export interface CodeSnippet {
  id: string;
  name: string;
  prefix: string;
  description: string;
  code: string;
  category?: string;
  tags?: string[];
  isFavorite?: boolean;
}

export interface ProblemItem {
  id: string;
  title: string;
  codeFileId: string;
  timeLimitMs: number;
  memoryLimitKb: number;
  notes: string;
}

export interface CompilerConfig {
  standard: CppStandard;
  options: string;
  cpuTimeLimitSec: number;
  memoryLimitKb: number;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export interface StudyNote {
  id: string;
  topic: string;
  content: string;
  updatedAt: number;
}

export interface WorkHistoryEntry {
  id: string;
  timestamp: number;
  action: string;
  detail?: string;
}

export interface ProjectData {
  id: string;
  name: string;
  description: string;
  type: ProjectType;
  icon: string;
  color: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
  isFavorite?: boolean;
  trashedAt: number | null;
  files: ProjectFile[];
  activeFileId: string | null;
  activeLayoutId?: string;
  lineEnding?: LineEnding;
  workspace: WorkspaceLayout;
  stdin: string;
  compiler: CompilerConfig;
  testCases: TestCase[];
  lastTestResults: TestCaseResult[];
  lastExecution: ExecutionRecord | null;
  executionHistory: ExecutionRecord[];
  snippets: CodeSnippet[];
  problems: ProblemItem[];
  activeProblemId: string | null;
  sharedMarkdown: string;
  todos: TodoItem[];
  studyNotes: StudyNote[];
  workHistory?: WorkHistoryEntry[];
  connectionGraph?: ProjectConnectionGraph;
}

/* ------------------------------------------------------------------ */
/* Widget Connection System Types                                     */
/* ------------------------------------------------------------------ */

export type PortDirection = 'input' | 'output';

export type BuiltInPortDataType =
  | 'any'
  | 'string'
  | 'number'
  | 'boolean'
  | 'object'
  | 'array'
  | 'code'
  | 'file'
  | 'execution-result'
  | 'event';

export type PortDataType = BuiltInPortDataType | `custom:${string}`;

export interface PortDefinition {
  portId: string;
  name: string;
  description: string;
  direction: PortDirection;
  dataType: PortDataType;
  required: boolean;
  multipleConnections: boolean;
  enabled: boolean;
}

export type ConnectionNodeKind = 'widget' | 'transform' | 'logic' | 'utility';

export type TransformNodeKind =
  | 'string-to-number'
  | 'number-to-string'
  | 'object-to-json'
  | 'json-to-object'
  | 'array-filter'
  | 'array-map'
  | 'boolean-condition'
  | 'custom-transformer';

export type LogicNodeKind =
  | 'if'
  | 'else'
  | 'switch'
  | 'and'
  | 'or'
  | 'not'
  | 'compare'
  | 'filter';

export type UtilityNodeKind = 'notification' | 'error-viewer';

export type ConnectionEventType =
  | 'file.changed'
  | 'file.saved'
  | 'editor.selectionChanged'
  | 'editor.contentChanged'
  | 'execution.started'
  | 'execution.completed'
  | 'execution.failed'
  | 'test.completed'
  | 'test.failed'
  | 'widget.created'
  | 'widget.deleted'
  | 'workspace.changed';

export interface ConnectionNode {
  nodeId: string;
  kind: ConnectionNodeKind;
  widgetId?: string;
  widgetType?: WidgetTypeId;
  subKind?: TransformNodeKind | LogicNodeKind | UtilityNodeKind;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  disabled?: boolean;
  config: Record<string, unknown>;
  ports: PortDefinition[];
}

export interface ConnectionMetadata {
  label?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
  lastTriggeredAt?: number;
  triggerCount?: number;
  lastError?: string | null;
  lastPayloadSummary?: string;
}

export interface WidgetConnection {
  connectionId: string;
  sourceNodeId: string;
  sourceWidgetId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetWidgetId: string;
  targetPortId: string;
  enabled: boolean;
  paused?: boolean;
  metadata: ConnectionMetadata;
}

export interface ConnectionEvent {
  eventId: string;
  type: ConnectionEventType;
  sourceNodeId: string;
  sourceWidgetId: string;
  sourcePortId?: string;
  timestamp: number;
  depth: number;
  visitedNodeIds: string[];
  visitedConnectionIds: string[];
  payload: unknown;
}

export interface ConnectionErrorRecord {
  id: string;
  timestamp: number;
  connectionId?: string;
  nodeId?: string;
  code: string;
  message: string;
}

export interface ConnectionExecutionLogEntry {
  id: string;
  timestamp: number;
  connectionId?: string;
  sourceNodeId: string;
  targetNodeId?: string;
  eventType?: ConnectionEventType;
  portId: string;
  status: 'delivered' | 'filtered' | 'blocked' | 'error';
  summary: string;
}

export interface ConnectionViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface ProjectConnectionGraph {
  version: 1;
  nodes: ConnectionNode[];
  connections: WidgetConnection[];
  viewport: ConnectionViewport;
  customDataTypes: string[];
  allowControlledCycles: boolean;
  maxCycleIterations: number;
  maxHopsPerEvent: number;
  savedAt: number;
}

export interface ConnectionTemplateNodeSpec {
  key: string;
  kind: ConnectionNodeKind;
  widgetType?: WidgetTypeId;
  subKind?: TransformNodeKind | LogicNodeKind | UtilityNodeKind;
  title: string;
  x: number;
  y: number;
  config?: Record<string, unknown>;
}

export interface ConnectionTemplateLinkSpec {
  sourceKey: string;
  sourcePortId: string;
  targetKey: string;
  targetPortId: string;
  label?: string;
}

export interface ConnectionTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  isBuiltin: boolean;
  requiredWidgetTypes: WidgetTypeId[];
  nodes: ConnectionTemplateNodeSpec[];
  connections: ConnectionTemplateLinkSpec[];
  createdAt: number;
  updatedAt: number;
}

export interface GlobalSettings {
  theme: ThemeId;
  installedThemeIds: string[];
  favoriteThemeIds: string[];
  customThemes: ThemeDefinition[];
  communityThemes: ThemeDefinition[];
  appearance: AppearanceOverrides;
  fileExplorerMode: FileExplorerMode;
  editorFontFamily: string;
  editorFontSize: number;
  editorLineHeight: number;
  editorMinimap: boolean;
  editorWordWrap: boolean;
  editorTabSize: number;
  editorLineNumbers: boolean;
  editorHighlightActiveLine: boolean;
  editorAutoIndent: boolean;
  editorBracketMatching: boolean;
  defaultLayoutPreset: DefaultLayoutPreset;
  defaultLayoutId?: string;
  defaultWidgetRowHeight: number;
  sidebarDefaultExpanded: boolean;
  activityBarVisible: boolean;
  statusBarVisible: boolean;
  sidePanelOpen: boolean;
  sidePanelPinned: boolean;
  sidePanelAutoHide: boolean;
  sidePanelWidth: number;
  activeActivitySection: ActivitySectionId;
  defaultPanelHeaderMode: PanelHeaderMode;
  workspaceEditMode: boolean;
  customLayouts: SavedLayoutDefinition[];
  favoriteLayoutIds: string[];
  recentLayoutIds: string[];
  widgetUsageCounts: Record<string, number>;
  customWidgetDefs: CustomWidgetDefinition[];
  aiIncludeSurroundingContext: boolean;
  aiRequireReviewConfirm: boolean;
  startupScreen: StartupScreen;
  lastActiveProjectId: string | null;
  autoSaveLayout: boolean;
  defaultCppStandard: CppStandard;
  defaultCompilerOptions: string;
  defaultExecutionTimeoutSec: number;
  defaultStdin: string;
  autoSaveEnabled: boolean;
  autoSaveIntervalSec: number;
  shortcuts: ShortcutBindingMap;
  favoriteWidgetIds: WidgetTypeId[];
  recentCommands: string[];
  widgetAddOrder: WidgetTypeId[];
  connectionTemplates?: ConnectionTemplate[];
}

export interface BackupPayload {
  app: 'YuzuCode';
  version: 1 | 2 | 3;
  exportedAt: number;
  settings: GlobalSettings;
  projects: ProjectData[];
}
