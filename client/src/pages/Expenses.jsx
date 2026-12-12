import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import api, { openProtected } from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import ExportMenu from '../components/ExportMenu.jsx';
import { ConfirmDialog, DataTable, FilterBar, FormField, Modal, PageHeader, SearchInput, Select, Spinner, StatCard } from '../components/ui.jsx';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, fmtDate, inr, label, toInputDate } from '../lib/format.js';

function ExpenseForm({ expense, onDone }) {
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    defaultValues: expense ? { title: expense.title, category: expense.category, eventId: expense.eventId, quantity: expense.quantity, unitPrice: expense.unitPrice, vendorId: expense.vendorId || '', vendorName: expense.vendorName, paymentMethod: expense.paymentMethod, expenseDate: toInputDate(expense.expenseDate), notes: expense.notes }
      : { quantity: 1, paymentMethod: 'cash', category: 'other', expenseDate: toInputDate(new Date()) },
  });
  const eventId = watch('eventId');
  const ev = events.data?.items.find((e) => e._id === eventId);
  const vendors = useFetch('/vendors', { limit: 100, branchId: ev?.branchId, active: 'true' }, { enabled: !!ev });
  const qty = Number(watch('quantity') || 0), unit = Number(watch('unitPrice') || 0);
  const [file, setFile] = useState(null);
  const [removeReceipt, setRemove] = useState(false);
  const { busy, run } = useAction();
  const submit = (d) => run(async () => {
    const fd = new FormData();
    const fields = { title: d.title, category: d.category, eventId: d.eventId, quantity: d.quantity, unitPrice: d.unitPrice, vendorId: d.vendorId || '', vendorName: d.vendorId ? '' : d.vendorName || '', paymentMethod: d.paymentMethod, expenseDate: d.expenseDate ? new Date(d.expenseDate + 'T12:00:00').toISOString() : '', notes: d.notes || '' };
    Object.entries(fields).forEach(([k, v]) => { if (expense || (v !== '' && v != null)) fd.append(k, v); });
    if (file) fd.append('receipt', file);
    if (removeReceipt) fd.append('removeReceipt', 'true');
    if (expense) await api.patch(`/expenses/${expense._id}`, fd); else await api.post('/expenses', fd);
    onDone();
  }, expense ? 'Expense updated' : 'Expense added');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Expense title" className="sm:col-span-2" error={errors.title} {...register('title', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField as="select" label="Event" error={errors.eventId} disabled={!!expense} {...register('eventId', { required: 'Choose an event' })}><option value="">Select…</option>{events.data?.items.map((e) => <option key={e._id} value={e._id}>{e.title}{e.branch ? ` · ${e.branch.name}` : ''}</option>)}</FormField>
        <FormField as="select" label="Category" {...register('category')}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</FormField>
        <FormField label="Quantity" type="number" step="0.01" error={errors.quantity} {...register('quantity', { required: 'Required', min: { value: 0.01, message: '> 0' } })} />
        <FormField label="Unit price (₹)" type="number" step="0.01" error={errors.unitPrice} {...register('unitPrice', { required: 'Required', min: { value: 0, message: 'Cannot be negative' } })} />
        <div className="rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 sm:col-span-2"><p className="text-xs uppercase tracking-wide text-muted">Total amount</p><p className="font-display text-2xl font-semibold">{inr(qty * unit)}</p></div>
        <FormField as="select" label="Vendor" {...register('vendorId')} disabled={!ev}><option value="">{ev ? 'No vendor / enter name below' : 'Pick an event first'}</option>{vendors.data?.items.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}</FormField>
        <FormField label="…or vendor name" {...register('vendorName')} />
        <FormField as="select" label="Payment method" {...register('paymentMethod')}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</FormField>
        <FormField label="Expense date" type="date" {...register('expenseDate')} />
        <div className="sm:col-span-2"><label className="label">Receipt / invoice (PDF, JPG, PNG; max 5 MB)</label><input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="input" onChange={(e) => setFile(e.target.files[0])} />
          {expense?.receipt?.hasFile && <label className="mt-1 flex items-center gap-2 text-xs text-muted"><input type="checkbox" className="accent-[#E50914]" checked={removeReceipt} onChange={(e) => setRemove(e.target.checked)} />Remove current receipt ({expense.receipt.originalName})</label>}</div>
        <FormField as="textarea" label="Notes" className="sm:col-span-2" {...register('notes')} />
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{expense ? 'Save changes' : 'Add expense'}</button></div>
    </form>
  );
}

export default function Expenses() {
  const { can, isSuper } = useAuth();
  const list = useList('/expenses', { limit: 20, sort: '-expenseDate' });
  const [q, setQ] = useSearch(list);
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const [modal, setModal] = useState(null);
  const { busy, run } = useAction();
  const w = can('expense:write'); const p = list.params; const t = list.data?.totals;
  const close = () => setModal(null);
  const done = () => { close(); list.reload(); };
  const columns = [
    { key: 'expenseDate', label: 'Date', sortable: true, render: (e) => fmtDate(e.expenseDate) },
    { key: 'title', label: 'Expense', sortable: true, render: (e) => <div><p className="font-medium">{e.title}</p><p className="text-xs text-muted">{e.event?.title}{isSuper ? ` · ${e.branch?.name}` : ''}</p></div> },
    { key: 'category', label: 'Category', sortable: true, render: (e) => label(e.category) },
    { key: 'qty', label: 'Qty × Unit', hideOnMobile: true, render: (e) => <span className="tabular-nums">{e.quantity} × {inr(e.unitPrice)}</span> },
    { key: 'totalAmount', label: 'Total', sortable: true, render: (e) => <span className="font-semibold tabular-nums">{inr(e.totalAmount)}</span> },
    { key: 'vendorName', label: 'Vendor', hideOnMobile: true, render: (e) => e.vendorName || '—' },
    { key: 'paymentMethod', label: 'Method', hideOnMobile: true, render: (e) => label(e.paymentMethod) },
    { key: 'receipt', label: 'Receipt', render: (e) => e.receipt?.hasFile ? <button className="inline-flex items-center gap-1 text-xs text-sky-300 hover:underline" onClick={() => openProtected(`/expenses/${e._id}/receipt`)}><FileText size={13} />View</button> : <span className="text-xs text-muted">—</span> },
    { key: 'addedBy', label: 'Added by', hideOnMobile: true, render: (e) => e.addedByName },
    ...(w ? [{ key: 'a', label: '', render: (e) => <div className="flex gap-1"><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'edit', expense: e })}><Pencil size={13} /></button><button className="btn-danger btn-sm" aria-label="Delete expense" onClick={() => setModal({ type: 'delete', expense: e })}><Trash2 size={13} /></button></div> }] : []),
  ];
  return (
    <>
      <PageHeader title="Expenses" subtitle="Net profit/loss = actual received revenue − actual expenses."
        actions={<><ExportMenu url="/reports/expenses" params={{ ...p, branchId: undefined }} />{w && <button className="btn-primary" onClick={() => setModal({ type: 'create' })}><Plus size={16} />Add expense</button>}</>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard title="Total expenses" value={inr(t?.amount)} />
        {t?.byCategory.slice(0, 3).map((c) => <StatCard key={c.category} title={label(c.category)} value={inr(c.amount)} />)}
      </div>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Title, vendor, notes" className="lg:w-72" />
        <Select value={p.eventId} onChange={(v) => list.setParam('eventId', v || undefined)} placeholder="All events" options={(events.data?.items || []).map((e) => ({ value: e._id, label: e.title }))} />
        <Select value={p.category} onChange={(v) => list.setParam('category', v || undefined)} placeholder="All categories" options={EXPENSE_CATEGORIES} />
        <input type="date" className="input lg:w-auto" aria-label="From date" value={p.from || ''} onChange={(e) => list.setParam('from', e.target.value || undefined)} />
        <input type="date" className="input lg:w-auto" aria-label="To date" value={p.to || ''} onChange={(e) => list.setParam('to', e.target.value || undefined)} />
      </FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={p.sort} onSort={list.setSort} pagination={list.pagination} onPage={(n) => list.setParam('page', n)} empty={{ title: 'No expenses recorded', hint: 'Add T-shirt printing, banners, cake and other event costs.' }} />
      <Modal open={modal?.type === 'create'} onClose={close} title="Add expense" wide><ExpenseForm onDone={done} /></Modal>
      <Modal open={modal?.type === 'edit'} onClose={close} title="Edit expense" wide>{modal?.type === 'edit' && <ExpenseForm expense={modal.expense} onDone={done} />}</Modal>
      <ConfirmDialog open={modal?.type === 'delete'} danger busy={busy} title="Delete expense?" confirmLabel="Delete" onClose={close} message={`Delete “${modal?.expense?.title}” (${inr(modal?.expense?.totalAmount)})? This changes your profit/loss and is recorded in the audit log.`}
        onConfirm={async () => { if (await run(() => api.delete(`/expenses/${modal.expense._id}`), 'Expense deleted')) done(); }} />
    </>
  );
}
