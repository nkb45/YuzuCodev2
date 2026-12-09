import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Plus, Search, Sparkles, Star, Trash2, X } from 'lucide-react';
import { WIDGET_CATALOG, WIDGET_CATEGORIES } from '../data/catalog';
import { CustomWidgetDefinition, WidgetCategory, WidgetTypeId } from '../types';
import { searchWidgetsByName } from '../utils/cppUtils';
import { createId } from '../utils/storage';
import { IconResolver, SELECTABLE_ICONS } from './IconResolver';

interface WidgetStoreModalProps {
  open: boolean;
  favoriteIds: WidgetTypeId[];
  addOrder: WidgetTypeId[];
  usageCounts: Record<string, number>;
  customWidgets: CustomWidgetDefinition[];
  onClose: () => void;
  onAddWidget: (type: WidgetTypeId) => void;
  onAddCustomWidget: (def: CustomWidgetDefinition) => void;
  onCreateCustomWidget: (def: CustomWidgetDefinition) => void;
  onDeleteCustomWidget: (id: string) => void;
  onToggleFavorite: (type: WidgetTypeId) => void;
}

type StoreSort = 'category' | 'name' | 'added' | 'popular';

export function WidgetStoreModal({
  open,
  favoriteIds,
  addOrder,
  usageCounts,
  customWidgets,
  onClose,
  onAddWidget,
  onAddCustomWidget,
  onCreateCustomWidget,
  onDeleteCustomWidget,
  onToggleFavorite,
}: WidgetStoreModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<WidgetCategory | 'All' | 'Custom'>('All');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<StoreSort>('category');
  const [previewType, setPreviewType] = useState<WidgetTypeId>('code-editor');
  const [showDetailPreview, setShowDetailPreview] = useState(true);
  const [isDraggingWidget, setIsDraggingWidget] = useState(false);

  const [showCreator, setShowCreator] = useState(false);
  const [customForm, setCustomForm] = useState<{
    name: string;
    description: string;
    category: Exclude<WidgetCategory, 'Favorites'>;
    icon: string;
    template: CustomWidgetDefinition['template'];
    defaultContent: string;
    defaultColSpan: number;
    defaultRowSpan: number;
  }>({
    name: '',
    description: '',
    category: 'Notes & Documents',
    icon: 'Sparkles',
    template: 'note',
    defaultContent: '',
    defaultColSpan: 4,
    defaultRowSpan: 4,
  });

  const filteredItems = useMemo(() => {
    let list = searchWidgetsByName(WIDGET_CATALOG, query);

    if (selectedCategory === 'Favorites') {
      list = list.filter((item) => favoriteIds.includes(item.type));
    } else if (selectedCategory === 'Custom') {
      list = [];
    } else if (selectedCategory !== 'All') {
      list = list.filter((item) => item.category === selectedCategory);
    }

    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'added') {
      sorted.sort((a, b) => {
        const idxA = addOrder.lastIndexOf(a.type);
        const idxB = addOrder.lastIndexOf(b.type);
        if (idxA === -1 && idxB === -1) return a.name.localeCompare(b.name);
        if (idxA === -1) return 1;
        if (idxB === -1) return -1;
        return idxB - idxA;
      });
    } else if (sortBy === 'popular') {
      sorted.sort((a, b) => {
        const diff = (usageCounts[b.type] || 0) - (usageCounts[a.type] || 0);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });
    } else {
      sorted.sort((a, b) => {
        const catDiff =
          WIDGET_CATEGORIES.indexOf(a.category) - WIDGET_CATEGORIES.indexOf(b.category);
        return catDiff !== 0 ? catDiff : a.name.localeCompare(b.name);
      });
    }
    return sorted;
  }, [query, selectedCategory, favoriteIds, sortBy, addOrder, usageCounts]);

  const filteredCustomWidgets = useMemo(() => {
    if (selectedCategory !== 'All' && selectedCategory !== 'Custom') return [];
    const q = query.trim().toLowerCase();
    return q
      ? customWidgets.filter((cw) => cw.name.toLowerCase().includes(q))
      : customWidgets;
  }, [customWidgets, selectedCategory, query]);

  const previewItem = useMemo(
    () => WIDGET_CATALOG.find((w) => w.type === previewType) || WIDGET_CATALOG[0],
    [previewType]
  );

  if (!open) return null;

  const handleSubmitCreator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customForm.name.trim()) return;
    const def: CustomWidgetDefinition = {
      id: createId('cwidget'),
      name: customForm.name.trim(),
      description: customForm.description.trim() || 'User-created custom workspace widget.',
      category: customForm.category,
      icon: customForm.icon,
      template: customForm.template,
      defaultContent: customForm.defaultContent,
      defaultColSpan: Math.max(2, Math.min(12, customForm.defaultColSpan)),
      defaultRowSpan: Math.max(2, Math.min(10, customForm.defaultRowSpan)),
    };
    onCreateCustomWidget(def);
    setShowCreator(false);
    setSelectedCategory('Custom');
    setCustomForm({
      name: '',
      description: '',
      category: 'Notes & Documents',
      icon: 'Sparkles',
      template: 'note',
      defaultContent: '',
      defaultColSpan: 4,
      defaultRowSpan: 4,
    });
  };

  return (
    <div
      className={`fixed inset-0 z-40 flex ${isDraggingWidget ? 'pointer-events-none bg-transparent' : 'bg-black/40'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="widget-store-title"
    >
      <div
        className={`w-full max-w-5xl h-full border-r flex flex-col shadow-xl transition-opacity ${
          isDraggingWidget ? 'opacity-40' : 'opacity-100'
        }`}
        style={{
          backgroundColor: 'var(--yuzu-surface)',
          borderColor: 'var(--yuzu-border)',
          color: 'var(--yuzu-text)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{
            backgroundColor: 'var(--yuzu-header-bg)',
            borderColor: 'var(--yuzu-border)',
          }}
        >
          <div>
            <h2 id="widget-store-title" className="font-display font-bold text-base">
              Widget Store
            </h2>
            <p className="text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
              Click or drag any widget onto your workspace. Multiple instances and custom widgets supported.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreator((v) => !v)}
              className="px-3 py-1.5 border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: showCreator ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface)',
                borderColor: showCreator ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                color: showCreator ? 'var(--yuzu-accent)' : 'var(--yuzu-text)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              {showCreator ? 'Back to Store' : '+ Create Custom Widget'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Widget Store"
              className="p-1.5 rounded-none cursor-pointer"
              style={{ color: 'var(--yuzu-text-muted)' }}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {showCreator ? (
          <form onSubmit={handleSubmitCreator} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs max-w-2xl">
            <h3 className="font-display font-bold text-sm">Create Custom Widget</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cw-name" className="block font-semibold mb-1">
                  Widget Name *
                </label>
                <input
                  id="cw-name"
                  type="text"
                  required
                  value={customForm.name}
                  onChange={(e) => setCustomForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Contest Scratchpad"
                  className="w-full px-2.5 py-1.5 border outline-none"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                />
              </div>
              <div>
                <label htmlFor="cw-template" className="block font-semibold mb-1">
                  Interactive Template
                </label>
                <select
                  id="cw-template"
                  value={customForm.template}
                  onChange={(e) =>
                    setCustomForm((f) => ({
                      ...f,
                      template: e.target.value as CustomWidgetDefinition['template'],
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border outline-none"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                >
                  <option value="note">Note / Scratchpad</option>
                  <option value="checklist">Interactive Checklist</option>
                  <option value="snippet-pad">Code Snippet Pad (with Insert to Editor)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cw-desc" className="block font-semibold mb-1">
                Description
              </label>
              <input
                id="cw-desc"
                type="text"
                value={customForm.description}
                onChange={(e) => setCustomForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="What this widget helps with..."
                className="w-full px-2.5 py-1.5 border outline-none"
                style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
              />
            </div>

            <div>
              <span className="block font-semibold mb-1">Icon</span>
              <div className="flex flex-wrap gap-1.5">
                {SELECTABLE_ICONS.map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setCustomForm((f) => ({ ...f, icon: iconName }))}
                    className="p-1.5 border cursor-pointer"
                    style={{
                      borderColor: customForm.icon === iconName ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                      backgroundColor: customForm.icon === iconName ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                    }}
                  >
                    <IconResolver name={iconName} className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cw-cols" className="block font-semibold mb-1">
                  Default Width (2–12 cols)
                </label>
                <input
                  id="cw-cols"
                  type="number"
                  min={2}
                  max={12}
                  value={customForm.defaultColSpan}
                  onChange={(e) => setCustomForm((f) => ({ ...f, defaultColSpan: Number(e.target.value) || 4 }))}
                  className="w-full px-2.5 py-1.5 border outline-none tabular-nums"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                />
              </div>
              <div>
                <label htmlFor="cw-rows" className="block font-semibold mb-1">
                  Default Height (2–10 rows)
                </label>
                <input
                  id="cw-rows"
                  type="number"
                  min={2}
                  max={10}
                  value={customForm.defaultRowSpan}
                  onChange={(e) => setCustomForm((f) => ({ ...f, defaultRowSpan: Number(e.target.value) || 4 }))}
                  className="w-full px-2.5 py-1.5 border outline-none tabular-nums"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                />
              </div>
            </div>

            {customForm.template !== 'checklist' && (
              <div>
                <label htmlFor="cw-content" className="block font-semibold mb-1">
                  Default Content
                </label>
                <textarea
                  id="cw-content"
                  rows={4}
                  value={customForm.defaultContent}
                  onChange={(e) => setCustomForm((f) => ({ ...f, defaultContent: e.target.value }))}
                  placeholder="Initial text or boilerplate..."
                  className="w-full px-2.5 py-1.5 border font-mono outline-none resize-y"
                  style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                />
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                className="px-4 py-2 font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
              >
                Save Custom Widget
              </button>
              <button
                type="button"
                onClick={() => setShowCreator(false)}
                className="px-3 py-2 border cursor-pointer"
                style={{ borderColor: 'var(--yuzu-border)' }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Search & Sort Toolbar */}
            <div
              className="px-5 py-2.5 border-b flex flex-wrap items-center gap-3 shrink-0"
              style={{ borderColor: 'var(--yuzu-border)' }}
            >
              <div className="relative flex-1 min-w-52">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--yuzu-text-subtle)' }}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search widgets by name..."
                  aria-label="Search widgets by name"
                  autoFocus
                  className="w-full pl-8 pr-3 py-1.5 rounded-none border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-text-muted)' }} aria-hidden="true" />
                <label htmlFor="store-sort-select" className="sr-only">
                  Sort widgets
                </label>
                <select
                  id="store-sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as StoreSort)}
                  className="px-2.5 py-1.5 rounded-none border text-xs outline-none cursor-pointer"
                  style={{
                    backgroundColor: 'var(--yuzu-bg)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                >
                  <option value="category">Sort: Category</option>
                  <option value="popular">Sort: Most Used</option>
                  <option value="name">Sort: Name</option>
                  <option value="added">Sort: Recently Added</option>
                </select>
                <button
                  type="button"
                  onClick={() => setShowDetailPreview((v) => !v)}
                  className="px-2.5 py-1.5 border text-xs cursor-pointer"
                  style={{
                    backgroundColor: showDetailPreview ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                    borderColor: showDetailPreview ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                  }}
                >
                  {showDetailPreview ? 'Hide Preview' : 'Show Preview'}
                </button>
              </div>
            </div>

            {/* Store Body */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Categories Sidebar */}
              <nav
                className="w-52 border-r p-2.5 flex flex-col gap-1 overflow-y-auto shrink-0 text-xs"
                style={{
                  backgroundColor: 'var(--yuzu-surface-alt)',
                  borderColor: 'var(--yuzu-border)',
                }}
                aria-label="Widget categories"
              >
                <button
                  type="button"
                  onClick={() => setSelectedCategory('All')}
                  className="px-2.5 py-2 rounded-none text-left font-medium cursor-pointer flex items-center justify-between"
                  style={{
                    backgroundColor: selectedCategory === 'All' ? 'var(--yuzu-surface)' : 'transparent',
                    color: selectedCategory === 'All' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                  }}
                >
                  <span>All Widgets</span>
                  <span className="tabular-nums text-[11px]">{WIDGET_CATALOG.length + customWidgets.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('Custom')}
                  className="px-2.5 py-2 rounded-none text-left font-medium cursor-pointer flex items-center justify-between"
                  style={{
                    backgroundColor: selectedCategory === 'Custom' ? 'var(--yuzu-surface)' : 'transparent',
                    color: selectedCategory === 'Custom' ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                  }}
                >
                  <span>My Custom Widgets</span>
                  <span className="tabular-nums text-[11px]">{customWidgets.length}</span>
                </button>
                {WIDGET_CATEGORIES.map((cat) => {
                  const count =
                    cat === 'Favorites'
                      ? favoriteIds.length
                      : WIDGET_CATALOG.filter((w) => w.category === cat).length;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className="px-2.5 py-2 rounded-none text-left font-medium cursor-pointer flex items-center justify-between gap-1"
                      style={{
                        backgroundColor: selectedCategory === cat ? 'var(--yuzu-surface)' : 'transparent',
                        color: selectedCategory === cat ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
                      }}
                    >
                      <span className="truncate">{cat}</span>
                      <span className="tabular-nums text-[11px] shrink-0">{count}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Widget List */}
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
                {filteredCustomWidgets.map((cw) => (
                  <div
                    key={cw.id}
                    className="border p-3 flex items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-accent)' }}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className="w-8 h-8 flex items-center justify-center shrink-0 mt-0.5 border"
                        style={{ backgroundColor: 'var(--yuzu-surface)', borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-accent)' }}
                      >
                        <IconResolver name={cw.icon} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-semibold text-xs truncate">
                          {cw.name}{' '}
                          <span className="text-[10px] font-normal" style={{ color: 'var(--yuzu-accent)' }}>
                            Custom ({cw.template})
                          </span>
                        </div>
                        <p className="text-[11px] mt-1 line-clamp-1" style={{ color: 'var(--yuzu-text-muted)' }}>
                          {cw.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDeleteCustomWidget(cw.id)}
                        aria-label={`Delete custom widget ${cw.name}`}
                        className="p-1.5 border cursor-pointer"
                        style={{ borderColor: 'var(--yuzu-border)', color: 'var(--yuzu-red)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddCustomWidget(cw)}
                        className="px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add
                      </button>
                    </div>
                  </div>
                ))}

                {filteredItems.length === 0 && filteredCustomWidgets.length === 0 ? (
                  <div className="p-8 text-center text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
                    No widgets match "{query}" in {selectedCategory}.
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const isFav = favoriteIds.includes(item.type);
                    const isSelected = previewType === item.type;
                    const used = usageCounts[item.type] || 0;
                    return (
                      <div
                        key={item.type}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-yuzucode-new-widget', item.type);
                          e.dataTransfer.effectAllowed = 'copy';
                          setIsDraggingWidget(true);
                        }}
                        onDragEnd={() => setIsDraggingWidget(false)}
                        className="border rounded-none p-3 flex items-center justify-between gap-3 transition-colors"
                        style={{
                          backgroundColor: isSelected ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-bg)',
                          borderColor: isSelected ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewType(item.type)}
                          className="flex items-start gap-3 text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div
                            className="w-8 h-8 rounded-none flex items-center justify-center shrink-0 mt-0.5"
                            style={{
                              backgroundColor: 'var(--yuzu-surface)',
                              border: '1px solid var(--yuzu-border)',
                              color: 'var(--yuzu-accent)',
                            }}
                          >
                            <IconResolver name={item.icon} className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-display font-semibold text-xs truncate">
                              {item.name}
                            </div>
                            <div className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
                              {item.category}{used > 0 ? ` · Added ${used}×` : ''}
                            </div>
                            <p className="text-[11px] mt-1 line-clamp-1" style={{ color: 'var(--yuzu-text-subtle)' }}>
                              {item.description}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(item.type)}
                            aria-label={isFav ? `Remove ${item.name} from Favorites` : `Add ${item.name} to Favorites`}
                            className="p-1.5 rounded-none border cursor-pointer"
                            style={{
                              borderColor: 'var(--yuzu-border)',
                              color: isFav ? 'var(--yuzu-yellow)' : 'var(--yuzu-text-subtle)',
                            }}
                          >
                            <Star className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddWidget(item.type)}
                            aria-label={`Add ${item.name}`}
                            className="px-2.5 py-1.5 rounded-none text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--yuzu-accent)',
                              color: 'var(--yuzu-accent-text)',
                            }}
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            Add
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Live Preview Panel */}
              {showDetailPreview && (
                <aside
                  className="hidden md:flex w-72 border-l p-4 flex-col justify-between gap-4 shrink-0 overflow-y-auto"
                  style={{
                    backgroundColor: 'var(--yuzu-surface-alt)',
                    borderColor: 'var(--yuzu-border)',
                  }}
                  aria-label="Widget preview"
                >
                  <div className="flex flex-col gap-3">
                    <div className="text-[11px] font-semibold" style={{ color: 'var(--yuzu-text-muted)' }}>
                      Widget Preview
                    </div>

                    <div
                      className="rounded-none border overflow-hidden"
                      style={{
                        backgroundColor: 'var(--yuzu-surface)',
                        borderColor: 'var(--yuzu-border)',
                      }}
                    >
                      <div
                        className="px-2.5 py-1.5 border-b flex items-center gap-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--yuzu-header-bg)',
                          borderColor: 'var(--yuzu-border)',
                        }}
                      >
                        <IconResolver name={previewItem.icon} className="w-3.5 h-3.5" style={{ color: 'var(--yuzu-accent)' }} />
                        <span className="truncate">{previewItem.name}</span>
                      </div>
                      <div className="p-3 flex flex-col gap-2 text-xs">
                        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--yuzu-text-muted)' }}>
                          {previewItem.description}
                        </p>
                        <div className="pt-1 border-t flex flex-col gap-1" style={{ borderColor: 'var(--yuzu-border)' }}>
                          {previewItem.previewHighlights.map((hl) => (
                            <div key={hl} className="text-[11px] flex items-center gap-1.5">
                              <span style={{ color: 'var(--yuzu-green)' }}>·</span>
                              <span>{hl}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] tabular-nums space-y-1" style={{ color: 'var(--yuzu-text-muted)' }}>
                      <div>Category: {previewItem.category}</div>
                      <div>
                        Default Grid Size: {previewItem.defaultColSpan} cols × {previewItem.defaultRowSpan} rows
                      </div>
                      <div>Usage count: {usageCounts[previewItem.type] || 0}</div>
                      <div>Multiple instances: Supported</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onAddWidget(previewItem.type)}
                    className="w-full py-2 rounded-none text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--yuzu-accent)',
                      color: 'var(--yuzu-accent-text)',
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add {previewItem.name}
                  </button>
                </aside>
              )}
            </div>
          </>
        )}
      </div>

      {/* Click outside to close */}
      {!isDraggingWidget && (
        <div className="flex-1" onClick={onClose} aria-hidden="true" />
      )}
    </div>
  );
}
