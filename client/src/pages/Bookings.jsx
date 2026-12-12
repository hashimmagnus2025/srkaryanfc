import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Plus } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import ExportMenu from '../components/ExportMenu.jsx';
import { DataTable, FilterBar, FormField, Modal, PageHeader, SearchInput, Select, Spinner, StatusBadge } from '../components/ui.jsx';
import { PAYMENT_METHODS, TSHIRT_SIZES, fmtDate, inr, label, toInputDate } from '../lib/format.js';

const mobileRule = { required: 'Required', pattern: { value: /^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Enter a valid 10-digit mobile number' } };

function BookingForm({ onDone }) {
  const { can } = useAuth();
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm({ defaultValues: { bookingDate: toInputDate(new Date()), recordPayment: false, method: 'cash' } });
  const eventId = watch('eventId'), packageId = watch('packageId'), withPay = watch('recordPayment'), method = watch('method');
  const pk = useFetch('/packages', { eventId, active: 'true' }, { enabled: !!eventId });
  const pkg = pk.data?.items.find((p) => p._id === packageId);
  const { busy, run } = useAction();
  const nav = useNavigate();
  useEffect(() => { setValue('packageId', ''); }, [eventId, setValue]);
  useEffect(() => { if (pkg && withPay) setValue('amount', pkg.price); }, [pkg, withPay, setValue]);
  const submit = (d) => run(async () => {
    const body = { eventId: d.eventId, packageId: d.packageId, fullName: d.fullName, mobile: d.mobile, whatsapp: d.whatsapp || undefined, tshirtSize: pkg?.hasTshirt ? d.tshirtSize : undefined, bookingDate: d.bookingDate ? new Date(d.bookingDate + 'T12:00:00').toISOString() : undefined, paymentReference: d.paymentReference, adminNotes: d.adminNotes, allowDuplicate: !!d.allowDuplicate };
    if (d.recordPayment) body.initialPayment = { amount: Number(d.amount), method: d.method, transactionRef: d.transactionRef || '' };
    const r = await api.post('/bookings', body);
    if (r.data.paymentError) throw new Error(`Booking created, but the payment failed: ${r.data.paymentError}`);
    onDone(r.data.booking);
    nav(`/bookings/${r.data.booking._id}`);
  }, 'Booking created');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField as="select" label="Event" error={errors.eventId} {...register('eventId', { required: 'Choose an event' })}><option value="">Select…</option>{events.data?.items.filter((e) => !['cancelled', 'completed'].includes(e.status)).map((e) => <option key={e._id} value={e._id}>{e.title}{e.branch ? ` · ${e.branch.name}` : ''}</option>)}</FormField>
        <FormField as="select" label="Package" disabled={!eventId} error={errors.packageId} {...register('packageId', { required: 'Choose a package' })}><option value="">{pk.loading ? 'Loading…' : 'Select…'}</option>{pk.data?.items.map((p) => <option key={p._id} value={p._id}>{p.name} – {inr(p.price)}</option>)}</FormField>
        <FormField label="Full name" error={errors.fullName} {...register('fullName', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField label="Mobile" error={errors.mobile} {...register('mobile', mobileRule)} />
        <FormField label="WhatsApp (optional)" error={errors.whatsapp} {...register('whatsapp', { pattern: { value: /^$|^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Invalid number' } })} />
        {pkg?.hasTshirt ? <FormField as="select" label="T-shirt size" error={errors.tshirtSize} {...register('tshirtSize', { required: 'Choose a size' })}><option value="">Select…</option>{TSHIRT_SIZES.map((s) => <option key={s}>{s}</option>)}</FormField> : <div />}
        <FormField label="Booking date" type="date" {...register('bookingDate')} />
        <FormField label="Payment reference (claimed by member)" {...register('paymentReference')} />
        <FormField as="textarea" label="Admin notes" className="sm:col-span-2" {...register('adminNotes')} />
      </div>
      {can('payment:write') && (
        <div className="rounded-lg border border-line p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="accent-[#E50914]" {...register('recordPayment')} />Record a payment received now</label>
          {withPay && (
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <FormField label="Amount received (₹)" type="number" step="0.01" error={errors.amount} {...register('amount', { required: 'Enter the actual amount', min: { value: 0.01, message: '> 0' } })} />
              <FormField as="select" label="Method" {...register('method')}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</FormField>
              <FormField label={method === 'upi' ? 'UPI reference *' : 'Reference'} error={errors.transactionRef} {...register('transactionRef', { required: method === 'upi' ? 'Required for UPI' : false })} />
            </div>)}
        </div>
      )}
      <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" className="accent-[#E50914]" {...register('allowDuplicate')} />Allow even if this mobile number is already registered for the event</label>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}Create booking</button></div>
    </form>
  );
}

export default function Bookings() {
  const { can, isSuper } = useAuth();
  const nav = useNavigate();
  const list = useList('/bookings', { limit: 20, sort: '-createdAt' });
  const [q, setQ] = useSearch(list);
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const pk = useFetch('/packages', { eventId: list.params.eventId }, { enabled: !!list.params.eventId });
  const [open, setOpen] = useState(false);
  const p = list.params;
  const columns = [
    { key: 'bookingCode', label: 'Booking', sortable: true, render: (b) => <div><p className="font-medium">{b.bookingCode}</p><p className="text-xs text-muted">{fmtDate(b.bookingDate)}</p></div> },
    { key: 'fullName', label: 'Member', sortable: true, render: (b) => <div><p className="font-medium">{b.fullName}</p><p className="text-xs text-muted">{b.mobile}</p></div> },
    { key: 'event', label: 'Event', hideOnMobile: true, render: (b) => <div><p className="max-w-[12rem] truncate">{b.event?.title}</p>{isSuper && <p className="text-xs text-muted">{b.branch?.name}</p>}</div> },
    { key: 'packageName', label: 'Package', hideOnMobile: true, render: (b) => <div>{b.packageName}{b.tshirtSize && <span className="ml-1 rounded bg-panel px-1.5 py-0.5 text-[10px] text-muted">{b.tshirtSize}</span>}</div> },
    { key: 'totalAmount', label: 'Amount', sortable: true, render: (b) => <div className="tabular-nums"><p>{inr(b.totalAmount)}</p>{b.outstanding > 0 && <p className="text-xs text-amber-300">Due {inr(b.outstanding)}</p>}</div> },
    { key: 'status', label: 'Status', sortable: true, render: (b) => <StatusBadge status={b.status} /> },
    { key: 'paymentStatus', label: 'Payment', sortable: true, render: (b) => <StatusBadge status={b.paymentStatus} /> },
  ];
  return (
    <>
      <PageHeader title="Bookings" subtitle="Registrations from the public link and manual entries."
        actions={<>{<ExportMenu url="/reports/registrations" params={{ ...p, branchId: undefined }} />}{can('booking:write') && <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} />New booking</button>}</>} />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Name, mobile, booking ID…" className="lg:w-72" />
        <Select value={p.eventId} onChange={(v) => list.setMany({ eventId: v || undefined, packageId: undefined })} placeholder="All events" options={(events.data?.items || []).map((e) => ({ value: e._id, label: e.title + (isSuper && e.branch ? ` · ${e.branch.name}` : '') }))} />
        {p.eventId && <Select value={p.packageId} onChange={(v) => list.setParam('packageId', v || undefined)} placeholder="All packages" options={(pk.data?.items || []).map((x) => ({ value: x._id, label: x.name }))} />}
        <Select value={p.status} onChange={(v) => list.setParam('status', v || undefined)} placeholder="Any status" options={['pending', 'confirmed', 'cancelled']} />
        <Select value={p.paymentStatus} onChange={(v) => list.setParam('paymentStatus', v || undefined)} placeholder="Any payment" options={['pending', 'partial', 'paid', 'refunded']} />
        <Select value={p.tshirtSize} onChange={(v) => list.setParam('tshirtSize', v || undefined)} placeholder="Any size" options={TSHIRT_SIZES} />
        <input type="date" className="input lg:w-auto" aria-label="From date" value={p.from || ''} onChange={(e) => list.setParam('from', e.target.value || undefined)} />
        <input type="date" className="input lg:w-auto" aria-label="To date" value={p.to || ''} onChange={(e) => list.setParam('to', e.target.value || undefined)} />
      </FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={p.sort} onSort={list.setSort} pagination={list.pagination} onPage={(n) => list.setParam('page', n)}
        onRowClick={(b) => nav(`/bookings/${b._id}`)} empty={{ title: 'No bookings found', hint: 'Share your event’s public registration link or add a booking manually.' }} />
      <Modal open={open} onClose={() => setOpen(false)} title="New booking" wide><BookingForm onDone={() => { setOpen(false); list.reload(); }} /></Modal>
    </>
  );
}
