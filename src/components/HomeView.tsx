import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Clock,
  Copy,
  Download,
  FolderOpen,
  LayoutGrid,
  List,
  MoreHorizontal,
  Palette,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { STANDARD_LAYOUT_PRESETS } from '../data/layouts';
import {
  GlobalSettings,
  ProjectData,
  ProjectTemplateKind,
  ProjectType,
} from '../types';
import { IconResolver, SELECTABLE_ICONS, YUZU_PROJECT_COLORS } from './IconResolver';

interface HomeViewProps {
  projects: ProjectData[];
  settings: GlobalSettings;
  onCreateProject: (data: {
    name: string;
    description: string;
    type: ProjectType;
    icon: string;
    color: string;
    tags: string[];
    template: ProjectTemplateKind;
    initialLayoutId: string;
  }) => void;
  onOpenProject: (projectId: string, layoutId?: string) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onToggleFavoriteProject: (projectId: string) => void;
  onExportProjectJson: (projectId: string) => void;
  onMoveToTrash: (projectId: string) => void;
  onRestoreProject: (projectId: string) => void;
  onDeletePermanently: (projectId: string) => void;
  onEmptyTrash: () => void;
  onOpenThemeStore: () => void;
  onOpenSettings: () => void;
}

type HomeTab = 'projects' | 'favorites' | 'trash';
type ViewMode = 'card' | 'list';
type SortBy = 'updated' | 'name';

export function HomeView({
  projects,
  settings,
  onCreateProject,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onToggleFavoriteProject,
  onExportProjectJson,
  onMoveToTrash,
  onRestoreProject,
  onDeletePermanently,
  onEmptyTrash,
  onOpenThemeStore,
  onOpenSettings,
}: HomeViewProps) {
  const [activeTab, setActiveTab] = useState<HomeTab>('projects');
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [sortBy, setSortBy] = useState<SortBy>('updated');
  const [keyword, setKeyword] = useState('');
  const [tagFilter, setTagFilter] = useState('');

  // Context menu state
  const [menuState, setMenuState] = useState<{ projectId: string; x: number; y: number } | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ project: ProjectData; name: string } | null>(null);

  // Create Project Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newType, setNewType] = useState<ProjectType>('multi-file');
  const [newTemplate, setNewTemplate] = useState<ProjectTemplateKind>('hello-world');
  const [newLayoutId, setNewLayoutId] = useState<string>(settings.defaultLayoutId || 'layout-default');
  const [newIcon, setNewIcon] = useState('FolderCode');
  const [newColor, setNewColor] = useState('#D97706');
  const [newTagsText, setNewTagsText] = useState('');
  const [createError, setCreateError] = useState('');

  // Confirmation modal for permanent deletion
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'delete-one'; project: ProjectData }
    | { kind: 'empty-trash'; count: number }
    | null
  >(null);

  useEffect(() => {
    const closeMenu = () => setMenuState(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const activeProjects = useMemo(() => projects.filter((p) => p.trashedAt === null), [projects]);
  const favoriteProjects = useMemo(() => activeProjects.filter((p) => p.isFavorite), [activeProjects]);
  const trashedProjects = useMemo(() => projects.filter((p) => p.trashedAt !== null), [projects]);

  const allLayouts = useMemo(
    () => [...STANDARD_LAYOUT_PRESETS, ...settings.customLayouts],
    [settings.customLayouts]
  );

  const recentProjects = useMemo(
    () =>
      [...activeProjects]
        .sort((a, b) => (b.lastOpenedAt || b.updatedAt) - (a.lastOpenedAt || a.updatedAt))
        .slice(0, 4),
    [activeProjects]
  );

  const lastOpenedProject = recentProjects[0] || null;

  const recentLayouts = useMemo(() => {
    const ids = settings.recentLayoutIds.length > 0 ? settings.recentLayoutIds : ['layout-default', 'layout-competitive', 'layout-full-stack'];
    return ids
      .map((id) => allLayouts.find((l) => l.id === id))
      .filter((l): l is NonNullable<typeof l> => Boolean(l))
      .slice(0, 4);
  }, [allLayouts, settings.recentLayoutIds]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProjects) {
      for (const t of p.tags) set.add(t);
    }
    return Array.from(set).sort();
  }, [activeProjects]);

  const displayedProjects = useMemo(() => {
    const base =
      activeTab === 'projects'
        ? activeProjects
        : activeTab === 'favorites'
        ? favoriteProjects
        : trashedProjects;
    const kw = keyword.trim().toLowerCase();
    const tf = tagFilter.trim().toLowerCase();

    return base
      .filter((p) => {
        const matchesKeyword =
          !kw ||
          p.name.toLowerCase().includes(kw) ||
          p.description.toLowerCase().includes(kw);
        const matchesTag =
          !tf || p.tags.some((t) => t.toLowerCase().includes(tf));
        return matchesKeyword && matchesTag;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return b.updatedAt - a.updatedAt;
      });
  }, [activeTab, activeProjects, favoriteProjects, trashedProjects, keyword, tagFilter, sortBy]);

  const handleOpenCreate = () => {
    setNewName('');
    setNewDesc('');
    setNewType('multi-file');
    setNewTemplate('hello-world');
    setNewLayoutId(settings.defaultLayoutId || 'layout-default');
    setNewIcon('FolderCode');
    setNewColor('#D97706');
    setNewTagsText('');
    setCreateError('');
    setShowCreateModal(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setCreateError('Project name is required.');
      return;
    }
    const tags = newTagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onCreateProject({
      name: newName.trim(),
      description: newDesc.trim(),
      type: newType,
      icon: newIcon,
      color: newColor,
      tags,
      template: newTemplate,
      initialLayoutId: newLayoutId,
    });
    setShowCreateModal(false);
  };

  const formatDate = (ts: number) =>
    new Date(ts).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  const menuProject = menuState ? projects.find((p) => p.id === menuState.projectId) || null : null;

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--yuzu-bg)', color: 'var(--yuzu-text)' }}
    >
      {/* Top Bar */}
      <header
        className="min-h-14 px-3 md:px-6 py-2 border-b flex items-center justify-between gap-3 md:gap-6 shrink-0"
        style={{ backgroundColor: 'var(--yuzu-header-bg)', borderColor: 'var(--yuzu-border)' }}
      >
        <div className="flex items-center gap-3 shrink-0">
          <div className="dark:bg-[#FAF7EE] dark:px-2 dark:py-1 rounded-none flex items-center">
            <img
              src="/assets/aistudio/yuzucode-logo__1__20246843.png"
              alt="YuzuCode"
              className="h-7 md:h-8 w-auto object-contain block"
            />
          </div>
          <span className="hidden lg:inline text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--yuzu-text-muted)' }}>
            Build Your Own Workspace
          </span>
        </div>

        <nav className="flex items-center gap-4 md:gap-6 text-xs md:text-sm font-medium overflow-x-auto min-w-0" aria-label="Home navigation">
          <button
            type="button"
            onClick={() => setActiveTab('projects')}
            className="py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              borderColor: activeTab === 'projects' ? 'var(--yuzu-accent)' : 'transparent',
              color: activeTab === 'projects' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
            }}
          >
            Projects ({activeProjects.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('favorites')}
            className="py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
            style={{
              borderColor: activeTab === 'favorites' ? 'var(--yuzu-accent)' : 'transparent',
              color: activeTab === 'favorites' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
            }}
          >
            <Star className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-yellow)' }} aria-hidden="true" />
            Favorites ({favoriteProjects.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('trash')}
            className="py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              borderColor: activeTab === 'trash' ? 'var(--yuzu-accent)' : 'transparent',
              color: activeTab === 'trash' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
            }}
          >
            Trash ({trashedProjects.length})
          </button>
          <button
            type="button"
            onClick={onOpenThemeStore}
            className="py-1 border-b-2 border-transparent transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
            style={{ color: 'var(--yuzu-text-muted)' }}
          >
            <Palette className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
            Theme Store
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="py-1 border-b-2 border-transparent transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
            style={{ color: 'var(--yuzu-text-muted)' }}
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            Settings
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-3 md:px-4 py-2 rounded-none text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Project
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-auto p-4 md:p-6">
        <div className="max-w-6xl mx-auto flex flex-col gap-5">
          {/* Quick-Start Welcome Banner & Recent Activity */}
          {activeTab !== 'trash' && (
            <section
              className="border p-4 md:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <div className="lg:col-span-6 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--yuzu-accent)' }}>
                    YuzuCode 3.0 Modular Workspace
                  </div>
                  <h1 className="font-display text-xl md:text-2xl font-bold tracking-tight mt-0.5">
                    Build Your Own Workspace.
                  </h1>
                  <p className="text-xs mt-1 max-w-xl" style={{ color: 'var(--yuzu-text-muted)' }}>
                    Modular C++17/20/23 IDE with 5-zone widget docking, 10 workspace presets, real Git source control, and Gemini AI code assistance.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    New Project
                  </button>
                  {lastOpenedProject && (
                    <button
                      type="button"
                      onClick={() => onOpenProject(lastOpenedProject.id)}
                      className="px-3.5 py-2 border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--yuzu-bg)',
                        borderColor: 'var(--yuzu-border)',
                      }}
                    >
                      <Play className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-green)' }} aria-hidden="true" />
                      Continue: {lastOpenedProject.name}
                    </button>
                  )}
                </div>
              </div>

              {/* Recent Work History & Recent Layouts */}
              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div
                  className="border p-3 flex flex-col gap-2"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <div className="font-semibold flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    Recent Work History
                  </div>
                  {recentProjects.length === 0 ? (
                    <div className="text-[11px]" style={{ color: 'var(--yuzu-text-subtle)' }}>
                      No recent workspaces yet.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {recentProjects.map((rp) => {
                        const latestAction = rp.workHistory?.[0];
                        return (
                          <button
                            key={rp.id}
                            type="button"
                            onClick={() => onOpenProject(rp.id)}
                            className="w-full px-2 py-1 border text-left flex items-center justify-between gap-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                            style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                          >
                            <span className="truncate font-medium">{rp.name}</span>
                            <span className="text-[10px] shrink-0 truncate max-w-[110px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                              {latestAction ? latestAction.action : `${rp.files.length} files`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div
                  className="border p-3 flex flex-col gap-2"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <div className="font-semibold flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                    <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                    Recent Layouts
                  </div>
                  <div className="space-y-1">
                    {recentLayouts.map((ly) => (
                      <button
                        key={ly.id}
                        type="button"
                        disabled={!lastOpenedProject}
                        onClick={() => {
                          if (lastOpenedProject) onOpenProject(lastOpenedProject.id, ly.id);
                        }}
                        className="w-full px-2 py-1 border text-left flex items-center justify-between gap-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)' }}
                      >
                        <span className="truncate font-medium">{ly.name}</span>
                        <span className="text-[10px] shrink-0" style={{ color: 'var(--yuzu-text-muted)' }}>
                          {ly.slots.length} panels
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">
                {activeTab === 'projects'
                  ? 'Project Workspace Directory'
                  : activeTab === 'favorites'
                  ? 'Favorite Projects'
                  : 'Trash Bin'}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--yuzu-text-muted)' }}>
                {activeTab === 'trash'
                  ? 'Restore deleted projects or remove them permanently from local IndexedDB storage.'
                  : 'Right-click any project card for quick actions, or open to customize its workspace.'}
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--yuzu-text-subtle)' }}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Search by keyword..."
                  aria-label="Search projects by keyword"
                  className="pl-8 pr-3 py-1.5 text-xs rounded-none border outline-none w-52"
                  style={{
                    backgroundColor: 'var(--yuzu-surface)',
                    borderColor: 'var(--yuzu-border)',
                    color: 'var(--yuzu-text)',
                  }}
                />
              </div>

              <input
                type="text"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                list="yuzu-tag-suggestions"
                placeholder="Filter by tag..."
                aria-label="Filter projects by tag"
                className="px-3 py-1.5 text-xs rounded-none border outline-none w-36"
                style={{
                  backgroundColor: 'var(--yuzu-surface)',
                  borderColor: 'var(--yuzu-border)',
                  color: 'var(--yuzu-text)',
                }}
              />
              <datalist id="yuzu-tag-suggestions">
                {allTags.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>

              <button
                type="button"
                onClick={() => setSortBy((s) => (s === 'updated' ? 'name' : 'updated'))}
                className="px-3 py-1.5 text-xs rounded-none border flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--yuzu-surface)',
                  borderColor: 'var(--yuzu-border)',
                  color: 'var(--yuzu-text)',
                }}
                aria-label={`Sort projects, currently ${sortBy === 'updated' ? 'Last Updated' : 'Name'}`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                {sortBy === 'updated' ? 'Sort: Updated' : 'Sort: Name'}
              </button>

              <div
                className="flex items-center rounded-none border p-0.5"
                style={{
                  backgroundColor: 'var(--yuzu-surface-alt)',
                  borderColor: 'var(--yuzu-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setViewMode('card')}
                  aria-label="Card View"
                  aria-pressed={viewMode === 'card'}
                  className="p-1.5 rounded-none cursor-pointer"
                  style={{
                    backgroundColor: viewMode === 'card' ? 'var(--yuzu-surface)' : 'transparent',
                    color: viewMode === 'card' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                  }}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List View"
                  aria-pressed={viewMode === 'list'}
                  className="p-1.5 rounded-none cursor-pointer"
                  style={{
                    backgroundColor: viewMode === 'list' ? 'var(--yuzu-surface)' : 'transparent',
                    color: viewMode === 'list' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                  }}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {activeTab === 'trash' && trashedProjects.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmAction({ kind: 'empty-trash', count: trashedProjects.length })}
                  className="px-3 py-1.5 text-xs font-medium rounded-none border cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--yuzu-red-soft)',
                    borderColor: 'var(--yuzu-red)',
                    color: 'var(--yuzu-red)',
                  }}
                >
                  Empty Trash
                </button>
              )}
            </div>
          </div>

          {/* Empty State */}
          {displayedProjects.length === 0 ? (
            <div
              className="border rounded-none p-12 flex flex-col items-center justify-center text-center gap-3"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <FolderOpen className="w-9 h-9" style={{ color: 'var(--yuzu-text-subtle)' }} aria-hidden="true" />
              <div className="font-display font-semibold text-base">
                {activeTab === 'trash'
                  ? 'Trash is Empty'
                  : activeTab === 'favorites'
                  ? 'No Favorite Projects Yet'
                  : activeProjects.length === 0
                  ? 'No Projects Yet'
                  : 'No Matching Projects'}
              </div>
              <p className="text-xs max-w-md" style={{ color: 'var(--yuzu-text-muted)' }}>
                {activeTab === 'trash'
                  ? 'Projects moved to Trash can be restored or permanently removed here.'
                  : activeTab === 'favorites'
                  ? 'Star any project card to pin it to your Favorites list.'
                  : 'Create a Single-file or Multi-file C++ project with a layout preset to launch your workspace.'}
              </p>
              {activeTab === 'projects' && (
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="mt-1 px-4 py-2 rounded-none text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Create First Project
                </button>
              )}
            </div>
          ) : viewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedProjects.map((project) => (
                <article
                  key={project.id}
                  onContextMenu={(e) => {
                    if (activeTab === 'trash') return;
                    e.preventDefault();
                    setMenuState({ projectId: project.id, x: e.clientX, y: e.clientY });
                  }}
                  className="border rounded-none p-4 flex flex-col justify-between gap-4 transition-colors"
                  style={{
                    backgroundColor: 'var(--yuzu-surface)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-9 h-9 rounded-none flex items-center justify-center shrink-0 text-white"
                          style={{ backgroundColor: project.color }}
                        >
                          <IconResolver name={project.icon} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display font-semibold text-sm truncate">
                            {project.name}
                          </h3>
                          <div className="text-xs flex items-center gap-1.5 tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                            <span>{project.type === 'single-file' ? 'Single-file' : 'Multi-file'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{project.files.length} {project.files.length === 1 ? 'file' : 'files'}</span>
                          </div>
                        </div>
                      </div>

                      {activeTab !== 'trash' && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleFavoriteProject(project.id)}
                            aria-label={project.isFavorite ? `Unfavorite ${project.name}` : `Favorite ${project.name}`}
                            className="p-1 border cursor-pointer"
                            style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                          >
                            <Star
                              className="w-3.5 h-3.5"
                              fill={project.isFavorite ? 'var(--yuzu-yellow)' : 'none'}
                              style={{ color: project.isFavorite ? 'var(--yuzu-yellow)' : 'var(--yuzu-text-subtle)' }}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setMenuState({ projectId: project.id, x: rect.left, y: rect.bottom + 4 });
                            }}
                            aria-label={`Project actions for ${project.name}`}
                            className="p-1 border cursor-pointer"
                            style={{ borderColor: 'var(--yuzu-border)', backgroundColor: 'var(--yuzu-bg)' }}
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    <p
                      className="text-xs line-clamp-2 min-h-[2rem]"
                      style={{ color: 'var(--yuzu-text-muted)' }}
                    >
                      {project.description || 'No description provided.'}
                    </p>

                    <div className="text-[11px] flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums" style={{ color: 'var(--yuzu-text-subtle)' }}>
                      <span>Updated {formatDate(project.updatedAt)}</span>
                      {project.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{project.tags.join(' / ')}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    className="pt-3 border-t flex items-center justify-between gap-2"
                    style={{ borderColor: 'var(--yuzu-border)' }}
                  >
                    {activeTab !== 'trash' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenProject(project.id)}
                          className="px-3 py-1.5 rounded-none text-xs font-semibold cursor-pointer"
                          style={{
                            backgroundColor: 'var(--yuzu-accent)',
                            color: 'var(--yuzu-accent-text)',
                          }}
                        >
                          Open Project
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveToTrash(project.id)}
                          aria-label={`Move ${project.name} to Trash`}
                          className="p-1.5 rounded-none border cursor-pointer"
                          style={{
                            borderColor: 'var(--yuzu-border)',
                            color: 'var(--yuzu-text-muted)',
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onRestoreProject(project.id)}
                          className="px-3 py-1.5 rounded-none text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          style={{
                            backgroundColor: 'var(--yuzu-green-soft)',
                            color: 'var(--yuzu-green)',
                          }}
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ kind: 'delete-one', project })}
                          className="px-3 py-1.5 rounded-none text-xs font-medium border cursor-pointer"
                          style={{
                            borderColor: 'var(--yuzu-red)',
                            color: 'var(--yuzu-red)',
                          }}
                        >
                          Delete Permanently
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div
              className="border rounded-none overflow-x-auto"
              style={{
                backgroundColor: 'var(--yuzu-surface)',
                borderColor: 'var(--yuzu-border)',
              }}
            >
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      backgroundColor: 'var(--yuzu-surface-alt)',
                      borderColor: 'var(--yuzu-border)',
                      color: 'var(--yuzu-text-muted)',
                    }}
                  >
                    <th className="py-2.5 px-4 font-semibold">Project</th>
                    <th className="py-2.5 px-4 font-semibold">Type</th>
                    <th className="py-2.5 px-4 font-semibold">Tags</th>
                    <th className="py-2.5 px-4 font-semibold">Updated</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedProjects.map((project) => (
                    <tr
                      key={project.id}
                      className="border-b last:border-b-0"
                      style={{ borderColor: 'var(--yuzu-border)' }}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-6 h-6 rounded-none flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: project.color }}
                          >
                            <IconResolver name={project.icon} className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className="font-semibold flex items-center gap-1.5">
                              <span>{project.name}</span>
                              {project.isFavorite && (
                                <Star className="w-3 h-3" fill="var(--yuzu-yellow)" style={{ color: 'var(--yuzu-yellow)' }} aria-hidden="true" />
                              )}
                            </div>
                            {project.description && (
                              <div className="text-[11px] truncate max-w-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
                                {project.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: 'var(--yuzu-text-muted)' }}>
                        {project.type === 'single-file' ? 'Single-file' : 'Multi-file'} · {project.files.length}
                      </td>
                      <td className="py-2.5 px-4" style={{ color: 'var(--yuzu-text-muted)' }}>
                        {project.tags.length > 0 ? project.tags.join(', ') : '—'}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums whitespace-nowrap" style={{ color: 'var(--yuzu-text-muted)' }}>
                        {formatDate(project.updatedAt)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {activeTab !== 'trash' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenProject(project.id)}
                              className="px-2.5 py-1 rounded-none text-xs font-semibold cursor-pointer"
                              style={{
                                backgroundColor: 'var(--yuzu-accent)',
                                color: 'var(--yuzu-accent-text)',
                              }}
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenameTarget({ project, name: project.name })}
                              aria-label={`Rename ${project.name}`}
                              className="p-1 rounded-none border cursor-pointer"
                              style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-text-muted)' }}
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateProject(project.id)}
                              aria-label={`Duplicate ${project.name}`}
                              className="p-1 rounded-none border cursor-pointer"
                              style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-text-muted)' }}
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveToTrash(project.id)}
                              aria-label={`Move ${project.name} to Trash`}
                              className="p-1 rounded-none border cursor-pointer"
                              style={{
                                borderColor: 'var(--yuzu-border)',
                                color: 'var(--yuzu-text-muted)',
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onRestoreProject(project.id)}
                              className="px-2.5 py-1 rounded-none text-xs font-semibold cursor-pointer"
                              style={{
                                backgroundColor: 'var(--yuzu-green-soft)',
                                color: 'var(--yuzu-green)',
                              }}
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ kind: 'delete-one', project })}
                              className="px-2.5 py-1 rounded-none text-xs font-medium border cursor-pointer"
                              style={{
                                borderColor: 'var(--yuzu-red)',
                                color: 'var(--yuzu-red)',
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Project Card Context Menu */}
      {menuState && menuProject && (
        <div
          className="fixed z-50 w-48 border shadow-lg py-1 text-xs"
          style={{
            left: Math.min(window.innerWidth - 200, menuState.x),
            top: Math.min(window.innerHeight - 240, menuState.y),
            backgroundColor: 'var(--yuzu-surface)',
            borderColor: 'var(--yuzu-border)',
            color: 'var(--yuzu-text)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              onOpenProject(menuProject.id);
              setMenuState(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer flex items-center gap-2"
          >
            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Open Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleFavoriteProject(menuProject.id);
              setMenuState(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer flex items-center gap-2"
          >
            <Star className="w-3.5 h-3.5" aria-hidden="true" />
            {menuProject.isFavorite ? 'Remove Favorite' : 'Add to Favorites'}
          </button>
          <button
            type="button"
            onClick={() => {
              setRenameTarget({ project: menuProject, name: menuProject.name });
              setMenuState(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer flex items-center gap-2"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            Rename Project
          </button>
          <button
            type="button"
            onClick={() => {
              onDuplicateProject(menuProject.id);
              setMenuState(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer flex items-center gap-2"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            Duplicate Project
          </button>
          <button
            type="button"
            onClick={() => {
              onExportProjectJson(menuProject.id);
              setMenuState(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer flex items-center gap-2"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export Project JSON
          </button>
          <div className="my-1 border-t" style={{ borderColor: 'var(--yuzu-border)' }} />
          <button
            type="button"
            onClick={() => {
              onMoveToTrash(menuProject.id);
              setMenuState(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer flex items-center gap-2"
            style={{ color: 'var(--yuzu-red)' }}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Move to Trash
          </button>
        </div>
      )}

      {/* Rename Project Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="rename-proj-title">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!renameTarget.name.trim()) return;
              onRenameProject(renameTarget.project.id, renameTarget.name.trim());
              setRenameTarget(null);
            }}
            className="w-full max-w-sm border p-5 flex flex-col gap-3 text-xs"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
              color: 'var(--yuzu-text)',
            }}
          >
            <h2 id="rename-proj-title" className="font-display font-bold text-base">
              Rename Project
            </h2>
            <input
              type="text"
              value={renameTarget.name}
              onChange={(e) => setRenameTarget({ ...renameTarget, name: e.target.value })}
              autoFocus
              aria-label="New project name"
              className="w-full px-3 py-2 border outline-none"
              style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-3 py-1.5 border cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Project Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="new-project-title">
          <div
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-none border p-5 flex flex-col gap-4"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
              color: 'var(--yuzu-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 id="new-project-title" className="font-display font-bold text-base">
                Create New Project
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="p-1 rounded-none cursor-pointer"
                style={{ color: 'var(--yuzu-text-muted)' }}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-3.5 text-xs">
              <div>
                <label htmlFor="proj-name" className="block font-semibold mb-1">
                  Project Name
                </label>
                <input
                  id="proj-name"
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setCreateError('');
                  }}
                  placeholder="e.g. AtCoder ABC 350"
                  autoFocus
                  className="w-full px-3 py-2 rounded-none border outline-none"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: createError ? 'var(--yuzu-red)' : 'var(--yuzu-border)',
                  }}
                />
                {createError && (
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--yuzu-red)' }}>
                    {createError}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="proj-desc" className="block font-semibold mb-1">
                  Description
                </label>
                <textarea
                  id="proj-desc"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional summary of this C++ project..."
                  className="w-full px-3 py-2 rounded-none border outline-none resize-none"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="block font-semibold mb-1">Project Type</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewType('single-file')}
                      className="p-2 rounded-none border text-left cursor-pointer"
                      style={{
                        borderColor: newType === 'single-file' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                        backgroundColor: newType === 'single-file' ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                      }}
                    >
                      <div className="font-semibold">Single-file</div>
                      <div className="text-[10px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        1 source file
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewType('multi-file')}
                      className="p-2 rounded-none border text-left cursor-pointer"
                      style={{
                        borderColor: newType === 'multi-file' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                        backgroundColor: newType === 'multi-file' ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                      }}
                    >
                      <div className="font-semibold">Multi-file</div>
                      <div className="text-[10px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                        Custom structure
                      </div>
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="proj-template" className="block font-semibold mb-1">
                    Starter Template
                  </label>
                  <select
                    id="proj-template"
                    value={newTemplate}
                    onChange={(e) => setNewTemplate(e.target.value as ProjectTemplateKind)}
                    className="w-full px-2.5 py-2 border outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                  >
                    <option value="hello-world">Hello World C++ (main.cpp)</option>
                    <option value="competitive">Competitive Programming Template</option>
                    <option value="empty">Blank Project (No Starter Code)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="proj-layout" className="block font-semibold mb-1">
                  Initial Workspace Layout Preset
                </label>
                <select
                  id="proj-layout"
                  value={newLayoutId}
                  onChange={(e) => setNewLayoutId(e.target.value)}
                  className="w-full px-2.5 py-2 border outline-none cursor-pointer"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  {allLayouts.map((ly) => (
                    <option key={ly.id} value={ly.id}>
                      {ly.name} — {ly.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block font-semibold mb-1">Icon</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SELECTABLE_ICONS.slice(0, 8).map((iconName) => (
                      <button
                        key={iconName}
                        type="button"
                        onClick={() => setNewIcon(iconName)}
                        aria-label={`Select icon ${iconName}`}
                        className="p-1.5 rounded-none border cursor-pointer"
                        style={{
                          borderColor: newIcon === iconName ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                          backgroundColor: newIcon === iconName ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                        }}
                      >
                        <IconResolver name={iconName} className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block font-semibold mb-1">Accent Color</span>
                  <div className="flex flex-wrap gap-1.5">
                    {YUZU_PROJECT_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setNewColor(c.value)}
                        aria-label={`Select color ${c.label}`}
                        className="w-6 h-6 rounded-none border-2 cursor-pointer"
                        style={{
                          backgroundColor: c.value,
                          borderColor: newColor === c.value ? 'var(--yuzu-text)' : 'transparent',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="proj-tags" className="block font-semibold mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  id="proj-tags"
                  type="text"
                  value={newTagsText}
                  onChange={(e) => setNewTagsText(e.target.value)}
                  placeholder="e.g. graphs, contest, cpp20"
                  className="w-full px-3 py-2 rounded-none border outline-none"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 rounded-none border font-medium cursor-pointer"
                  style={{ borderColor: 'var(--yuzu-border)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-none font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
                >
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permanent Delete / Empty Trash Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-delete-title">
          <div
            className="w-full max-w-sm rounded-none border p-5 flex flex-col gap-4"
            style={{
              backgroundColor: 'var(--yuzu-surface)',
              borderColor: 'var(--yuzu-border)',
              color: 'var(--yuzu-text)',
            }}
          >
            <h2 id="confirm-delete-title" className="font-display font-bold text-base">
              {confirmAction.kind === 'empty-trash' ? 'Empty Trash?' : 'Delete Project Permanently?'}
            </h2>
            <p className="text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
              {confirmAction.kind === 'empty-trash'
                ? `This will permanently delete all ${confirmAction.count} project(s) in Trash. This action cannot be undone.`
                : `"${confirmAction.project.name}" and all its files, test cases, and workspace configuration will be permanently deleted.`}
            </p>
            <div className="flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-1.5 rounded-none border font-medium cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmAction.kind === 'empty-trash') {
                    onEmptyTrash();
                  } else {
                    onDeletePermanently(confirmAction.project.id);
                  }
                  setConfirmAction(null);
                }}
                className="px-3.5 py-1.5 rounded-none font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-red)', color: '#FFFFFF' }}
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
