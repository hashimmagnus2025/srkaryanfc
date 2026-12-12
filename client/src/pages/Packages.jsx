import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { Badge, ConfirmDialog, EmptyState, ErrorState, FormField, Modal, PageHeader, PageLoader, Select, Spinner } from '../components/ui.jsx';
import { ITEM_TYPES, inr, label } from '../lib/format.js';

function PackageForm({ pkg, eventId, onDone }) {
  const { register, handleSubmit, control, formState: { errors } } = useForm({
    defaultValues: pkg ? { name: pkg.name, price: pkg.price, description: pkg.description, active: pkg.active, sortOrder: pkg.sortOrder, inclusions: pkg.inclusions.map((i) => ({ label: i.label, itemType: i.itemType || '' })) }
      : { active: true, sortOrder: 0, price: '', inclusions: [{ label: 'Movie ticket', itemType: 'ticket' }] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'inclusions' });
  const { busy, run } = useAction();
  const submit = (d) => run(async () => {
    const body = { name: d.name, price: Number(d.price), description: d.description, active: d.active, sortOrder: Number(d.sortOrder || 0), inclusions: d.inclusions.filter((i) => i.label.trim()).map((i) => ({ label: i.label.trim(), itemType: i.itemType || null })) };
    if (pkg) await api.patch(`/packages/${pkg._id}`, body); else await api.post('/packages', { ...body, eventId });
    onDone();
  }, pkg ? 'Package updated' : 'Package created');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Package name" className="sm:col-span-2" error={errors.name} {...register('name', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField label="Price (₹)" type="number" step="0.01" min="0" error={errors.price} {...register('price', { required: 'Required', min: { value: 0, message: 'Cannot be negative' } })} />
        <FormField label="Short description" className="sm:col-span-3" {...register('description')} />
      </div>
      <div>
        <p className="label">What is included</p>
        <p className="mb-2 text-xs text-muted">Link an inclusion to a stock item type so it can be tracked and handed out from Inventory. Leave “Not tracked” for things like cake celebrations. A package with a T-shirt inclusion asks the member for a size.</p>
        <div className="space-y-2">
          {fields.map((f, i) => (
            <div key={f.id} className="flex gap-2">
              <input className="input flex-1" placeholder="e.g. Wristband" aria-label="Inclusion" {...register(`inclusions.${i}.label`)} />
              <select className="input !w-40" aria-label="Tracked item" {...register(`inclusions.${i}.itemType`)}><option value="">Not tracked</option>{ITEM_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
              <button type="button" className="btn-ghost btn-sm" onClick={() => remove(i)} aria-label="Remove inclusion"><X size={14} /></button>
            </div>
          ))}
        </div>
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => append({ label: '', itemType: '' })}><Plus size={14} />Add inclusion</button>
      </div>
      <div className="flex items-center justify-between gap-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#E50914]" {...register('active')} />Available for booking</label>
        <button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{pkg ? 'Save package' : 'Create package'}</button>
      </div>
    </form>
  );
}

export default function Packages() {
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const eventId = sp.get('eventId') || '';
  useEffect(() => { if (!eventId && events.data?.items.length) setSp({ eventId: events.data.items[0]._id }, { replace: true }); }, [eventId, events.data, setSp]);
  const pk = useFetch('/packages', { eventId }, { enabled: !!eventId });
  const [modal, setModal] = useState(null);
  const { busy, run } = useAction();
  const w = can('package:write');
  const close = () => setModal(null);
  const done = () => { close(); pk.reload(); };
  const ev = events.data?.items.find((e) => e._id === eventId);

  if (events.error) return <ErrorState message={events.error} onRetry={events.reload} />;
  return (
    <>
      <PageHeader title="Packages" subtitle="Prices and inclusions are fully configurable per event. Changing a price does not alter existing bookings."
        actions={<>
          <Select value={eventId} onChange={(v) => setSp({ eventId: v })} options={(events.data?.items || []).map((e) => ({ value: e._id, label: e.title + (e.branch ? ` · ${e.branch.name}` : '') }))} aria-label="Event" />
          {w && eventId && <button className="btn-primary" onClick={() => setModal({ type: 'form' })}><Plus size={16} />New package</button>}
        </>} />
      {events.loading ? <PageLoader /> : !events.data?.items.length ? <div className="card"><EmptyState title="Create an event first" hint="Packages belong to an event." /></div>
        : pk.error ? <ErrorState message={pk.error} onRetry={pk.reload} />
        : pk.loading && !pk.data ? <PageLoader />
        : !pk.data?.items.length ? <div className="card"><EmptyState title="No packages for this event" hint="Add packages such as a VIP combo or fan combo." /></div> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pk.data.items.map((p) => (
            <article key={p._id} className={`card card-hover relative overflow-hidden p-5 ${p.active ? '' : 'opacity-60'}`}>
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand to-brand-dark" />
              <div className="flex items-start justify-between gap-2"><h3 className="h-display text-xl font-semibold">{p.name}</h3>{!p.active && <Badge>Inactive</Badge>}</div>
              <p className="mt-2 font-display text-4xl font-bold text-brand">{inr(p.price)}</p>
              {p.description && <p className="mt-1 text-sm text-muted">{p.description}</p>}
              <ul className="mt-4 space-y-1.5 text-sm">{p.inclusions.map((i, k) => <li key={k} className="flex items-center gap-2"><Check size={15} className="shrink-0 text-emerald-400" />{i.label}{i.itemType && <span className="text-[10px] uppercase text-muted">· {i.itemType}</span>}</li>)}{!p.hasTshirt && <li className="flex items-center gap-2 text-muted"><X size={15} />No T-shirt</li>}</ul>
              <p className="mt-4 text-xs text-muted">{p.bookings} active booking{p.bookings === 1 ? '' : 's'}</p>
              {w && <div className="mt-3 flex gap-2"><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'form', pkg: p })}><Pencil size={13} />Edit</button><button className="btn-danger btn-sm" onClick={() => setModal({ type: 'delete', pkg: p })}><Trash2 size={13} /></button></div>}
            </article>
          ))}
        </div>
      )}
      <Modal open={modal?.type === 'form'} onClose={close} title={modal?.pkg ? 'Edit package' : `New package${ev ? ` · ${ev.title}` : ''}`} wide>{modal?.type === 'form' && <PackageForm pkg={modal.pkg} eventId={eventId} onDone={done} />}</Modal>
      <ConfirmDialog open={modal?.type === 'delete'} danger busy={busy} title="Delete package?" confirmLabel="Delete" onClose={close}
        message={`Delete “${modal?.pkg?.name}”? Packages that already have bookings can't be deleted – untick “Available for booking” instead.`}
        onConfirm={async () => { if (await run(() => api.delete(`/packages/${modal.pkg._id}`), 'Package deleted')) done(); }} />
    </>
  );
}
