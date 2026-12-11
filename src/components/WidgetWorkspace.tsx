import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  GripHorizontal,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Pin,
  Plus,
  RotateCcw,
  Settings2,
  SplitSquareHorizontal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { getCatalogItem } from '../data/catalog';
import {
  GridPanel,
  PanelHeaderMode,
  UiDensity,
  WidgetAppearance,
  WidgetInstance,
  WidgetTypeId,
  WorkspaceLayout,
} from '../types';
import { IconResolver, SELECTABLE_ICONS } from './IconResolver';

interface WidgetWorkspaceProps {
  workspace: WorkspaceLayout;
  editMode: boolean;
  selectedWidgetIdForSettings: string | null;
  showSettingsPanel: boolean;
  onOpenStore: () => void;
  onUpdateWorkspace: (next: WorkspaceLayout) => void;
  onAddWidgetAt: (type: WidgetTypeId, col?: number, row?: number) => void;
  onOpenWidgetSettings: (widgetId: string) => void;
  onCloseSettingsPanel: () => void;
  onDuplicateWidget: (widgetId: string) => void;
  onCloseWidget: (widgetId: string) => void;
  renderWidgetBody: (widget: WidgetInstance) => React.ReactNode;
}

type DockZone = 'left' | 'right' | 'top' | 'bottom' | 'center-tab';

const SHADOW_MAP: Record<WidgetAppearance['shadow'], string> = {
  none: 'none',
  sm: '0 1px 2px rgba(0, 0, 0, 0.08)',
  md: '0 4px 12px rgba(0, 0, 0, 0.12)',
  lg: '0 10px 24px rgba(0, 0, 0, 0.18)',
};

const DOCK_LABEL: Record<DockZone, string> = {
  left: 'Dock Left',
  right: 'Dock Right',
  top: 'Dock Top',
  bottom: 'Dock Bottom',
  'center-tab': 'Merge as Tab',
};

export function WidgetWorkspace({
  workspace,
  editMode,
  selectedWidgetIdForSettings,
  showSettingsPanel,
  onOpenStore,
  onUpdateWorkspace,
  onAddWidgetAt,
  onOpenWidgetSettings,
  onCloseSettingsPanel,
  onDuplicateWidget,
  onCloseWidget,
  renderWidgetBody,
}: WidgetWorkspaceProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [maximizedPanelId, setMaximizedPanelId] = useState<string | null>(null);
  const [mobileActivePanelId, setMobileActivePanelId] = useState<string | null>(null);
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsNarrowViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (workspace.panels.length === 0) {
      setMobileActivePanelId(null);
      return;
    }
    if (!mobileActivePanelId || !workspace.panels.some((p) => p.id === mobileActivePanelId)) {
      const editorPanel = workspace.panels.find((p) =>
        p.widgetIds.some((wid) => workspace.widgets[wid]?.type === 'code-editor')
      );
      setMobileActivePanelId(editorPanel?.id || workspace.panels[0].id);
    }
  }, [workspace.panels, workspace.widgets, mobileActivePanelId]);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    panelId: string;
    widgetId: string;
  } | null>(null);

  const [dockHover, setDockHover] = useState<{ panelId: string; zone: DockZone } | null>(null);

  const [resizingState, setResizingState] = useState<{
    panelId: string;
    startX: number;
    startY: number;
    origColSpan: number;
    origRowSpan: number;
  } | null>(null);

  const [movingState, setMovingState] = useState<{
    panelId: string;
    startX: number;
    startY: number;
    origCol: number;
    origRow: number;
  } | null>(null);

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // Esc closes Widget Settings Drawer or Restores Maximized Panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (maximizedPanelId) {
        e.preventDefault();
        setMaximizedPanelId(null);
      } else if (showSettingsPanel) {
        e.preventDefault();
        onCloseSettingsPanel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSettingsPanel, maximizedPanelId, onCloseSettingsPanel]);

  const maxRow = Math.max(1, workspace.panels.reduce((acc, p) => Math.max(acc, p.row + p.rowSpan), 0));

  useEffect(() => {
    if (!resizingState && !movingState) return;

    const handleMove = (e: MouseEvent) => {
      const container = gridRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const colWidth = Math.max(40, rect.width / 12);
      const rowStep =
        workspace.panels.length > 0
          ? Math.max(32, (rect.height - Math.max(0, maxRow - 1) * workspace.gridGap) / maxRow + workspace.gridGap)
          : workspace.rowHeight + workspace.gridGap;

      if (resizingState) {
        const dx = e.clientX - resizingState.startX;
        const dy = e.clientY - resizingState.startY;
        const deltaCols = Math.round(dx / colWidth);
        const deltaRows = Math.round(dy / rowStep);

        const targetPanel = workspace.panels.find((p) => p.id === resizingState.panelId);
        if (!targetPanel) return;
        const activeWidget = workspace.widgets[targetPanel.activeWidgetId];
        if (activeWidget?.appearance.locked) return;
        const cat = activeWidget ? getCatalogItem(activeWidget.type) : null;
        const minC = cat?.minColSpan ?? 2;
        const minR = cat?.minRowSpan ?? 2;

        const nextColSpan = Math.max(minC, Math.min(12 - targetPanel.col, resizingState.origColSpan + deltaCols));
        const nextRowSpan = Math.max(minR, Math.min(16, resizingState.origRowSpan + deltaRows));

        if (nextColSpan !== targetPanel.colSpan || nextRowSpan !== targetPanel.rowSpan) {
          onUpdateWorkspace({
            ...workspace,
            panels: workspace.panels.map((p) =>
              p.id === targetPanel.id ? { ...p, colSpan: nextColSpan, rowSpan: nextRowSpan } : p
            ),
          });
        }
      }

      if (movingState) {
        const dx = e.clientX - movingState.startX;
        const dy = e.clientY - movingState.startY;
        const deltaCols = Math.round(dx / colWidth);
        const deltaRows = Math.round(dy / rowStep);
        const targetPanel = workspace.panels.find((p) => p.id === movingState.panelId);
        if (!targetPanel) return;
        const activeWidget = workspace.widgets[targetPanel.activeWidgetId];
        if (activeWidget?.appearance.locked) return;

        const nextCol = Math.max(0, Math.min(12 - targetPanel.colSpan, movingState.origCol + deltaCols));
        const nextRow = Math.max(0, movingState.origRow + deltaRows);

        if (nextCol !== targetPanel.col || nextRow !== targetPanel.row) {
          onUpdateWorkspace({
            ...workspace,
            panels: workspace.panels.map((p) =>
              p.id === targetPanel.id ? { ...p, col: nextCol, row: nextRow } : p
            ),
          });
        }
      }
    };

    const handleUp = () => {
      setResizingState(null);
      setMovingState(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [resizingState, movingState, workspace, maxRow, onUpdateWorkspace]);

  const computeDockZone = (e: React.DragEvent<HTMLElement>): DockZone => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / Math.max(1, rect.width);
    const yPct = (e.clientY - rect.top) / Math.max(1, rect.height);
    if (xPct < 0.25) return 'left';
    if (xPct > 0.75) return 'right';
    if (yPct < 0.25) return 'top';
    if (yPct > 0.75) return 'bottom';
    return 'center-tab';
  };

  const handleSetActiveTab = (panelId: string, widgetId: string) => {
    onUpdateWorkspace({
      ...workspace,
      panels: workspace.panels.map((p) => (p.id === panelId ? { ...p, activeWidgetId: widgetId } : p)),
    });
  };

  const updateWidgetAppearanceById = (widgetId: string, patch: Partial<WidgetAppearance>) => {
    const w = workspace.widgets[widgetId];
    if (!w) return;
    onUpdateWorkspace({
      ...workspace,
      widgets: {
        ...workspace.widgets,
        [widgetId]: {
          ...w,
          appearance: { ...w.appearance, ...patch },
        },
      },
    });
  };

  const handleDockWidgetToTarget = (
    sourcePanelId: string,
    widgetId: string,
    targetPanelId: string,
    zone: DockZone
  ) => {
    if (sourcePanelId === targetPanelId && zone === 'center-tab') return;
    const srcPanel = workspace.panels.find((p) => p.id === sourcePanelId);
    const targetPanel = workspace.panels.find((p) => p.id === targetPanelId);
    if (!srcPanel || !targetPanel) return;

    if (zone === 'center-tab') {
      const nextPanels: GridPanel[] = [];
      for (const p of workspace.panels) {
        if (p.id === sourcePanelId) {
          const remaining = p.widgetIds.filter((id) => id !== widgetId);
          if (remaining.length > 0) {
            nextPanels.push({
              ...p,
              widgetIds: remaining,
              activeWidgetId: p.activeWidgetId === widgetId ? remaining[0] : p.activeWidgetId,
            });
          }
        } else if (p.id === targetPanelId) {
          const updatedIds = p.widgetIds.includes(widgetId) ? p.widgetIds : [...p.widgetIds, widgetId];
          nextPanels.push({
            ...p,
            widgetIds: updatedIds,
            activeWidgetId: widgetId,
          });
        } else {
          nextPanels.push(p);
        }
      }
      onUpdateWorkspace({ ...workspace, panels: nextPanels });
      return;
    }

    // 4-Edge Split Docking (left / right / top / bottom)
    if (sourcePanelId === targetPanelId && srcPanel.widgetIds.length <= 1) return;

    let basePanels = workspace.panels
      .map((p) => {
        if (p.id !== sourcePanelId) return p;
        const remaining = p.widgetIds.filter((id) => id !== widgetId);
        return remaining.length > 0
          ? {
              ...p,
              widgetIds: remaining,
              activeWidgetId: p.activeWidgetId === widgetId ? remaining[0] : p.activeWidgetId,
            }
          : null;
      })
      .filter((p): p is GridPanel => Boolean(p));

    const updatedTarget = basePanels.find((p) => p.id === targetPanelId);
    if (!updatedTarget) return;

    let createdPanel: GridPanel;
    let modifiedTarget = { ...updatedTarget };

    if ((zone === 'left' || zone === 'right') && updatedTarget.colSpan >= 4) {
      const half = Math.floor(updatedTarget.colSpan / 2);
      const rest = updatedTarget.colSpan - half;
      if (zone === 'left') {
        createdPanel = {
          id: `panel_${Date.now().toString(36)}`,
          col: updatedTarget.col,
          row: updatedTarget.row,
          colSpan: half,
          rowSpan: updatedTarget.rowSpan,
          widgetIds: [widgetId],
          activeWidgetId: widgetId,
        };
        modifiedTarget = { ...updatedTarget, col: updatedTarget.col + half, colSpan: rest };
      } else {
        createdPanel = {
          id: `panel_${Date.now().toString(36)}`,
          col: updatedTarget.col + half,
          row: updatedTarget.row,
          colSpan: rest,
          rowSpan: updatedTarget.rowSpan,
          widgetIds: [widgetId],
          activeWidgetId: widgetId,
        };
        modifiedTarget = { ...updatedTarget, colSpan: half };
      }
    } else if ((zone === 'top' || zone === 'bottom') && updatedTarget.rowSpan >= 4) {
      const topH = Math.floor(updatedTarget.rowSpan / 2);
      const botH = updatedTarget.rowSpan - topH;
      if (zone === 'top') {
        createdPanel = {
          id: `panel_${Date.now().toString(36)}`,
          col: updatedTarget.col,
          row: updatedTarget.row,
          colSpan: updatedTarget.colSpan,
          rowSpan: topH,
          widgetIds: [widgetId],
          activeWidgetId: widgetId,
        };
        modifiedTarget = { ...updatedTarget, row: updatedTarget.row + topH, rowSpan: botH };
      } else {
        createdPanel = {
          id: `panel_${Date.now().toString(36)}`,
          col: updatedTarget.col,
          row: updatedTarget.row + topH,
          colSpan: updatedTarget.colSpan,
          rowSpan: botH,
          widgetIds: [widgetId],
          activeWidgetId: widgetId,
        };
        modifiedTarget = { ...updatedTarget, rowSpan: topH };
      }
    } else {
      // Fallback if target is already minimum size: stack below cleanly
      const nextR = basePanels.reduce((acc, p) => Math.max(acc, p.row + p.rowSpan), 0);
      createdPanel = {
        id: `panel_${Date.now().toString(36)}`,
        col: updatedTarget.col,
        row: nextR,
        colSpan: updatedTarget.colSpan,
        rowSpan: Math.max(2, updatedTarget.rowSpan),
        widgetIds: [widgetId],
        activeWidgetId: widgetId,
      };
    }

    basePanels = basePanels.map((p) => (p.id === targetPanelId ? modifiedTarget : p)).concat(createdPanel);
    onUpdateWorkspace({ ...workspace, panels: basePanels });
  };

  const handleReorderTab = (panelId: string, widgetId: string, dir: -1 | 1) => {
    onUpdateWorkspace({
      ...workspace,
      panels: workspace.panels.map((p) => {
        if (p.id !== panelId) return p;
        const idx = p.widgetIds.indexOf(widgetId);
        const nextIdx = idx + dir;
        if (idx === -1 || nextIdx < 0 || nextIdx >= p.widgetIds.length) return p;
        const copy = [...p.widgetIds];
        [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
        return { ...p, widgetIds: copy };
      }),
    });
  };

  const handleExtractTabToPanel = (panelId: string, widgetId: string) => {
    const srcPanel = workspace.panels.find((p) => p.id === panelId);
    if (!srcPanel || srcPanel.widgetIds.length <= 1) return;

    const remaining = srcPanel.widgetIds.filter((id) => id !== widgetId);
    const splitHoriz = srcPanel.colSpan >= 4;
    const splitVert = !splitHoriz && srcPanel.rowSpan >= 4;

    const halfSpan = Math.max(2, Math.floor(srcPanel.colSpan / 2));
    const topH = Math.max(2, Math.floor(srcPanel.rowSpan / 2));

    const newPanel: GridPanel = splitHoriz
      ? {
          id: `panel_${Date.now().toString(36)}`,
          col: srcPanel.col + halfSpan,
          row: srcPanel.row,
          colSpan: srcPanel.colSpan - halfSpan,
          rowSpan: srcPanel.rowSpan,
          widgetIds: [widgetId],
          activeWidgetId: widgetId,
        }
      : splitVert
      ? {
          id: `panel_${Date.now().toString(36)}`,
          col: srcPanel.col,
          row: srcPanel.row + topH,
          colSpan: srcPanel.colSpan,
          rowSpan: srcPanel.rowSpan - topH,
          widgetIds: [widgetId],
          activeWidgetId: widgetId,
        }
      : {
          id: `panel_${Date.now().toString(36)}`,
          col: 0,
          row: maxRow,
          colSpan: 12,
          rowSpan: srcPanel.rowSpan,
          widgetIds: [widgetId],
          activeWidgetId: widgetId,
        };

    const nextPanels = workspace.panels.map((p) =>
      p.id === panelId
        ? {
            ...p,
            colSpan: splitHoriz ? halfSpan : p.colSpan,
            rowSpan: splitVert ? topH : p.rowSpan,
            widgetIds: remaining,
            activeWidgetId: p.activeWidgetId === widgetId ? remaining[0] : p.activeWidgetId,
          }
        : p
    );
    nextPanels.push(newPanel);
    onUpdateWorkspace({ ...workspace, panels: nextPanels });
  };

  const handleSplitPanel = (panelId: string, direction: 'horizontal' | 'vertical') => {
    const src = workspace.panels.find((p) => p.id === panelId);
    if (!src) return;
    const activeW = workspace.widgets[src.activeWidgetId];
    if (!activeW) return;

    const newWidgetId = `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const clonedWidget: WidgetInstance = {
      ...activeW,
      id: newWidgetId,
      appearance: { ...activeW.appearance },
      state: JSON.parse(JSON.stringify(activeW.state)),
    };

    let updatedSrc = { ...src };
    let newPanel: GridPanel;
    if (direction === 'horizontal' && src.colSpan >= 4) {
      const leftW = Math.floor(src.colSpan / 2);
      const rightW = src.colSpan - leftW;
      updatedSrc = { ...src, colSpan: leftW };
      newPanel = {
        id: `panel_${Date.now().toString(36)}`,
        col: src.col + leftW,
        row: src.row,
        colSpan: rightW,
        rowSpan: src.rowSpan,
        widgetIds: [newWidgetId],
        activeWidgetId: newWidgetId,
      };
    } else {
      const topH = Math.max(2, Math.floor(src.rowSpan / 2));
      const botH = Math.max(2, src.rowSpan - topH);
      updatedSrc = { ...src, rowSpan: topH };
      newPanel = {
        id: `panel_${Date.now().toString(36)}`,
        col: src.col,
        row: src.row + topH,
        colSpan: src.colSpan,
        rowSpan: botH,
        widgetIds: [newWidgetId],
        activeWidgetId: newWidgetId,
      };
    }

    onUpdateWorkspace({
      ...workspace,
      widgets: { ...workspace.widgets, [newWidgetId]: clonedWidget },
      panels: workspace.panels.map((p) => (p.id === panelId ? updatedSrc : p)).concat(newPanel),
    });
  };

  const selectedWidget = selectedWidgetIdForSettings
    ? workspace.widgets[selectedWidgetIdForSettings]
    : null;
  const selectedPanel = selectedWidgetIdForSettings
    ? workspace.panels.find((p) => p.widgetIds.includes(selectedWidgetIdForSettings))
    : null;

  const updateSelectedAppearance = (patch: Partial<WidgetAppearance>) => {
    if (!selectedWidget) return;
    updateWidgetAppearanceById(selectedWidget.id, patch);
  };

  const resetSelectedAppearance = () => {
    if (!selectedWidget) return;
    const cat = getCatalogItem(selectedWidget.type);
    updateSelectedAppearance({
      backgroundColor: '',
      textColor: '',
      borderColor: '',
      borderWidth: 1,
      borderRadius: 0,
      opacity: 1,
      shadow: 'none',
      headerVisible: true,
      headerMode: 'standard',
      density: 'comfortable',
      pinned: false,
      locked: false,
      minimized: false,
      fontSize: undefined,
      title: cat.name,
      icon: cat.icon,
    });
  };

  const maximizedPanel = maximizedPanelId
    ? workspace.panels.find((p) => p.id === maximizedPanelId) || null
    : null;

  const renderDockPreviewOverlay = (panelId: string) => {
    if (!dockHover || dockHover.panelId !== panelId) return null;
    const z = dockHover.zone;
    const boxClass =
      z === 'left'
        ? 'left-0 top-0 bottom-0 w-1/2'
        : z === 'right'
        ? 'right-0 top-0 bottom-0 w-1/2'
        : z === 'top'
        ? 'top-0 left-0 right-0 h-1/2'
        : z === 'bottom'
        ? 'bottom-0 left-0 right-0 h-1/2'
        : 'inset-2';
    return (
      <div
        className={`pointer-events-none absolute z-30 border-2 flex items-center justify-center ${boxClass}`}
        style={{
          backgroundColor: 'var(--yuzu-accent-soft)',
          borderColor: 'var(--yuzu-accent)',
        }}
      >
        <span
          className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide"
          style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
        >
          {DOCK_LABEL[z]}
        </span>
      </div>
    );
  };

  const renderPanelContent = (panel: GridPanel, isMaxOverlay: boolean) => {
    const activeWidget =
      workspace.widgets[panel.activeWidgetId] || workspace.widgets[panel.widgetIds[0]];
    if (!activeWidget) return null;

    const app = activeWidget.appearance;
    const isTabbed = panel.widgetIds.length > 1;
    const headerMode: PanelHeaderMode = app.headerMode || 'standard';
    const isLocked = Boolean(app.locked);
    const isPinned = Boolean(app.pinned);
    const isMinimized = Boolean(app.minimized) && !isMaxOverlay;
    const useHairlineCollapse =
      !isMaxOverlay && workspace.gridGap === 0 && app.borderWidth === 1 && !app.borderColor;
    const isFlushRight = panel.col + panel.colSpan >= 12;
    const isFlushBottom = panel.row + panel.rowSpan >= maxRow;

    const densityScale =
      app.density === 'compact' ? 'text-[11px]' : app.density === 'spacious' ? 'text-[13px]' : '';

    return (
      <section
        key={isMaxOverlay ? `max-${panel.id}` : panel.id}
        data-testid={`widget-panel-${activeWidget.type}`}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            panelId: panel.id,
            widgetId: activeWidget.id,
          });
        }}
        onDragOver={(e) => {
          if (
            e.dataTransfer.types.includes('application/x-yuzucode-widget-tab') ||
            e.dataTransfer.types.includes('application/x-yuzucode-panel-move')
          ) {
            e.preventDefault();
            const zone = computeDockZone(e);
            if (dockHover?.panelId !== panel.id || dockHover.zone !== zone) {
              setDockHover({ panelId: panel.id, zone });
            }
          }
        }}
        onDragLeave={() => {
          if (dockHover?.panelId === panel.id) setDockHover(null);
        }}
        onDrop={(e) => {
          const zone = computeDockZone(e);
          setDockHover(null);
          const raw =
            e.dataTransfer.getData('application/x-yuzucode-widget-tab') ||
            e.dataTransfer.getData('application/x-yuzucode-panel-move');
          if (!raw) return;
          try {
            const parsed = JSON.parse(raw) as { sourcePanelId: string; widgetId: string };
            if (parsed.widgetId && parsed.sourcePanelId) {
              e.preventDefault();
              e.stopPropagation();
              handleDockWidgetToTarget(parsed.sourcePanelId, parsed.widgetId, panel.id, zone);
            }
          } catch {
            // ignore
          }
        }}
        className={`flex flex-col min-h-0 min-w-0 overflow-hidden relative group ${
          isMaxOverlay ? 'w-full h-full z-40' : ''
        } ${densityScale}`}
        style={{
          ...(isMaxOverlay
            ? {}
            : isNarrowViewport
            ? {
                flex: isMinimized ? '0 0 auto' : '1 1 0%',
                minHeight: 0,
                width: '100%',
              }
            : {
                gridColumn: `${panel.col + 1} / span ${panel.colSpan}`,
                gridRow: `${panel.row + 1} / span ${isMinimized ? 1 : panel.rowSpan}`,
              }),
          backgroundColor: app.backgroundColor || 'var(--yuzu-surface)',
          color: app.textColor || 'var(--yuzu-text)',
          borderColor: app.borderColor || 'var(--yuzu-border)',
          borderStyle: 'solid',
          ...(isNarrowViewport && !isMaxOverlay
            ? {
                borderTopWidth: '0px',
                borderLeftWidth: '0px',
                borderRightWidth: '0px',
                borderBottomWidth: '0px',
              }
            : useHairlineCollapse
            ? {
                borderTopWidth: '0px',
                borderLeftWidth: '0px',
                borderRightWidth: isFlushRight ? '0px' : '1px',
                borderBottomWidth: isFlushBottom ? '0px' : '1px',
              }
            : {
                borderWidth: `${app.borderWidth}px`,
              }),
          borderRadius:
            app.borderRadius > 0 ? `${app.borderRadius}px` : 'var(--yuzu-radius, 0px)',
          opacity: app.opacity,
          boxShadow: SHADOW_MAP[app.shadow] || 'var(--yuzu-shadow, none)',
          fontSize: app.fontSize ? `${app.fontSize}px` : undefined,
        }}
      >
        {/* 5-Zone Live Drop Highlight Overlay */}
        {renderDockPreviewOverlay(panel.id)}

        {/* Panel Header / Tab Bar */}
        {app.headerVisible ? (
          <div
            onMouseDown={(e) => {
              if (!editMode || isLocked || isMaxOverlay) return;
              if ((e.target as HTMLElement).closest('button')) return;
              setMovingState({
                panelId: panel.id,
                startX: e.clientX,
                startY: e.clientY,
                origCol: panel.col,
                origRow: panel.row,
              });
            }}
            className={`border-b flex items-center justify-between gap-1.5 shrink-0 select-none ${
              headerMode === 'compact'
                ? 'px-1.5 py-0.5'
                : headerMode === 'minimal'
                ? 'px-2 py-0.5'
                : 'px-2 py-1'
            } ${editMode && !isLocked ? 'cursor-grab active:cursor-grabbing' : ''}`}
            style={{
              backgroundColor: 'var(--yuzu-header-bg)',
              borderColor: app.borderColor || 'var(--yuzu-border)',
            }}
          >
            <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
              {editMode && !isLocked && (
                <span
                  draggable
                  title="Drag to 5-Zone Dock into another panel"
                  onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.setData(
                      'application/x-yuzucode-panel-move',
                      JSON.stringify({ sourcePanelId: panel.id, widgetId: activeWidget.id })
                    );
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  className="p-0.5 cursor-grab shrink-0 opacity-65 hover:opacity-100"
                >
                  <GripHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              )}

              {panel.widgetIds.map((wId) => {
                const w = workspace.widgets[wId];
                if (!w) return null;
                const isTabActive = w.id === activeWidget.id;
                return (
                  <div
                    key={w.id}
                    draggable={!w.appearance.locked}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/x-yuzucode-widget-tab',
                        JSON.stringify({ sourcePanelId: panel.id, widgetId: w.id })
                      );
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className={`flex items-center gap-1.5 px-2 rounded-none text-xs shrink-0 ${
                      headerMode === 'compact' || headerMode === 'minimal' ? 'py-0' : 'py-0.5'
                    }`}
                    style={{
                      backgroundColor:
                        isTabbed && isTabActive ? 'var(--yuzu-surface)' : 'transparent',
                      border:
                        isTabbed && isTabActive
                          ? '1px solid var(--yuzu-border)'
                          : '1px solid transparent',
                      fontWeight: isTabActive ? 600 : 400,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSetActiveTab(panel.id, w.id)}
                      className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {headerMode !== 'minimal' && (
                        <IconResolver
                          name={w.appearance.icon}
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--yuzu-accent)' }}
                        />
                      )}
                      <span className="truncate max-w-[140px]">{w.appearance.title}</span>
                    </button>
                    {isTabbed && !w.appearance.locked && (
                      <button
                        type="button"
                        onClick={() => onCloseWidget(w.id)}
                        aria-label={`Close ${w.appearance.title}`}
                        className="opacity-60 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}

              {isPinned && (
                <Pin className="w-3 h-3 shrink-0" style={{ color: 'var(--yuzu-accent)' }} aria-label="Pinned" />
              )}
              {isLocked && (
                <Lock className="w-3 h-3 shrink-0" style={{ color: 'var(--yuzu-text-subtle)' }} aria-label="Locked" />
              )}
            </div>

            <div
              className={`flex items-center gap-0.5 shrink-0 ${
                headerMode === 'minimal' ? 'opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity' : ''
              }`}
            >
              {isTabbed && !isLocked && (
                <button
                  type="button"
                  onClick={() => handleExtractTabToPanel(panel.id, activeWidget.id)}
                  title="Extract tab into separate panel"
                  aria-label={`Extract ${activeWidget.appearance.title} to panel`}
                  className="p-1 rounded-none hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--yuzu-text-muted)' }}
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}

              {!isMaxOverlay && (
                <button
                  type="button"
                  onClick={() => updateWidgetAppearanceById(activeWidget.id, { minimized: !isMinimized })}
                  title={isMinimized ? 'Expand Panel' : 'Collapse Panel'}
                  aria-label={isMinimized ? `Expand ${activeWidget.appearance.title}` : `Collapse ${activeWidget.appearance.title}`}
                  className="p-1 rounded-none hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--yuzu-text-muted)' }}
                >
                  {isMinimized ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setMaximizedPanelId((curr) => (curr === panel.id ? null : panel.id))}
                title={isMaxOverlay ? 'Restore Panel (Esc)' : 'Maximize Panel'}
                aria-label={isMaxOverlay ? `Restore ${activeWidget.appearance.title}` : `Maximize ${activeWidget.appearance.title}`}
                className="p-1 rounded-none hover:opacity-80 cursor-pointer"
                style={{ color: isMaxOverlay ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)' }}
              >
                {isMaxOverlay ? <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" /> : <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>

              <button
                type="button"
                onClick={() => onOpenWidgetSettings(activeWidget.id)}
                title="Widget Settings"
                aria-label={`Settings for ${activeWidget.appearance.title}`}
                className="p-1 rounded-none hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--yuzu-text-muted)' }}
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              {!isLocked && (
                <button
                  type="button"
                  onClick={() => {
                    if (isMaxOverlay) setMaximizedPanelId(null);
                    onCloseWidget(activeWidget.id);
                  }}
                  title="Close Widget"
                  aria-label={`Close ${activeWidget.appearance.title}`}
                  className="p-1 rounded-none hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--yuzu-text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenWidgetSettings(activeWidget.id)}
            aria-label={`Open settings for ${activeWidget.appearance.title}`}
            className="absolute top-1 right-1 z-10 p-1 rounded-none border opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
            }}
          >
            <Settings2 className="w-3 h-3" aria-hidden="true" />
          </button>
        )}

        {/* Widget Body */}
        {!isMinimized && (
          <div className="flex-1 min-h-0 overflow-hidden">{renderWidgetBody(activeWidget)}</div>
        )}

        {/* Resize Corner Handle */}
        {editMode && !isLocked && !isMaxOverlay && !isMinimized && (
          <div
            role="separator"
            aria-label={`Resize ${activeWidget.appearance.title}`}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setResizingState({
                panelId: panel.id,
                startX: e.clientX,
                startY: e.clientY,
                origColSpan: panel.colSpan,
                origRowSpan: panel.rowSpan,
              });
            }}
            className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize opacity-55 hover:opacity-100"
            style={{
              background: 'linear-gradient(135deg, transparent 50%, var(--yuzu-accent) 50%)',
            }}
          />
        )}
      </section>
    );
  };

  return (
    <div className="flex-1 min-w-0 h-full flex overflow-hidden relative">
      {/* Edit Mode Banner */}
      {editMode && workspace.panels.length > 0 && !maximizedPanel && (
        <div
          className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 border text-[11px] font-medium pointer-events-none shadow-sm"
          style={{
            backgroundColor: 'var(--yuzu-surface)',
            borderColor: 'var(--yuzu-accent)',
            color: 'var(--yuzu-text)',
          }}
        >
          Workspace Edit Mode: Drag headers to move, drag grip/tabs onto panel edges for 5-zone docking, or drag corner handles to resize.
        </div>
      )}

      {/* Main Hybrid Grid Canvas (non-scrolling fixed viewport workspace) */}
      <div
        data-testid="workspace-canvas"
        className="flex-1 min-w-0 min-h-0 h-full overflow-hidden p-0 relative"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-yuzucode-new-widget')) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          const newType = e.dataTransfer.getData('application/x-yuzucode-new-widget') as WidgetTypeId | '';
          if (!newType) return;
          e.preventDefault();
          const container = gridRef.current;
          if (container) {
            const rect = container.getBoundingClientRect();
            const relX = Math.max(0, e.clientX - rect.left);
            const relY = Math.max(0, e.clientY - rect.top);
            const col = Math.min(11, Math.floor((relX / Math.max(1, rect.width)) * 12));
            const rowStep =
              workspace.panels.length > 0
                ? Math.max(32, (rect.height - Math.max(0, maxRow - 1) * workspace.gridGap) / maxRow + workspace.gridGap)
                : workspace.rowHeight + workspace.gridGap;
            const row = Math.max(0, Math.floor(relY / rowStep));
            onAddWidgetAt(newType, col, row);
          } else {
            onAddWidgetAt(newType);
          }
        }}
      >
        {maximizedPanel ? (
          <div className="w-full h-full relative">{renderPanelContent(maximizedPanel, true)}</div>
        ) : workspace.panels.length === 0 ? (
          <div
            data-testid="blank-workspace"
            className="h-full rounded-none flex flex-col items-center justify-center p-10 text-center gap-3"
            style={{ backgroundColor: 'var(--yuzu-surface)' }}
          >
            <div
              className="w-11 h-11 rounded-none flex items-center justify-center"
              style={{ backgroundColor: 'var(--yuzu-accent-soft)', color: 'var(--yuzu-accent)' }}
            >
              <Layers className="w-5 h-5" aria-hidden="true" />
            </div>
            <h2 className="font-display font-bold text-base">Blank Workspace</h2>
            <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--yuzu-text-muted)' }}>
              Your workspace starts clean. Open the Widget Store or pick one of the 10 Layout Presets from the Top Bar or Activity Bar.
            </p>
            <button
              type="button"
              onClick={onOpenStore}
              className="mt-1 px-4 py-2 rounded-none text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Open Widget Store
            </button>
          </div>
        ) : isNarrowViewport ? (
          <div
            ref={gridRef}
            data-testid="widget-grid"
            className="flex flex-col relative w-full h-full min-h-0 overflow-hidden"
          >
            {workspace.panels.length > 1 && (
              <div
                role="tablist"
                aria-label="Workspace panels"
                className="flex items-center overflow-x-auto border-b shrink-0"
                style={{
                  backgroundColor: 'var(--yuzu-header-bg)',
                  borderColor: 'var(--yuzu-border)',
                }}
              >
                {[...workspace.panels]
                  .sort((a, b) => a.row - b.row || a.col - b.col)
                  .map((panel) => {
                    const w =
                      workspace.widgets[panel.activeWidgetId] ||
                      workspace.widgets[panel.widgetIds[0]];
                    if (!w) return null;
                    const isSelected = (mobileActivePanelId || workspace.panels[0].id) === panel.id;
                    return (
                      <button
                        key={panel.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setMobileActivePanelId(panel.id)}
                        className="px-3 py-1.5 text-[11px] font-medium flex items-center gap-1.5 border-r shrink-0 cursor-pointer"
                        style={{
                          borderColor: 'var(--yuzu-border)',
                          backgroundColor: isSelected ? 'var(--yuzu-surface)' : 'transparent',
                          color: isSelected ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)',
                          borderBottom: isSelected ? '2px solid var(--yuzu-accent)' : '2px solid transparent',
                        }}
                      >
                        <IconResolver name={w.appearance.icon} className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[120px]">{w.appearance.title}</span>
                      </button>
                    );
                  })}
              </div>
            )}
            {(() => {
              const activeMobilePanel =
                workspace.panels.find((p) => p.id === mobileActivePanelId) || workspace.panels[0];
              return activeMobilePanel ? renderPanelContent(activeMobilePanel, false) : null;
            })()}
          </div>
        ) : (
          <div
            ref={gridRef}
            data-testid="widget-grid"
            className="grid grid-cols-12 relative w-full h-full min-h-0 overflow-hidden"
            style={{
              gap: workspace.gridGap > 0 ? `${workspace.gridGap}px` : 'var(--yuzu-panel-gap, 0px)',
              gridTemplateRows: `repeat(${maxRow}, minmax(0, 1fr))`,
            }}
          >
            {workspace.panels.map((panel) => renderPanelContent(panel, false))}
          </div>
        )}
      </div>

      {/* Right-click Context Menu */}
      {contextMenu && (() => {
        const w = workspace.widgets[contextMenu.widgetId];
        const p = workspace.panels.find((pl) => pl.id === contextMenu.panelId);
        const locked = Boolean(w?.appearance.locked);
        const pinned = Boolean(w?.appearance.pinned);
        const minimized = Boolean(w?.appearance.minimized);
        return (
          <div
            role="menu"
            className="fixed z-50 w-52 rounded-none border py-1 shadow-lg text-xs"
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 220),
              top: Math.min(contextMenu.y, window.innerHeight - 320),
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
              color: 'var(--yuzu-text)',
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenWidgetSettings(contextMenu.widgetId);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              Widget Settings
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMaximizedPanelId((curr) => (curr === contextMenu.panelId ? null : contextMenu.panelId));
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              {maximizedPanelId === contextMenu.panelId ? 'Restore Size' : 'Maximize Panel'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                updateWidgetAppearanceById(contextMenu.widgetId, { minimized: !minimized });
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              {minimized ? 'Expand Panel' : 'Collapse Panel'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                updateWidgetAppearanceById(contextMenu.widgetId, { pinned: !pinned });
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
              {pinned ? 'Unpin Widget' : 'Pin Widget'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                updateWidgetAppearanceById(contextMenu.widgetId, { locked: !locked });
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
            >
              {locked ? <Unlock className="w-3.5 h-3.5" aria-hidden="true" /> : <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
              {locked ? 'Unlock Widget' : 'Lock Widget'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDuplicateWidget(contextMenu.widgetId);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Duplicate
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                handleSplitPanel(contextMenu.panelId, 'horizontal');
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              Split Panel
            </button>
            {p && p.widgetIds.length > 1 && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleExtractTabToPanel(contextMenu.panelId, contextMenu.widgetId);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  Extract Tab to Panel
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleReorderTab(contextMenu.panelId, contextMenu.widgetId, -1);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
                >
                  Move Tab Left
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleReorderTab(contextMenu.panelId, contextMenu.widgetId, 1);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
                >
                  Move Tab Right
                </button>
              </>
            )}
            {!locked && (
              <>
                <div className="my-1 border-t" style={{ borderColor: 'var(--yuzu-border)' }} />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCloseWidget(contextMenu.widgetId);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 cursor-pointer"
                  style={{ color: 'var(--yuzu-red)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Close
                </button>
              </>
            )}
          </div>
        );
      })()}

      {/* Right-Side Widget Settings Side Panel */}
      {showSettingsPanel && selectedWidget && selectedPanel && (
        <aside
          aria-label="Widget Settings Panel"
          className="fixed inset-0 z-30 w-full md:static md:w-80 h-full border-l flex flex-col shrink-0 overflow-hidden"
          style={{
            backgroundColor: 'var(--yuzu-surface)',
            borderColor: 'var(--yuzu-border)',
            color: 'var(--yuzu-text)',
          }}
        >
          <div
            className="px-4 py-3 border-b flex items-center justify-between shrink-0"
            style={{
              backgroundColor: 'var(--yuzu-header-bg)',
              borderColor: 'var(--yuzu-border)',
            }}
          >
            <div>
              <h3 className="font-display font-bold text-sm">Widget Settings</h3>
              <p className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                Instance: {selectedWidget.appearance.title}
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseSettingsPanel}
              aria-label="Close Widget Settings Panel"
              className="p-1 rounded-none cursor-pointer"
              style={{ color: 'var(--yuzu-text-muted)' }}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3.5 text-xs">
            {/* Title */}
            <div>
              <label htmlFor="ws-title" className="block font-semibold mb-1">
                Title
              </label>
              <input
                id="ws-title"
                type="text"
                value={selectedWidget.appearance.title}
                onChange={(e) => updateSelectedAppearance({ title: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-none border outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>

            {/* Icon */}
            <div>
              <span className="block font-semibold mb-1">Icon</span>
              <div className="flex flex-wrap gap-1.5">
                {SELECTABLE_ICONS.map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => updateSelectedAppearance({ icon: iconName })}
                    aria-label={`Set icon ${iconName}`}
                    className="p-1.5 rounded-none border cursor-pointer"
                    style={{
                      borderColor:
                        selectedWidget.appearance.icon === iconName
                          ? 'var(--yuzu-accent)'
                          : 'var(--yuzu-border)',
                      backgroundColor:
                        selectedWidget.appearance.icon === iconName
                          ? 'var(--yuzu-accent-soft)'
                          : 'var(--yuzu-bg)',
                    }}
                  >
                    <IconResolver name={iconName} className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>

            {/* Header Visibility & Mode */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="ws-header-mode" className="block font-semibold mb-1">
                  Header Mode
                </label>
                <select
                  id="ws-header-mode"
                  value={selectedWidget.appearance.headerMode || 'standard'}
                  onChange={(e) =>
                    updateSelectedAppearance({ headerMode: e.target.value as PanelHeaderMode })
                  }
                  className="w-full px-2 py-1.5 border outline-none cursor-pointer"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <option value="standard">Standard</option>
                  <option value="compact">Compact</option>
                  <option value="minimal">Minimal</option>
                </select>
              </div>
              <div>
                <label htmlFor="ws-density" className="block font-semibold mb-1">
                  Density
                </label>
                <select
                  id="ws-density"
                  value={selectedWidget.appearance.density || 'comfortable'}
                  onChange={(e) =>
                    updateSelectedAppearance({ density: e.target.value as UiDensity })
                  }
                  className="w-full px-2 py-1.5 border outline-none cursor-pointer"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <option value="compact">Compact</option>
                  <option value="comfortable">Comfortable</option>
                  <option value="spacious">Spacious</option>
                </select>
              </div>
            </div>

            {/* Toggles: Header, Pin, Lock, Collapse, Auto-Save */}
            <div className="border p-2.5 space-y-2" style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-semibold">Show Panel Header</span>
                <input
                  type="checkbox"
                  checked={selectedWidget.appearance.headerVisible}
                  onChange={(e) => updateSelectedAppearance({ headerVisible: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Pin Widget</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedWidget.appearance.pinned)}
                  onChange={(e) => updateSelectedAppearance({ pinned: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Lock Position & Size</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedWidget.appearance.locked)}
                  onChange={(e) => updateSelectedAppearance({ locked: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Collapse Body</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedWidget.appearance.minimized)}
                  onChange={(e) => updateSelectedAppearance({ minimized: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Auto-Save Widget State</span>
                <input
                  type="checkbox"
                  checked={selectedWidget.appearance.autoSave !== false}
                  onChange={(e) => updateSelectedAppearance({ autoSave: e.target.checked })}
                />
              </label>
            </div>

            {/* Widget Font Size */}
            <div>
              <label htmlFor="ws-fontsize" className="block font-semibold mb-1">
                Widget Font Size ({selectedWidget.appearance.fontSize || 12}px)
              </label>
              <input
                id="ws-fontsize"
                type="range"
                min={10}
                max={18}
                value={selectedWidget.appearance.fontSize || 12}
                onChange={(e) => updateSelectedAppearance({ fontSize: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            {/* Colors */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ws-bg" className="block font-semibold mb-1">
                  Background Color
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="ws-bg"
                    type="color"
                    value={selectedWidget.appearance.backgroundColor || '#ffffff'}
                    onChange={(e) => updateSelectedAppearance({ backgroundColor: e.target.value })}
                    className="w-8 h-7 rounded-none border cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => updateSelectedAppearance({ backgroundColor: '' })}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--yuzu-text-muted)' }}
                  >
                    Auto
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="ws-text" className="block font-semibold mb-1">
                  Text Color
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="ws-text"
                    type="color"
                    value={selectedWidget.appearance.textColor || '#1b211a'}
                    onChange={(e) => updateSelectedAppearance({ textColor: e.target.value })}
                    className="w-8 h-7 rounded-none border cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => updateSelectedAppearance({ textColor: '' })}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--yuzu-text-muted)' }}
                  >
                    Auto
                  </button>
                </div>
              </div>
            </div>

            {/* Border */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ws-border-color" className="block font-semibold mb-1">
                  Border Color
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="ws-border-color"
                    type="color"
                    value={selectedWidget.appearance.borderColor || '#e2dbc5'}
                    onChange={(e) => updateSelectedAppearance({ borderColor: e.target.value })}
                    className="w-8 h-7 rounded-none border cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => updateSelectedAppearance({ borderColor: '' })}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--yuzu-text-muted)' }}
                  >
                    Auto
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="ws-border-width" className="block font-semibold mb-1">
                  Border Width ({selectedWidget.appearance.borderWidth}px)
                </label>
                <input
                  id="ws-border-width"
                  type="range"
                  min={0}
                  max={4}
                  value={selectedWidget.appearance.borderWidth}
                  onChange={(e) => updateSelectedAppearance({ borderWidth: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            {/* Border Radius & Opacity */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ws-radius" className="block font-semibold mb-1">
                  Border Radius ({selectedWidget.appearance.borderRadius}px)
                </label>
                <input
                  id="ws-radius"
                  type="range"
                  min={0}
                  max={20}
                  value={selectedWidget.appearance.borderRadius}
                  onChange={(e) => updateSelectedAppearance({ borderRadius: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="ws-opacity" className="block font-semibold mb-1">
                  Opacity ({Math.round(selectedWidget.appearance.opacity * 100)}%)
                </label>
                <input
                  id="ws-opacity"
                  type="range"
                  min={0.35}
                  max={1}
                  step={0.05}
                  value={selectedWidget.appearance.opacity}
                  onChange={(e) => updateSelectedAppearance({ opacity: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            {/* Shadow */}
            <div>
              <label htmlFor="ws-shadow" className="block font-semibold mb-1">
                Shadow
              </label>
              <select
                id="ws-shadow"
                value={selectedWidget.appearance.shadow}
                onChange={(e) =>
                  updateSelectedAppearance({ shadow: e.target.value as WidgetAppearance['shadow'] })
                }
                className="w-full px-2.5 py-1.5 rounded-none border outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              >
                <option value="none">None</option>
                <option value="sm">Subtle</option>
                <option value="md">Medium</option>
                <option value="lg">Elevated</option>
              </select>
            </div>

            {/* Size */}
            <div>
              <span className="block font-semibold mb-1">Size (Grid Units)</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="ws-colspan" className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Width (2–12 cols)
                  </label>
                  <input
                    id="ws-colspan"
                    type="number"
                    min={2}
                    max={12 - selectedPanel.col}
                    value={selectedPanel.colSpan}
                    onChange={(e) => {
                      const val = Math.max(2, Math.min(12 - selectedPanel.col, Number(e.target.value) || 2));
                      onUpdateWorkspace({
                        ...workspace,
                        panels: workspace.panels.map((p) =>
                          p.id === selectedPanel.id ? { ...p, colSpan: val } : p
                        ),
                      });
                    }}
                    className="w-full mt-0.5 px-2 py-1 rounded-none border tabular-nums"
                    style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                  />
                </div>
                <div>
                  <label htmlFor="ws-rowspan" className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Height (2–14 rows)
                  </label>
                  <input
                    id="ws-rowspan"
                    type="number"
                    min={2}
                    max={14}
                    value={selectedPanel.rowSpan}
                    onChange={(e) => {
                      const val = Math.max(2, Math.min(14, Number(e.target.value) || 2));
                      onUpdateWorkspace({
                        ...workspace,
                        panels: workspace.panels.map((p) =>
                          p.id === selectedPanel.id ? { ...p, rowSpan: val } : p
                        ),
                      });
                    }}
                    className="w-full mt-0.5 px-2 py-1 rounded-none border tabular-nums"
                    style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                  />
                </div>
              </div>
            </div>

            {/* Group / Tabify With Another Panel */}
            {workspace.panels.length > 1 && (
              <div>
                <label htmlFor="ws-group-target" className="block font-semibold mb-1">
                  Group Into Tab Panel
                </label>
                <select
                  id="ws-group-target"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleDockWidgetToTarget(selectedPanel.id, selectedWidget.id, e.target.value, 'center-tab');
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-none border outline-none"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <option value="">Select panel to merge...</option>
                  {workspace.panels
                    .filter((p) => p.id !== selectedPanel.id)
                    .map((p) => {
                      const w = workspace.widgets[p.activeWidgetId];
                      return (
                        <option key={p.id} value={p.id}>
                          {w?.appearance.title || p.id} ({p.widgetIds.length} tab{p.widgetIds.length > 1 ? 's' : ''})
                        </option>
                      );
                    })}
                </select>
              </div>
            )}

            <div className="pt-2 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--yuzu-border)' }}>
              <button
                type="button"
                onClick={resetSelectedAppearance}
                className="px-3 py-1.5 rounded-none border flex items-center gap-1.5 cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Style
              </button>
              <button
                type="button"
                onClick={() => onDuplicateWidget(selectedWidget.id)}
                className="px-3 py-1.5 rounded-none font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-accent-soft)', color: 'var(--yuzu-accent)' }}
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Duplicate
              </button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
