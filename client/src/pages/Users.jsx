import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { KeyRound, Link2, Pencil, Plus } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { Badge, DataTable, FilterBar, FormField, Modal, PageHeader, SearchInput, Select, Spinner, StatusBadge } from '../components/ui.jsx';
import { ROLE_LABEL, fmtDateTime } from '../lib/format.js';

const pwRules = { required: 'Required', minLength: { value: 8, message: 'At least 8 characters' }, validate: (v) => (/[A-Za-z]/.test(v) && /\d/.test(v)) || 'Use letters and numbers' };

function UserForm({ user, onDone }) {
  const { isSuper, user: me } = useAuth();
  const branches = useFetch('/branches', undefined, { enabled: isSuper });
  const roles = isSuper ? ['super_admin', 'branch_admin', 'event_manager', 'finance_manager'] : ['event_manager', 'finance_manager'];
  const { register, handleSubmit, watch, formState: { errors } } = useForm({ defaultValues: user ? { name: user.name, phone: user.phone, role: user.role, branchId: user.branchId?._id || '', active: user.active } : { role: roles[roles.length - 2] } });
  const { busy, run } = useAction();
  const role = watch('role');
  const self = user && user._id === me._id;
  const submit = (d) => run(async () => {
    if (user) await api.patch(`/users/${user._id}`, { name: d.name, phone: d.phone, role: d.role, active: d.active, ...(isSuper && d.role !== 'super_admin' ? { branchId: d.branchId } : {}) });
    else await api.post('/users', { name: d.name, email: d.email, phone: d.phone, role: d.role, password: d.password, ...(isSuper && d.role !== 'super_admin' ? { branchId: d.branchId } : {}) });
    onDone();
  }, user ? 'User updated' : 'User created');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Full name" error={errors.name} {...register('name', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField label="Phone" {...register('phone')} />
        {!user && <FormField label="Email" type="email" className="sm:col-span-2" error={errors.email} {...register('email', { required: 'Required' })} />}
        <FormField as="select" label="Role" disabled={self} {...register('role')}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</FormField>
        {isSuper && role !== 'super_admin' && (
          <FormField as="select" label="Branch" error={errors.branchId} {...register('branchId', { required: 'Choose a branch' })}><option value="">Select…</option>{branches.data?.items.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</FormField>
        )}
        {!user && <FormField label="Temporary password" type="password" autoComplete="new-password" className="sm:col-span-2" error={errors.password} {...register('password', pwRules)} />}
        {user && !self && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="accent-[#E50914]" {...register('active')} />Account is active</label>}
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{user ? 'Save changes' : 'Create user'}</button></div>
    </form>
  );
}

function PasswordForm({ user, onDone }) {
  const { register, handleSubmit, formState: { errors } } = useForm();
  const { busy, run } = useAction();
  const [link, setLink] = useState('');
  return (
    <div className="space-y-5">
      <form onSubmit={handleSubmit((d) => run(async () => { await api.post(`/users/${user._id}/set-password`, { password: d.password }); onDone(); }, 'Password updated – user must log in again'))} className="space-y-3" noValidate>
        <FormField label="Set a new password" type="password" autoComplete="new-password" error={errors.password} {...register('password', pwRules)} />
        <button className="btn-primary" disabled={busy}>Set password</button>
      </form>
      <div className="border-t border-line pt-4">
        <p className="mb-2 text-sm text-muted">Or generate a one-time reset link (valid 1 hour) to share with the user.</p>
        <button className="btn-ghost" disabled={busy} onClick={() => run(async () => setLink((await api.post(`/users/${user._id}/reset-link`)).data.link))}><Link2 size={15} />Generate link</button>
        {link && <input readOnly className="input mt-2 text-xs" value={link} onFocus={(e) => e.target.select()} aria-label="Reset link" />}
      </div>
    </div>
  );
}

export default function Users() {
  const { can } = useAuth();
  const list = useList('/users', { limit: 20, sort: 'name' });
  const [q, setQ] = useSearch(list);
  const [modal, setModal] = useState(null);
  const close = () => setModal(null);
  const done = () => { close(); list.reload(); };
  const writable = can('user:write');
  const columns = [
    { key: 'name', label: 'User', sortable: true, render: (u) => <div><p className="font-medium">{u.name}</p><p className="text-xs text-muted">{u.email}</p></div> },
    { key: 'role', label: 'Role', sortable: true, render: (u) => <Badge tone={u.role === 'super_admin' ? 'violet' : u.role === 'branch_admin' ? 'blue' : 'grey'}>{ROLE_LABEL[u.role]}</Badge> },
    { key: 'branch', label: 'Branch', hideOnMobile: true, render: (u) => u.branchId?.name || <span className="text-muted">All branches</span> },
    { key: 'lastLoginAt', label: 'Last login', sortable: true, hideOnMobile: true, render: (u) => (u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'Never') },
    { key: 'active', label: 'Status', render: (u) => <StatusBadge status={u.active ? 'active' : 'inactive'} /> },
    ...(writable ? [{ key: 'a', label: '', render: (u) => <div className="flex gap-1"><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'edit', user: u })}><Pencil size={13} />Edit</button><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'pw', user: u })}><KeyRound size={13} />Password</button></div> }] : []),
  ];
  return (
    <>
      <PageHeader title="Users & Roles" subtitle="Permissions are enforced on the server for every request." actions={writable && <button className="btn-primary" onClick={() => setModal({ type: 'create' })}><Plus size={16} />New user</button>} />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search name or email" className="lg:w-72" />
        <Select value={list.params.role} onChange={(v) => list.setParam('role', v || undefined)} placeholder="All roles" options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} />
      </FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={list.setSort} pagination={list.pagination} onPage={(p) => list.setParam('page', p)} empty={{ title: 'No users found' }} />
      <Modal open={modal?.type === 'create'} onClose={close} title="New user"><UserForm onDone={done} /></Modal>
      <Modal open={modal?.type === 'edit'} onClose={close} title="Edit user">{modal?.type === 'edit' && <UserForm user={modal.user} onDone={done} />}</Modal>
      <Modal open={modal?.type === 'pw'} onClose={close} title={`Password · ${modal?.user?.name || ''}`}>{modal?.type === 'pw' && <PasswordForm user={modal.user} onDone={done} />}</Modal>
    </>
  );
}
