import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Plus, Search, Star, X } from 'lucide-react';
import { WIDGET_CATALOG, WIDGET_CATEGORIES } from '../data/catalog';
import { WidgetCategory, WidgetTypeId } from '../types';
import { searchWidgetsByName } from '../utils/cppUtils';
import { IconResolver } from './IconResolver';

interface WidgetStoreModalProps {
  open: boolean;
  favoriteIds: WidgetTypeId[];
  addOrder: WidgetTypeId[];
  onClose: () => void;
  onAddWidget: (type: WidgetTypeId) => void;
  onToggleFavorite: (type: WidgetTypeId) => void;
}

type StoreSort = 'category' | 'name' | 'added';

export function WidgetStoreModal({
  open,
  favoriteIds,
  addOrder,
  onClose,
  onAddWidget,
  onToggleFavorite,
}: WidgetStoreModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<WidgetCategory | 'All'>('All');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<StoreSort>('category');
  const [previewType, setPreviewType] = useState<WidgetTypeId>('code-editor');
  const [isDraggingWidget, setIsDraggingWidget] = useState(false);

  const filteredItems = useMemo(() => {
    // Specification: Search target is widget name ONLY (description excluded)
    let list = searchWidgetsByName(WIDGET_CATALOG, query);

    if (selectedCategory === 'Favorites') {
      list = list.filter((item) => favoriteIds.includes(item.type));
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
    } else {
      sorted.sort((a, b) => {
        const catDiff =
          WIDGET_CATEGORIES.indexOf(a.category) - WIDGET_CATEGORIES.indexOf(b.category);
        return catDiff !== 0 ? catDiff : a.name.localeCompare(b.name);
      });
    }
    return sorted;
  }, [query, selectedCategory, favoriteIds, sortBy, addOrder]);

  const previewItem = useMemo(
    () => WIDGET_CATALOG.find((w) => w.type === previewType) || WIDGET_CATALOG[0],
    [previewType]
  );

  if (!open) return null;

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
          className="px-5 py-3.5 border-b flex items-center justify-between gap-4 shrink-0"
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
              Click or drag any widget onto your workspace. Search matches widget names.
            </p>
          </div>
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

          <div className="flex items-center gap-1.5 text-xs">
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
              <option value="name">Sort: Name</option>
              <option value="added">Sort: Order Added</option>
            </select>
          </div>
        </div>

        {/* Store Body: Categories | Catalog List | Preview Pane */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Categories Sidebar */}
          <nav
            className="w-56 border-r p-2.5 flex flex-col gap-1 overflow-y-auto shrink-0 text-xs"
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
              <span className="tabular-nums text-[11px]">{WIDGET_CATALOG.length}</span>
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
            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
                No widgets match "{query}" in {selectedCategory}.
              </div>
            ) : (
              filteredItems.map((item) => {
                const isFav = favoriteIds.includes(item.type);
                const isSelected = previewType === item.type;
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
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--yuzu-text-muted)' }}>
                          {item.category}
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
          <aside
            className="w-72 border-l p-4 flex flex-col justify-between gap-4 shrink-0 overflow-y-auto"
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
        </div>
      </div>

      {/* Click outside to close */}
      {!isDraggingWidget && (
        <div className="flex-1" onClick={onClose} aria-hidden="true" />
      )}
    </div>
  );
}
