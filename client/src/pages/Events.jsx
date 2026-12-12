import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Copy, ExternalLink, Pencil, Plus, Trash2, Package as PackageIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { useToast } from '../context/Toast.jsx';
import { ConfirmDialog, DataTable, FilterBar, FormField, Modal, PageHeader, SearchInput, Select, Spinner, StatusBadge } from '../components/ui.jsx';
import { clean, fmtDateTime, label, publicUrl, toInputDateTime } from '../lib/format.js';

const STATUSES = ['draft', 'open', 'closed', 'completed', 'cancelled'];
const iso = (v) => (v ? new Date(v).toISOString() : undefined);

function EventForm({ event, onDone }) {
  const { isSuper, branchId: selected } = useAuth();
  const branches = useFetch('/branches', undefined, { enabled: isSuper });
  const events = useFetch('/events', { limit: 100 }, { enabled: !event });
  const editing = !!event;
  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    defaultValues: event ? { title: event.title, slug: event.slug, eventType: event.eventType, date: toInputDateTime(event.date), venue: event.venue, description: event.description, bookingStart: toInputDateTime(event.bookingStart), bookingEnd: toInputDateTime(event.bookingEnd), totalSlots: event.totalSlots, status: event.status }
      : { eventType: 'fdfs', status: 'draft', totalSlots: 0, branchId: selected || '' },
  });
  const { busy, run } = useAction();
  const [poster, setPoster] = useState(null);
  const watchBranch = watch('branchId');
  const submit = (d) => run(async () => {
    const body = { title: d.title, eventType: d.eventType, date: iso(d.date), venue: d.venue, description: d.description, bookingStart: iso(d.bookingStart) ?? null, bookingEnd: iso(d.bookingEnd) ?? null, totalSlots: Number(d.totalSlots || 0), status: d.status };
    let saved;
    if (editing) { saved = (await api.patch(`/events/${event._id}`, { ...body, ...(d.slug ? { slug: d.slug } : {}) })).data; }
    else saved = (await api.post('/events', clean({ ...body, bookingStart: body.bookingStart || undefined, bookingEnd: body.bookingEnd || undefined, branchId: isSuper ? d.branchId : undefined, clonePackagesFrom: d.clonePackagesFrom }))).data;
    if (poster) { const fd = new FormData(); fd.append('file', poster); await api.post(`/events/${saved._id}/poster`, fd); }
    onDone();
  }, editing ? 'Event updated' : 'Event created');
  const cloneable = (events.data?.items || []).filter((e) => !isSuper || e.branchId === watchBranch);
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {isSuper && !editing && <FormField as="select" label="Branch" className="sm:col-span-2" error={errors.branchId} {...register('branchId', { required: 'Choose a branch' })}><option value="">Select…</option>{branches.data?.items.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</FormField>}
        <FormField label="Event title" className="sm:col-span-2" error={errors.title} {...register('title', { required: 'Required', minLength: { value: 3, message: 'Too short' } })} />
        <FormField as="select" label="Type" {...register('eventType')}><option value="fdfs">Movie FDFS</option><option value="fan_meetup">Fan meetup</option><option value="other">Other activity</option></FormField>
        <FormField as="select" label="Status" hint="Only “Open” events accept public registrations" {...register('status')}>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</FormField>
        <FormField label="Event date & time" type="datetime-local" error={errors.date} {...register('date', { required: 'Required' })} />
        <FormField label="Venue" error={errors.venue} {...register('venue', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField label="Booking opens" type="datetime-local" {...register('bookingStart')} />
        <FormField label="Booking closes" type="datetime-local" error={errors.bookingEnd} {...register('bookingEnd', { validate: (v, f) => !v || !f.bookingStart || v >= f.bookingStart || 'Must be after opening' })} />
        <FormField label="Available slots" type="number" min="0" hint="0 = unlimited" error={errors.totalSlots} {...register('totalSlots', { min: 0 })} />
        {editing && <FormField label="Public link name" hint="Changing this changes the registration URL" error={errors.slug} {...register('slug', { pattern: { value: /^[a-z0-9-]{2,60}$/, message: 'Lowercase letters, numbers, dashes' } })} />}
        <FormField as="textarea" label="Description" className="sm:col-span-2" {...register('description')} />
        <div className="sm:col-span-2"><label className="label">Event poster (JPG/PNG/WebP, max 5 MB)</label><input type="file" accept="image/png,image/jpeg,image/webp" className="input" onChange={(e) => setPoster(e.target.files[0])} /></div>
        {!editing && <FormField as="select" label="Copy packages from (optional)" className="sm:col-span-2" {...register('clonePackagesFrom')}><option value="">Start without packages</option>{cloneable.map((e) => <option key={e._id} value={e._id}>{e.title} · {e.branch?.name}</option>)}</FormField>}
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{editing ? 'Save changes' : 'Create event'}</button></div>
    </form>
  );
}

export default function Events() {
  const { can, isSuper } = useAuth();
  const toast = useToast();
  const list = useList('/events', { limit: 20, sort: '-date' });
  const [q, setQ] = useSearch(list);
  const [modal, setModal] = useState(null);
  const { busy, run } = useAction();
  const close = () => setModal(null);
  const done = () => { close(); list.reload(); };
  const w = can('event:write');
  const copy = async (e) => { await navigator.clipboard?.writeText(publicUrl(e.branch.slug, e.slug)); toast.success('Registration link copied'); };

  const columns = [
    { key: 'title', label: 'Event', sortable: true, render: (e) => <div className="flex items-center gap-3">{e.poster ? <img src={e.poster} alt="" className="h-12 w-9 rounded object-cover" /> : <div className="grid h-12 w-9 place-items-center rounded bg-panel text-[10px] text-muted">No poster</div>}<div><p className="font-medium">{e.title}</p><p className="text-xs text-muted">{label(e.eventType)}{isSuper ? ` · ${e.branch?.name}` : ''}</p></div></div> },
    { key: 'date', label: 'Date', sortable: true, render: (e) => fmtDateTime(e.date) },
    { key: 'venue', label: 'Venue', hideOnMobile: true },
    { key: 'slots', label: 'Bookings', render: (e) => <span className="tabular-nums">{e.bookedCount}{e.totalSlots > 0 ? ` / ${e.totalSlots}` : ' · ∞'}</span> },
    { key: 'status', label: 'Status', sortable: true, render: (e) => <StatusBadge status={e.status} /> },
    { key: 'a', label: '', render: (e) => (
      <div className="flex flex-wrap gap-1">
        <button className="btn-ghost btn-sm" title="Copy public registration link" onClick={() => copy(e)}><Copy size={13} /></button>
        <a className="btn-ghost btn-sm" title="Open public page" href={publicUrl(e.branch.slug, e.slug)} target="_blank" rel="noreferrer"><ExternalLink size={13} /></a>
        <Link className="btn-ghost btn-sm" title="Packages" to={`/packages?eventId=${e._id}`}><PackageIcon size={13} /></Link>
        {w && <button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'edit', event: e })}><Pencil size={13} />Edit</button>}
        {w && <button className="btn-danger btn-sm" aria-label="Delete event" onClick={() => setModal({ type: 'delete', event: e })}><Trash2 size={13} /></button>}
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Events" subtitle="Movie FDFS shows, fan meetups and other fan-club activities." actions={w && <button className="btn-primary" onClick={() => setModal({ type: 'create' })}><Plus size={16} />New event</button>} />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search events" className="lg:w-72" />
        <Select value={list.params.status} onChange={(v) => list.setParam('status', v || undefined)} placeholder="All statuses" options={STATUSES} />
      </FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={list.setSort} pagination={list.pagination} onPage={(p) => list.setParam('page', p)} empty={{ title: 'No events yet', hint: 'Create an event to start taking registrations.' }} />
      <Modal open={modal?.type === 'create'} onClose={close} title="New event" wide><EventForm onDone={done} /></Modal>
      <Modal open={modal?.type === 'edit'} onClose={close} title="Edit event" wide>{modal?.type === 'edit' && <EventForm event={modal.event} onDone={done} />}</Modal>
      <ConfirmDialog open={modal?.type === 'delete'} danger busy={busy} title="Delete event?" confirmLabel="Delete" onClose={close}
        message={`“${modal?.event?.title}” and its packages will be removed. Events that already have bookings, expenses or stock cannot be deleted – mark them Cancelled/Completed instead.`}
        onConfirm={async () => { if (await run(() => api.delete(`/events/${modal.event._id}`), 'Event deleted')) done(); }} />
    </>
  );
}
