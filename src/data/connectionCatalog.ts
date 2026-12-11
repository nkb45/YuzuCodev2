import {
  BuiltInPortDataType,
  ConnectionTemplate,
  LogicNodeKind,
  PortDataType,
  PortDefinition,
  TransformNodeKind,
  UtilityNodeKind,
  WidgetTypeId,
} from '../types';

export interface PortTypeVisualMeta {
  type: BuiltInPortDataType;
  label: string;
  shortTag: string;
  color: string;
  description: string;
}

export const PORT_TYPE_META: Record<BuiltInPortDataType, PortTypeVisualMeta> = {
  any: {
    type: 'any',
    label: 'Any',
    shortTag: 'ANY',
    color: '#6B7280',
    description: 'Universal wildcard type compatible with all port types.',
  },
  string: {
    type: 'string',
    label: 'String',
    shortTag: 'STR',
    color: '#0369A1',
    description: 'UTF-8 text string payload.',
  },
  number: {
    type: 'number',
    label: 'Number',
    shortTag: 'NUM',
    color: '#7C3AED',
    description: 'Numeric scalar value.',
  },
  boolean: {
    type: 'boolean',
    label: 'Boolean',
    shortTag: 'BOOL',
    color: '#0D9488',
    description: 'True / false condition flag.',
  },
  object: {
    type: 'object',
    label: 'Object',
    shortTag: 'OBJ',
    color: '#B45309',
    description: 'Structured JSON key-value record.',
  },
  array: {
    type: 'array',
    label: 'Array',
    shortTag: 'ARR',
    color: '#C2410C',
    description: 'Ordered list of items (e.g. test results or symbols).',
  },
  code: {
    type: 'code',
    label: 'Code',
    shortTag: 'CODE',
    color: '#D97706',
    description: 'C++ or source code buffer.',
  },
  file: {
    type: 'file',
    label: 'File',
    shortTag: 'FILE',
    color: '#2563EB',
    description: 'Project file descriptor ({ id, name, content }).',
  },
  'execution-result': {
    type: 'execution-result',
    label: 'Execution Result',
    shortTag: 'EXEC',
    color: '#15803D',
    description: 'Compiler / runtime execution output record.',
  },
  event: {
    type: 'event',
    label: 'Event',
    shortTag: 'EVT',
    color: '#DC2626',
    description: 'Discrete IDE lifecycle or user action trigger.',
  },
};

export function getPortTypeMeta(dataType: PortDataType): {
  label: string;
  shortTag: string;
  color: string;
  description: string;
} {
  if (dataType.startsWith('custom:')) {
    const customName = dataType.slice('custom:'.length) || 'Custom';
    return {
      label: customName,
      shortTag: customName.slice(0, 4).toUpperCase(),
      color: '#9333EA',
      description: `User-defined custom data type "${customName}".`,
    };
  }
  const meta = PORT_TYPE_META[dataType as BuiltInPortDataType];
  return meta || PORT_TYPE_META.any;
}

function makePort(
  portId: string,
  name: string,
  direction: 'input' | 'output',
  dataType: PortDataType,
  description: string,
  opts?: { required?: boolean; multipleConnections?: boolean; enabled?: boolean }
): PortDefinition {
  return {
    portId,
    name,
    description,
    direction,
    dataType,
    required: opts?.required ?? false,
    multipleConnections: opts?.multipleConnections ?? true,
    enabled: opts?.enabled ?? true,
  };
}

export function getDefaultPortsForWidgetType(type: WidgetTypeId): PortDefinition[] {
  switch (type) {
    case 'code-editor':
      return [
        makePort('open-file', 'Open File', 'input', 'file', 'Open the received project file in this Code Editor.', {
          multipleConnections: true,
        }),
        makePort('set-code', 'Set Code', 'input', 'code', 'Update or insert C++ source code in the active tab.'),
        makePort('trigger-format', 'Format Trigger', 'input', 'event', 'Format active C++ file when triggered.'),
        makePort('code', 'Code Output', 'output', 'code', 'Current source code content of the active editor file.'),
        makePort('selection', 'Selected Text', 'output', 'string', 'Currently selected code text.'),
        makePort('on-content-changed', 'Content Changed', 'output', 'event', 'Fires on editor.contentChanged.'),
        makePort('on-selection-changed', 'Selection Changed', 'output', 'event', 'Fires on editor.selectionChanged.'),
        makePort('on-file-saved', 'File Saved', 'output', 'event', 'Fires on file.saved.'),
      ];

    case 'file-explorer':
      return [
        makePort('select-file', 'Select File', 'input', 'file', 'Select and focus a file in File Explorer.'),
        makePort('selected-file', 'Selected File', 'output', 'file', 'Currently selected project file descriptor.'),
        makePort('on-file-changed', 'File Changed', 'output', 'event', 'Fires on file.changed when file changes or selection switches.'),
      ];

    case 'compiler-settings':
      return [
        makePort('code', 'Code Input', 'input', 'code', 'Source code input for compilation or execution.'),
        makePort('stdin', 'Stdin Override', 'input', 'string', 'Standard input text passed when running.'),
        makePort('compile-trigger', 'Compile Trigger', 'input', 'event', 'Run compile-only check via Judge0 backend.'),
        makePort('run-trigger', 'Run Trigger', 'input', 'event', 'Compile and execute active code via Judge0 backend.'),
        makePort('execution-result', 'Execution Result', 'output', 'execution-result', 'Full compiler/runtime execution record.'),
        makePort('stdout', 'Stdout', 'output', 'string', 'Program standard output string.'),
        makePort('stderr', 'Stderr / Compile Error', 'output', 'string', 'Compiler diagnostics or runtime stderr text.'),
        makePort('on-execution-started', 'Execution Started', 'output', 'event', 'Fires on execution.started.'),
        makePort('on-execution-completed', 'Execution Completed', 'output', 'event', 'Fires on execution.completed.'),
        makePort('on-execution-failed', 'Execution Failed', 'output', 'event', 'Fires on execution.failed.'),
      ];

    case 'stdin-input':
      return [
        makePort('set-stdin', 'Set Stdin', 'input', 'string', 'Replace project standard input buffer.'),
        makePort('stdin', 'Stdin Text', 'output', 'string', 'Current standard input string.'),
      ];

    case 'stdout-output':
      return [
        makePort('stdout', 'Stdout Input', 'input', 'string', 'Display text in Stdout Output.'),
        makePort('execution-result', 'Execution Result', 'input', 'execution-result', 'Update display from execution record.'),
        makePort('stdout', 'Stdout Text', 'output', 'string', 'Latest captured standard output.'),
      ];

    case 'terminal':
      return [
        makePort('run-trigger', 'Run Trigger', 'input', 'event', 'Run active C++ file from Terminal workflow.'),
        makePort('log', 'Log Entry', 'input', 'any', 'Append any value or event message into terminal buffer.'),
        makePort('command', 'Command', 'input', 'string', 'Execute a yuzu CLI command string.'),
        makePort('execution-result', 'Execution Result', 'output', 'execution-result', 'Execution record from terminal run.'),
        makePort('stdout', 'Stdout', 'output', 'string', 'Latest terminal execution stdout.'),
        makePort('on-execution-completed', 'Execution Completed', 'output', 'event', 'Fires after terminal execution completes.'),
      ];

    case 'test-case-manager':
      return [
        makePort('run-tests-trigger', 'Run All Tests', 'input', 'event', 'Execute all project test cases automatically.'),
        makePort('execution-result', 'Execution Input', 'input', 'execution-result', 'Trigger test run when prior build/run succeeds.'),
        makePort('test-results', 'Test Results', 'output', 'array', 'Array of per-test-case Judge0 results.'),
        makePort('verdict-summary', 'Verdict Summary', 'output', 'object', 'Summary object ({ overallVerdict, passed, total, maxTimeMs }).'),
        makePort('on-test-completed', 'Test Completed', 'output', 'event', 'Fires on test.completed.'),
        makePort('on-test-failed', 'Test Failed', 'output', 'event', 'Fires on test.failed.'),
      ];

    case 'test-results':
      return [
        makePort('test-results', 'Test Results Input', 'input', 'array', 'Receive test case results array.'),
        makePort('test-results', 'Test Results', 'output', 'array', 'Current project test results array.'),
        makePort('overall-verdict', 'Overall Verdict', 'output', 'string', 'Aggregated verdict string (AC, WA, TLE, RE, CE).'),
        makePort('failed-count', 'Failed Count', 'output', 'number', 'Number of non-AC test cases.'),
      ];

    case 'verdict':
      return [
        makePort('test-results', 'Test Results Input', 'input', 'array', 'Update verdict widget from test results array.'),
        makePort('verdict-data', 'Verdict Input', 'input', 'any', 'Receive verdict status string or summary object.'),
        makePort('overall-verdict', 'Overall Verdict', 'output', 'string', 'Aggregated verdict string (AC / WA / TLE / RE / CE).'),
        makePort('is-ac', 'Is Accepted', 'output', 'boolean', 'True when all test cases are AC.'),
      ];

    case 'output-diff':
      return [
        makePort('test-results', 'Test Results Input', 'input', 'array', 'Inspect diff for failed test cases.'),
        makePort('execution-result', 'Execution Result', 'input', 'execution-result', 'Inspect output from execution record.'),
        makePort('diff-summary', 'Diff Summary', 'output', 'string', 'Formatted mismatch summary text.'),
      ];

    case 'debug-information':
      return [
        makePort('execution-result', 'Execution Result', 'input', 'execution-result', 'Inspect diagnostics and compiler errors.'),
        makePort('error-text', 'Error Text', 'input', 'string', 'Display incoming error text.'),
        makePort('error-text', 'Diagnostics Output', 'output', 'string', 'Combined compile output and stderr diagnostics.'),
        makePort('has-error', 'Has Error', 'output', 'boolean', 'True when compilation or runtime error occurred.'),
        makePort('on-execution-failed', 'Execution Failed', 'output', 'event', 'Fires when compilation or runtime fails.'),
      ];

    case 'runtime-memory':
      return [
        makePort('execution-result', 'Execution Result', 'input', 'execution-result', 'Update runtime and memory telemetry.'),
        makePort('time-ms', 'Execution Time (ms)', 'output', 'number', 'Execution duration in milliseconds.'),
        makePort('memory-kb', 'Memory (KB)', 'output', 'number', 'Peak memory footprint in KB.'),
      ];

    case 'execution-history':
      return [
        makePort('execution-result', 'Record Execution', 'input', 'execution-result', 'Execution record input.'),
        makePort('latest-execution', 'Latest Execution', 'output', 'execution-result', 'Most recent execution record.'),
        makePort('history', 'History Array', 'output', 'array', 'Array of historical execution records.'),
      ];

    case 'ai-assistant':
      return [
        makePort('prompt', 'Prompt Input', 'input', 'string', 'Send a question or analysis prompt to AI Assistant.'),
        makePort('code', 'Code Context', 'input', 'code', 'Provide C++ source code context to AI Assistant.'),
        makePort('execution-result', 'Error / Execution Input', 'input', 'execution-result', 'Analyze compiler/runtime error automatically with Gemini AI.'),
        makePort('trigger-debug', 'Trigger Debug Analysis', 'input', 'event', 'Trigger AI debugging analysis on active code and latest error.'),
        makePort('ai-response', 'AI Response', 'output', 'string', 'Latest response text produced by AI Assistant.'),
        makePort('proposed-code', 'Proposed Code', 'output', 'code', 'Latest C++ code block proposed by AI.'),
      ];

    case 'code-outline':
      return [
        makePort('code', 'Code Input', 'input', 'code', 'Parse C++ symbols from incoming code.'),
        makePort('file', 'File Input', 'input', 'file', 'Update outline from incoming file.'),
        makePort('symbols', 'Symbols Array', 'output', 'array', 'Detected functions, structs, and namespaces.'),
        makePort('symbol-count', 'Symbol Count', 'output', 'number', 'Number of symbols in current file.'),
      ];

    case 'char-line-counter':
      return [
        makePort('text', 'Text Input', 'input', 'string', 'Compute character and line metrics for incoming text.'),
        makePort('code', 'Code Input', 'input', 'code', 'Compute metrics for incoming source code.'),
        makePort('char-count', 'Character Count', 'output', 'number', 'Total characters in inspected text.'),
        makePort('line-count', 'Line Count', 'output', 'number', 'Total lines in inspected text.'),
        makePort('metrics', 'Metrics Object', 'output', 'object', 'Full { chars, words, lines, bytes } summary object.'),
      ];

    case 'diff-viewer':
      return [
        makePort('left-file', 'File Input', 'input', 'file', 'Select primary file for diff comparison.'),
        makePort('right-text', 'Compare Text', 'input', 'string', 'Set right-hand text buffer to compare.'),
        makePort('code', 'Compare Code', 'input', 'code', 'Set right-hand code buffer to compare.'),
        makePort('diff-stats', 'Diff Stats', 'output', 'object', 'Comparison diff statistics.'),
      ];

    case 'notepad':
    case 'markdown-editor':
    case 'study-notes':
      return [
        makePort('text', 'Append / Set Text', 'input', 'string', 'Write or append incoming text into this note widget.'),
        makePort('any-log', 'Log Any Payload', 'input', 'any', 'Format any incoming value into this note widget.'),
        makePort('text', 'Note Content', 'output', 'string', 'Current text inside this widget.'),
      ];

    case 'markdown-preview':
      return [
        makePort('text', 'Markdown Input', 'input', 'string', 'Render incoming Markdown text in live preview.'),
        makePort('text', 'Markdown Text', 'output', 'string', 'Current shared Markdown document text.'),
      ];

    case 'todo-list':
      return [
        makePort('add-todo', 'Add TODO Text', 'input', 'string', 'Create a new TODO item from incoming text.'),
        makePort('todos', 'TODO Items', 'output', 'array', 'List of current project TODO items.'),
      ];

    case 'code-snippets':
    case 'algorithm-templates':
      return [
        makePort('insert-trigger', 'Filter / Query', 'input', 'string', 'Filter snippets or templates.'),
        makePort('code', 'Selected Snippet Code', 'output', 'code', 'C++ code of selected snippet or template.'),
      ];

    case 'random-test':
      return [
        makePort('generate-trigger', 'Generate Trigger', 'input', 'event', 'Generate a fresh random test input.'),
        makePort('generated-input', 'Generated Input', 'output', 'string', 'Generated random stdin text.'),
      ];

    case 'stress-test':
      return [
        makePort('run-trigger', 'Run Stress Test', 'input', 'event', 'Start stress test comparison.'),
        makePort('counterexample', 'Counterexample Input', 'output', 'string', 'Failing counterexample input if found.'),
        makePort('status', 'Status', 'output', 'string', 'Latest stress test status message.'),
      ];

    case 'calculator':
      return [
        makePort('expression', 'Expression', 'input', 'string', 'Evaluate math expression string.'),
        makePort('result', 'Result Number', 'output', 'number', 'Evaluated numeric result.'),
        makePort('result-text', 'Result Text', 'output', 'string', 'Formatted calculation result.'),
      ];

    case 'problem-manager':
      return [
        makePort('select-problem', 'Problem ID', 'input', 'string', 'Switch active problem.'),
        makePort('active-problem', 'Active Problem', 'output', 'object', 'Active competitive problem definition.'),
        makePort('code-file', 'Problem Code File', 'output', 'file', 'Linked source file of active problem.'),
      ];

    case 'git-client':
      return [
        makePort('refresh-trigger', 'Refresh Status', 'input', 'event', 'Refresh Git repository status.'),
        makePort('changed-files', 'Changed Files', 'output', 'array', 'Modified files tracked in workspace.'),
      ];

    case 'global-search':
      return [
        makePort('query', 'Search Query', 'input', 'string', 'Run global project search with incoming query.'),
        makePort('matches', 'Search Matches', 'output', 'array', 'Matching file & line results.'),
      ];

    default:
      return [
        makePort('input', 'Data Input', 'input', 'any', 'Accepts any incoming payload.'),
        makePort('trigger', 'Event Trigger', 'input', 'event', 'Accepts any lifecycle event.'),
        makePort('output', 'Data Output', 'output', 'any', 'Emits widget payload.'),
      ];
  }
}

export interface TransformCatalogEntry {
  kind: TransformNodeKind;
  name: string;
  description: string;
  defaultConfig: Record<string, unknown>;
}

export const TRANSFORM_NODE_CATALOG: TransformCatalogEntry[] = [
  {
    kind: 'string-to-number',
    name: 'String to Number',
    description: 'Parse a string (or trimmed numeric substring) into a finite number.',
    defaultConfig: { fallback: 0, trim: true },
  },
  {
    kind: 'number-to-string',
    name: 'Number to String',
    description: 'Format a numeric value as a string with optional prefix/suffix/precision.',
    defaultConfig: { precision: -1, prefix: '', suffix: '' },
  },
  {
    kind: 'object-to-json',
    name: 'Object to JSON',
    description: 'Serialize an object, array, or execution result into formatted JSON text.',
    defaultConfig: { pretty: true },
  },
  {
    kind: 'json-to-object',
    name: 'JSON to Object',
    description: 'Safely parse a JSON string into an object.',
    defaultConfig: { fallbackObject: {} },
  },
  {
    kind: 'array-filter',
    name: 'Array Filter',
    description: 'Filter array items by field comparison (e.g., verdict != AC).',
    defaultConfig: { field: 'verdict', operator: '!=', value: 'AC' },
  },
  {
    kind: 'array-map',
    name: 'Array Map',
    description: 'Extract a field or format each item in an array.',
    defaultConfig: { field: 'testCaseName', template: '{{item}}' },
  },
  {
    kind: 'boolean-condition',
    name: 'Boolean Condition',
    description: 'Evaluate truthiness, non-empty, contains, or regex check to boolean.',
    defaultConfig: { mode: 'truthy', pattern: '' },
  },
  {
    kind: 'custom-transformer',
    name: 'Custom Transformer',
    description: 'Safe declarative transform pipeline (get:path, template:{{input}}, trim, upper, lower, length, math:expr).',
    defaultConfig: { expression: 'template:{{input}}' },
  },
];

export function getDefaultPortsForTransform(kind: TransformNodeKind): PortDefinition[] {
  switch (kind) {
    case 'string-to-number':
      return [
        makePort('in', 'String Input', 'input', 'string', 'String to parse as number.', { required: true }),
        makePort('out', 'Number Output', 'output', 'number', 'Parsed finite number.'),
        makePort('valid', 'Is Valid Number', 'output', 'boolean', 'True if parsing succeeded.'),
      ];
    case 'number-to-string':
      return [
        makePort('in', 'Number Input', 'input', 'number', 'Number to convert into string.', { required: true }),
        makePort('out', 'String Output', 'output', 'string', 'Formatted string.'),
      ];
    case 'object-to-json':
      return [
        makePort('in', 'Object / Data', 'input', 'any', 'Object, array, or record to serialize as JSON.', { required: true }),
        makePort('out', 'JSON String', 'output', 'string', 'Serialized JSON text.'),
      ];
    case 'json-to-object':
      return [
        makePort('in', 'JSON String', 'input', 'string', 'JSON string to parse.', { required: true }),
        makePort('out', 'Object Output', 'output', 'object', 'Parsed JSON object.'),
        makePort('valid', 'Valid JSON', 'output', 'boolean', 'True when JSON parsed without errors.'),
      ];
    case 'array-filter':
      return [
        makePort('in', 'Array Input', 'input', 'array', 'Array of records or primitives to filter.', { required: true }),
        makePort('out', 'Filtered Array', 'output', 'array', 'Items matching filter criteria.'),
        makePort('count', 'Match Count', 'output', 'number', 'Number of matching items.'),
      ];
    case 'array-map':
      return [
        makePort('in', 'Array Input', 'input', 'array', 'Array to transform element-by-element.', { required: true }),
        makePort('out', 'Mapped Array', 'output', 'array', 'Transformed array items.'),
        makePort('joined', 'Joined Text', 'output', 'string', 'Newline-joined string representation.'),
      ];
    case 'boolean-condition':
      return [
        makePort('in', 'Value Input', 'input', 'any', 'Incoming value to evaluate.', { required: true }),
        makePort('out', 'Boolean Result', 'output', 'boolean', 'Evaluated true/false boolean.'),
      ];
    case 'custom-transformer':
      return [
        makePort('in', 'Input', 'input', 'any', 'Input value available as {{input}} or field paths.', { required: true }),
        makePort('out', 'Transformed Output', 'output', 'any', 'Result produced by safe custom transformer.'),
      ];
  }
}

export interface LogicCatalogEntry {
  kind: LogicNodeKind;
  name: string;
  description: string;
  defaultConfig: Record<string, unknown>;
}

export const LOGIC_NODE_CATALOG: LogicCatalogEntry[] = [
  {
    kind: 'if',
    name: 'IF',
    description: 'Branch payload to True Branch or False Branch depending on condition.',
    defaultConfig: { conditionSource: 'input' },
  },
  {
    kind: 'else',
    name: 'ELSE',
    description: 'Forwards payload when condition is false (fallback branch).',
    defaultConfig: {},
  },
  {
    kind: 'switch',
    name: 'Switch',
    description: 'Route incoming payload to Case A, Case B, or Default based on field/value match.',
    defaultConfig: { field: '', caseA: 'AC', caseB: 'WA' },
  },
  {
    kind: 'and',
    name: 'AND',
    description: 'Outputs true only when both Input A and Input B evaluate to true.',
    defaultConfig: {},
  },
  {
    kind: 'or',
    name: 'OR',
    description: 'Outputs true when either Input A or Input B evaluates to true.',
    defaultConfig: {},
  },
  {
    kind: 'not',
    name: 'NOT',
    description: 'Inverts an incoming boolean condition.',
    defaultConfig: {},
  },
  {
    kind: 'compare',
    name: 'Compare',
    description: 'Compare incoming value (or object field) against target value (==, !=, >, <, contains, regex).',
    defaultConfig: { field: '', operator: '==', targetValue: 'AC' },
  },
  {
    kind: 'filter',
    name: 'Filter',
    description: 'Allow payload through only when predicate evaluates to true.',
    defaultConfig: { field: '', operator: '!=', targetValue: '' },
  },
];

export function getDefaultPortsForLogic(kind: LogicNodeKind): PortDefinition[] {
  switch (kind) {
    case 'if':
      return [
        makePort('condition', 'Condition', 'input', 'boolean', 'Boolean test deciding which branch fires.'),
        makePort('payload', 'Payload', 'input', 'any', 'Optional data forwarded onto the chosen branch.'),
        makePort('true', 'True Branch', 'output', 'any', 'Emits payload (or true) when condition is true.'),
        makePort('false', 'False Branch', 'output', 'any', 'Emits payload (or false) when condition is false.'),
        makePort('event-true', 'On True (Event)', 'output', 'event', 'Discrete event emitted on true branch.'),
        makePort('event-false', 'On False (Event)', 'output', 'event', 'Discrete event emitted on false branch.'),
      ];
    case 'else':
      return [
        makePort('condition', 'Condition', 'input', 'boolean', 'Emits only when false.'),
        makePort('payload', 'Payload', 'input', 'any', 'Fallback data to forward when condition is false.'),
        makePort('out', 'Else Output', 'output', 'any', 'Forwarded payload when condition is false.'),
      ];
    case 'switch':
      return [
        makePort('in', 'Value / Object', 'input', 'any', 'Value or object to route by case.', { required: true }),
        makePort('case-a', 'Case A Match', 'output', 'any', 'Emits when value matches Case A.'),
        makePort('case-b', 'Case B Match', 'output', 'any', 'Emits when value matches Case B.'),
        makePort('default', 'Default', 'output', 'any', 'Emits when neither Case A nor Case B matches.'),
      ];
    case 'and':
    case 'or':
      return [
        makePort('a', 'Input A', 'input', 'boolean', 'First boolean input.', { required: true }),
        makePort('b', 'Input B', 'input', 'boolean', 'Second boolean input.', { required: true }),
        makePort('result', 'Boolean Result', 'output', 'boolean', `Logical ${kind.toUpperCase()} result.`),
      ];
    case 'not':
      return [
        makePort('in', 'Boolean Input', 'input', 'boolean', 'Boolean input to negate.', { required: true }),
        makePort('out', 'Negated Output', 'output', 'boolean', 'Negated boolean value.'),
      ];
    case 'compare':
      return [
        makePort('a', 'Value A', 'input', 'any', 'Incoming value or object to compare.', { required: true }),
        makePort('b', 'Value B (Optional)', 'input', 'any', 'Optional dynamic comparison value overriding configured target.'),
        makePort('result', 'Match (Boolean)', 'output', 'boolean', 'True if comparison passes.'),
        makePort('payload', 'Pass-Through Value', 'output', 'any', 'Original Value A forwarded along with comparison.'),
      ];
    case 'filter':
      return [
        makePort('in', 'Payload Input', 'input', 'any', 'Incoming payload to conditionally forward.', { required: true }),
        makePort('out', 'Passed Payload', 'output', 'any', 'Forwarded only if predicate passes.'),
        makePort('passed', 'Passed (Boolean)', 'output', 'boolean', 'True if predicate matched.'),
      ];
  }
}

export interface UtilityCatalogEntry {
  kind: UtilityNodeKind;
  name: string;
  description: string;
  defaultConfig: Record<string, unknown>;
}

export const UTILITY_NODE_CATALOG: UtilityCatalogEntry[] = [
  {
    kind: 'notification',
    name: 'Notification',
    description: 'Display an IDE toast notification (Success, Info, or Error) when triggered.',
    defaultConfig: { tone: 'ok', messageTemplate: 'Workflow succeeded: {{input}}' },
  },
  {
    kind: 'error-viewer',
    name: 'Error Viewer',
    description: 'Capture and surface workflow errors, WA mismatches, or compiler diagnostics.',
    defaultConfig: { title: 'Workflow Error Alert' },
  },
];

export function getDefaultPortsForUtility(kind: UtilityNodeKind): PortDefinition[] {
  switch (kind) {
    case 'notification':
      return [
        makePort('trigger', 'Trigger / Message', 'input', 'any', 'Show notification when triggered with data or event.'),
        makePort('done', 'Notified', 'output', 'event', 'Fires after notification is displayed.'),
      ];
    case 'error-viewer':
      return [
        makePort('error', 'Error Payload', 'input', 'any', 'Record error details in connection error viewer & alert.'),
        makePort('message', 'Error Message', 'output', 'string', 'Formatted error text.'),
      ];
  }
}

/* ------------------------------------------------------------------ */
/* 5 Built-in Connection Templates                                    */
/* ------------------------------------------------------------------ */

export const INITIAL_CONNECTION_TEMPLATES: ConnectionTemplate[] = [
  {
    id: 'tpl-auto-compile',
    name: 'Auto Compile Workflow',
    description: 'Automatically compile C++ code via Compiler Settings when Code Editor content changes, routing output to Stdout & Debug Information.',
    category: 'Build & Execution',
    isBuiltin: true,
    requiredWidgetTypes: ['code-editor', 'compiler-settings', 'stdout-output', 'debug-information'],
    nodes: [
      { key: 'editor', kind: 'widget', widgetType: 'code-editor', title: 'Code Editor', x: 60, y: 80 },
      { key: 'compiler', kind: 'widget', widgetType: 'compiler-settings', title: 'Compiler Settings', x: 400, y: 80 },
      { key: 'stdout', kind: 'widget', widgetType: 'stdout-output', title: 'Stdout Output', x: 740, y: 40 },
      { key: 'debug', kind: 'widget', widgetType: 'debug-information', title: 'Debug Information', x: 740, y: 240 },
    ],
    connections: [
      { sourceKey: 'editor', sourcePortId: 'code', targetKey: 'compiler', targetPortId: 'code', label: 'Code -> Compiler' },
      { sourceKey: 'editor', sourcePortId: 'on-content-changed', targetKey: 'compiler', targetPortId: 'compile-trigger', label: 'Auto Compile' },
      { sourceKey: 'compiler', sourcePortId: 'execution-result', targetKey: 'stdout', targetPortId: 'execution-result', label: 'Result -> Stdout' },
      { sourceKey: 'compiler', sourcePortId: 'execution-result', targetKey: 'debug', targetPortId: 'execution-result', label: 'Result -> Diagnostics' },
    ],
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'tpl-auto-test',
    name: 'Auto Test Workflow',
    description: 'Run test cases automatically after execution, compare Verdict against AC, and branch to Success Notification or Error Viewer.',
    category: 'Competitive Programming',
    isBuiltin: true,
    requiredWidgetTypes: ['compiler-settings', 'test-case-manager', 'verdict'],
    nodes: [
      { key: 'compiler', kind: 'widget', widgetType: 'compiler-settings', title: 'Compiler Settings', x: 40, y: 120 },
      { key: 'tests', kind: 'widget', widgetType: 'test-case-manager', title: 'Test Case Manager', x: 350, y: 120 },
      { key: 'verdict', kind: 'widget', widgetType: 'verdict', title: 'Verdict', x: 660, y: 60 },
      {
        key: 'cmp',
        kind: 'logic',
        subKind: 'compare',
        title: 'Compare == AC',
        x: 660,
        y: 230,
        config: { field: '', operator: '==', targetValue: 'AC' },
      },
      { key: 'ifAc', kind: 'logic', subKind: 'if', title: 'IF (AC)', x: 940, y: 180 },
      {
        key: 'okToast',
        kind: 'utility',
        subKind: 'notification',
        title: 'Success Notification',
        x: 1220,
        y: 80,
        config: { tone: 'ok', messageTemplate: 'All test cases passed (AC)!' },
      },
      {
        key: 'errView',
        kind: 'utility',
        subKind: 'error-viewer',
        title: 'Error Viewer',
        x: 1220,
        y: 280,
        config: { title: 'Test Case Mismatch (WA/RE/TLE)' },
      },
    ],
    connections: [
      { sourceKey: 'compiler', sourcePortId: 'execution-result', targetKey: 'tests', targetPortId: 'execution-result', label: 'Run Tests' },
      { sourceKey: 'tests', sourcePortId: 'test-results', targetKey: 'verdict', targetPortId: 'test-results', label: 'Results -> Verdict' },
      { sourceKey: 'verdict', sourcePortId: 'overall-verdict', targetKey: 'cmp', targetPortId: 'a', label: 'Verdict -> Compare' },
      { sourceKey: 'cmp', sourcePortId: 'result', targetKey: 'ifAc', targetPortId: 'condition', label: 'AC Check' },
      { sourceKey: 'tests', sourcePortId: 'verdict-summary', targetKey: 'ifAc', targetPortId: 'payload', label: 'Summary Payload' },
      { sourceKey: 'ifAc', sourcePortId: 'true', targetKey: 'okToast', targetPortId: 'trigger', label: 'If AC -> Notify' },
      { sourceKey: 'ifAc', sourcePortId: 'false', targetKey: 'errView', targetPortId: 'error', label: 'If Not AC -> Error' },
    ],
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'tpl-code-monitor',
    name: 'Code Change Monitor',
    description: 'Stream Code Editor changes to Code Outline and Character & Line Counter, notifying when code crosses threshold.',
    category: 'Monitoring',
    isBuiltin: true,
    requiredWidgetTypes: ['code-editor', 'code-outline', 'char-line-counter'],
    nodes: [
      { key: 'editor', kind: 'widget', widgetType: 'code-editor', title: 'Code Editor', x: 60, y: 120 },
      { key: 'outline', kind: 'widget', widgetType: 'code-outline', title: 'Code Outline', x: 400, y: 40 },
      { key: 'counter', kind: 'widget', widgetType: 'char-line-counter', title: 'Character & Line Counter', x: 400, y: 230 },
      {
        key: 'cmpLines',
        kind: 'logic',
        subKind: 'compare',
        title: 'Lines > 100',
        x: 720,
        y: 230,
        config: { field: '', operator: '>', targetValue: '100' },
      },
      { key: 'ifLong', kind: 'logic', subKind: 'if', title: 'IF Long File', x: 980, y: 230 },
      {
        key: 'notify',
        kind: 'utility',
        subKind: 'notification',
        title: 'Size Alert',
        x: 1240,
        y: 230,
        config: { tone: 'info', messageTemplate: 'Source file exceeded 100 lines.' },
      },
    ],
    connections: [
      { sourceKey: 'editor', sourcePortId: 'code', targetKey: 'outline', targetPortId: 'code', label: 'Code -> Outline' },
      { sourceKey: 'editor', sourcePortId: 'code', targetKey: 'counter', targetPortId: 'code', label: 'Code -> Counter' },
      { sourceKey: 'counter', sourcePortId: 'line-count', targetKey: 'cmpLines', targetPortId: 'a', label: 'Line Count' },
      { sourceKey: 'cmpLines', sourcePortId: 'result', targetKey: 'ifLong', targetPortId: 'condition' },
      { sourceKey: 'ifLong', sourcePortId: 'true', targetKey: 'notify', targetPortId: 'trigger' },
    ],
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'tpl-ai-error-analysis',
    name: 'AI Error Analysis Workflow',
    description: 'When execution fails in Debug Information, trigger AI Assistant debugging analysis and record notes in Notepad.',
    category: 'AI & Debugging',
    isBuiltin: true,
    requiredWidgetTypes: ['debug-information', 'ai-assistant', 'notepad'],
    nodes: [
      { key: 'debug', kind: 'widget', widgetType: 'debug-information', title: 'Debug Information', x: 60, y: 120 },
      { key: 'ifErr', kind: 'logic', subKind: 'if', title: 'IF Error', x: 370, y: 120 },
      { key: 'ai', kind: 'widget', widgetType: 'ai-assistant', title: 'AI Assistant', x: 680, y: 120 },
      { key: 'notepad', kind: 'widget', widgetType: 'notepad', title: 'Notepad', x: 1000, y: 120 },
    ],
    connections: [
      { sourceKey: 'debug', sourcePortId: 'has-error', targetKey: 'ifErr', targetPortId: 'condition', label: 'Has Error?' },
      { sourceKey: 'debug', sourcePortId: 'error-text', targetKey: 'ifErr', targetPortId: 'payload', label: 'Error Text' },
      { sourceKey: 'ifErr', sourcePortId: 'event-true', targetKey: 'ai', targetPortId: 'trigger-debug', label: 'Trigger AI Debug' },
      { sourceKey: 'ai', sourcePortId: 'ai-response', targetKey: 'notepad', targetPortId: 'text', label: 'Save AI Advice' },
    ],
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'tpl-file-sync',
    name: 'File Synchronization Workflow',
    description: 'Synchronize File Explorer selection into Code Editor and Diff Viewer, with toast feedback.',
    category: 'File Management',
    isBuiltin: true,
    requiredWidgetTypes: ['file-explorer', 'code-editor', 'diff-viewer'],
    nodes: [
      { key: 'explorer', kind: 'widget', widgetType: 'file-explorer', title: 'File Explorer', x: 60, y: 120 },
      { key: 'editor', kind: 'widget', widgetType: 'code-editor', title: 'Code Editor', x: 400, y: 60 },
      { key: 'diff', kind: 'widget', widgetType: 'diff-viewer', title: 'Diff Viewer', x: 400, y: 240 },
      {
        key: 'notify',
        kind: 'utility',
        subKind: 'notification',
        title: 'Sync Toast',
        x: 740,
        y: 150,
        config: { tone: 'info', messageTemplate: 'Synced file selection across workspace.' },
      },
    ],
    connections: [
      { sourceKey: 'explorer', sourcePortId: 'selected-file', targetKey: 'editor', targetPortId: 'open-file', label: 'Open Selected File' },
      { sourceKey: 'explorer', sourcePortId: 'selected-file', targetKey: 'diff', targetPortId: 'left-file', label: 'Compare File' },
      { sourceKey: 'explorer', sourcePortId: 'on-file-changed', targetKey: 'notify', targetPortId: 'trigger', label: 'Notify Sync' },
    ],
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
];
