import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Plus, Pencil, Settings2, Image as ImageIcon } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { Badge, DataTable, FormField, Modal, PageHeader, Spinner, StatusBadge } from '../components/ui.jsx';
import BranchSettingsForm from '../components/BranchSettingsForm.jsx';
import { clean } from '../lib/format.js';

function BranchForm({ branch, onDone, isSuper }) {
  const editing = !!branch;
  const { register, handleSubmit, formState: { errors } } = useForm({ defaultValues: branch ? { name: branch.name, city: branch.city, slug: branch.slug, contactNumber: branch.contactNumber, address: branch.address, active: branch.active } : { active: true } });
  const { busy, run } = useAction();
  const [logo, setLogo] = useState(null);
  const submit = (d) => run(async () => {
    let saved;
    if (editing) {
      const body = isSuper ? { name: d.name, city: d.city, slug: d.slug, contactNumber: d.contactNumber, address: d.address, active: d.active } : { contactNumber: d.contactNumber, address: d.address };
      saved = (await api.patch(`/branches/${branch._id}`, body)).data;
    } else {
      saved = (await api.post('/branches', clean({ name: d.name, city: d.city, code: d.code, slug: d.slug, contactNumber: d.contactNumber, address: d.address, admin: d.adminEmail ? { name: d.adminName, email: d.adminEmail, password: d.adminPassword } : undefined }))).data;
    }
    if (logo) { const fd = new FormData(); fd.append('file', logo); await api.post(`/branches/${saved._id}/logo`, fd); }
    onDone();
  }, editing ? 'Branch updated' : 'Branch created');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Branch name" className="sm:col-span-2" disabled={editing && !isSuper} error={errors.name} {...register('name', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField label="City" disabled={editing && !isSuper} error={errors.city} {...register('city', { required: 'Required' })} />
        {!editing && <FormField label="Code" hint="2–5 letters, used in booking IDs (e.g. NSK)" error={errors.code} {...register('code', { required: 'Required', pattern: { value: /^[A-Za-z]{2,5}$/, message: '2–5 letters' } })} />}
        {editing && <FormField label="Public link name" hint="Part of the public registration URL" disabled={!isSuper} error={errors.slug} {...register('slug', { pattern: { value: /^[a-z0-9-]{2,60}$/, message: 'Lowercase letters, numbers, dashes' } })} />}
        {!editing && <FormField label="Public link name (optional)" hint="Auto-generated from the name if empty" error={errors.slug} {...register('slug', { pattern: { value: /^[a-z0-9-]{2,60}$/, message: 'Lowercase letters, numbers, dashes' } })} />}
        <FormField label="Contact number" {...register('contactNumber')} />
        <FormField label="Address" {...register('address')} />
        <div className="sm:col-span-2"><label className="label flex items-center gap-1"><ImageIcon size={12} />Branch logo (optional)</label><input type="file" accept="image/png,image/jpeg,image/webp" className="input" onChange={(e) => setLogo(e.target.files[0])} /></div>
        {editing && isSuper && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="accent-[#E50914]" {...register('active')} />Branch is active (inactive branches cannot log in or take registrations)</label>}
      </div>
      {!editing && (
        <fieldset className="rounded-lg border border-line p-3">
          <legend className="px-1 text-xs uppercase tracking-wide text-muted">Branch admin (optional)</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Name" {...register('adminName')} />
            <FormField label="Email" type="email" {...register('adminEmail')} />
            <FormField label="Password" type="password" autoComplete="new-password" error={errors.adminPassword} {...register('adminPassword', { validate: (v, f) => !f.adminEmail || (v && v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v)) || '8+ chars, letters & numbers' })} />
          </div>
        </fieldset>
      )}
      <div className="flex justify-end gap-2"><button type="submit" className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{editing ? 'Save changes' : 'Create branch'}</button></div>
    </form>
  );
}

export default function Branches() {
  const { isSuper, reload: reloadMe } = useAuth();
  const { data, loading, error, reload } = useFetch('/branches', undefined, {});
  const status = useFetch('/notifications/status');
  const [modal, setModal] = useState(null); // {type:'edit'|'create'|'settings', branch}
  const close = () => setModal(null);
  const done = () => { close(); reload(); reloadMe(); };

  const columns = [
    { key: 'name', label: 'Branch', render: (b) => <div className="flex items-center gap-3">{b.logo ? <img src={b.logo} alt="" className="size-9 rounded-md bg-panel object-contain" /> : <div className="grid size-9 place-items-center rounded-md bg-brand/15 font-display text-xs text-brand">{b.code}</div>}<div><p className="font-medium">{b.name}</p><p className="text-xs text-muted">{b.city} · code {b.code}</p></div></div> },
    { key: 'contact', label: 'Contact', hideOnMobile: true, render: (b) => b.contactNumber || '—' },
    { key: 'admins', label: 'Branch admin', hideOnMobile: true, render: (b) => b.admins.length ? b.admins.map((a) => a.name).join(', ') : <span className="text-muted">None</span> },
    { key: 'link', label: 'Public link', hideOnMobile: true, render: (b) => <code className="text-xs text-muted">/register/{b.slug}/…</code> },
    { key: 'mode', label: 'Confirmation', hideOnMobile: true, render: (b) => <Badge tone="blue">{b.settings.confirmationMode.replace(/_/g, ' ')}</Badge> },
    { key: 'active', label: 'Status', render: (b) => <StatusBadge status={b.active ? 'active' : 'inactive'} /> },
    { key: 'a', label: '', render: (b) => <div className="flex gap-1"><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'edit', branch: b })}><Pencil size={13} />Edit</button><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'settings', branch: b })}><Settings2 size={13} />Rules</button></div> },
  ];
  return (
    <>
      <PageHeader title="Branches" subtitle="Each branch has its own members, bookings, payments and expenses."
        actions={isSuper && <button className="btn-primary" onClick={() => setModal({ type: 'create' })}><Plus size={16} />New branch</button>} />
      <DataTable columns={columns} rows={data?.items || []} loading={loading} error={error} onRetry={reload} empty={{ title: 'No branches yet', hint: 'Create your first branch to get started.' }} />
      <Modal open={modal?.type === 'create'} onClose={close} title="New branch" wide><BranchForm onDone={done} isSuper={isSuper} /></Modal>
      <Modal open={modal?.type === 'edit'} onClose={close} title={`Edit ${modal?.branch?.name || ''}`} wide>{modal?.type === 'edit' && <BranchForm branch={modal.branch} onDone={done} isSuper={isSuper} />}</Modal>
      <Modal open={modal?.type === 'settings'} onClose={close} title={`Rules · ${modal?.branch?.name || ''}`}>{modal?.type === 'settings' && <BranchSettingsForm branch={modal.branch} onSaved={done} whatsappReady={status.data?.whatsappConfigured} />}</Modal>
    </>
  );
}
