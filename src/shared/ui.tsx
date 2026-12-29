import { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text)] leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--muted)] max-w-2xl">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidth} rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[var(--border)]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--text)]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[var(--muted)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 -mr-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 max-h-[78vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  danger = true,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-md">
      <p className="text-sm text-[var(--muted)]">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className={`px-4 py-2 text-sm font-medium rounded-lg text-white transition-opacity hover:opacity-90 whitespace-nowrap ${
            danger ? 'bg-[#b3271e]' : 'bg-[var(--accent)]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
      <h2 className="text-base font-semibold text-[var(--text)]">{title}</h2>
      <p className="mt-1.5 text-sm text-[var(--muted)] max-w-md mx-auto">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 border-b border-[var(--border)] overflow-x-auto mb-5">
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className={`px-3.5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
              active
                ? 'border-[var(--accent)] text-[var(--text)]'
                : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export function ProgressBar({
  label,
  value,
  max,
  color = 'var(--accent)',
  rightText,
}: {
  label: string;
  value: number;
  max: number;
  color?: string;
  rightText?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-[var(--muted)] truncate">{label}</span>
        <span className="font-mono tabular-nums text-[var(--text)] shrink-0">
          {rightText ?? `${value} of ${max}`}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-[var(--border)] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] px-4 py-3 text-sm"
    >
      {message}
    </div>
  );
}

function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const tok = match[0];
    if (tok.startsWith('**')) {
      out.push(<strong key={k++} className="font-semibold text-[var(--text)]">{tok.slice(2, -2)}</strong>);
    } else {
      out.push(
        <code key={k++} className="px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] font-mono text-[13px]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    last = match.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');
  const nodes: ReactNode[] = [];
  let list: { ordered: boolean; text: string }[] = [];
  let k = 0;
  const flush = () => {
    if (!list.length) return;
    const ordered = list[0].ordered;
    const Tag = ordered ? 'ol' : 'ul';
    nodes.push(
      <Tag key={k++} className={`my-2.5 pl-5 space-y-1 text-sm leading-relaxed text-[var(--text)] ${ordered ? 'list-decimal' : 'list-disc'}`}>
        {list.map((it, idx) => <li key={idx}>{renderInline(it.text)}</li>)}
      </Tag>
    );
    list = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    if (line.startsWith('### ')) {
      flush();
      nodes.push(<h3 key={k++} className="mt-4 mb-1.5 text-sm font-semibold text-[var(--text)]">{renderInline(line.slice(4))}</h3>);
    } else if (line.startsWith('## ')) {
      flush();
      nodes.push(<h2 key={k++} className="mt-5 mb-2 text-base font-semibold text-[var(--text)]">{renderInline(line.slice(3))}</h2>);
    } else if (line.startsWith('# ')) {
      flush();
      nodes.push(<h1 key={k++} className="mt-2 mb-2 text-lg font-bold text-[var(--text)]">{renderInline(line.slice(2))}</h1>);
    } else if (/^[-*]\s+/.test(line)) {
      if (list.length && list[0].ordered) flush();
      list.push({ ordered: false, text: line.replace(/^[-*]\s+/, '') });
    } else if (/^\d+\.\s+/.test(line)) {
      if (list.length && !list[0].ordered) flush();
      list.push({ ordered: true, text: line.replace(/^\d+\.\s+/, '') });
    } else {
      flush();
      nodes.push(<p key={k++} className="my-2 text-sm leading-relaxed text-[var(--text)]">{renderInline(line)}</p>);
    }
  }
  flush();
  return <div>{nodes}</div>;
}

export const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50';
export const btnSecondary =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50';
export const btnDanger =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50';
export const inputCls =
  'w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)]/70';
export const labelCls = 'block text-xs font-medium text-[var(--muted)] mb-1';
export const panelCls =
  'rounded-xl border border-[var(--border)] bg-[var(--surface)]';
