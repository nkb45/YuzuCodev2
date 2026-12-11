import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  Completion,
  CompletionContext,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import {
  findNext,
  findPrevious,
  highlightSelectionMatches,
  replaceAll,
  replaceNext,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Eye,
  EyeOff,
  FilePlus2,
  Replace,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { computeEffectiveThemeColors } from '../data/themes';
import { ProjectFile, ThemeDefinition } from '../types';
import {
  computeCodeMinimapLayout,
  computeEditorScrollFromMinimapY,
  tokenizeMinimapLine,
} from '../utils/minimap';

const CPP_KEYWORDS: Completion[] = [
  'alignas', 'alignof', 'and', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class',
  'const', 'constexpr', 'continue', 'decltype', 'default', 'delete', 'do', 'double',
  'else', 'enum', 'explicit', 'false', 'float', 'for', 'friend', 'if', 'inline', 'int',
  'long', 'mutable', 'namespace', 'new', 'noexcept', 'nullptr', 'operator', 'private',
  'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static', 'struct',
  'switch', 'template', 'this', 'throw', 'true', 'try', 'typedef', 'typename', 'union',
  'unsigned', 'using', 'virtual', 'void', 'volatile', 'while',
  'std', 'vector', 'string', 'map', 'unordered_map', 'set', 'unordered_set', 'pair',
  'tuple', 'queue', 'priority_queue', 'stack', 'deque', 'array', 'sort', 'lower_bound',
  'upper_bound', 'binary_search', 'min', 'max', 'swap', 'reverse', 'accumulate', 'iota',
  'cin', 'cout', 'cerr', 'endl', 'ios', 'sync_with_stdio', 'tie', 'numeric_limits',
  'make_pair', 'push_back', 'emplace_back', 'pop_back', 'size', 'empty', 'begin', 'end',
  'int64_t', 'uint64_t', 'size_t', 'bits/stdc++.h', 'iostream', 'algorithm',
].map((label) => ({
  label,
  type: label.startsWith('std') || label.includes('vector') || label.includes('map') ? 'type' : 'keyword',
}));

function cppIdentifierCompletion(context: CompletionContext) {
  const word = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;

  const docText = context.state.doc.toString();
  const matches = docText.match(/\b[A-Za-z_][A-Za-z0-9_]{1,40}\b/g) || [];
  const seen = new Set<string>(CPP_KEYWORDS.map((k) => k.label));
  const dynamicOptions: Completion[] = [];
  for (const token of matches) {
    if (!seen.has(token) && token !== word.text) {
      seen.add(token);
      dynamicOptions.push({ label: token, type: 'variable' });
    }
  }

  return {
    from: word.from,
    options: [...CPP_KEYWORDS, ...dynamicOptions],
  };
}

function buildYuzuCodeTheme(
  themeDef: ThemeDefinition,
  fontSize: number,
  fontFamily: string,
  lineHeight: number,
  accentOverride?: string,
  editorBgOverride?: string,
  textOverride?: string,
  borderOverride?: string
) {
  const { colors, isDark } = computeEffectiveThemeColors(themeDef, {
    accentColor: accentOverride,
    editorBgColor: editorBgOverride,
    textColor: textOverride,
    borderColor: borderOverride,
  });

  const bg = colors.editorBg;
  const gutterBg = colors.headerBg;
  const gutterText = colors.textSubtle;
  const activeLine = isDark ? 'rgba(250, 204, 21, 0.07)' : 'rgba(217, 119, 6, 0.06)';
  const selectionBg = isDark ? 'rgba(250, 204, 21, 0.22)' : 'rgba(234, 179, 8, 0.24)';

  const editorTheme = EditorView.theme(
    {
      '&': {
        backgroundColor: bg,
        color: colors.text,
        fontSize: `${fontSize}px`,
        height: '100%',
      },
      '.cm-content': {
        fontFamily,
        lineHeight: String(lineHeight),
        padding: '8px 0',
      },
      '.cm-gutters': {
        backgroundColor: gutterBg,
        color: gutterText,
        borderRight: `1px solid ${colors.border}`,
        fontFamily,
      },
      '.cm-activeLine': { backgroundColor: activeLine },
      '.cm-activeLineGutter': {
        backgroundColor: activeLine,
        color: colors.accent,
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
        backgroundColor: selectionBg,
      },
      '.cm-cursor': {
        borderLeftColor: colors.accent,
      },
      '.cm-searchMatch': {
        backgroundColor: 'rgba(234, 179, 8, 0.35)',
        outline: `1px solid ${colors.accent}`,
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: 'rgba(234, 88, 12, 0.45)',
      },
      '.cm-tooltip.cm-tooltip-autocomplete': {
        backgroundColor: colors.surface,
        border: `1px solid ${colors.border}`,
        borderRadius: '0px',
        color: colors.text,
      },
    },
    { dark: isDark }
  );

  const highlight = HighlightStyle.define([
    { tag: tags.keyword, color: colors.syntaxKeyword, fontWeight: '600' },
    { tag: [tags.typeName, tags.className], color: colors.green },
    { tag: [tags.string, tags.special(tags.string)], color: colors.syntaxString },
    { tag: tags.number, color: colors.accent },
    { tag: tags.comment, color: colors.syntaxComment, fontStyle: 'italic' },
    { tag: tags.function(tags.variableName), color: colors.syntaxFunction },
    { tag: tags.variableName, color: colors.syntaxVariable },
    { tag: tags.meta, color: isDark ? '#C084FC' : '#7E22CE' },
    { tag: tags.operator, color: colors.textMuted },
  ]);

  return [editorTheme, syntaxHighlighting(highlight)];
}

export interface EditorRegisteredActions {
  insertText: (txt: string) => void;
  openSearch: () => void;
  scrollToLine: (lineNumber: number) => void;
}

interface CodeEditorPaneProps {
  widgetId: string;
  files: ProjectFile[];
  openTabIds: string[];
  activeTabId: string | null;
  themeDef: ThemeDefinition;
  accentOverride?: string;
  editorBgOverride?: string;
  borderOverride?: string;
  textOverride?: string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  tabSize: number;
  wordWrap: boolean;
  showMinimap: boolean;
  showLineNumbers: boolean;
  highlightActiveLineEnabled: boolean;
  autoIndentEnabled: boolean;
  bracketMatchingEnabled: boolean;
  onSelectTab: (fileId: string) => void;
  onCloseTab: (fileId: string) => void;
  onReorderOrAcceptTab: (sourceWidgetId: string, fileId: string) => void;
  onUpdateFileContent: (fileId: string, content: string) => void;
  onCreateNewFile: () => void;
  onToggleMinimap: () => void;
  onFormatActiveFile: (fileId: string) => void;
  onCursorPositionChange?: (line: number, col: number) => void;
  onSendSelectionToAi?: (info: {
    fileId: string;
    fileName: string;
    selection: string;
    lineFrom: number;
    lineTo: number;
  }) => void;
  registerEditorActions?: (widgetId: string, actions: EditorRegisteredActions) => void;
}

export function CodeEditorPane({
  widgetId,
  files,
  openTabIds,
  activeTabId,
  themeDef,
  accentOverride,
  editorBgOverride,
  borderOverride,
  textOverride,
  fontFamily,
  fontSize,
  lineHeight,
  tabSize,
  wordWrap,
  showMinimap,
  showLineNumbers,
  highlightActiveLineEnabled,
  autoIndentEnabled,
  bracketMatchingEnabled,
  onSelectTab,
  onCloseTab,
  onReorderOrAcceptTab,
  onUpdateFileContent,
  onCreateNewFile,
  onToggleMinimap,
  onFormatActiveFile,
  onCursorPositionChange,
  onSendSelectionToAi,
  registerEditorActions,
}: CodeEditorPaneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapDragRef = useRef(false);

  const themeCompRef = useRef(new Compartment());
  const wrapCompRef = useRef(new Compartment());
  const tabSizeCompRef = useRef(new Compartment());
  const lineNumbersCompRef = useRef(new Compartment());
  const activeLineCompRef = useRef(new Compartment());
  const autoIndentCompRef = useRef(new Compartment());
  const bracketMatchCompRef = useRef(new Compartment());

  const [showSearch, setShowSearch] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [tabDragOver, setTabDragOver] = useState(false);
  const [cursorInfo, setCursorInfo] = useState({ line: 1, col: 1 });
  const [hasSelection, setHasSelection] = useState(false);

  const openTabs = useMemo(() => {
    return openTabIds
      .map((id) => files.find((f) => f.id === id))
      .filter((f): f is ProjectFile => Boolean(f));
  }, [openTabIds, files]);

  const activeFile = useMemo(
    () => openTabs.find((f) => f.id === activeTabId) || openTabs[0] || null,
    [openTabs, activeTabId]
  );

  const activeFileRef = useRef(activeFile);
  activeFileRef.current = activeFile;

  const onUpdateRef = useRef(onUpdateFileContent);
  onUpdateRef.current = onUpdateFileContent;

  const onCursorRef = useRef(onCursorPositionChange);
  onCursorRef.current = onCursorPositionChange;

  const searchStateRef = useRef({ showSearch: false, searchText: '', caseSensitive: false });
  searchStateRef.current = { showSearch, searchText, caseSensitive };

  const drawMinimap = (view: EditorView) => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(48, Math.round(rect.width || 80));
    const cssHeight = Math.max(48, Math.round(rect.height || 320));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const { colors, isDark } = computeEffectiveThemeColors(themeDef, {
      accentColor: accentOverride,
      editorBgColor: editorBgOverride,
      borderColor: borderOverride,
      textColor: textOverride,
    });
    ctx.fillStyle = colors.headerBg;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    const doc = view.state.doc;
    const totalLines = doc.lines;
    const scroller = view.scrollDOM;
    const activeLine = doc.lineAt(view.state.selection.main.head).number;
    const layout = computeCodeMinimapLayout({
      totalLines,
      canvasHeight: cssHeight,
      scrollTop: scroller.scrollTop,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
      lineStep: 3,
      activeLine,
    });

    // Subtle viewport slider behind code tokens
    ctx.fillStyle = isDark ? 'rgba(250, 204, 21, 0.12)' : 'rgba(217, 119, 6, 0.11)';
    ctx.fillRect(0, layout.vpTop, cssWidth, layout.vpHeight);

    // Active cursor line indicator
    if (layout.activeLineY !== null) {
      ctx.fillStyle = isDark ? 'rgba(250, 204, 21, 0.22)' : 'rgba(217, 119, 6, 0.18)';
      ctx.fillRect(0, layout.activeLineY, cssWidth, Math.max(2, layout.lineStep));
    }

    const searchQuery = searchStateRef.current.showSearch ? searchStateRef.current.searchText.trim() : '';
    const searchNeedle = searchStateRef.current.caseSensitive ? searchQuery : searchQuery.toLowerCase();

    const charW = 0.72;
    const leftPad = 5;
    const maxX = cssWidth - 4;
    const tokenColorMap: Record<string, string> = {
      comment: colors.syntaxComment,
      preprocessor: isDark ? '#C084FC' : '#7E22CE',
      string: colors.syntaxString,
      keyword: colors.syntaxKeyword,
      type: colors.green,
      number: colors.accent,
      identifier: colors.syntaxVariable || colors.text,
      symbol: colors.textMuted,
    };

    for (let lineNum = layout.startLine; lineNum <= layout.endLine; lineNum++) {
      const lineText = doc.line(lineNum).text;
      const y = (lineNum - 1) * layout.lineStep - layout.minimapScrollTop + 2;
      if (y > cssHeight || y + layout.lineStep < 0) continue;

      if (searchNeedle) {
        const hay = searchStateRef.current.caseSensitive ? lineText : lineText.toLowerCase();
        if (hay.includes(searchNeedle)) {
          ctx.fillStyle = 'rgba(234, 179, 8, 0.35)';
          ctx.fillRect(0, y - 0.5, cssWidth, layout.lineStep);
          ctx.fillStyle = colors.accent;
          ctx.fillRect(cssWidth - 3, y - 0.5, 3, layout.lineStep);
        }
      }

      if (!lineText.trim()) continue;

      const tokens = tokenizeMinimapLine(lineText);
      let cursorX = leftPad;
      for (const token of tokens) {
        if (cursorX >= maxX) break;
        const expandedLen =
          token.kind === 'whitespace' ? token.text.replace(/\t/g, '  ').length : token.text.length;
        const pxW = expandedLen * charW;
        if (token.kind !== 'whitespace') {
          const drawW = Math.min(maxX - cursorX, Math.max(1.2, pxW - 0.25));
          ctx.fillStyle = tokenColorMap[token.kind] || colors.textMuted;
          ctx.globalAlpha = token.kind === 'symbol' ? 0.65 : 0.9;
          ctx.fillRect(cursorX, y, drawW, 1.8);
        }
        cursorX += pxW;
      }
      ctx.globalAlpha = 1;
    }

    // Crisp viewport border
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, layout.vpTop + 0.5, cssWidth - 1, Math.max(2, layout.vpHeight - 1));
    ctx.restore();
  };

  useEffect(() => {
    if (!hostRef.current) return;

    const initialDoc = activeFileRef.current?.content ?? '';
    const state = EditorState.create({
      doc: initialDoc,
      extensions: [
        lineNumbersCompRef.current.of(showLineNumbers ? lineNumbers() : []),
        activeLineCompRef.current.of(
          highlightActiveLineEnabled ? [highlightActiveLineGutter(), highlightActiveLine()] : []
        ),
        history(),
        foldGutter(),
        bracketMatchCompRef.current.of(bracketMatchingEnabled ? bracketMatching() : []),
        autoIndentCompRef.current.of(autoIndentEnabled ? indentOnInput() : []),
        closeBrackets(),
        highlightSelectionMatches(),
        cpp(),
        autocompletion({ override: [cppIdentifierCompletion] }),
        themeCompRef.current.of(
          buildYuzuCodeTheme(themeDef, fontSize, fontFamily, lineHeight, accentOverride, editorBgOverride, textOverride, borderOverride)
        ),
        wrapCompRef.current.of(wordWrap ? EditorView.lineWrapping : []),
        tabSizeCompRef.current.of(indentUnit.of(' '.repeat(tabSize))),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          ...foldKeymap,
          indentWithTab,
          {
            key: 'Mod-f',
            run: () => {
              setShowSearch(true);
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && activeFileRef.current) {
            onUpdateRef.current(activeFileRef.current.id, update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const sel = update.state.selection.main;
            const line = update.state.doc.lineAt(sel.head);
            const col = sel.head - line.from + 1;
            setCursorInfo({ line: line.number, col });
            setHasSelection(!sel.empty);
            onCursorRef.current?.(line.number, col);
          }
          if (update.docChanged || update.geometryChanged || update.selectionSet) {
            drawMinimap(update.view);
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    const scroller = view.scrollDOM;
    const onScroll = () => drawMinimap(view);
    scroller.addEventListener('scroll', onScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => drawMinimap(view));
      if (minimapCanvasRef.current) ro.observe(minimapCanvasRef.current);
      ro.observe(scroller);
    }

    drawMinimap(view);

    return () => {
      ro?.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgetId]);

  useEffect(() => {
    if (!registerEditorActions) return;
    registerEditorActions(widgetId, {
      insertText: (txt: string) => {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: txt },
          selection: { anchor: from + txt.length },
        });
        view.focus();
      },
      openSearch: () => setShowSearch(true),
      scrollToLine: (lineNumber: number) => {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(view.state.doc.lines, lineNumber));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
        });
        view.focus();
      },
    });
  }, [widgetId, registerEditorActions]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const targetText = activeFile?.content ?? '';
    const currentText = view.state.doc.toString();
    if (currentText !== targetText) {
      view.dispatch({
        changes: { from: 0, to: currentText.length, insert: targetText },
      });
    }
    drawMinimap(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFile?.id, activeFile?.content]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        themeCompRef.current.reconfigure(
          buildYuzuCodeTheme(themeDef, fontSize, fontFamily, lineHeight, accentOverride, editorBgOverride, textOverride, borderOverride)
        ),
        wrapCompRef.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
        tabSizeCompRef.current.reconfigure(indentUnit.of(' '.repeat(tabSize))),
        lineNumbersCompRef.current.reconfigure(showLineNumbers ? lineNumbers() : []),
        activeLineCompRef.current.reconfigure(
          highlightActiveLineEnabled ? [highlightActiveLineGutter(), highlightActiveLine()] : []
        ),
        autoIndentCompRef.current.reconfigure(autoIndentEnabled ? indentOnInput() : []),
        bracketMatchCompRef.current.reconfigure(bracketMatchingEnabled ? bracketMatching() : []),
      ],
    });
    drawMinimap(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    themeDef,
    accentOverride,
    editorBgOverride,
    borderOverride,
    textOverride,
    fontFamily,
    fontSize,
    lineHeight,
    wordWrap,
    tabSize,
    showMinimap,
    showLineNumbers,
    highlightActiveLineEnabled,
    autoIndentEnabled,
    bracketMatchingEnabled,
  ]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const query = new SearchQuery({
      search: showSearch ? searchText : '',
      replace: replaceText,
      caseSensitive,
    });
    view.dispatch({ effects: setSearchQuery.of(query) });
    drawMinimap(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSearch, searchText, replaceText, caseSensitive]);

  const scrollEditorToMinimapClientY = (clientY: number) => {
    const view = viewRef.current;
    const canvas = minimapCanvasRef.current;
    if (!view || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scroller = view.scrollDOM;
    scroller.scrollTop = computeEditorScrollFromMinimapY({
      pointerY: clientY - rect.top,
      canvasHeight: Math.max(1, rect.height),
      totalLines: view.state.doc.lines,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
      lineStep: 3,
    });
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!minimapDragRef.current) return;
      scrollEditorToMinimapClientY(e.clientY);
    };
    const onMouseUp = () => {
      minimapDragRef.current = false;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const handleMinimapMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    minimapDragRef.current = true;
    scrollEditorToMinimapClientY(e.clientY);
  };

  const handleSendToAi = () => {
    const view = viewRef.current;
    if (!view || !activeFile || !onSendSelectionToAi) return;
    const sel = view.state.selection.main;
    const selectionText = sel.empty ? activeFile.content : view.state.sliceDoc(sel.from, sel.to);
    const lineFrom = sel.empty ? 1 : view.state.doc.lineAt(sel.from).number;
    const lineTo = sel.empty ? view.state.doc.lines : view.state.doc.lineAt(sel.to).number;
    onSendSelectionToAi({
      fileId: activeFile.id,
      fileName: activeFile.name,
      selection: selectionText,
      lineFrom,
      lineTo,
    });
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* File Tabs Bar */}
      <div
        className="flex items-center justify-between gap-2 px-2 py-1 border-b shrink-0 overflow-x-auto"
        style={{
          backgroundColor: tabDragOver ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface-alt)',
          borderColor: 'var(--yuzu-border)',
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-yuzucode-filetab')) {
            e.preventDefault();
            setTabDragOver(true);
          }
        }}
        onDragLeave={() => setTabDragOver(false)}
        onDrop={(e) => {
          setTabDragOver(false);
          const raw = e.dataTransfer.getData('application/x-yuzucode-filetab');
          if (!raw) return;
          try {
            const parsed = JSON.parse(raw) as { sourceWidgetId: string; fileId: string };
            if (parsed.fileId) {
              e.preventDefault();
              e.stopPropagation();
              onReorderOrAcceptTab(parsed.sourceWidgetId, parsed.fileId);
            }
          } catch {
            // ignore
          }
        }}
      >
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
          {openTabs.map((file) => {
            const isActive = activeFile?.id === file.id;
            return (
              <div
                key={file.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    'application/x-yuzucode-filetab',
                    JSON.stringify({ sourceWidgetId: widgetId, fileId: file.id })
                  );
                  e.dataTransfer.effectAllowed = 'move';
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs border shrink-0"
                style={{
                  backgroundColor: isActive ? 'var(--yuzu-surface)' : 'transparent',
                  borderColor: isActive ? 'var(--yuzu-border)' : 'transparent',
                  color: isActive ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(file.id)}
                  className="font-mono text-[11px] cursor-pointer whitespace-nowrap"
                >
                  {file.name}
                </button>
                <button
                  type="button"
                  onClick={() => onCloseTab(file.id)}
                  aria-label={`Close tab ${file.name}`}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={onCreateNewFile}
            title="New C++ file"
            aria-label="New file in editor"
            className="p-1 hover:opacity-80 cursor-pointer shrink-0"
            style={{ color: 'var(--yuzu-text-muted)' }}
          >
            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeFile && onSendSelectionToAi && (
            <button
              type="button"
              onClick={handleSendToAi}
              title={hasSelection ? 'Send selected code to AI Assistant' : 'Send active file to AI Assistant'}
              className="px-1.5 py-0.5 border text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
              style={{
                borderColor: hasSelection ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                backgroundColor: hasSelection ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface)',
                color: hasSelection ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)',
              }}
            >
              <Bot className="w-3 h-3" aria-hidden="true" />
              <span>{hasSelection ? 'Ask AI (Sel)' : 'Ask AI'}</span>
            </button>
          )}
          {activeFile && (
            <button
              type="button"
              onClick={() => onFormatActiveFile(activeFile.id)}
              title="Format C++ File"
              aria-label="Format C++ File"
              className="p-1 cursor-pointer"
              style={{ color: 'var(--yuzu-text-muted)' }}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSearch((s) => !s)}
            title="Find & Replace (Ctrl/Cmd+F)"
            aria-label="Toggle Find and Replace"
            className="p-1 cursor-pointer"
            style={{
              color: showSearch ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)',
            }}
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleMinimap}
            title={showMinimap ? 'Hide Minimap' : 'Show Minimap'}
            aria-label={showMinimap ? 'Hide Minimap' : 'Show Minimap'}
            className="p-1 cursor-pointer"
            style={{ color: showMinimap ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)' }}
          >
            {showMinimap ? <Eye className="w-3.5 h-3.5" aria-hidden="true" /> : <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Find & Replace Toolbar */}
      {showSearch && (
        <div
          className="px-2.5 py-1.5 border-b flex flex-wrap items-center gap-2 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--yuzu-surface-alt)',
            borderColor: 'var(--yuzu-border)',
          }}
        >
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Find..."
            aria-label="Find text"
            className="px-2 py-1 border text-xs w-36 outline-none font-mono"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
            }}
          />
          <button
            type="button"
            onClick={() => viewRef.current && findPrevious(viewRef.current)}
            aria-label="Find previous"
            className="p-1 border cursor-pointer"
            style={{ borderColor: 'var(--yuzu-border)' }}
          >
            <ArrowUp className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => viewRef.current && findNext(viewRef.current)}
            aria-label="Find next"
            className="p-1 border cursor-pointer"
            style={{ borderColor: 'var(--yuzu-border)' }}
          >
            <ArrowDown className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setCaseSensitive((c) => !c)}
            className="px-1.5 py-0.5 border text-[11px] font-mono cursor-pointer"
            style={{
              borderColor: caseSensitive ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
              backgroundColor: caseSensitive ? 'var(--yuzu-accent-soft)' : 'transparent',
            }}
            title="Match Case"
          >
            Aa
          </button>
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace..."
            aria-label="Replace text"
            className="px-2 py-1 border text-xs w-32 outline-none font-mono"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
            }}
          />
          <button
            type="button"
            onClick={() => viewRef.current && replaceNext(viewRef.current)}
            className="px-2 py-1 border text-[11px] cursor-pointer flex items-center gap-1"
            style={{ borderColor: 'var(--yuzu-border)' }}
          >
            <Replace className="w-3 h-3" aria-hidden="true" />
            Replace
          </button>
          <button
            type="button"
            onClick={() => viewRef.current && replaceAll(viewRef.current)}
            className="px-2 py-1 border text-[11px] cursor-pointer"
            style={{ borderColor: 'var(--yuzu-border)' }}
          >
            Replace All
          </button>
          <button
            type="button"
            onClick={() => setShowSearch(false)}
            aria-label="Close find bar"
            className="ml-auto p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Editor Body + Optional Minimap */}
      {!activeFile ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
          <p className="text-xs font-medium" style={{ color: 'var(--yuzu-text-muted)' }}>
            No file open in this Code Editor.
          </p>
          <button
            type="button"
            onClick={onCreateNewFile}
            className="px-3 py-1.5 text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
          >
            Create File
          </button>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div ref={hostRef} className="flex-1 min-w-0 h-full overflow-hidden" />
          {showMinimap && (
            <canvas
              ref={minimapCanvasRef}
              onMouseDown={handleMinimapMouseDown}
              title="Editor Minimap (click or drag to scroll)"
              aria-label="Editor Minimap (click or drag to scroll)"
              className="w-20 h-full shrink-0 border-l cursor-pointer block"
              style={{ borderColor: 'var(--yuzu-border)' }}
            />
          )}
        </div>
      )}

      {/* Compact Footer Info */}
      {activeFile && (
        <div
          className="px-2.5 py-0.5 border-t flex items-center justify-between text-[11px] tabular-nums shrink-0"
          style={{
            backgroundColor: 'var(--yuzu-surface-alt)',
            borderColor: 'var(--yuzu-border)',
            color: 'var(--yuzu-text-muted)',
          }}
        >
          <span>{activeFile.name}</span>
          <span>
            Ln {cursorInfo.line}, Col {cursorInfo.col} · C++
          </span>
        </div>
      )}
    </div>
  );
}
