import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  ExternalLink,
  FileCode2,
  FilePlus2,
  Trash2,
  X,
} from 'lucide-react';
import { ProjectFile, ProjectType } from '../types';

interface FileExplorerViewProps {
  files: ProjectFile[];
  activeFileId: string | null;
  projectType: ProjectType;
  onSelectFile: (fileId: string) => void;
  onOpenInNewEditor: (fileId: string) => void;
  onCreateFile: (name: string) => { ok: boolean; error?: string };
  onRenameFile: (fileId: string, newName: string) => { ok: boolean; error?: string };
  onDeleteFile: (fileId: string) => void;
  onMoveFileOrder: (fileId: string, dir: -1 | 1) => void;
}

type FileSort = 'order' | 'name' | 'updated';

export function FileExplorerView({
  files,
  activeFileId,
  projectType,
  onSelectFile,
  onOpenInNewEditor,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onMoveFileOrder,
}: FileExplorerViewProps) {
  const [sortBy, setSortBy] = useState<FileSort>('order');
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const sortedFiles = useMemo(() => {
    const list = [...files];
    if (sortBy === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'updated') {
      list.sort((a, b) => b.updatedAt - a.updatedAt);
    } else {
      list.sort((a, b) => a.order - b.order);
    }
    return list;
  }, [files, sortBy]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onCreateFile(newName);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not create file.');
      return;
    }
    setNewName('');
    setIsCreating(false);
    setErrorMsg('');
  };

  const handleRenameSubmit = (e: React.FormEvent, fileId: string) => {
    e.preventDefault();
    const res = onRenameFile(fileId, renameValue);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not rename file.');
      return;
    }
    setRenamingId(null);
    setErrorMsg('');
  };

  return (
    <div className="h-full flex flex-col text-xs overflow-hidden">
      <div
        className="px-2.5 py-2 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ borderColor: 'var(--yuzu-border)' }}
      >
        <div className="flex items-center gap-1">
          <label htmlFor="fe-sort" className="sr-only">
            Sort files
          </label>
          <select
            id="fe-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as FileSort)}
            className="px-1.5 py-1 rounded-none border text-[11px] outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
          >
            <option value="order">Manual Order</option>
            <option value="name">Name (A-Z)</option>
            <option value="updated">Last Modified</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsCreating(true);
            setNewName('');
            setErrorMsg('');
          }}
          disabled={projectType === 'single-file' && files.length >= 1}
          title={
            projectType === 'single-file' && files.length >= 1
              ? 'Single-file project allows 1 file'
              : 'New C++ File'
          }
          aria-label="New file"
          className="px-2 py-1 rounded-none text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ backgroundColor: 'var(--yuzu-accent)', color: 'var(--yuzu-accent-text)' }}
        >
          <FilePlus2 className="w-3 h-3" aria-hidden="true" />
          New
        </button>
      </div>

      {errorMsg && (
        <div
          className="px-2.5 py-1.5 text-[11px] border-b flex items-center justify-between"
          style={{
            backgroundColor: 'var(--yuzu-red-soft)',
            color: 'var(--yuzu-red)',
            borderColor: 'var(--yuzu-border)',
          }}
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error" className="cursor-pointer">
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      )}

      {isCreating && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-2 border-b flex items-center gap-1.5"
          style={{ backgroundColor: 'var(--yuzu-surface-alt)', borderColor: 'var(--yuzu-border)' }}
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. solve.cpp"
            aria-label="New file name"
            autoFocus
            className="flex-1 min-w-0 px-2 py-1 rounded-none border text-xs font-mono outline-none"
            style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
          />
          <button
            type="submit"
            aria-label="Confirm create file"
            className="p-1 rounded-none cursor-pointer"
            style={{ color: 'var(--yuzu-green)' }}
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setIsCreating(false)}
            aria-label="Cancel create file"
            className="p-1 rounded-none cursor-pointer"
            style={{ color: 'var(--yuzu-text-muted)' }}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-0.5">
        {sortedFiles.length === 0 ? (
          <div className="p-6 text-center text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
            No files yet. Click New to create a C++ source or header file.
          </div>
        ) : (
          sortedFiles.map((file, idx) => {
            const isActive = file.id === activeFileId;
            return (
              <div
                key={file.id}
                className="rounded-none px-2 py-1.5 flex items-center justify-between gap-1 group"
                style={{
                  backgroundColor: isActive ? 'var(--yuzu-accent-soft)' : 'transparent',
                }}
              >
                {renamingId === file.id ? (
                  <form
                    onSubmit={(e) => handleRenameSubmit(e, file.id)}
                    className="flex-1 flex items-center gap-1 min-w-0"
                  >
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      aria-label={`Rename ${file.name}`}
                      autoFocus
                      className="flex-1 min-w-0 px-1.5 py-0.5 rounded-none border text-xs font-mono outline-none"
                      style={{ backgroundColor: 'var(--yuzu-bg)', borderColor: 'var(--yuzu-border)' }}
                    />
                    <button type="submit" aria-label="Save file name" className="p-0.5 cursor-pointer" style={{ color: 'var(--yuzu-green)' }}>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => setRenamingId(null)} aria-label="Cancel rename" className="p-0.5 cursor-pointer">
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </form>
                ) : confirmDeleteId === file.id ? (
                  <div className="flex-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-medium" style={{ color: 'var(--yuzu-red)' }}>
                      Delete {file.name}?
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteFile(file.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-1.5 py-0.5 rounded-none font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--yuzu-red)', color: '#fff' }}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1.5 py-0.5 rounded-none border cursor-pointer"
                        style={{ borderColor: 'var(--yuzu-border)' }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelectFile(file.id)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <FileCode2
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: isActive ? 'var(--yuzu-accent)' : 'var(--yuzu-text-muted)' }}
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[11px] truncate">{file.name}</span>
                    </button>

                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                      {sortBy === 'order' && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveFileOrder(file.id, -1)}
                            aria-label={`Move ${file.name} up`}
                            className="p-0.5 rounded-none disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === sortedFiles.length - 1}
                            onClick={() => onMoveFileOrder(file.id, 1)}
                            aria-label={`Move ${file.name} down`}
                            className="p-0.5 rounded-none disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenInNewEditor(file.id)}
                        title="Open in separate Code Editor widget"
                        aria-label={`Open ${file.name} in separate Code Editor`}
                        className="p-0.5 rounded-none cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(file.id);
                          setRenameValue(file.name);
                          setErrorMsg('');
                        }}
                        aria-label={`Rename ${file.name}`}
                        className="p-0.5 rounded-none cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(file.id)}
                        disabled={projectType === 'single-file' && files.length <= 1}
                        aria-label={`Delete ${file.name}`}
                        className="p-0.5 rounded-none cursor-pointer disabled:opacity-30"
                        style={{ color: 'var(--yuzu-red)' }}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
