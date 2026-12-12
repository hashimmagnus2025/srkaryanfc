import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, ChevronsUpDown, Inbox, Loader2, Search, X, ArrowDown, ArrowUp } from 'lucide-react';
import { label } from '../lib/format.js';

/* ---------- Brand logo: uses the supplied file untouched; plain text fallback if it is missing ---------- */
export function Logo({ className = 'h-12', textSize = 'text-xl' }) {
  const [ok, setOk] = useState(true);
  if (ok) return <img src="/brand/logo.png" alt="SRK Aryan FC" className={`${className} w-auto object-contain`} onError={() => setOk(false)} />;
  return <span className={`h-display ${textSize} font-bold leading-none text-white`}>SRK <span className="text-brand">Aryan</span> FC</span>;
}

export const Spinner = ({ className = '' }) => <Loader2 className={`animate-spin text-brand ${className}`} size={20} aria-label="Loading" />;
export const PageLoader = () => <div className="flex h-64 items-center justify-center"><Spinner className="!size-8" /></div>;

export function ErrorState({ message, onRetry }) {
  return (
    <div className="card flex flex-col items-center gap-3 p-8 text-center" role="alert">
      <AlertTriangle className="text-brand" size={28} />
      <p className="text-sm text-zinc-300">{message || 'Something went wrong'}</p>
      {onRetry && <button className="btn-ghost btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}
export function EmptyState({ title = 'Nothing here yet', hint, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <Inbox className="text-zinc-600" size={32} />
      <p className="font-medium text-zinc-200">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted">{hint}</p>}
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, back }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {back && <Link to={back.to} className="mb-1 inline-flex items-center gap-1 text-xs text-muted hover:text-white"><ChevronLeft size={14} />{back.label}</Link>}
        <h1 className="h-display text-3xl font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', red: 'bg-red-500/15 text-red-300 border-red-500/30',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30', blue: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  grey: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30', violet: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
};
const STATUS_TONE = {
  pending: 'amber', confirmed: 'green', cancelled: 'red', partial: 'blue', paid: 'green', refunded: 'violet',
  open: 'green', draft: 'grey', closed: 'amber', completed: 'blue', active: 'green', inactive: 'grey',
  sent: 'green', failed: 'red', skipped: 'grey', queued: 'amber',
};
export const Badge = ({ tone = 'grey', children }) => <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
export const StatusBadge = ({ status }) => <Badge tone={STATUS_TONE[status] || 'grey'}>{label(status)}</Badge>;

export function StatCard({ title, value, sub, icon: Icon, tone = 'default' }) {
  const color = tone === 'good' ? 'text-emerald-400' : tone === 'bad' ? 'text-red-400' : 'text-white';
  return (
    <div className="card card-hover relative overflow-hidden p-4">
      <div className="absolute -right-6 -top-6 size-20 rounded-full bg-brand/10 blur-2xl" />
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
        {Icon && <Icon size={16} className="text-brand" />}
      </div>
      <p className={`mt-2 font-display text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

export function Field({ label: text, error, hint, children, className = '' }) {
  const id = useId();
  return (
    <div className={className}>
      <label className="label" htmlFor={id}>{text}</label>
      {typeof children === 'function' ? children(id) : children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-400" role="alert">{error.message || error}</p>}
    </div>
  );
}
/** input/select wrapper that wires label+error to an RHF register() result */
export function FormField({ label: text, error, hint, className, as: As = 'input', children, ...rest }) {
  return (
    <Field label={text} error={error} hint={hint} className={className}>
      {(id) => <As id={id} className="input" aria-invalid={!!error} {...rest}>{children}</As>}
    </Field>
  );
}

export function Modal({ open, onClose, title, children, wide, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector('input,select,textarea,button')?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`card flex max-h-[92vh] w-full flex-col ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} rounded-b-none sm:rounded-b-xl`}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="h-display text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-panel hover:text-white" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger, onConfirm, onClose, busy, children }) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<><button className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button><button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>{busy && <Spinner className="!text-current" />}{confirmLabel}</button></>}>
      <p className="text-sm text-zinc-300">{message}</p>
      {children}
    </Modal>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className = '' }) {
  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input className="input !pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.total === 0) return null;
  const { page, pages, total, limit } = pagination;
  const from = (page - 1) * limit + 1, to = Math.min(total, page * limit);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5 text-xs text-muted">
      <span>{from}–{to} of {total}</span>
      <div className="flex items-center gap-1">
        <button className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={14} /></button>
        <span className="px-2">Page {page} / {pages}</span>
        <button className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={14} /></button>
      </div>
    </div>
  );
}

/** columns: [{ key, label, sortable, render(row), className, hideOnMobile }] */
export function DataTable({ columns, rows, loading, error, onRetry, sort, onSort, pagination, onPage, empty, onRowClick, rowKey = '_id', footer }) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  const sortField = sort?.replace(/^-/, '');
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max border-collapse">
          <thead className="border-b border-line bg-panel/80">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`th ${c.hideOnMobile ? 'hidden md:table-cell' : ''} ${c.className || ''}`} aria-sort={sortField === c.key ? (sort.startsWith('-') ? 'descending' : 'ascending') : undefined}>
                  {c.sortable && onSort ? (
                    <button className="inline-flex items-center gap-1 uppercase hover:text-white" onClick={() => onSort(c.key)}>
                      {c.label}{sortField === c.key ? (sort.startsWith('-') ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : <ChevronsUpDown size={12} className="opacity-40" />}
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {loading && !rows.length ? (
              <tr><td colSpan={columns.length}><PageLoader /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={columns.length}><EmptyState {...empty} /></td></tr>
            ) : rows.map((r) => (
              <tr key={r[rowKey]} className={`transition-colors hover:bg-white/[.03] ${onRowClick ? 'cursor-pointer' : ''} ${loading ? 'opacity-60' : ''}`} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {columns.map((c) => <td key={c.key} className={`td ${c.hideOnMobile ? 'hidden md:table-cell' : ''} ${c.className || ''}`}>{c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}
              </tr>
            ))}
          </tbody>
          {footer}
        </table>
      </div>
      <Pagination pagination={pagination} onPage={onPage} />
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition ${value === t.value ? 'border-brand text-white' : 'border-transparent text-muted hover:text-white'}`}>{t.label}</button>
      ))}
    </div>
  );
}

export const FilterBar = ({ children }) => <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">{children}</div>;
export const Select = ({ value, onChange, options, placeholder, className = '', ...rest }) => (
  <select className={`input lg:w-auto ${className}`} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest}>
    {placeholder !== undefined && <option value="">{placeholder}</option>}
    {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{label(o)}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
  </select>
);
export const Section = ({ title, actions, children, className = '' }) => (
  <section className={`card p-4 ${className}`}>
    {(title || actions) && <div className="mb-3 flex items-center justify-between gap-2"><h3 className="h-display text-base font-semibold">{title}</h3>{actions}</div>}
    {children}
  </section>
);
export const DL = ({ items }) => (
  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
    {items.filter(Boolean).map(([k, v]) => <div key={k}><dt className="text-xs uppercase tracking-wide text-muted">{k}</dt><dd className="mt-0.5 break-words text-zinc-100">{v || '—'}</dd></div>)}
  </dl>
);
