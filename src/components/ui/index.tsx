import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Info,
  Loader2,
  Search,
  X,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Button & IconButton                                                */
/* ------------------------------------------------------------------ */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'sm',
  active = false,
  className = '',
  style,
  children,
  ...rest
}: ButtonProps) {
  const sizeClass =
    size === 'xs'
      ? 'px-2 py-1 text-[11px]'
      : size === 'md'
      ? 'px-4 py-2 text-xs'
      : 'px-3 py-1.5 text-xs';

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? {
          backgroundColor: 'var(--yuzu-accent)',
          color: 'var(--yuzu-accent-text)',
          borderColor: 'var(--yuzu-accent)',
        }
      : variant === 'danger'
      ? {
          backgroundColor: 'var(--yuzu-red)',
          color: '#FFFFFF',
          borderColor: 'var(--yuzu-red)',
        }
      : variant === 'success'
      ? {
          backgroundColor: 'var(--yuzu-green)',
          color: '#FFFFFF',
          borderColor: 'var(--yuzu-green)',
        }
      : variant === 'ghost'
      ? {
          backgroundColor: active ? 'var(--yuzu-accent-soft)' : 'transparent',
          color: active ? 'var(--yuzu-accent)' : 'var(--yuzu-text)',
          borderColor: 'transparent',
        }
      : {
          backgroundColor: active ? 'var(--yuzu-accent-soft)' : 'var(--yuzu-surface)',
          color: active ? 'var(--yuzu-accent)' : 'var(--yuzu-text)',
          borderColor: active ? 'var(--yuzu-accent)' : 'var(--yuzu-border)',
        };

  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 border font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeClass} ${className}`}
      style={{
        borderRadius: 'var(--yuzu-radius, 0px)',
        ...variantStyle,
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  tone?: 'default' | 'accent' | 'danger';
  size?: 'xs' | 'sm' | 'md';
}

export function IconButton({
  label,
  active = false,
  tone = 'default',
  size = 'sm',
  className = '',
  style,
  children,
  ...rest
}: IconButtonProps) {
  const dimClass = size === 'xs' ? 'p-1' : size === 'md' ? 'p-2' : 'p-1.5';
  const color =
    tone === 'danger'
      ? 'var(--yuzu-red)'
      : tone === 'accent' || active
      ? 'var(--yuzu-accent)'
      : 'var(--yuzu-text-muted)';

  return (
    <button
      type="button"
      aria-label={label}
      title={rest.title || label}
      className={`inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-black/5 dark:hover:bg-white/5 ${dimClass} ${className}`}
      style={{
        backgroundColor: active ? 'var(--yuzu-accent-soft)' : 'transparent',
        color,
        borderRadius: 'var(--yuzu-radius, 0px)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Tooltip                                                            */
/* ------------------------------------------------------------------ */

export function Tooltip({
  content,
  side = 'right',
  children,
}: {
  content: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const posClass =
    side === 'right'
      ? 'left-full top-1/2 -translate-y-1/2 ml-2'
      : side === 'left'
      ? 'right-full top-1/2 -translate-y-1/2 mr-2'
      : side === 'top'
      ? 'bottom-full left-1/2 -translate-x-1/2 mb-1.5'
      : 'top-full left-1/2 -translate-x-1/2 mt-1.5';

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && content && (
        <div
          role="tooltip"
          className={`pointer-events-none fixed md:absolute z-50 px-2 py-1 border text-[11px] font-medium whitespace-nowrap shadow-sm ${posClass}`}
          style={{
            backgroundColor: 'var(--yuzu-surface)',
            borderColor: 'var(--yuzu-border-strong)',
            color: 'var(--yuzu-text)',
            borderRadius: 'var(--yuzu-radius, 0px)',
          }}
        >
          {content}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dropdown                                                           */
/* ------------------------------------------------------------------ */

export interface DropdownOption {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
}

export function Dropdown({
  trigger,
  items,
  onSelect,
  align = 'right',
  widthClass = 'w-56',
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => React.ReactNode;
  items: DropdownOption[];
  onSelect: (id: string) => void;
  align?: 'left' | 'right';
  widthClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex">
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open && (
        <div
          role="menu"
          className={`absolute top-full mt-1 z-50 border py-1 shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${widthClass}`}
          style={{
            backgroundColor: 'var(--yuzu-surface)',
            borderColor: 'var(--yuzu-border-strong)',
            color: 'var(--yuzu-text)',
            borderRadius: 'var(--yuzu-radius, 0px)',
          }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                onSelect(item.id);
              }}
              className="w-full px-3 py-1.5 text-left text-xs flex items-start gap-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-40"
              style={{ color: item.danger ? 'var(--yuzu-red)' : 'var(--yuzu-text)' }}
            >
              {item.icon && <span className="mt-0.5 shrink-0">{item.icon}</span>}
              <div className="min-w-0 flex-1">
                <div className="font-medium truncate">{item.label}</div>
                {item.description && (
                  <div className="text-[11px] truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
                    {item.description}
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Form Controls: Select, Checkbox, Toggle, Slider, Input, Textarea   */
/* ------------------------------------------------------------------ */

export function Select({
  className = '',
  style,
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`px-2.5 py-1.5 border text-xs outline-none cursor-pointer ${className}`}
      style={{
        backgroundColor: 'var(--yuzu-bg)',
        borderColor: 'var(--yuzu-border)',
        color: 'var(--yuzu-text)',
        borderRadius: 'var(--yuzu-radius, 0px)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Input({
  className = '',
  style,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`px-2.5 py-1.5 border text-xs outline-none ${className}`}
      style={{
        backgroundColor: 'var(--yuzu-bg)',
        borderColor: 'var(--yuzu-border)',
        color: 'var(--yuzu-text)',
        borderRadius: 'var(--yuzu-radius, 0px)',
        ...style,
      }}
      {...rest}
    />
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  ariaLabel = 'Search',
  className = '',
  onClear,
  autoFocus,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  onClear?: () => void;
  autoFocus?: boolean;
}) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <Search
        className="w-3.5 h-3.5 absolute left-2.5 pointer-events-none"
        style={{ color: 'var(--yuzu-text-subtle)' }}
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        className="w-full pl-8 pr-7 py-1.5 border text-xs outline-none"
        style={{
          backgroundColor: 'var(--yuzu-bg)',
          borderColor: 'var(--yuzu-border)',
          color: 'var(--yuzu-text)',
          borderRadius: 'var(--yuzu-radius, 0px)',
        }}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            onClear?.();
          }}
          aria-label="Clear search"
          className="absolute right-2 p-0.5 cursor-pointer"
          style={{ color: 'var(--yuzu-text-subtle)' }}
        >
          <X className="w-3 h-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function Textarea({
  className = '',
  style,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`px-2.5 py-1.5 border text-xs outline-none ${className}`}
      style={{
        backgroundColor: 'var(--yuzu-bg)',
        borderColor: 'var(--yuzu-border)',
        color: 'var(--yuzu-text)',
        borderRadius: 'var(--yuzu-radius, 0px)',
        ...style,
      }}
      {...rest}
    />
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer select-none">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="w-4 h-4 mt-0.5 border flex items-center justify-center shrink-0 cursor-pointer"
        style={{
          backgroundColor: checked ? 'var(--yuzu-accent)' : 'var(--yuzu-bg)',
          borderColor: checked ? 'var(--yuzu-accent)' : 'var(--yuzu-border-strong)',
          color: 'var(--yuzu-accent-text)',
          borderRadius: 'var(--yuzu-radius, 0px)',
        }}
      >
        {checked && <Check className="w-3 h-3" aria-hidden="true" />}
      </button>
      {(label || description) && (
        <div className="min-w-0">
          {label && <div className="text-xs font-medium">{label}</div>}
          {description && (
            <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
              {description}
            </div>
          )}
        </div>
      )}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      {(label || description) && (
        <div className="min-w-0">
          {label && <div className="text-xs font-semibold">{label}</div>}
          {description && (
            <div className="text-[11px]" style={{ color: 'var(--yuzu-text-muted)' }}>
              {description}
            </div>
          )}
        </div>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label || 'Toggle setting'}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="w-9 h-5 border p-0.5 flex items-center shrink-0 cursor-pointer disabled:opacity-40"
        style={{
          backgroundColor: checked ? 'var(--yuzu-accent)' : 'var(--yuzu-surface-alt)',
          borderColor: checked ? 'var(--yuzu-accent)' : 'var(--yuzu-border-strong)',
          justifyContent: checked ? 'flex-end' : 'flex-start',
          borderRadius: 'var(--yuzu-radius, 0px)',
        }}
      >
        <span
          className="w-3.5 h-3.5 block"
          style={{
            backgroundColor: checked ? 'var(--yuzu-accent-text)' : 'var(--yuzu-text-muted)',
            borderRadius: 'var(--yuzu-radius, 0px)',
          }}
        />
      </button>
    </div>
  );
}

export function Slider({
  id,
  label,
  valueLabel,
  value,
  min,
  max,
  step = 1,
  disabled,
  onChange,
}: {
  id?: string;
  label: string;
  valueLabel?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--yuzu-text-muted)' }}>
          {valueLabel ?? value}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--yuzu-accent)] cursor-pointer"
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs, SegmentedControl, Breadcrumb                                 */
/* ------------------------------------------------------------------ */

export function Tabs<T extends string>({
  items,
  activeId,
  onChange,
  className = '',
}: {
  items: Array<{ id: T; label: string; count?: number; icon?: React.ReactNode }>;
  activeId: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`flex items-center border-b overflow-x-auto ${className}`}
      style={{ borderColor: 'var(--yuzu-border)' }}
    >
      {items.map((it) => {
        const active = it.id === activeId;
        return (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(it.id)}
            className="px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 border-b-2 whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              borderColor: active ? 'var(--yuzu-accent)' : 'transparent',
              color: active ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
              backgroundColor: active ? 'var(--yuzu-surface)' : 'transparent',
            }}
          >
            {it.icon}
            <span>{it.label}</span>
            {typeof it.count === 'number' && (
              <span className="tabular-nums text-[11px]" style={{ color: 'var(--yuzu-text-subtle)' }}>
                {it.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: {
  options: Array<{ id: T; label: string; icon?: React.ReactNode }>;
  value: T;
  onChange: (val: T) => void;
  className?: string;
}) {
  return (
    <div
      className={`inline-flex items-center border p-0.5 ${className}`}
      style={{
        backgroundColor: 'var(--yuzu-surface-alt)',
        borderColor: 'var(--yuzu-border)',
        borderRadius: 'var(--yuzu-radius, 0px)',
      }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className="px-2.5 py-1 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              backgroundColor: active ? 'var(--yuzu-surface)' : 'transparent',
              color: active ? 'var(--yuzu-text)' : 'var(--yuzu-text-muted)',
              borderRadius: 'var(--yuzu-radius, 0px)',
            }}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Breadcrumb({
  items,
}: {
  items: Array<{ label: string; onClick?: () => void }>;
}) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs min-w-0">
      {items.map((item, idx) => (
        <React.Fragment key={`${item.label}-${idx}`}>
          {idx > 0 && (
            <ChevronRight className="w-3 h-3 shrink-0" style={{ color: 'var(--yuzu-text-subtle)' }} aria-hidden="true" />
          )}
          {item.onClick ? (
            <button
              type="button"
              onClick={item.onClick}
              className="hover:underline truncate cursor-pointer"
              style={{ color: 'var(--yuzu-text-muted)' }}
            >
              {item.label}
            </button>
          ) : (
            <span className="font-medium truncate">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Overlays: Modal, ConfirmDialog, ContextMenu, Toast, Notification   */
/* ------------------------------------------------------------------ */

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-lg',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]`}
        style={{
          backgroundColor: 'var(--yuzu-surface)',
          borderColor: 'var(--yuzu-border)',
          color: 'var(--yuzu-text)',
          borderRadius: 'var(--yuzu-radius, 0px)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ backgroundColor: 'var(--yuzu-header-bg)', borderColor: 'var(--yuzu-border)' }}
        >
          <div className="min-w-0">
            <h2 className="font-display font-bold text-sm truncate">{title}</h2>
            {subtitle && (
              <p className="text-[11px] truncate" style={{ color: 'var(--yuzu-text-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <IconButton label="Close modal" onClick={onClose}>
            <X className="w-4 h-4" />
          </IconButton>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidthClass="max-w-sm">
      <div className="space-y-4 text-xs">
        <p className="leading-relaxed" style={{ color: 'var(--yuzu-text-muted)' }}>
          {message}
        </p>
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: Array<
    | { type: 'divider' }
    | {
        type?: 'item';
        id: string;
        label: string;
        icon?: React.ReactNode;
        danger?: boolean;
        disabled?: boolean;
        onClick: () => void;
      }
  >;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = () => onClose();
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onEsc);
    };
  }, [onClose]);

  const left = typeof window !== 'undefined' ? Math.min(x, window.innerWidth - 220) : x;
  const top = typeof window !== 'undefined' ? Math.min(y, window.innerHeight - 280) : y;

  return (
    <div
      role="menu"
      className="fixed z-50 w-52 border py-1 shadow-lg text-xs"
      style={{
        left,
        top,
        backgroundColor: 'var(--yuzu-surface)',
        borderColor: 'var(--yuzu-border-strong)',
        color: 'var(--yuzu-text)',
        borderRadius: 'var(--yuzu-radius, 0px)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {items.map((item, idx) =>
        item.type === 'divider' ? (
          <div key={`div-${idx}`} className="my-1 border-t" style={{ borderColor: 'var(--yuzu-border)' }} />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              item.onClick();
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-40"
            style={{ color: item.danger ? 'var(--yuzu-red)' : 'var(--yuzu-text)' }}
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </button>
        )
      )}
    </div>
  );
}

export function Toast({
  kind,
  text,
  onDismiss,
}: {
  kind: 'ok' | 'err' | 'info';
  text: string;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="status"
      className="fixed bottom-9 right-4 z-50 px-3.5 py-2 border shadow-lg flex items-center gap-2 text-xs font-medium max-w-md"
      style={{
        backgroundColor:
          kind === 'err'
            ? 'var(--yuzu-red-soft)'
            : kind === 'info'
            ? 'var(--yuzu-accent-soft)'
            : 'var(--yuzu-surface)',
        borderColor:
          kind === 'err' ? 'var(--yuzu-red)' : kind === 'info' ? 'var(--yuzu-accent)' : 'var(--yuzu-border-strong)',
        color: kind === 'err' ? 'var(--yuzu-red)' : 'var(--yuzu-text)',
        borderRadius: 'var(--yuzu-radius, 0px)',
      }}
    >
      {kind === 'err' ? (
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      ) : kind === 'info' ? (
        <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--yuzu-green)' }} aria-hidden="true" />
      )}
      <span className="truncate">{text}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss message" className="ml-1 opacity-70 hover:opacity-100 cursor-pointer">
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function Notification({
  kind = 'info',
  title,
  message,
  action,
  onDismiss,
}: {
  kind?: 'ok' | 'err' | 'warn' | 'info';
  title?: string;
  message: string;
  action?: React.ReactNode;
  onDismiss?: () => void;
}) {
  const palette =
    kind === 'err'
      ? { bg: 'var(--yuzu-red-soft)', border: 'var(--yuzu-red)', fg: 'var(--yuzu-red)' }
      : kind === 'warn'
      ? { bg: 'var(--yuzu-warning-soft)', border: 'var(--yuzu-warning)', fg: 'var(--yuzu-text)' }
      : kind === 'ok'
      ? { bg: 'var(--yuzu-green-soft)', border: 'var(--yuzu-green)', fg: 'var(--yuzu-text)' }
      : { bg: 'var(--yuzu-accent-soft)', border: 'var(--yuzu-accent)', fg: 'var(--yuzu-text)' };

  return (
    <div
      role="status"
      className="px-3 py-2 border flex items-center justify-between gap-3 text-xs"
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        color: palette.fg,
        borderRadius: 'var(--yuzu-radius, 0px)',
      }}
    >
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold">{title}</div>}
        <div className="text-[11px] opacity-90">{message}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <IconButton label="Dismiss notification" size="xs" onClick={onDismiss}>
            <X className="w-3 h-3" />
          </IconButton>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel Chrome & Status Helpers                                      */
/* ------------------------------------------------------------------ */

export function PanelHeader({
  title,
  icon,
  actions,
  compact = false,
}: {
  title: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`border-b flex items-center justify-between gap-2 shrink-0 ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1.5 text-xs'
      }`}
      style={{
        backgroundColor: 'var(--yuzu-header-bg)',
        borderColor: 'var(--yuzu-border)',
      }}
    >
      <div className="flex items-center gap-1.5 min-w-0 font-semibold">
        {icon}
        <span className="truncate">{title}</span>
      </div>
      {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
    </div>
  );
}

export function PanelToolbar({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`px-2.5 py-1.5 border-b flex flex-wrap items-center gap-2 text-xs shrink-0 ${className}`}
      style={{
        backgroundColor: 'var(--yuzu-surface-alt)',
        borderColor: 'var(--yuzu-border)',
      }}
    >
      {children}
    </div>
  );
}

export function StatusIndicator({
  tone = 'neutral',
  label,
}: {
  tone?: 'ok' | 'warn' | 'err' | 'accent' | 'neutral';
  label: string;
}) {
  const styles =
    tone === 'ok'
      ? { bg: 'var(--yuzu-green-soft)', fg: 'var(--yuzu-green)' }
      : tone === 'err'
      ? { bg: 'var(--yuzu-red-soft)', fg: 'var(--yuzu-red)' }
      : tone === 'warn' || tone === 'accent'
      ? { bg: 'var(--yuzu-accent-soft)', fg: 'var(--yuzu-accent)' }
      : { bg: 'var(--yuzu-surface-alt)', fg: 'var(--yuzu-text-muted)' };

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 tabular-nums"
      style={{
        backgroundColor: styles.bg,
        color: styles.fg,
        borderRadius: 'var(--yuzu-radius, 0px)',
      }}
    >
      {label}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-2.5">
      {icon && (
        <div
          className="w-10 h-10 flex items-center justify-center border"
          style={{
            backgroundColor: 'var(--yuzu-surface-alt)',
            borderColor: 'var(--yuzu-border)',
            color: 'var(--yuzu-accent)',
          }}
        >
          {icon}
        </div>
      )}
      <div className="font-display font-semibold text-sm">{title}</div>
      {description && (
        <p className="text-xs max-w-sm leading-relaxed" style={{ color: 'var(--yuzu-text-muted)' }}>
          {description}
        </p>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function LoadingIndicator({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 p-4 text-xs" style={{ color: 'var(--yuzu-text-muted)' }}>
      <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--yuzu-accent)' }} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
