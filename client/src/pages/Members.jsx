import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { ConfirmDialog, DataTable, FilterBar, FormField, Modal, PageHeader, PageLoader, SearchInput, Spinner, StatusBadge } from '../components/ui.jsx';
import { fmtDate, inr } from '../lib/format.js';

const mobileRule = { required: 'Required', pattern: { value: /^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Enter a valid 10-digit mobile number' } };

function MemberForm({ member, branchChoices, onDone }) {
  const { isSuper, branchId } = useAuth();
  const { register, handleSubmit, formState: { errors } } = useForm({ defaultValues: member ? { fullName: member.fullName, whatsapp: member.whatsapp, notes: member.notes } : { branchId: branchId || '' } });
  const { busy, run } = useAction();
  const detail = useFetch(member ? `/members/${member._id}` : '', undefined, { enabled: !!member });
  const submit = (d) => run(async () => {
    if (member) await api.patch(`/members/${member._id}`, { fullName: d.fullName, whatsapp: d.whatsapp, notes: d.notes });
    else await api.post('/members', { fullName: d.fullName, mobile: d.mobile, whatsapp: d.whatsapp || undefined, notes: d.notes, branchId: isSuper ? d.branchId : undefined });
    onDone();
  }, member ? 'Member updated' : 'Member added');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {isSuper && !member && <FormField as="select" label="Branch" className="sm:col-span-2" error={errors.branchId} {...register('branchId', { required: 'Choose a branch' })}><option value="">Select…</option>{branchChoices?.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</FormField>}
        <FormField label="Full name" className="sm:col-span-2" error={errors.fullName} {...register('fullName', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        {!member ? <FormField label="Mobile" error={errors.mobile} {...register('mobile', mobileRule)} /> : <FormField label="Mobile" disabled value={member.mobile} readOnly />}
        <FormField label="WhatsApp (if different)" error={errors.whatsapp} {...register('whatsapp', { pattern: { value: /^$|^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Invalid number' } })} />
        <FormField as="textarea" label="Notes" className="sm:col-span-2" {...register('notes')} />
      </div>
      {member && (
        <div><p className="label">Bookings</p>
          {detail.loading ? <PageLoader /> : !detail.data?.bookings.length ? <p className="text-sm text-muted">No bookings yet.</p> : (
            <ul className="divide-y divide-line rounded-lg border border-line text-sm">{detail.data.bookings.map((b) => (
              <li key={b._id}><Link to={`/bookings/${b._id}`} className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-white/5"><span>{b.bookingCode} · {b.packageName}<span className="block text-xs text-muted">{b.eventId?.title}</span></span><StatusBadge status={b.status} /></Link></li>))}</ul>)}
        </div>
      )}
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{member ? 'Save changes' : 'Add member'}</button></div>
    </form>
  );
}

export default function Members() {
  const { can, isSuper } = useAuth();
  const list = useList('/members', { limit: 20, sort: '-createdAt' });
  const [q, setQ] = useSearch(list);
  const branches = useFetch('/branches', undefined, { enabled: isSuper });
  const [modal, setModal] = useState(null);
  const { busy, run } = useAction();
  const w = can('member:write');
  const close = () => setModal(null);
  const done = () => { close(); list.reload(); };
  const columns = [
    { key: 'fullName', label: 'Member', sortable: true, render: (m) => <div><p className="font-medium">{m.fullName}</p>{isSuper && <p className="text-xs text-muted">{m.branch?.name}</p>}</div> },
    { key: 'mobile', label: 'Mobile', sortable: true },
    { key: 'whatsapp', label: 'WhatsApp', hideOnMobile: true, render: (m) => m.whatsapp || <span className="text-muted">Same</span> },
    { key: 'bookings', label: 'Bookings', render: (m) => m.bookings },
    { key: 'totalPaid', label: 'Paid', hideOnMobile: true, render: (m) => inr(m.totalPaid) },
    { key: 'createdAt', label: 'Joined', sortable: true, hideOnMobile: true, render: (m) => fmtDate(m.createdAt) },
    { key: 'a', label: '', render: (m) => <div className="flex gap-1"><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'edit', member: m })}><Pencil size={13} />{w ? 'Edit' : 'View'}</button>{w && !m.bookings && <button className="btn-danger btn-sm" aria-label="Delete member" onClick={() => setModal({ type: 'delete', member: m })}><Trash2 size={13} /></button>}</div> },
  ];
  return (
    <>
      <PageHeader title="Members" subtitle="People registered through your branch. Members are created automatically from bookings." actions={w && <button className="btn-primary" onClick={() => setModal({ type: 'create' })}><Plus size={16} />Add member</button>} />
      <FilterBar><SearchInput value={q} onChange={setQ} placeholder="Search name, mobile or WhatsApp" className="lg:w-80" /></FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={list.setSort} pagination={list.pagination} onPage={(p) => list.setParam('page', p)} empty={{ title: 'No members yet', hint: 'Members appear here once someone registers.' }} />
      <Modal open={modal?.type === 'create'} onClose={close} title="Add member"><MemberForm branchChoices={branches.data?.items} onDone={done} /></Modal>
      <Modal open={modal?.type === 'edit'} onClose={close} title="Member">{modal?.type === 'edit' && <MemberForm member={modal.member} onDone={done} />}</Modal>
      <ConfirmDialog open={modal?.type === 'delete'} danger busy={busy} title="Delete member?" confirmLabel="Delete" onClose={close} message={`Remove ${modal?.member?.fullName}? This cannot be undone.`}
        onConfirm={async () => { if (await run(() => api.delete(`/members/${modal.member._id}`), 'Member deleted')) done(); }} />
    </>
  );
}
