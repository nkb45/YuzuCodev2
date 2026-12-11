import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ALGORITHM_TEMPLATES, getCatalogItem } from '../data/catalog';
import {
  CodeSnippet,
  ConnectionErrorRecord,
  ConnectionEventType,
  ConnectionExecutionLogEntry,
  ConnectionTemplate,
  CppStandard,
  ExecutionRecord,
  GlobalSettings,
  ProblemItem,
  ProjectConnectionGraph,
  ProjectData,
  SavedLayoutDefinition,
  StudyNote,
  TestCase,
  TodoItem,
  ThemeDefinition,
  WidgetInstance,
} from '../types';
import { createDefaultConnectionGraph } from '../utils/connectionEngine';
import {
  computeOutputDiff,
  evaluateMathExpression,
  generateRandomTestInput,
  packPanelsTightly,
  parseTerminalCommand,
  RandomInputKind,
  summarizeOverallVerdict,
} from '../utils/cppUtils';
import { serializeSnippetsJson, validateSnippetsImportJson } from '../utils/devUtils';
import { createId } from '../utils/storage';
import {
  AiAssistantWidget,
  CodeOutlineWidget,
  CustomUserWidget,
  DiffViewerWidget,
  GitClientWidget,
  GlobalSearchWidget,
  WidgetErrorBoundary,
} from './AdvancedWidgets';
import { CodeEditorPane, EditorRegisteredActions } from './CodeEditorPane';
import { ConnectionEditorView } from './ConnectionEditorView';
import { FileExplorerView } from './FileExplorerView';

export interface PendingAiSelectionInfo {
  fileId: string;
  fileName: string;
  selection: string;
  lineFrom: number;
  lineTo: number;
}

export interface IdeActionsContext {
  project: ProjectData;
  allProjects: ProjectData[];
  settings: GlobalSettings;
  isExecuting: boolean;
  executionPhase: 'idle' | 'compiling' | 'running';
  pendingAiSelection: PendingAiSelectionInfo | null;
  setPendingAiSelection: (sel: PendingAiSelectionInfo | null) => void;
  updateProject: (updater: (prev: ProjectData) => ProjectData) => void;
  updateWidgetState: (widgetId: string, statePatch: Record<string, unknown>) => void;
  updateGlobalSettings: (updater: (prev: GlobalSettings) => GlobalSettings) => void;
  runActiveCode: (customStdin?: string, compileOnly?: boolean) => Promise<ExecutionRecord | null>;
  runAllTestCases: (singleIndex?: number) => Promise<void>;
  runStressTest: (params: {
    bruteCode: string;
    trials: number;
    kind: RandomInputKind;
    count: number;
    minVal: number;
    maxVal: number;
  }) => Promise<{ status: string; counterexample?: string; mainOut?: string; bruteOut?: string }>;
  switchProject: (projectId: string) => void;
  openInNewEditorWidget: (fileId: string) => void;
  jumpToFileLine: (fileId: string, lineNumber: number) => void;
  applySavedLayout: (layout: SavedLayoutDefinition, preserveStates?: boolean) => void;
  createNewFile: (name: string) => { ok: boolean; error?: string };
  renameFile: (fileId: string, name: string) => { ok: boolean; error?: string };
  deleteFile: (fileId: string) => void;
  moveFileOrder: (fileId: string, dir: -1 | 1) => void;
  formatFileById: (fileId: string) => void;
  insertTextIntoActiveEditor: (text: string) => void;
  registerEditorActions: (widgetId: string, actions: EditorRegisteredActions) => void;
  onCursorPositionChange?: (line: number, col: number) => void;
  onSendSelectionToAi?: (info: PendingAiSelectionInfo) => void;
  openWidgetSettings: (widgetId: string) => void;
  duplicateWidget: (widgetId: string) => void;
  closeWidget: (widgetId: string) => void;
  activeThemeDef: ThemeDefinition;
  openThemeStore: () => void;
  openGlobalSettings: () => void;
  connectionNodeInputs: Record<string, Record<string, unknown>>;
  connectionNodeOutputs: Record<string, Record<string, unknown>>;
  connectionLogs: ConnectionExecutionLogEntry[];
  connectionErrors: ConnectionErrorRecord[];
  emitWidgetSignal: (
    widgetId: string,
    portId: string,
    payload: unknown,
    eventType?: ConnectionEventType
  ) => void;
  openConnectionEditor: () => void;
  onUpdateConnectionGraph: (nextGraph: ProjectConnectionGraph) => void;
  onTestConnectionNodeOutput: (nodeId: string, portId: string, samplePayload: unknown) => void;
  onApplyConnectionTemplate: (
    template: ConnectionTemplate,
    autoAddMissing: boolean,
    replaceExisting: boolean
  ) => void;
  onClearConnectionLogsAndErrors: () => void;
  onSaveProjectNow: () => void;
  onNotice: (kind: 'ok' | 'err', text: string) => void;
}

function VerdictBadge({ verdict }: { verdict: string }) {
  const styles: Record<string, { bg: string; fg: string }> = {
    AC: { bg: 'var(--yuzu-green-soft)', fg: 'var(--yuzu-green)' },
    WA: { bg: 'var(--yuzu-red-soft)', fg: 'var(--yuzu-red)' },
    TLE: { bg: 'var(--yuzu-accent-soft)', fg: 'var(--yuzu-accent)' },
    RE: { bg: 'var(--yuzu-red-soft)', fg: 'var(--yuzu-red)' },
    CE: { bg: 'var(--yuzu-red-soft)', fg: 'var(--yuzu-red)' },
    ERR: { bg: 'var(--yuzu-red-soft)', fg: 'var(--yuzu-red)' },
    PENDING: { bg: 'var(--yuzu-surface-alt)', fg: 'var(--yuzu-text-muted)' },
  };
  const st = styles[verdict] || styles.PENDING;
  return (
    <span
      className="px-2 py-0.5 rounded-none font-mono text-[11px] font-bold inline-block"
      style={{ backgroundColor: st.bg, color: st.fg }}
    >
      {verdict}
    </span>
  );
}

/* Safe React JSX Markdown Renderer (no dangerouslySetInnerHTML) */
function SafeMarkdownView({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  const renderInline = (text: string, keyPrefix: string) => {
    const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return (
          <code
            key={`${keyPrefix}-${idx}`}
            className="px-1 py-0.5 rounded-none font-mono text-[11px]"
            style={{ backgroundColor: 'var(--yuzu-surface-alt)' }}
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        return <strong key={`${keyPrefix}-${idx}`}>{part.slice(2, -2)}</strong>;
      }
      return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
    });
  };

  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      elements.push(
        <pre
          key={`code-${i}`}
          className="p-2.5 rounded-none border font-mono text-[11px] overflow-x-auto my-2"
          style={{ backgroundColor: 'var(--yuzu-surface-alt)', borderColor: 'var(--yuzu-border)' }}
        >
          {codeLines.join('\n')}
        </pre>
      );
      i++;
      continue;
    }
    if (line.startsWith('### ')) {
      elements.push(<h3 key={`h3-${i}`} className="font-display font-bold text-sm mt-2">{renderInline(line.slice(4), `h3-${i}`)}</h3>);
    } else if (line.startsWith('## ')) {
      elements.push(<h2 key={`h2-${i}`} className="font-display font-bold text-base mt-2">{renderInline(line.slice(3), `h2-${i}`)}</h2>);
    } else if (line.startsWith('# ')) {
      elements.push(<h1 key={`h1-${i}`} className="font-display font-bold text-lg mt-2">{renderInline(line.slice(2), `h1-${i}`)}</h1>);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      elements.push(<li key={`li-${i}`} className="ml-4 list-disc text-xs leading-relaxed">{renderInline(line.slice(2), `li-${i}`)}</li>);
    } else if (line.startsWith('> ')) {
      elements.push(
        <blockquote key={`bq-${i}`} className="pl-3 py-0.5 text-xs italic opacity-80 border-l-2" style={{ borderColor: 'var(--yuzu-accent)' }}>
          {renderInline(line.slice(2), `bq-${i}`)}
        </blockquote>
      );
    } else if (line.trim() === '---') {
      elements.push(<hr key={`hr-${i}`} className="my-2" style={{ borderColor: 'var(--yuzu-border)' }} />);
    } else if (line.trim() === '') {
      elements.push(<div key={`sp-${i}`} className="h-2" />);
    } else {
      elements.push(<p key={`p-${i}`} className="text-xs leading-relaxed">{renderInline(line, `p-${i}`)}</p>);
    }
    i++;
  }

  return <div className="space-y-1">{elements}</div>;
}

/* Hybrid Terminal Widget */
function TerminalWidget({ widget, ctx }: { widget: WidgetInstance; ctx: IdeActionsContext }) {
  const initialLines = Array.isArray(widget.state.lines)
    ? (widget.state.lines as Array<{ id: string; kind: 'cmd' | 'out' | 'err' | 'ok'; text: string }>)
    : [
        {
          id: 'welcome',
          kind: 'out' as const,
          text: 'YuzuCode Hybrid Terminal. Type "yuzu help" for available commands.',
        },
      ];

  const [lines, setLines] = useState(initialLines);
  const linesRef = React.useRef(initialLines);
  linesRef.current = lines;
  const [cmdInput, setCmdInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [histCursor, setHistCursor] = useState(-1);

  useEffect(() => {
    if (!Array.isArray(widget.state.lines)) return;
    const ext = widget.state.lines as Array<{ id: string; kind: 'cmd' | 'out' | 'err' | 'ok'; text: string }>;
    if (ext.length !== linesRef.current.length || ext[ext.length - 1]?.id !== linesRef.current[linesRef.current.length - 1]?.id) {
      linesRef.current = ext;
      setLines(ext);
    }
  }, [widget.state.lines]);

  const pushLines = (entries: Array<{ kind: 'cmd' | 'out' | 'err' | 'ok'; text: string }>) => {
    const next = [
      ...linesRef.current,
      ...entries.map((e) => ({ id: createId('term'), ...e })),
    ].slice(-200);
    linesRef.current = next;
    setLines(next);
    ctx.updateWidgetState(widget.id, { lines: next });
  };

  const executeTerminal = async () => {
    const raw = cmdInput;
    if (!raw.trim()) return;
    setCmdHistory((h) => [raw, ...h].slice(0, 50));
    setHistCursor(-1);
    setCmdInput('');

    pushLines([{ kind: 'cmd', text: `yuzu@workspace:~$ ${raw}` }]);
    const parsed = parseTerminalCommand(raw);

    if (parsed.kind === 'clear') {
      setLines([]);
      ctx.updateWidgetState(widget.id, { lines: [] });
      return;
    }

    if (parsed.kind === 'help') {
      pushLines([
        {
          kind: 'out',
          text: [
            'YuzuCode Hybrid Commands:',
            '  yuzu run [stdin]         Compile & run active file (supports inline & multiline stdin)',
            '  yuzu build               Compile active file only',
            '  yuzu test [index]        Run all test cases or a specific 1-based case',
            '  yuzu file ls|new|rm|mv|cat  Manage project files',
            '  yuzu project info|list|switch <name>  Manage projects',
            '  yuzu compiler show|std <cpp17|cpp20|cpp23>|opts <flags>',
            '  yuzu testcase list|add <in>|<exp>|rm <#>|run',
            '  yuzu history list|show <#>|rerun <#>',
            '  yuzu snippet list|add <name> <prefix> <code>|use <name>|rm <name>',
            '  yuzu clear               Clear terminal output',
          ].join('\n'),
        },
      ]);
      return;
    }

    if (parsed.kind === 'unknown') {
      pushLines([{ kind: 'err', text: parsed.error }]);
      return;
    }

    if (parsed.kind === 'run') {
      const stdinToUse = parsed.useWidgetStdin ? ctx.project.stdin : parsed.stdin;
      pushLines([{ kind: 'out', text: `Compiling & running (${ctx.project.compiler.standard})...` }]);
      const rec = await ctx.runActiveCode(stdinToUse, false);
      if (!rec) return;
      if (rec.errorType === 'compilation_error') {
        pushLines([{ kind: 'err', text: `Compilation Error:\n${rec.compileOutput || rec.statusDescription}` }]);
      } else if (rec.errorType !== 'none') {
        pushLines([
          {
            kind: 'err',
            text: `${rec.statusDescription} (exit ${rec.exitCode ?? '-'})\n${rec.stderr || rec.stdout}`,
          },
        ]);
      } else {
        pushLines([
          { kind: 'ok', text: rec.stdout || '(no stdout)' },
          { kind: 'out', text: `Finished in ${rec.executionTimeMs} ms · ${rec.memoryUsageKb} KB · Exit ${rec.exitCode ?? 0}` },
        ]);
      }
      return;
    }

    if (parsed.kind === 'build') {
      pushLines([{ kind: 'out', text: `Building (${ctx.project.compiler.standard} ${ctx.project.compiler.options})...` }]);
      const rec = await ctx.runActiveCode('', true);
      if (!rec) return;
      if (rec.errorType === 'compilation_error') {
        pushLines([{ kind: 'err', text: `Build failed:\n${rec.compileOutput}` }]);
      } else if (rec.errorType !== 'none') {
        pushLines([{ kind: 'err', text: `Build error: ${rec.statusDescription}\n${rec.stderr}` }]);
      } else {
        pushLines([{ kind: 'ok', text: `Build succeeded (${rec.compilerName || 'GCC'} ${rec.compilerFlags || ''}).` }]);
      }
      return;
    }

    if (parsed.kind === 'test') {
      pushLines([{ kind: 'out', text: parsed.index ? `Running test case #${parsed.index}...` : 'Running all test cases...' }]);
      await ctx.runAllTestCases(parsed.index);
      pushLines([{ kind: 'ok', text: 'Test execution completed. Check Test Results & Verdict widgets.' }]);
      return;
    }

    if (parsed.kind === 'file') {
      const [a1, a2] = parsed.args;
      if (parsed.action === 'ls') {
        const list = ctx.project.files.map((f) => `${f.id === ctx.project.activeFileId ? '* ' : '  '}${f.name}`).join('\n');
        pushLines([{ kind: 'out', text: list || '(no files)' }]);
      } else if (parsed.action === 'new') {
        if (!a1) {
          pushLines([{ kind: 'err', text: 'Usage: yuzu file new <filename>' }]);
          return;
        }
        const res = ctx.createNewFile(a1);
        pushLines([{ kind: res.ok ? 'ok' : 'err', text: res.ok ? `Created ${a1}` : res.error || 'Error' }]);
      } else if (parsed.action === 'rm') {
        const target = ctx.project.files.find((f) => f.name === a1);
        if (!target) {
          pushLines([{ kind: 'err', text: `File "${a1 || ''}" not found.` }]);
          return;
        }
        ctx.deleteFile(target.id);
        pushLines([{ kind: 'ok', text: `Deleted ${target.name}` }]);
      } else if (parsed.action === 'mv') {
        const target = ctx.project.files.find((f) => f.name === a1);
        if (!target || !a2) {
          pushLines([{ kind: 'err', text: 'Usage: yuzu file mv <old> <new>' }]);
          return;
        }
        const res = ctx.renameFile(target.id, a2);
        pushLines([{ kind: res.ok ? 'ok' : 'err', text: res.ok ? `Renamed ${a1} -> ${a2}` : res.error || 'Error' }]);
      } else if (parsed.action === 'cat') {
        const target = ctx.project.files.find((f) => f.name === a1) || ctx.project.files.find((f) => f.id === ctx.project.activeFileId);
        if (!target) {
          pushLines([{ kind: 'err', text: 'File not found.' }]);
          return;
        }
        pushLines([{ kind: 'out', text: target.content || '(empty file)' }]);
      }
      return;
    }

    if (parsed.kind === 'project') {
      if (parsed.action === 'info') {
        pushLines([
          {
            kind: 'out',
            text: `Project: ${ctx.project.name} (${ctx.project.type})\nFiles: ${ctx.project.files.length} · Test Cases: ${ctx.project.testCases.length}`,
          },
        ]);
      } else if (parsed.action === 'list') {
        const list = ctx.allProjects
          .filter((p) => !p.trashedAt)
          .map((p) => `${p.id === ctx.project.id ? '* ' : '  '}${p.name}`)
          .join('\n');
        pushLines([{ kind: 'out', text: list }]);
      } else if (parsed.action === 'switch') {
        const name = parsed.args.join(' ').trim();
        const found = ctx.allProjects.find((p) => !p.trashedAt && p.name.toLowerCase() === name.toLowerCase());
        if (!found) {
          pushLines([{ kind: 'err', text: `Project "${name}" not found.` }]);
          return;
        }
        ctx.switchProject(found.id);
      }
      return;
    }

    if (parsed.kind === 'compiler') {
      if (parsed.action === 'show') {
        const c = ctx.project.compiler;
        pushLines([{ kind: 'out', text: `Standard: ${c.standard} | Options: ${c.options || '(none)'} | TL: ${c.cpuTimeLimitSec}s | ML: ${c.memoryLimitKb}KB` }]);
      } else if (parsed.action === 'std') {
        const s = parsed.args[0]?.toLowerCase();
        if (s !== 'cpp17' && s !== 'cpp20' && s !== 'cpp23') {
          pushLines([{ kind: 'err', text: 'Valid standards: cpp17, cpp20, cpp23' }]);
          return;
        }
        ctx.updateProject((p) => ({ ...p, compiler: { ...p.compiler, standard: s as CppStandard } }));
        pushLines([{ kind: 'ok', text: `C++ standard set to ${s}` }]);
      } else if (parsed.action === 'opts') {
        const opts = parsed.args.join(' ');
        ctx.updateProject((p) => ({ ...p, compiler: { ...p.compiler, options: opts } }));
        pushLines([{ kind: 'ok', text: `Compiler options updated: ${opts || '(none)'}` }]);
      }
      return;
    }

    if (parsed.kind === 'testcase') {
      if (parsed.action === 'list') {
        if (ctx.project.testCases.length === 0) {
          pushLines([{ kind: 'out', text: '(no test cases)' }]);
          return;
        }
        pushLines([
          {
            kind: 'out',
            text: ctx.project.testCases
              .map((tc, idx) => `#${idx + 1} ${tc.name}: in="${tc.input.replace(/\n/g, '\\n')}" -> exp="${tc.expectedOutput.replace(/\n/g, '\\n')}"`)
              .join('\n'),
          },
        ]);
      } else if (parsed.action === 'add') {
        const joined = parsed.args.join(' ');
        const [inp, exp = ''] = joined.split('|').map((s) => s.trim());
        if (inp === undefined) {
          pushLines([{ kind: 'err', text: 'Usage: yuzu testcase add <input> | <expected>' }]);
          return;
        }
        const tc: TestCase = {
          id: createId('tc'),
          name: `Case ${ctx.project.testCases.length + 1}`,
          input: inp.replace(/\\n/g, '\n'),
          expectedOutput: exp.replace(/\\n/g, '\n'),
        };
        ctx.updateProject((p) => ({ ...p, testCases: [...p.testCases, tc] }));
        pushLines([{ kind: 'ok', text: `Added ${tc.name}` }]);
      } else if (parsed.action === 'edit') {
        const idx = Number(parsed.args[0]) - 1;
        const target = ctx.project.testCases[idx];
        if (!target) {
          pushLines([{ kind: 'err', text: 'Test case index not found.' }]);
          return;
        }
        const [inp, exp = ''] = parsed.args.slice(1).join(' ').split('|').map((s) => s.trim());
        ctx.updateProject((p) => ({
          ...p,
          testCases: p.testCases.map((tc) =>
            tc.id === target.id
              ? { ...tc, input: inp.replace(/\\n/g, '\n'), expectedOutput: exp.replace(/\\n/g, '\n') }
              : tc
          ),
        }));
        pushLines([{ kind: 'ok', text: `Updated Case #${idx + 1}` }]);
      } else if (parsed.action === 'rm') {
        const idx = Number(parsed.args[0]) - 1;
        const target = ctx.project.testCases[idx];
        if (!target) {
          pushLines([{ kind: 'err', text: 'Test case index not found.' }]);
          return;
        }
        ctx.updateProject((p) => ({ ...p, testCases: p.testCases.filter((tc) => tc.id !== target.id) }));
        pushLines([{ kind: 'ok', text: `Removed ${target.name}` }]);
      } else if (parsed.action === 'run') {
        await ctx.runAllTestCases();
        pushLines([{ kind: 'ok', text: 'Test suite finished.' }]);
      }
      return;
    }

    if (parsed.kind === 'history') {
      if (parsed.action === 'list') {
        if (ctx.project.executionHistory.length === 0) {
          pushLines([{ kind: 'out', text: '(no execution history)' }]);
          return;
        }
        pushLines([
          {
            kind: 'out',
            text: ctx.project.executionHistory
              .slice(0, 10)
              .map((h, i) => `#${i + 1} [${h.statusDescription}] ${h.fileName} (${h.executionTimeMs}ms)`)
              .join('\n'),
          },
        ]);
      } else if (parsed.action === 'show') {
        const idx = Number(parsed.args[0] || 1) - 1;
        const rec = ctx.project.executionHistory[idx];
        if (!rec) {
          pushLines([{ kind: 'err', text: 'History entry not found.' }]);
          return;
        }
        pushLines([{ kind: 'out', text: `${rec.statusDescription}\nSTDOUT:\n${rec.stdout || '(empty)'}\nSTDERR:\n${rec.stderr || rec.compileOutput || '(empty)'}` }]);
      } else if (parsed.action === 'rerun') {
        const idx = Number(parsed.args[0] || 1) - 1;
        const rec = ctx.project.executionHistory[idx];
        if (!rec) {
          pushLines([{ kind: 'err', text: 'History entry not found.' }]);
          return;
        }
        const nextRec = await ctx.runActiveCode(rec.stdin, false);
        if (nextRec) {
          pushLines([{ kind: nextRec.errorType === 'none' ? 'ok' : 'err', text: nextRec.stdout || nextRec.compileOutput || nextRec.stderr }]);
        }
      }
      return;
    }

    if (parsed.kind === 'snippet') {
      if (parsed.action === 'list') {
        pushLines([
          {
            kind: 'out',
            text: ctx.project.snippets.map((s) => `- ${s.name} (${s.prefix})`).join('\n') || '(no snippets)',
          },
        ]);
      } else if (parsed.action === 'use') {
        const name = parsed.args.join(' ').toLowerCase();
        const found = ctx.project.snippets.find((s) => s.name.toLowerCase() === name || s.prefix.toLowerCase() === name);
        if (!found) {
          pushLines([{ kind: 'err', text: `Snippet "${name}" not found.` }]);
          return;
        }
        ctx.insertTextIntoActiveEditor(found.code);
        pushLines([{ kind: 'ok', text: `Inserted snippet "${found.name}"` }]);
      } else if (parsed.action === 'add') {
        const [name, prefix, ...codeParts] = parsed.args;
        if (!name || !prefix || codeParts.length === 0) {
          pushLines([{ kind: 'err', text: 'Usage: yuzu snippet add <name> <prefix> <code>' }]);
          return;
        }
        const snip: CodeSnippet = {
          id: createId('snip'),
          name,
          prefix,
          description: 'Added from Terminal',
          code: codeParts.join(' '),
        };
        ctx.updateProject((p) => ({ ...p, snippets: [...p.snippets, snip] }));
        pushLines([{ kind: 'ok', text: `Registered snippet "${name}"` }]);
      } else if (parsed.action === 'edit') {
        const [name, ...codeParts] = parsed.args;
        const target = ctx.project.snippets.find((s) => s.name.toLowerCase() === (name || '').toLowerCase());
        if (!target || codeParts.length === 0) {
          pushLines([{ kind: 'err', text: 'Usage: yuzu snippet edit <name> <new_code>' }]);
          return;
        }
        ctx.updateProject((p) => ({
          ...p,
          snippets: p.snippets.map((s) => (s.id === target.id ? { ...s, code: codeParts.join(' ') } : s)),
        }));
        pushLines([{ kind: 'ok', text: `Updated snippet "${target.name}"` }]);
      } else if (parsed.action === 'rm') {
        const name = parsed.args.join(' ').toLowerCase();
        ctx.updateProject((p) => ({
          ...p,
          snippets: p.snippets.filter((s) => s.name.toLowerCase() !== name),
        }));
        pushLines([{ kind: 'ok', text: `Removed snippet "${name}"` }]);
      }
    }
  };

  return (
    <div
      className="h-full flex flex-col font-mono text-xs overflow-hidden"
      style={{ backgroundColor: 'var(--yuzu-terminal-bg)', color: 'var(--yuzu-terminal-text)' }}
    >
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {lines.map((l) => (
          <pre
            key={l.id}
            className="whitespace-pre-wrap break-words leading-relaxed"
            style={{
              color:
                l.kind === 'cmd'
                  ? '#FACC15'
                  : l.kind === 'err'
                  ? '#F87171'
                  : l.kind === 'ok'
                  ? '#4ADE80'
                  : 'var(--yuzu-terminal-text)',
            }}
          >
            {l.text}
          </pre>
        ))}
      </div>

      <div className="border-t border-white/15 px-3 py-2 flex items-start gap-2 shrink-0">
        <span className="text-[#FACC15] pt-0.5 select-none">$</span>
        <textarea
          rows={cmdInput.includes('\n') ? Math.min(5, cmdInput.split('\n').length) : 1}
          value={cmdInput}
          onChange={(e) => setCmdInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void executeTerminal();
            } else if (e.key === 'ArrowUp' && !cmdInput.includes('\n')) {
              e.preventDefault();
              const next = Math.min(cmdHistory.length - 1, histCursor + 1);
              if (cmdHistory[next] !== undefined) {
                setHistCursor(next);
                setCmdInput(cmdHistory[next]);
              }
            } else if (e.key === 'ArrowDown' && !cmdInput.includes('\n')) {
              e.preventDefault();
              const next = histCursor - 1;
              if (next < 0) {
                setHistCursor(-1);
                setCmdInput('');
              } else if (cmdHistory[next] !== undefined) {
                setHistCursor(next);
                setCmdInput(cmdHistory[next]);
              }
            }
          }}
          placeholder="yuzu help  (Shift+Enter for multiline stdin)"
          aria-label="Terminal command input"
          className="flex-1 bg-transparent outline-none resize-none text-xs leading-relaxed"
        />
        <button
          type="button"
          onClick={() => void executeTerminal()}
          className="px-2.5 py-1 rounded-none text-[11px] font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--yuzu-yellow)', color: '#1B211A' }}
        >
          Exec
        </button>
      </div>
    </div>
  );
}

/* Main Widget Body Dispatcher */
export function WidgetBodyRenderer({ widget, ctx }: { widget: WidgetInstance; ctx: IdeActionsContext }) {
  return (
    <WidgetErrorBoundary
      title={widget.appearance.title}
      onClose={() => ctx.closeWidget(widget.id)}
    >
      <WidgetBodyInner widget={widget} ctx={ctx} />
    </WidgetErrorBoundary>
  );
}

function WidgetBodyInner({ widget, ctx }: { widget: WidgetInstance; ctx: IdeActionsContext }) {
  const { project } = ctx;

  // Local states for interactive widgets
  const [snipForm, setSnipForm] = useState({ name: '', prefix: '', code: '', category: 'General', tags: '' });
  const [snipCatFilter, setSnipCatFilter] = useState('All');
  const [snipFavOnly, setSnipFavOnly] = useState(false);
  const [snipImportNotice, setSnipImportNotice] = useState('');
  const snipFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [tcForm, setTcForm] = useState({ name: '', input: '', expected: '' });
  const [selectedDiffCaseId, setSelectedDiffCaseId] = useState<string>('');
  const [randCfg, setRandCfg] = useState<{ kind: RandomInputKind; count: number; minVal: number; maxVal: number }>({
    kind: 'array',
    count: 6,
    minVal: 1,
    maxVal: 100,
  });
  const [randPreview, setRandPreview] = useState('');
  const [bruteCode, setBruteCode] = useState('');
  const [stressTrials, setStressTrials] = useState(3);
  const [stressReport, setStressReport] = useState<{
    status: string;
    counterexample?: string;
    mainOut?: string;
    bruteOut?: string;
  } | null>(null);
  const [stressRunning, setStressRunning] = useState(false);

  const [newProblemTitle, setNewProblemTitle] = useState('');
  const [todoInput, setTodoInput] = useState('');
  const [studyForm, setStudyForm] = useState({ topic: '', content: '' });
  const [calcInput, setCalcInput] = useState('');
  const [calcHistory, setCalcHistory] = useState<Array<{ expr: string; res: string }>>([]);
  const [counterCustom, setCounterCustom] = useState('');
  const [counterMode, setCounterMode] = useState<'active-file' | 'connected' | 'custom'>('active-file');
  const [pickedColor, setPickedColor] = useState('#D97706');
  const [nowTime, setNowTime] = useState(() => new Date());
  const [swRunning, setSwRunning] = useState(false);
  const [swMs, setSwMs] = useState(0);
  const [convBytes, setConvBytes] = useState('256');
  const [convDec, setConvDec] = useState('255');

  const connectedReceivedAt =
    typeof widget.state.lastConnectionReceivedAt === 'number'
      ? widget.state.lastConnectionReceivedAt
      : 0;
  useEffect(() => {
    if (widget.type === 'char-line-counter' && connectedReceivedAt > 0) {
      setCounterMode('connected');
    }
  }, [widget.type, connectedReceivedAt]);

  useEffect(() => {
    if (widget.type !== 'clock') return;
    const t = setInterval(() => {
      setNowTime(new Date());
      if (swRunning) setSwMs((m) => m + 1000);
    }, 1000);
    return () => clearInterval(t);
  }, [widget.type, swRunning]);

  switch (widget.type) {
    /* ---------------- A. EDITOR & CODE ---------------- */
    case 'code-editor': {
      const openTabIds = Array.isArray(widget.state.openTabIds)
        ? (widget.state.openTabIds as string[])
        : project.activeFileId
        ? [project.activeFileId]
        : [];
      const activeTabId =
        typeof widget.state.activeTabId === 'string'
          ? widget.state.activeTabId
          : openTabIds[0] || null;
      const showMinimap =
        typeof widget.state.showMinimap === 'boolean'
          ? widget.state.showMinimap
          : ctx.settings.editorMinimap;

      return (
        <CodeEditorPane
          widgetId={widget.id}
          files={project.files}
          openTabIds={openTabIds}
          activeTabId={activeTabId}
          themeDef={ctx.activeThemeDef}
          accentOverride={ctx.settings.appearance.accentColor}
          editorBgOverride={ctx.settings.appearance.editorBgColor}
          borderOverride={ctx.settings.appearance.borderColor}
          textOverride={ctx.settings.appearance.textColor}
          fontFamily={ctx.settings.editorFontFamily}
          fontSize={ctx.settings.editorFontSize}
          lineHeight={ctx.settings.editorLineHeight}
          tabSize={ctx.settings.editorTabSize}
          wordWrap={ctx.settings.editorWordWrap}
          showMinimap={showMinimap}
          showLineNumbers={ctx.settings.editorLineNumbers}
          highlightActiveLineEnabled={ctx.settings.editorHighlightActiveLine}
          autoIndentEnabled={ctx.settings.editorAutoIndent}
          bracketMatchingEnabled={ctx.settings.editorBracketMatching}
          onSelectTab={(fileId) => {
            ctx.updateWidgetState(widget.id, { activeTabId: fileId });
            ctx.updateProject((p) => ({ ...p, activeFileId: fileId }));
            const selectedFile = project.files.find((f) => f.id === fileId);
            if (selectedFile) {
              ctx.emitWidgetSignal(widget.id, 'code', selectedFile.content, 'file.changed');
            }
          }}
          onCloseTab={(fileId) => {
            const nextTabs = openTabIds.filter((id) => id !== fileId);
            ctx.updateWidgetState(widget.id, {
              openTabIds: nextTabs,
              activeTabId: activeTabId === fileId ? nextTabs[0] || null : activeTabId,
            });
          }}
          onReorderOrAcceptTab={(sourceWidgetId, fileId) => {
            if (sourceWidgetId === widget.id) return;
            const nextTabs = openTabIds.includes(fileId) ? openTabIds : [...openTabIds, fileId];
            ctx.updateWidgetState(widget.id, { openTabIds: nextTabs, activeTabId: fileId });
            const srcWidget = project.workspace.widgets[sourceWidgetId];
            if (srcWidget) {
              const srcTabs = (Array.isArray(srcWidget.state.openTabIds) ? srcWidget.state.openTabIds : []) as string[];
              const remaining = srcTabs.filter((id) => id !== fileId);
              ctx.updateWidgetState(sourceWidgetId, {
                openTabIds: remaining,
                activeTabId: remaining[0] || null,
              });
            }
          }}
          onUpdateFileContent={(fileId, content) => {
            ctx.updateProject((p) => ({
              ...p,
              files: p.files.map((f) => (f.id === fileId ? { ...f, content, updatedAt: Date.now() } : f)),
            }));
            ctx.emitWidgetSignal(widget.id, 'code', content, 'editor.contentChanged');
            ctx.emitWidgetSignal(
              widget.id,
              'on-content-changed',
              { type: 'editor.contentChanged', fileId, length: content.length, timestamp: Date.now() },
              'editor.contentChanged'
            );
          }}
          onCreateNewFile={() => {
            const nextName = `file_${project.files.length + 1}.cpp`;
            const res = ctx.createNewFile(nextName);
            if (res.ok) {
              // Newly created file is auto-activated in project state
            }
          }}
          onToggleMinimap={() => ctx.updateWidgetState(widget.id, { showMinimap: !showMinimap })}
          onFormatActiveFile={(fileId) => ctx.formatFileById(fileId)}
          onCursorPositionChange={ctx.onCursorPositionChange}
          onSendSelectionToAi={(info) => {
            ctx.onSendSelectionToAi?.(info);
            ctx.emitWidgetSignal(widget.id, 'selection', info.selection, 'editor.selectionChanged');
            ctx.emitWidgetSignal(widget.id, 'on-selection-changed', info, 'editor.selectionChanged');
          }}
          registerEditorActions={ctx.registerEditorActions}
        />
      );
    }

    case 'file-explorer':
      return (
        <FileExplorerView
          files={project.files}
          activeFileId={project.activeFileId}
          projectType={project.type}
          onSelectFile={(fileId) => {
            ctx.updateProject((p) => ({ ...p, activeFileId: fileId }));
            const fileObj = project.files.find((f) => f.id === fileId) || { id: fileId };
            ctx.emitWidgetSignal(widget.id, 'selected-file', fileObj, 'file.changed');
            ctx.emitWidgetSignal(widget.id, 'on-file-changed', fileObj, 'file.changed');
          }}
          onOpenInNewEditor={ctx.openInNewEditorWidget}
          onCreateFile={ctx.createNewFile}
          onRenameFile={ctx.renameFile}
          onDeleteFile={ctx.deleteFile}
          onMoveFileOrder={ctx.moveFileOrder}
        />
      );

    case 'code-snippets': {
      const snipCategories = ['All', ...Array.from(new Set(project.snippets.map((s) => s.category || 'General')))];
      const visibleSnippets = project.snippets.filter((s) => {
        if (snipFavOnly && !s.isFavorite) return false;
        if (snipCatFilter !== 'All' && (s.category || 'General') !== snipCatFilter) return false;
        return true;
      });
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs overflow-y-auto">
          <div className="flex flex-col gap-1.5 pb-2 border-b" style={{ borderColor: 'var(--yuzu-border)' }}>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                placeholder="Snippet name"
                value={snipForm.name}
                onChange={(e) => setSnipForm({ ...snipForm, name: e.target.value })}
                className="px-2 py-1 rounded-none border outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
              <input
                type="text"
                placeholder="Prefix (e.g. dsu)"
                value={snipForm.prefix}
                onChange={(e) => setSnipForm({ ...snipForm, prefix: e.target.value })}
                className="px-2 py-1 rounded-none border outline-none font-mono"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                placeholder="Category (e.g. Graph)"
                value={snipForm.category}
                onChange={(e) => setSnipForm({ ...snipForm, category: e.target.value })}
                className="px-2 py-1 rounded-none border outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
              <input
                type="text"
                placeholder="Tags (comma-separated)"
                value={snipForm.tags}
                onChange={(e) => setSnipForm({ ...snipForm, tags: e.target.value })}
                className="px-2 py-1 rounded-none border outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
            <textarea
              rows={2}
              placeholder="C++ snippet code..."
              value={snipForm.code}
              onChange={(e) => setSnipForm({ ...snipForm, code: e.target.value })}
              className="px-2 py-1 rounded-none border outline-none font-mono resize-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!snipForm.name.trim() || !snipForm.code.trim()) return;
                  const s: CodeSnippet = {
                    id: createId('snip'),
                    name: snipForm.name.trim(),
                    prefix: snipForm.prefix.trim() || 'snip',
                    description: 'Custom snippet',
                    code: snipForm.code,
                    category: snipForm.category.trim() || 'General',
                    tags: snipForm.tags.split(',').map((t) => t.trim()).filter(Boolean),
                    isFavorite: false,
                  };
                  ctx.updateProject((p) => ({ ...p, snippets: [...p.snippets, s] }));
                  setSnipForm({ name: '', prefix: '', code: '', category: 'General', tags: '' });
                }}
                className="px-3 py-1 rounded-none font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
              >
                Add Snippet
              </button>
              <input
                ref={snipFileInputRef}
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
                      const res = validateSnippetsImportJson(parsed);
                      if (!res.valid) {
                        setSnipImportNotice(res.error);
                        return;
                      }
                      ctx.updateProject((p) => ({ ...p, snippets: [...res.snippets, ...p.snippets] }));
                      setSnipImportNotice(`Imported ${res.snippets.length} snippet(s).`);
                    } catch {
                      setSnipImportNotice('Invalid JSON file.');
                    }
                  };
                  reader.readAsText(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => snipFileInputRef.current?.click()}
                className="px-2 py-1 rounded-none border flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
              >
                <Upload className="w-3 h-3" aria-hidden="true" />
                Import
              </button>
              <button
                type="button"
                onClick={() => {
                  const json = serializeSnippetsJson(project.snippets);
                  const blob = new Blob([json], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-snippets.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="px-2 py-1 rounded-none border flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Export
              </button>
            </div>
            {snipImportNotice && (
              <div className="text-[11px]" style={{ color: 'var(--yuzu-accent)' }}>
                {snipImportNotice}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Filter snippets by category"
              value={snipCatFilter}
              onChange={(e) => setSnipCatFilter(e.target.value)}
              className="flex-1 px-2 py-1 border outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            >
              {snipCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSnipFavOnly((v) => !v)}
              className="px-2.5 py-1 border cursor-pointer"
              style={{
                borderColor: snipFavOnly ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                backgroundColor: snipFavOnly ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
              }}
            >
              Favorites
            </button>
          </div>

          <div className="space-y-2">
            {visibleSnippets.map((s) => (
              <div
                key={s.id}
                className="p-2.5 rounded-none border flex flex-col gap-1.5"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold truncate">
                    {s.name} <span className="font-mono opacity-60">({s.prefix})</span>
                    {s.category && (
                      <span className="ml-1.5 text-[10px] font-normal" style={{ color: 'var(--yuzu-text-muted)' }}>
                        [{s.category}]
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        ctx.updateProject((p) => ({
                          ...p,
                          snippets: p.snippets.map((it) =>
                            it.id === s.id ? { ...it, isFavorite: !it.isFavorite } : it
                          ),
                        }))
                      }
                      aria-label={s.isFavorite ? `Unfavorite ${s.name}` : `Favorite ${s.name}`}
                      className="px-1.5 py-0.5 border text-[11px] cursor-pointer"
                      style={{
                        borderColor: s.isFavorite ? 'var(--yuzu-yellow)' : 'var(--yuzu-border)',
                        color: s.isFavorite ? 'var(--yuzu-yellow)' : 'var(--yuzu-text-subtle)',
                      }}
                    >
                      ★
                    </button>
                    <button
                      type="button"
                      onClick={() => ctx.insertTextIntoActiveEditor(s.code)}
                      className="px-2 py-0.5 rounded-none font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-accent-soft)', color: 'var(--yuzu-accent)' }}
                    >
                      Insert
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        ctx.updateProject((p) => ({
                          ...p,
                          snippets: p.snippets.filter((item) => item.id !== s.id),
                        }))
                      }
                      aria-label={`Delete snippet ${s.name}`}
                      className="p-1 cursor-pointer"
                      style={{ color: 'var(--yuzu-red)' }}
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {s.tags && s.tags.length > 0 && (
                  <div className="text-[10px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Tags: {s.tags.join(', ')}
                  </div>
                )}
                <pre className="font-mono text-[11px] opacity-80 overflow-x-auto max-h-20">{s.code}</pre>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'algorithm-templates':
      return (
        <div className="h-full overflow-y-auto p-3 space-y-2.5 text-xs">
          {ALGORITHM_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="p-2.5 rounded-none border flex flex-col gap-1.5"
              style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-display font-semibold">{tpl.title}</div>
                  <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    {tpl.category} · {tpl.complexity}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => ctx.insertTextIntoActiveEditor(tpl.code)}
                  className="px-2.5 py-1 rounded-none font-semibold cursor-pointer shrink-0"
                  style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
                >
                  Insert
                </button>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                {tpl.description}
              </p>
            </div>
          ))}
        </div>
      );

    /* ---------------- B. EXECUTION & DEVELOPMENT ---------------- */
    case 'terminal':
      return <TerminalWidget widget={widget} ctx={ctx} />;

    case 'stdin-input':
      return (
        <div className="h-full flex flex-col p-2.5 gap-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold" style={{ color: 'var(--yuzu-text-muted)' }}>
              Program Standard Input (stdin)
            </span>
            <button
              type="button"
              onClick={() => {
                ctx.updateProject((p) => ({ ...p, stdin: '' }));
                ctx.emitWidgetSignal(widget.id, 'stdin', '');
              }}
              className="px-2 py-0.5 rounded-none border text-[11px] cursor-pointer"
              style={{ borderColor: 'var(--yuzu-border)' }}
            >
              Clear
            </button>
          </div>
          <textarea
            value={project.stdin}
            onChange={(e) => {
              const nextStdin = e.target.value;
              ctx.updateProject((p) => ({ ...p, stdin: nextStdin }));
              ctx.emitWidgetSignal(widget.id, 'stdin', nextStdin);
            }}
            placeholder="Enter multi-line stdin passed to your C++ program..."
            aria-label="Standard Input"
            className="flex-1 w-full p-2.5 rounded-none border font-mono text-xs outline-none resize-none"
            style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
          />
        </div>
      );

    case 'stdout-output': {
      const rec = project.lastExecution;
      const connStdout =
        typeof widget.state.lastConnectionPayload === 'string' &&
        typeof widget.state.lastConnectionReceivedAt === 'number' &&
        widget.state.lastConnectionReceivedAt >= (rec?.timestamp || 0)
          ? widget.state.lastConnectionPayload
          : null;
      return (
        <div className="h-full flex flex-col p-2.5 gap-2 text-xs overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="font-semibold" style={{ color: 'var(--yuzu-text-muted)' }}>
              {connStdout !== null
                ? 'Connected Output'
                : rec
                ? rec.statusDescription
                : 'Standard Output (stdout)'}
            </span>
            <div className="flex items-center gap-1.5">
              {(connStdout !== null || rec) && (
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard?.writeText(
                      connStdout !== null ? connStdout : rec?.stdout || rec?.compileOutput || rec?.stderr || ''
                    )
                  }
                  className="px-2 py-0.5 rounded-none border text-[11px] flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)' }}
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  Copy
                </button>
              )}
            </div>
          </div>

          <pre
            className="flex-1 p-2.5 rounded-none border font-mono text-xs overflow-auto whitespace-pre-wrap break-words"
            style={{
              backgroundColor: 'var(--yuzu-bg)',
              borderColor: 'var(--yuzu-border)',
              color:
                connStdout === null && rec && rec.errorType !== 'none' ? 'var(--yuzu-red)' : 'var(--yuzu-text)',
            }}
          >
            {connStdout !== null
              ? connStdout || '(empty connected output)'
              : !rec
              ? 'Run your C++ program to inspect stdout here.'
              : rec.errorType === 'compilation_error'
              ? rec.compileOutput || rec.statusDescription
              : rec.errorType !== 'none'
              ? `${rec.statusDescription}\n${rec.stderr || rec.stdout}`
              : rec.stdout || '(program produced empty stdout)'}
          </pre>
        </div>
      );
    }

    case 'compiler-settings':
      return (
        <div className="h-full overflow-y-auto p-3 space-y-3 text-xs">
          <div>
            <label htmlFor={`cs-std-${widget.id}`} className="block font-semibold mb-1">
              C++ Standard
            </label>
            <select
              id={`cs-std-${widget.id}`}
              value={project.compiler.standard}
              onChange={(e) =>
                ctx.updateProject((p) => ({
                  ...p,
                  compiler: { ...p.compiler, standard: e.target.value as CppStandard },
                }))
              }
              className="w-full px-2.5 py-1.5 rounded-none border outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            >
              <option value="cpp17">C++17 (-std=c++17)</option>
              <option value="cpp20">C++20 (-std=c++20)</option>
              <option value="cpp23">C++23 (-std=c++23)</option>
            </select>
          </div>
          <div>
            <label htmlFor={`cs-opts-${widget.id}`} className="block font-semibold mb-1">
              Compiler Flags
            </label>
            <input
              id={`cs-opts-${widget.id}`}
              type="text"
              value={project.compiler.options}
              onChange={(e) =>
                ctx.updateProject((p) => ({
                  ...p,
                  compiler: { ...p.compiler, options: e.target.value },
                }))
              }
              placeholder="-O2 -Wall -Wextra"
              className="w-full px-2.5 py-1.5 rounded-none border font-mono outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`cs-tl-${widget.id}`} className="block font-semibold mb-1">
                CPU Time Limit (s)
              </label>
              <input
                id={`cs-tl-${widget.id}`}
                type="number"
                min={0.5}
                max={10}
                step={0.5}
                value={project.compiler.cpuTimeLimitSec}
                onChange={(e) =>
                  ctx.updateProject((p) => ({
                    ...p,
                    compiler: {
                      ...p.compiler,
                      cpuTimeLimitSec: Math.max(0.5, Math.min(10, Number(e.target.value) || 2)),
                    },
                  }))
                }
                className="w-full px-2 py-1.5 rounded-none border tabular-nums outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
            <div>
              <label htmlFor={`cs-ml-${widget.id}`} className="block font-semibold mb-1">
                Memory Limit (KB)
              </label>
              <input
                id={`cs-ml-${widget.id}`}
                type="number"
                min={16384}
                max={524288}
                step={16384}
                value={project.compiler.memoryLimitKb}
                onChange={(e) =>
                  ctx.updateProject((p) => ({
                    ...p,
                    compiler: {
                      ...p.compiler,
                      memoryLimitKb: Math.max(16384, Math.min(524288, Number(e.target.value) || 262144)),
                    },
                  }))
                }
                className="w-full px-2 py-1.5 rounded-none border tabular-nums outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
          </div>
        </div>
      );

    case 'execution-history':
      return (
        <div className="h-full overflow-y-auto p-2.5 space-y-2 text-xs">
          {project.executionHistory.length === 0 ? (
            <div className="p-6 text-center opacity-70">No executions recorded yet.</div>
          ) : (
            project.executionHistory.map((rec) => (
              <div
                key={rec.id}
                className="p-2.5 rounded-none border flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">
                    {rec.fileName} · {rec.statusDescription}
                  </div>
                  <div className="text-[11px] tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                    {new Date(rec.timestamp).toLocaleTimeString()} · {rec.executionTimeMs} ms · {rec.memoryUsageKb} KB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void ctx.runActiveCode(rec.stdin, false)}
                  className="px-2 py-1 rounded-none text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  style={{ backgroundColor: 'var(--yuzu-accent-soft)', color: 'var(--yuzu-accent)' }}
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Re-run
                </button>
              </div>
            ))
          )}
        </div>
      );

    case 'runtime-memory': {
      const rec = project.lastExecution;
      const maxMs = project.compiler.cpuTimeLimitSec * 1000;
      const timePct = rec ? Math.min(100, Math.round((rec.executionTimeMs / maxMs) * 100)) : 0;
      const memPct = rec ? Math.min(100, Math.round((rec.memoryUsageKb / project.compiler.memoryLimitKb) * 100)) : 0;
      return (
        <div className="h-full p-3 flex flex-col justify-center gap-3 text-xs tabular-nums">
          <div>
            <div className="flex justify-between mb-1">
              <span className="font-semibold">Execution Time</span>
              <span>{rec ? `${rec.executionTimeMs} ms / ${maxMs} ms` : '—'}</span>
            </div>
            <div className="h-2 rounded-none overflow-hidden" style={{ backgroundColor: 'var(--yuzu-surface-alt)' }}>
              <div className="h-full" style={{ width: `${timePct}%`, backgroundColor: 'var(--yuzu-accent)' }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span className="font-semibold">Memory Usage</span>
              <span>{rec ? `${rec.memoryUsageKb} KB / ${project.compiler.memoryLimitKb} KB` : '—'}</span>
            </div>
            <div className="h-2 rounded-none overflow-hidden" style={{ backgroundColor: 'var(--yuzu-surface-alt)' }}>
              <div className="h-full" style={{ width: `${memPct}%`, backgroundColor: 'var(--yuzu-green)' }} />
            </div>
          </div>
          <div className="flex justify-between pt-1 border-t" style={{ borderColor: 'var(--yuzu-border)' }}>
            <span>Exit Code: {rec?.exitCode ?? '—'}</span>
            <span>Status: {rec?.statusDescription || 'Idle'}</span>
          </div>
        </div>
      );
    }

    case 'debug-information': {
      const rec = project.lastExecution;
      return (
        <div className="h-full overflow-y-auto p-3 space-y-2 text-xs">
          {!rec ? (
            <div className="p-6 text-center opacity-70">Compile or run code to inspect diagnostics.</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 tabular-nums">
                <div>Status: <strong>{rec.statusDescription}</strong></div>
                <div>Exit Code: <strong>{rec.exitCode ?? '—'}</strong></div>
                <div>Compiler: <strong>{rec.compilerName || 'GCC'}</strong></div>
                <div>Flags: <code className="font-mono">{rec.compilerFlags || rec.compilerOptions}</code></div>
              </div>
              {rec.note && (
                <div className="p-2 rounded-none border text-[11px]" style={{ borderColor: 'var(--yuzu-accent)', backgroundColor: 'var(--yuzu-accent-soft)' }}>
                  {rec.note}
                </div>
              )}
              <div>
                <div className="font-semibold mb-1">Compilation Errors / Warnings</div>
                <pre className="p-2 rounded-none border font-mono text-[11px] whitespace-pre-wrap" style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}>
                  {rec.compileOutput || '(none)'}
                </pre>
              </div>
              <div>
                <div className="font-semibold mb-1">Standard Error (stderr)</div>
                <pre className="p-2 rounded-none border font-mono text-[11px] whitespace-pre-wrap" style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}>
                  {rec.stderr || '(none)'}
                </pre>
              </div>
            </>
          )}
        </div>
      );
    }

    /* ---------------- C. COMPETITIVE PROGRAMMING ---------------- */
    case 'test-case-manager':
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              disabled={ctx.isExecuting || project.testCases.length === 0}
              onClick={() => void ctx.runAllTestCases()}
              className="px-3 py-1.5 rounded-none font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: 'var(--yuzu-green)', color: '#fff' }}
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              Run All ({project.testCases.length})
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(project.testCases, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${project.name}-testcases.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="px-2 py-1 rounded-none border flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Export
              </button>
              <label className="px-2 py-1 rounded-none border flex items-center gap-1 cursor-pointer" style={{ borderColor: 'var(--yuzu-border)' }}>
                <Upload className="w-3 h-3" aria-hidden="true" />
                Import
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      try {
                        const parsed = JSON.parse(String(reader.result));
                        if (Array.isArray(parsed)) {
                          const imported: TestCase[] = parsed.map((tc, i) => ({
                            id: createId('tc'),
                            name: String(tc.name || `Imported ${i + 1}`),
                            input: String(tc.input || ''),
                            expectedOutput: String(tc.expectedOutput || ''),
                          }));
                          ctx.updateProject((p) => ({ ...p, testCases: [...p.testCases, ...imported] }));
                        }
                      } catch {
                        // ignore invalid JSON
                      }
                    };
                    reader.readAsText(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pb-2 border-b shrink-0" style={{ borderColor: 'var(--yuzu-border)' }}>
            <textarea
              rows={2}
              placeholder="Input..."
              value={tcForm.input}
              onChange={(e) => setTcForm({ ...tcForm, input: e.target.value })}
              className="p-1.5 rounded-none border font-mono text-[11px] resize-none outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <textarea
              rows={2}
              placeholder="Expected output..."
              value={tcForm.expected}
              onChange={(e) => setTcForm({ ...tcForm, expected: e.target.value })}
              className="p-1.5 rounded-none border font-mono text-[11px] resize-none outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <button
              type="button"
              onClick={() => {
                const tc: TestCase = {
                  id: createId('tc'),
                  name: tcForm.name.trim() || `Case ${project.testCases.length + 1}`,
                  input: tcForm.input,
                  expectedOutput: tcForm.expected,
                };
                ctx.updateProject((p) => ({ ...p, testCases: [...p.testCases, tc] }));
                setTcForm({ name: '', input: '', expected: '' });
              }}
              className="col-span-2 py-1 rounded-none font-semibold flex items-center justify-center gap-1 cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Test Case
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2">
            {project.testCases.map((tc, idx) => (
              <div
                key={tc.id}
                className="p-2 rounded-none border space-y-1"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{tc.name}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void ctx.runAllTestCases(idx + 1)}
                      className="px-2 py-0.5 rounded-none text-[11px] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--yuzu-accent-soft)', color: 'var(--yuzu-accent)' }}
                    >
                      Run
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        ctx.updateProject((p) => ({
                          ...p,
                          testCases: p.testCases.filter((item) => item.id !== tc.id),
                        }))
                      }
                      aria-label={`Delete ${tc.name}`}
                      className="p-0.5 cursor-pointer"
                      style={{ color: 'var(--yuzu-red)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <textarea
                    rows={2}
                    value={tc.input}
                    onChange={(e) =>
                      ctx.updateProject((p) => ({
                        ...p,
                        testCases: p.testCases.map((item) =>
                          item.id === tc.id ? { ...item, input: e.target.value } : item
                        ),
                      }))
                    }
                    className="p-1 rounded-none border font-mono text-[11px] resize-none"
                    style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                  />
                  <textarea
                    rows={2}
                    value={tc.expectedOutput}
                    onChange={(e) =>
                      ctx.updateProject((p) => ({
                        ...p,
                        testCases: p.testCases.map((item) =>
                          item.id === tc.id ? { ...item, expectedOutput: e.target.value } : item
                        ),
                      }))
                    }
                    className="p-1 rounded-none border font-mono text-[11px] resize-none"
                    style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      );

    case 'test-results':
      return (
        <div className="h-full overflow-auto p-2 text-xs">
          {project.lastTestResults.length === 0 ? (
            <div className="p-6 text-center opacity-70">Run test cases to view per-case results.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-text-muted)' }}>
                  <th className="py-1.5 px-2">Case</th>
                  <th className="py-1.5 px-2">Verdict</th>
                  <th className="py-1.5 px-2 text-right">Time</th>
                  <th className="py-1.5 px-2 text-right">Memory</th>
                </tr>
              </thead>
              <tbody>
                {project.lastTestResults.map((r) => (
                  <tr key={r.testCaseId} className="border-b last:border-b-0" style={{ borderColor: 'var(--yuzu-border)' }}>
                    <td className="py-1.5 px-2 font-medium">{r.testCaseName}</td>
                    <td className="py-1.5 px-2"><VerdictBadge verdict={r.verdict} /></td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{r.executionTimeMs} ms</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{r.memoryUsageKb} KB</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      );

    case 'verdict': {
      const overall = summarizeOverallVerdict(project.lastTestResults);
      const passed = project.lastTestResults.filter((r) => r.verdict === 'AC').length;
      const total = project.lastTestResults.length;
      const maxTime = project.lastTestResults.reduce((m, r) => Math.max(m, r.executionTimeMs), 0);
      const maxMem = project.lastTestResults.reduce((m, r) => Math.max(m, r.memoryUsageKb), 0);
      return (
        <div className="h-full flex flex-col items-center justify-center p-4 gap-2 text-center">
          <div className="text-xs font-medium" style={{ color: 'var(--yuzu-text-muted)' }}>
            Overall Judge Verdict
          </div>
          <div className="text-2xl font-display font-bold">
            <VerdictBadge verdict={overall} />
          </div>
          <div className="text-xs tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
            {total > 0 ? `${passed} / ${total} cases passed · Max ${maxTime} ms · ${maxMem} KB` : 'No test results yet'}
          </div>
        </div>
      );
    }

    case 'output-diff': {
      const results = project.lastTestResults;
      const target =
        results.find((r) => r.testCaseId === selectedDiffCaseId) ||
        results.find((r) => r.verdict !== 'AC') ||
        results[0];
      const diffLines = target ? computeOutputDiff(target.expectedOutput, target.actualOutput) : [];

      return (
        <div className="h-full flex flex-col p-2.5 gap-2 text-xs overflow-hidden">
          {results.length === 0 ? (
            <div className="p-6 text-center opacity-70">Run test cases to compare expected vs actual output.</div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 shrink-0">
                <select
                  value={target?.testCaseId || ''}
                  onChange={(e) => setSelectedDiffCaseId(e.target.value)}
                  aria-label="Select test case for diff"
                  className="px-2 py-1 rounded-none border text-xs outline-none"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  {results.map((r) => (
                    <option key={r.testCaseId} value={r.testCaseId}>
                      {r.testCaseName} ({r.verdict})
                    </option>
                  ))}
                </select>
                {target && <VerdictBadge verdict={target.verdict} />}
              </div>
              <div className="flex-1 overflow-auto border rounded-none" style={{ borderColor: 'var(--yuzu-border)' }}>
                <table className="w-full text-left border-collapse font-mono text-[11px]">
                  <thead>
                    <tr className="border-b" style={{ backgroundColor: 'var(--yuzu-surface-alt)', borderColor: 'var(--yuzu-border)' }}>
                      <th className="py-1 px-2 w-8">#</th>
                      <th className="py-1 px-2">Expected</th>
                      <th className="py-1 px-2">Actual</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diffLines.map((row) => (
                      <tr
                        key={row.lineNumber}
                        className="border-b last:border-b-0"
                        style={{
                          borderColor: 'var(--yuzu-border)',
                          backgroundColor: row.matched ? 'transparent' : 'var(--yuzu-red-soft)',
                        }}
                      >
                        <td className="py-1 px-2 tabular-nums opacity-60">{row.lineNumber}</td>
                        <td className="py-1 px-2 whitespace-pre-wrap">{row.expected}</td>
                        <td className="py-1 px-2 whitespace-pre-wrap">{row.actual}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      );
    }

    case 'random-test':
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold mb-0.5">Pattern</label>
              <select
                value={randCfg.kind}
                onChange={(e) => setRandCfg({ ...randCfg, kind: e.target.value as RandomInputKind })}
                className="w-full px-2 py-1 rounded-none border"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              >
                <option value="array">Array (N + elements)</option>
                <option value="integers">Integers</option>
                <option value="permutation">Permutation (1..N)</option>
                <option value="string">Random String</option>
                <option value="tree">Random Tree (N nodes)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-0.5">Count (N)</label>
              <input
                type="number"
                min={1}
                max={200}
                value={randCfg.count}
                onChange={(e) => setRandCfg({ ...randCfg, count: Number(e.target.value) || 5 })}
                className="w-full px-2 py-1 rounded-none border tabular-nums"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-0.5">Min Value</label>
              <input
                type="number"
                value={randCfg.minVal}
                onChange={(e) => setRandCfg({ ...randCfg, minVal: Number(e.target.value) || 0 })}
                className="w-full px-2 py-1 rounded-none border tabular-nums"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-0.5">Max Value</label>
              <input
                type="number"
                value={randCfg.maxVal}
                onChange={(e) => setRandCfg({ ...randCfg, maxVal: Number(e.target.value) || 100 })}
                className="w-full px-2 py-1 rounded-none border tabular-nums"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const generated = generateRandomTestInput(randCfg);
                setRandPreview(generated);
                ctx.emitWidgetSignal(widget.id, 'generated-input', generated);
              }}
              className="px-3 py-1 rounded-none font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              Generate
            </button>
            <button
              type="button"
              disabled={!randPreview}
              onClick={() => ctx.updateProject((p) => ({ ...p, stdin: randPreview }))}
              className="px-2.5 py-1 rounded-none border cursor-pointer disabled:opacity-40"
              style={{ borderColor: 'var(--yuzu-border)' }}
            >
              Send to Stdin
            </button>
            <button
              type="button"
              disabled={!randPreview || ctx.isExecuting}
              onClick={() => void ctx.runActiveCode(randPreview, false)}
              className="px-2.5 py-1 rounded-none font-semibold cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: 'var(--yuzu-green)', color: '#fff' }}
            >
              Run Input
            </button>
          </div>

          <textarea
            rows={4}
            value={randPreview}
            onChange={(e) => setRandPreview(e.target.value)}
            placeholder="Generated input preview..."
            className="flex-1 p-2 rounded-none border font-mono text-[11px] resize-none"
            style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
          />
        </div>
      );

    case 'stress-test':
      return (
        <div className="h-full flex flex-col p-3 gap-2 text-xs overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Brute-force Reference Solution (C++)</span>
            <div className="flex items-center gap-1.5">
              <label htmlFor={`st-trials-${widget.id}`}>Trials:</label>
              <input
                id={`st-trials-${widget.id}`}
                type="number"
                min={1}
                max={10}
                value={stressTrials}
                onChange={(e) => setStressTrials(Math.max(1, Math.min(10, Number(e.target.value) || 3)))}
                className="w-12 px-1.5 py-0.5 rounded-none border tabular-nums"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>
          </div>

          <textarea
            rows={5}
            value={bruteCode}
            onChange={(e) => setBruteCode(e.target.value)}
            placeholder="Paste naive/reference C++ main() code to compare against your active file..."
            className="p-2 rounded-none border font-mono text-[11px] resize-none"
            style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
          />

          <button
            type="button"
            disabled={stressRunning || !bruteCode.trim()}
            onClick={async () => {
              setStressRunning(true);
              const res = await ctx.runStressTest({
                bruteCode,
                trials: stressTrials,
                kind: randCfg.kind,
                count: randCfg.count,
                minVal: randCfg.minVal,
                maxVal: randCfg.maxVal,
              });
              setStressReport(res);
              setStressRunning(false);
            }}
            className="py-1.5 rounded-none font-semibold cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
          >
            {stressRunning ? 'Running Stress Test...' : 'Run Stress Test'}
          </button>

          {stressReport && (
            <div className="p-2.5 rounded-none border space-y-1.5" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
              <div className="font-semibold">{stressReport.status}</div>
              {stressReport.counterexample && (
                <>
                  <pre className="font-mono text-[11px] whitespace-pre-wrap">Input:\n{stressReport.counterexample}</pre>
                  <button
                    type="button"
                    onClick={() => {
                      const tc: TestCase = {
                        id: createId('tc'),
                        name: `Stress Counterexample`,
                        input: stressReport.counterexample || '',
                        expectedOutput: stressReport.bruteOut || '',
                      };
                      ctx.updateProject((p) => ({ ...p, testCases: [...p.testCases, tc] }));
                    }}
                    className="px-2 py-1 rounded-none text-[11px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--yuzu-green-soft)', color: 'var(--yuzu-green)' }}
                  >
                    Save as Test Case
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      );

    case 'problem-manager':
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newProblemTitle.trim()) return;
              const slug = newProblemTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'problem';
              const fileName = `${slug}.cpp`;
              const existing = project.files.find((f) => f.name === fileName);
              let fileId = existing?.id;
              if (!fileId) {
                const newFileId = createId('file');
                const probId = createId('prob');
                const prob: ProblemItem = {
                  id: probId,
                  title: newProblemTitle.trim(),
                  codeFileId: newFileId,
                  timeLimitMs: 2000,
                  memoryLimitKb: 262144,
                  notes: '',
                };
                ctx.updateProject((p) => ({
                  ...p,
                  files: [...p.files, { id: newFileId, name: fileName, content: '', order: p.files.length, updatedAt: Date.now(), problemId: probId }],
                  problems: [...p.problems, prob],
                  activeFileId: newFileId,
                  activeProblemId: probId,
                }));
              } else {
                const prob: ProblemItem = {
                  id: createId('prob'),
                  title: newProblemTitle.trim(),
                  codeFileId: fileId,
                  timeLimitMs: 2000,
                  memoryLimitKb: 262144,
                  notes: '',
                };
                ctx.updateProject((p) => ({
                  ...p,
                  problems: [...p.problems, prob],
                  activeFileId: fileId!,
                  activeProblemId: prob.id,
                }));
              }
              setNewProblemTitle('');
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={newProblemTitle}
              onChange={(e) => setNewProblemTitle(e.target.value)}
              placeholder="Problem title (e.g. Problem A)"
              className="flex-1 px-2 py-1 rounded-none border outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-none font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              Add
            </button>
          </form>

          <div className="space-y-1.5">
            {project.problems.length === 0 ? (
              <div className="p-4 text-center opacity-70">No problems added yet.</div>
            ) : (
              project.problems.map((prob) => {
                const isAct = project.activeProblemId === prob.id;
                return (
                  <div
                    key={prob.id}
                    className="p-2 rounded-none border flex items-center justify-between gap-2"
                    style={{
                      borderColor: isAct ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                      backgroundColor: isAct ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        ctx.updateProject((p) => ({
                          ...p,
                          activeProblemId: prob.id,
                          activeFileId: prob.codeFileId,
                          compiler: {
                            ...p.compiler,
                            cpuTimeLimitSec: prob.timeLimitMs / 1000,
                            memoryLimitKb: prob.memoryLimitKb,
                          },
                        }))
                      }
                      className="text-left flex-1 cursor-pointer"
                    >
                      <div className="font-semibold">{prob.title}</div>
                      <div className="text-[11px] tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                        TL: {prob.timeLimitMs}ms · ML: {Math.round(prob.memoryLimitKb / 1024)}MB
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        ctx.updateProject((p) => ({
                          ...p,
                          problems: p.problems.filter((item) => item.id !== prob.id),
                        }))
                      }
                      aria-label={`Remove problem ${prob.title}`}
                      className="p-1 cursor-pointer"
                      style={{ color: 'var(--yuzu-red)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      );

    /* ---------------- D. NOTES & DOCUMENTS ---------------- */
    case 'notepad': {
      const noteText = typeof widget.state.text === 'string' ? widget.state.text : '';
      return (
        <div className="h-full flex flex-col p-2.5 gap-1.5 text-xs">
          <div className="flex justify-between items-center text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
            <span>Independent Instance Note</span>
            <button
              type="button"
              onClick={() => ctx.updateWidgetState(widget.id, { text: '' })}
              className="underline cursor-pointer"
            >
              Clear
            </button>
          </div>
          <textarea
            value={noteText}
            onChange={(e) => {
              const val = e.target.value;
              ctx.updateWidgetState(widget.id, { text: val });
              ctx.emitWidgetSignal(widget.id, 'text', val);
            }}
            placeholder="Write scratch notes here..."
            aria-label="Notepad text"
            className="flex-1 p-2 rounded-none border outline-none resize-none leading-relaxed"
            style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
          />
        </div>
      );
    }

    case 'markdown-editor':
      return (
        <div className="h-full flex flex-col p-2.5 gap-2 text-xs">
          <div className="flex items-center gap-1 flex-wrap">
            {[
              { label: 'H1', ins: '# ' },
              { label: 'Bold', ins: '**bold**' },
              { label: 'Code', ins: '\n```cpp\n\n```\n' },
              { label: 'List', ins: '\n- item' },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => ctx.updateProject((p) => ({ ...p, sharedMarkdown: p.sharedMarkdown + b.ins }))}
                className="px-2 py-0.5 rounded-none border text-[11px] cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                {b.label}
              </button>
            ))}
          </div>
          <textarea
            value={project.sharedMarkdown}
            onChange={(e) => {
              const val = e.target.value;
              ctx.updateProject((p) => ({ ...p, sharedMarkdown: val }));
              ctx.emitWidgetSignal(widget.id, 'text', val);
            }}
            placeholder="# Problem Analysis&#10;Write Markdown notes here..."
            aria-label="Markdown editor"
            className="flex-1 p-2.5 rounded-none border font-mono text-xs outline-none resize-none"
            style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
          />
        </div>
      );

    case 'markdown-preview':
      return (
        <div className="h-full overflow-y-auto p-3 text-xs">
          {project.sharedMarkdown.trim() ? (
            <SafeMarkdownView source={project.sharedMarkdown} />
          ) : (
            <div className="p-6 text-center opacity-70">
              No Markdown content yet. Open a Markdown Editor widget to write notes.
            </div>
          )}
        </div>
      );

    case 'todo-list': {
      const doneCount = project.todos.filter((t) => t.done).length;
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs overflow-hidden">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!todoInput.trim()) return;
              const item: TodoItem = { id: createId('todo'), text: todoInput.trim(), done: false };
              const nextTodos = [...project.todos, item];
              ctx.updateProject((p) => ({ ...p, todos: [...p.todos, item] }));
              ctx.emitWidgetSignal(widget.id, 'todos', nextTodos);
              setTodoInput('');
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={todoInput}
              onChange={(e) => setTodoInput(e.target.value)}
              placeholder="Add task..."
              aria-label="New todo task"
              className="flex-1 px-2 py-1 rounded-none border outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-none font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              Add
            </button>
          </form>

          <div className="text-[11px] flex justify-between tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
            <span>{doneCount} / {project.todos.length} completed</span>
            {doneCount > 0 && (
              <button
                type="button"
                onClick={() => ctx.updateProject((p) => ({ ...p, todos: p.todos.filter((t) => !t.done) }))}
                className="underline cursor-pointer"
              >
                Clear done
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {project.todos.map((t) => (
              <div
                key={t.id}
                className="p-1.5 rounded-none border flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
              >
                <label className="flex items-center gap-2 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={t.done}
                    onChange={() =>
                      ctx.updateProject((p) => ({
                        ...p,
                        todos: p.todos.map((item) => (item.id === t.id ? { ...item, done: !item.done } : item)),
                      }))
                    }
                  />
                  <span className={t.done ? 'line-through opacity-60' : ''}>{t.text}</span>
                </label>
                <button
                  type="button"
                  onClick={() => ctx.updateProject((p) => ({ ...p, todos: p.todos.filter((item) => item.id !== t.id) }))}
                  aria-label={`Delete task ${t.text}`}
                  className="p-0.5 cursor-pointer"
                  style={{ color: 'var(--yuzu-red)' }}
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'study-notes':
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs overflow-y-auto">
          <div className="space-y-1.5 pb-2 border-b" style={{ borderColor: 'var(--yuzu-border)' }}>
            <input
              type="text"
              placeholder="Topic (e.g. Dynamic Programming)"
              value={studyForm.topic}
              onChange={(e) => setStudyForm({ ...studyForm, topic: e.target.value })}
              className="w-full px-2 py-1 rounded-none border outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <textarea
              rows={2}
              placeholder="Key takeaways & complexity..."
              value={studyForm.content}
              onChange={(e) => setStudyForm({ ...studyForm, content: e.target.value })}
              className="w-full px-2 py-1 rounded-none border outline-none resize-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <button
              type="button"
              onClick={() => {
                if (!studyForm.topic.trim()) return;
                const entry: StudyNote = {
                  id: createId('study'),
                  topic: studyForm.topic.trim(),
                  content: studyForm.content.trim(),
                  updatedAt: Date.now(),
                };
                ctx.updateProject((p) => ({ ...p, studyNotes: [entry, ...p.studyNotes] }));
                setStudyForm({ topic: '', content: '' });
              }}
              className="px-3 py-1 rounded-none font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              Save Study Note
            </button>
          </div>
          <div className="space-y-2">
            {project.studyNotes.map((n) => (
              <div key={n.id} className="p-2 rounded-none border" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
                <div className="flex items-center justify-between font-semibold">
                  <span>{n.topic}</span>
                  <button
                    type="button"
                    onClick={() => ctx.updateProject((p) => ({ ...p, studyNotes: p.studyNotes.filter((item) => item.id !== n.id) }))}
                    aria-label={`Delete study note ${n.topic}`}
                    className="p-0.5 cursor-pointer"
                    style={{ color: 'var(--yuzu-red)' }}
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
                <p className="text-[11px] mt-1 whitespace-pre-wrap" style={{ color: 'var(--yuzu-text-muted)' }}>
                  {n.content}
                </p>
              </div>
            ))}
          </div>
        </div>
      );

    /* ---------------- E. UTILITIES ---------------- */
    case 'calculator': {
      const evalCalc = () => {
        const res = evaluateMathExpression(calcInput);
        setCalcHistory((h) => [
          { expr: calcInput, res: res.ok ? String(res.value) : `Error: ${res.error}` },
          ...h,
        ].slice(0, 10));
        if (res.ok) {
          setCalcInput(String(res.value));
          ctx.emitWidgetSignal(widget.id, 'result', res.value);
          ctx.emitWidgetSignal(widget.id, 'result-text', String(res.value));
        }
      };
      return (
        <div className="h-full flex flex-col p-3 gap-2 text-xs">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={calcInput}
              onChange={(e) => setCalcInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && evalCalc()}
              placeholder="e.g. (2^10 + 15) % 7"
              aria-label="Calculator expression"
              className="flex-1 px-2.5 py-1.5 rounded-none border font-mono outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <button
              type="button"
              onClick={evalCalc}
              className="px-3 py-1 rounded-none font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              =
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1 font-mono">
            {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '^', '%', '+'].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setCalcInput((s) => s + key)}
                className="py-1.5 rounded-none border cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
              >
                {key}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto space-y-1 font-mono text-[11px]">
            {calcHistory.map((h, i) => (
              <div key={i} className="flex justify-between">
                <span className="opacity-70">{h.expr}</span>
                <span className="font-semibold">{h.res}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'char-line-counter': {
      const activeFile = project.files.find((f) => f.id === project.activeFileId);
      const rawConnected = widget.state.lastConnectionPayload;
      const hasConnectedPayload = rawConnected !== undefined && rawConnected !== null;
      const connectedText =
        typeof rawConnected === 'string'
          ? rawConnected
          : hasConnectedPayload
          ? typeof rawConnected === 'object'
            ? JSON.stringify(rawConnected, null, 2)
            : String(rawConnected)
          : '';
      const targetText =
        counterMode === 'active-file'
          ? activeFile?.content || ''
          : counterMode === 'connected'
          ? connectedText
          : counterCustom;
      const lines = targetText === '' ? 0 : targetText.split('\n').length;
      const words = targetText.trim() ? targetText.trim().split(/\s+/).length : 0;
      const chars = targetText.length;
      const bytes = new TextEncoder().encode(targetText).length;
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCounterMode('active-file')}
              className="px-2 py-1 rounded-none border cursor-pointer"
              style={{
                borderColor: counterMode === 'active-file' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                backgroundColor: counterMode === 'active-file' ? 'var(--yuzu-accent-soft)' : 'transparent',
              }}
            >
              Active File ({activeFile?.name || 'None'})
            </button>
            {hasConnectedPayload && (
              <button
                type="button"
                onClick={() => setCounterMode('connected')}
                className="px-2 py-1 rounded-none border cursor-pointer"
                style={{
                  borderColor: counterMode === 'connected' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  backgroundColor: counterMode === 'connected' ? 'var(--yuzu-accent-soft)' : 'transparent',
                }}
              >
                Connected Input
              </button>
            )}
            <button
              type="button"
              onClick={() => setCounterMode('custom')}
              className="px-2 py-1 rounded-none border cursor-pointer"
              style={{
                borderColor: counterMode === 'custom' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                backgroundColor: counterMode === 'custom' ? 'var(--yuzu-accent-soft)' : 'transparent',
              }}
            >
              Custom Text
            </button>
          </div>
          {counterMode === 'custom' && (
            <textarea
              rows={3}
              value={counterCustom}
              onChange={(e) => setCounterCustom(e.target.value)}
              placeholder="Paste text to measure..."
              className="p-2 rounded-none border font-mono text-[11px] resize-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
          )}
          <div className="grid grid-cols-2 gap-2 tabular-nums">
            <div className="p-2 rounded-none border" style={{ borderColor: 'var(--yuzu-border)' }}>Lines: <strong>{lines}</strong></div>
            <div className="p-2 rounded-none border" style={{ borderColor: 'var(--yuzu-border)' }}>Words: <strong>{words}</strong></div>
            <div className="p-2 rounded-none border" style={{ borderColor: 'var(--yuzu-border)' }}>Characters: <strong>{chars}</strong></div>
            <div className="p-2 rounded-none border" style={{ borderColor: 'var(--yuzu-border)' }}>UTF-8 Bytes: <strong>{bytes}</strong></div>
          </div>
        </div>
      );
    }

    case 'color-picker': {
      const r = parseInt(pickedColor.slice(1, 3), 16) || 0;
      const g = parseInt(pickedColor.slice(3, 5), 16) || 0;
      const b = parseInt(pickedColor.slice(5, 7), 16) || 0;
      return (
        <div className="h-full flex flex-col p-3 gap-2.5 text-xs">
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={pickedColor}
              onChange={(e) => setPickedColor(e.target.value)}
              aria-label="Pick color"
              className="w-12 h-10 rounded-none border cursor-pointer"
            />
            <div className="font-mono space-y-1">
              <div>HEX: <strong>{pickedColor.toUpperCase()}</strong></div>
              <div>RGB: <strong>rgb({r}, {g}, {b})</strong></div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['#EAB308', '#D97706', '#EA580C', '#15803D', '#FCFBF7', '#181C17'].map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => setPickedColor(sw)}
                aria-label={`Swatch ${sw}`}
                className="w-6 h-6 rounded-none border cursor-pointer"
                style={{ backgroundColor: sw, borderColor: 'var(--yuzu-border)' }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(pickedColor.toUpperCase())}
            className="px-3 py-1.5 rounded-none border self-start flex items-center gap-1 cursor-pointer"
            style={{ borderColor: 'var(--yuzu-border)' }}
          >
            <Copy className="w-3 h-3" aria-hidden="true" />
            Copy HEX
          </button>
        </div>
      );
    }

    case 'clock': {
      const secs = Math.floor(swMs / 1000);
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      return (
        <div className="h-full flex flex-col items-center justify-center p-3 gap-2 text-center tabular-nums">
          <div className="font-mono text-2xl font-bold">{nowTime.toLocaleTimeString()}</div>
          <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
            {nowTime.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
          </div>
          <div className="pt-2 border-t w-full flex items-center justify-center gap-2 text-xs" style={{ borderColor: 'var(--yuzu-border)' }}>
            <span className="font-mono font-semibold">Stopwatch {mm}:{ss}</span>
            <button
              type="button"
              onClick={() => setSwRunning((r) => !r)}
              className="px-2 py-0.5 rounded-none font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent-soft)', color: 'var(--yuzu-accent)' }}
            >
              {swRunning ? 'Pause' : 'Start'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSwRunning(false);
                setSwMs(0);
              }}
              className="px-2 py-0.5 rounded-none border cursor-pointer"
              style={{ borderColor: 'var(--yuzu-border)' }}
            >
              Reset
            </button>
          </div>
        </div>
      );
    }

    case 'unit-converter': {
      const kbVal = Number(convBytes) || 0;
      const decVal = parseInt(convDec, 10);
      return (
        <div className="h-full overflow-y-auto p-3 space-y-3 text-xs tabular-nums">
          <div>
            <label className="block font-semibold mb-1">Memory (MB to KB / Bytes)</label>
            <input
              type="number"
              value={convBytes}
              onChange={(e) => setConvBytes(e.target.value)}
              className="w-full px-2 py-1 rounded-none border font-mono"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <div className="mt-1 text-[11px] font-mono" style={{ color: 'var(--yuzu-text-muted)' }}>
              {kbVal} MB = {kbVal * 1024} KB = {kbVal * 1024 * 1024} Bytes
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Decimal to Hex / Binary</label>
            <input
              type="number"
              value={convDec}
              onChange={(e) => setConvDec(e.target.value)}
              className="w-full px-2 py-1 rounded-none border font-mono"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <div className="mt-1 text-[11px] font-mono break-all" style={{ color: 'var(--yuzu-text-muted)' }}>
              Hex: {Number.isFinite(decVal) ? `0x${(decVal >>> 0).toString(16).toUpperCase()}` : '—'} · Bin: {Number.isFinite(decVal) ? `0b${(decVal >>> 0).toString(2)}` : '—'}
            </div>
          </div>
        </div>
      );
    }

    /* ---------------- F. WIDGET MANAGEMENT ---------------- */
    case 'widget-settings':
    case 'appearance-customization':
      return (
        <div className="h-full overflow-y-auto p-3 space-y-3 text-xs">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={ctx.openThemeStore}
              className="px-2.5 py-1.5 font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              Open Theme Store
            </button>
            <button
              type="button"
              onClick={ctx.openGlobalSettings}
              className="px-2.5 py-1.5 border font-medium cursor-pointer"
              style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
            >
              Open Appearance Settings
            </button>
          </div>
          <div className="font-semibold" style={{ color: 'var(--yuzu-text-muted)' }}>
            Select a widget instance to customize in the right Settings Panel:
          </div>
          {Object.values(project.workspace.widgets).map((w) => (
            <div
              key={w.id}
              className="p-2 rounded-none border flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
            >
              <span className="truncate font-medium">{w.appearance.title}</span>
              <button
                type="button"
                onClick={() => ctx.openWidgetSettings(w.id)}
                className="px-2.5 py-1 rounded-none font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
              >
                Configure
              </button>
            </div>
          ))}
        </div>
      );

    case 'layout-settings':
      return (
        <div className="h-full overflow-y-auto p-3 space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">
              Grid Gap ({project.workspace.gridGap}px)
            </label>
            <input
              type="range"
              min={0}
              max={20}
              value={project.workspace.gridGap}
              onChange={(e) =>
                ctx.updateProject((p) => ({
                  ...p,
                  workspace: { ...p.workspace, gridGap: Number(e.target.value) },
                }))
              }
              className="w-full"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">
              Grid Row Height ({project.workspace.rowHeight}px)
            </label>
            <input
              type="range"
              min={48}
              max={110}
              step={4}
              value={project.workspace.rowHeight}
              onChange={(e) =>
                ctx.updateProject((p) => ({
                  ...p,
                  workspace: { ...p.workspace, rowHeight: Number(e.target.value) },
                }))
              }
              className="w-full"
            />
          </div>
          <div className="pt-2 border-t" style={{ borderColor: 'var(--yuzu-border)' }}>
            <button
              type="button"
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
              className="w-full px-3 py-1.5 rounded-none font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              Pack Panels Tightly (0px Gap)
            </button>
          </div>
        </div>
      );

    case 'widget-list':
      return (
        <div className="h-full overflow-y-auto p-2.5 space-y-1.5 text-xs">
          {project.workspace.panels.map((panel) => (
            <div
              key={panel.id}
              className="p-2 rounded-none border space-y-1"
              style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
            >
              <div className="text-[11px] tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                Panel ({panel.colSpan}×{panel.rowSpan}) · {panel.widgetIds.length} tab(s)
              </div>
              {panel.widgetIds.map((wId) => {
                const w = project.workspace.widgets[wId];
                if (!w) return null;
                return (
                  <div key={wId} className="flex items-center justify-between gap-2 pl-2">
                    <span className="truncate font-medium">{w.appearance.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => ctx.openWidgetSettings(w.id)}
                        className="px-1.5 py-0.5 rounded-none border text-[11px] cursor-pointer"
                        style={{ borderColor: 'var(--yuzu-border)' }}
                      >
                        Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => ctx.duplicateWidget(w.id)}
                        className="px-1.5 py-0.5 rounded-none border text-[11px] cursor-pointer"
                        style={{ borderColor: 'var(--yuzu-border)' }}
                      >
                        Dup
                      </button>
                      <button
                        type="button"
                        onClick={() => ctx.closeWidget(w.id)}
                        className="px-1.5 py-0.5 rounded-none text-[11px] cursor-pointer"
                        style={{ color: 'var(--yuzu-red)' }}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      );

    case 'ai-assistant':
      return <AiAssistantWidget ctx={ctx} />;

    case 'global-search':
      return <GlobalSearchWidget ctx={ctx} />;

    case 'code-outline':
      return <CodeOutlineWidget ctx={ctx} />;

    case 'diff-viewer':
      return <DiffViewerWidget ctx={ctx} />;

    case 'git-client':
      return <GitClientWidget ctx={ctx} />;

    case 'connection-editor':
      return (
        <ConnectionEditorView
          graph={project.connectionGraph || createDefaultConnectionGraph()}
          workspaceWidgets={project.workspace.widgets}
          templates={ctx.settings.connectionTemplates || []}
          nodeInputs={ctx.connectionNodeInputs}
          nodeOutputs={ctx.connectionNodeOutputs}
          logs={ctx.connectionLogs}
          errors={ctx.connectionErrors}
          embedded
          onUpdateGraph={ctx.onUpdateConnectionGraph}
          onTestNodeOutput={ctx.onTestConnectionNodeOutput}
          onApplyTemplate={ctx.onApplyConnectionTemplate}
          onSaveTemplates={(updater) =>
            ctx.updateGlobalSettings((s) => ({
              ...s,
              connectionTemplates: updater(s.connectionTemplates || []),
            }))
          }
          onClearLogsAndErrors={ctx.onClearConnectionLogsAndErrors}
          onSaveProjectNow={ctx.onSaveProjectNow}
          onNotice={ctx.onNotice}
        />
      );

    case 'custom-widget': {
      const def = ctx.settings.customWidgetDefs.find((d) => d.id === widget.customDefId);
      return <CustomUserWidget widget={widget} def={def} ctx={ctx} />;
    }

    default:
      return null;
  }
}
