import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { ConfirmDialog, DataTable, FilterBar, FormField, Modal, PageHeader, SearchInput, Spinner, StatusBadge } from '../components/ui.jsx';
import { inr } from '../lib/format.js';

function VendorForm({ vendor, onDone }) {
  const { isSuper, branchId } = useAuth();
  const branches = useFetch('/branches', undefined, { enabled: isSuper });
  const { register, handleSubmit, formState: { errors } } = useForm({ defaultValues: vendor ? { name: vendor.name, phone: vendor.phone, category: vendor.category, address: vendor.address, notes: vendor.notes, active: vendor.active } : { active: true, branchId: branchId || '' } });
  const { busy, run } = useAction();
  const submit = (d) => run(async () => {
    if (vendor) await api.patch(`/vendors/${vendor._id}`, { name: d.name, phone: d.phone, category: d.category, address: d.address, notes: d.notes, active: d.active });
    else await api.post('/vendors', { name: d.name, phone: d.phone, category: d.category, address: d.address, notes: d.notes, branchId: isSuper ? d.branchId : undefined });
    onDone();
  }, vendor ? 'Vendor updated' : 'Vendor added');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {isSuper && !vendor && <FormField as="select" label="Branch" className="sm:col-span-2" error={errors.branchId} {...register('branchId', { required: 'Choose a branch' })}><option value="">Select…</option>{branches.data?.items.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</FormField>}
        <FormField label="Vendor name" className="sm:col-span-2" error={errors.name} {...register('name', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField label="Phone" {...register('phone')} />
        <FormField label="Category" hint="e.g. Printing, Bakery, Photography" {...register('category')} />
        <FormField label="Address" className="sm:col-span-2" {...register('address')} />
        <FormField as="textarea" label="Notes" className="sm:col-span-2" {...register('notes')} />
        {vendor && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="accent-[#E50914]" {...register('active')} />Active</label>}
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{vendor ? 'Save changes' : 'Add vendor'}</button></div>
    </form>
  );
}

export default function Vendors() {
  const { can, isSuper } = useAuth();
  const list = useList('/vendors', { limit: 20, sort: 'name' });
  const [q, setQ] = useSearch(list);
  const [modal, setModal] = useState(null);
  const { busy, run } = useAction();
  const w = can('vendor:write'), fin = can('expense:read');
  const close = () => setModal(null);
  const done = () => { close(); list.reload(); };
  const columns = [
    { key: 'name', label: 'Vendor', sortable: true, render: (v) => <div><p className="font-medium">{v.name}</p>{isSuper && <p className="text-xs text-muted">{v.branch?.name}</p>}</div> },
    { key: 'category', label: 'Category', sortable: true, render: (v) => v.category || '—' },
    { key: 'phone', label: 'Phone', hideOnMobile: true, render: (v) => v.phone || '—' },
    ...(fin ? [{ key: 'spend', label: 'Total paid', render: (v) => <span className="tabular-nums">{inr(v.totalSpend)} <span className="text-xs text-muted">({v.expenseCount})</span></span> }] : []),
    { key: 'active', label: 'Status', render: (v) => <StatusBadge status={v.active ? 'active' : 'inactive'} /> },
    ...(w ? [{ key: 'a', label: '', render: (v) => <div className="flex gap-1"><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'edit', vendor: v })}><Pencil size={13} />Edit</button><button className="btn-danger btn-sm" aria-label="Delete vendor" onClick={() => setModal({ type: 'delete', vendor: v })}><Trash2 size={13} /></button></div> }] : []),
  ];
  return (
    <>
      <PageHeader title="Vendors" subtitle="Printers, bakeries, photographers and other suppliers." actions={w && <button className="btn-primary" onClick={() => setModal({ type: 'create' })}><Plus size={16} />Add vendor</button>} />
      <FilterBar><SearchInput value={q} onChange={setQ} placeholder="Search vendors" className="lg:w-72" /></FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={list.setSort} pagination={list.pagination} onPage={(p) => list.setParam('page', p)} empty={{ title: 'No vendors yet', hint: 'Add suppliers to link them to expenses and stock.' }} />
      <Modal open={modal?.type === 'create'} onClose={close} title="Add vendor"><VendorForm onDone={done} /></Modal>
      <Modal open={modal?.type === 'edit'} onClose={close} title="Edit vendor">{modal?.type === 'edit' && <VendorForm vendor={modal.vendor} onDone={done} />}</Modal>
      <ConfirmDialog open={modal?.type === 'delete'} danger busy={busy} title="Delete vendor?" confirmLabel="Delete" onClose={close} message={`Delete ${modal?.vendor?.name}? Vendors used by expenses or stock can't be deleted – mark them inactive instead.`}
        onConfirm={async () => { if (await run(() => api.delete(`/vendors/${modal.vendor._id}`), 'Vendor deleted')) done(); }} />
    </>
  );
}
