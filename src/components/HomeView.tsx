import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  FolderOpen,
  LayoutGrid,
  List,
  Palette,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { GlobalSettings, ProjectData, ProjectType } from '../types';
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
  }) => void;
  onOpenProject: (projectId: string) => void;
  onMoveToTrash: (projectId: string) => void;
  onRestoreProject: (projectId: string) => void;
  onDeletePermanently: (projectId: string) => void;
  onEmptyTrash: () => void;
  onOpenThemeStore: () => void;
  onOpenSettings: () => void;
}

type HomeTab = 'projects' | 'trash';
type ViewMode = 'card' | 'list';
type SortBy = 'updated' | 'name';

export function HomeView({
  projects,
  onCreateProject,
  onOpenProject,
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

  // Create Project Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newType, setNewType] = useState<ProjectType>('multi-file');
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

  const activeProjects = useMemo(() => projects.filter((p) => p.trashedAt === null), [projects]);
  const trashedProjects = useMemo(() => projects.filter((p) => p.trashedAt !== null), [projects]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProjects) {
      for (const t of p.tags) set.add(t);
    }
    return Array.from(set).sort();
  }, [activeProjects]);

  const displayedProjects = useMemo(() => {
    const base = activeTab === 'projects' ? activeProjects : trashedProjects;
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
  }, [activeTab, activeProjects, trashedProjects, keyword, tagFilter, sortBy]);

  const handleOpenCreate = () => {
    setNewName('');
    setNewDesc('');
    setNewType('multi-file');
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
        <div className="flex items-center shrink-0">
          <div className="dark:bg-[#FAF7EE] dark:px-2 dark:py-1 rounded-none flex items-center">
            <img
              src="/assets/aistudio/yuzucode-logo__1__20246843.png"
              alt="YuzuCode"
              className="h-7 md:h-8 w-auto object-contain block"
            />
          </div>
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
      <main className="flex-1 overflow-auto p-6">
        <div className="max-w-6xl mx-auto flex flex-col gap-5">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight">
                {activeTab === 'projects' ? 'Project Workspace Directory' : 'Trash Bin'}
              </h1>
              <p className="text-xs mt-0.5" style={{ color: 'var(--yuzu-text-muted)' }}>
                {activeTab === 'projects'
                  ? 'Open an existing C++ project or create a blank workspace to customize with widgets.'
                  : 'Restore deleted projects or remove them permanently from local IndexedDB storage.'}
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
                {activeTab === 'projects'
                  ? projects.filter((p) => !p.trashedAt).length === 0
                    ? 'No Projects Yet'
                    : 'No Matching Projects'
                  : 'Trash is Empty'}
              </div>
              <p className="text-xs max-w-md" style={{ color: 'var(--yuzu-text-muted)' }}>
                {activeTab === 'projects'
                  ? 'Create an empty Single-file or Multi-file C++ project to launch a clean workspace.'
                  : 'Projects moved to Trash can be restored or permanently removed here.'}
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
                  className="border rounded-none p-4 flex flex-col justify-between gap-4 transition-colors"
                  style={{
                    backgroundColor: 'var(--yuzu-surface)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-9 h-9 rounded-none flex items-center justify-center shrink-0 text-white"
                          style={{ backgroundColor: project.color }}
                        >
                          <IconResolver name={project.icon} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="font-display font-semibold text-sm truncate">
                            {project.name}
                          </h2>
                          <div className="text-xs flex items-center gap-1.5 tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                            <span>{project.type === 'single-file' ? 'Single-file' : 'Multi-file'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{project.files.length} {project.files.length === 1 ? 'file' : 'files'}</span>
                          </div>
                        </div>
                      </div>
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
                    {activeTab === 'projects' ? (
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
              className="border rounded-none overflow-hidden"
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
                    <th className="py-2.5 px-4 font-semibold">Created</th>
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
                            <div className="font-semibold">{project.name}</div>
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
                        {formatDate(project.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums whitespace-nowrap" style={{ color: 'var(--yuzu-text-muted)' }}>
                        {formatDate(project.updatedAt)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {activeTab === 'projects' ? (
                          <div className="inline-flex items-center gap-2">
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

      {/* New Project Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="new-project-title">
          <div
            className="w-full max-w-lg rounded-none border p-5 flex flex-col gap-4"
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

              <div>
                <span className="block font-semibold mb-1">Project Type</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewType('single-file')}
                    className="p-2.5 rounded-none border text-left cursor-pointer"
                    style={{
                      borderColor: newType === 'single-file' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                      backgroundColor: newType === 'single-file' ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                    }}
                  >
                    <div className="font-semibold">Single-file Project</div>
                    <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                      Starts with one empty main.cpp
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewType('multi-file')}
                    className="p-2.5 rounded-none border text-left cursor-pointer"
                    style={{
                      borderColor: newType === 'multi-file' ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                      backgroundColor: newType === 'multi-file' ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                    }}
                  >
                    <div className="font-semibold">Multi-file Project</div>
                    <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
                      Empty file list for custom structure
                    </div>
                  </button>
                </div>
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
                  <span className="block font-semibold mb-1">Image Color</span>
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
                  Create Empty Project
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
