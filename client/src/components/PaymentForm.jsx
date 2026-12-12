import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import api from '../lib/api.js';
import { useAction } from '../lib/useAction.js';
import { useDebounced } from '../lib/hooks.js';
import { FormField, SearchInput, Spinner, StatusBadge } from './ui.jsx';
import { PAYMENT_METHODS, inr, label, toInputDate } from '../lib/format.js';

/** Search for a booking to take a payment against */
export function BookingPicker({ onPick }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (dq.length < 2) { setRows([]); return; }
    let live = true; setLoading(true);
    api.get('/bookings', { params: { search: dq, limit: 8 } }).then((r) => live && setRows(r.data.items.filter((b) => b.status !== 'cancelled'))).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [dq]);
  return (
    <div className="space-y-2">
      <SearchInput value={q} onChange={setQ} placeholder="Find booking by name, mobile or booking ID" />
      {loading && <Spinner />}
      <ul className="divide-y divide-line rounded-lg border border-line">
        {dq.length >= 2 && !loading && rows.length === 0 && <li className="p-3 text-center text-sm text-muted">No open bookings match</li>}
        {rows.map((b) => (
          <li key={b._id}><button className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-white/5" onClick={() => onPick(b)}>
            <span className="min-w-0"><span className="block truncate text-sm font-medium">{b.fullName}</span><span className="block text-xs text-muted">{b.bookingCode} · {b.packageName}</span></span>
            <span className="shrink-0 text-right text-xs"><StatusBadge status={b.paymentStatus} /><span className="mt-1 block text-muted">Due {inr(b.outstanding)}</span></span>
          </button></li>
        ))}
      </ul>
    </div>
  );
}

export default function PaymentForm({ booking, onDone }) {
  const net = booking.paidTotal - booking.refundedTotal;
  const due = Math.max(0, booking.totalAmount - net);
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm({ defaultValues: { type: 'payment', amount: due || '', method: 'upi', paymentDate: toInputDate(new Date()) } });
  const { busy, run } = useAction();
  const type = watch('type'), method = watch('method');
  useEffect(() => { setValue('amount', type === 'refund' ? net || '' : due || ''); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = (d) => run(async () => {
    const r = await api.post('/payments', { bookingId: booking._id, type: d.type, amount: Number(d.amount), method: d.method, transactionRef: d.transactionRef, notes: d.notes, paymentDate: d.paymentDate ? new Date(d.paymentDate + 'T12:00:00').toISOString() : undefined });
    onDone(r.data);
  }, type === 'refund' ? 'Refund recorded' : 'Payment recorded');
  const max = type === 'refund' ? net : due;
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="rounded-lg border border-line bg-panel p-3 text-sm">
        <div className="flex items-center justify-between"><span className="font-medium">{booking.fullName}</span><span className="text-xs text-muted">{booking.bookingCode}</span></div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs"><div><p className="text-muted">Package</p><p className="font-semibold">{inr(booking.totalAmount)}</p></div><div><p className="text-muted">Paid</p><p className="font-semibold text-emerald-400">{inr(net)}</p></div><div><p className="text-muted">Outstanding</p><p className="font-semibold text-amber-300">{inr(due)}</p></div></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" value="payment" className="accent-[#E50914]" {...register('type')} />Payment received</label>
          {net > 0 && <label className="flex items-center gap-2"><input type="radio" value="refund" className="accent-[#E50914]" {...register('type')} />Refund</label>}
        </div>
        <FormField label={type === 'refund' ? 'Amount refunded (₹)' : 'Amount received (₹)'} type="number" step="0.01" hint={`Up to ${inr(max)}`} error={errors.amount}
          {...register('amount', { required: 'Enter the actual amount', min: { value: 0.01, message: 'Must be greater than zero' }, max: { value: max, message: `Cannot exceed ${inr(max)}` } })} />
        <FormField as="select" label="Method" {...register('method')}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</FormField>
        <FormField label={method === 'upi' && type === 'payment' ? 'UPI transaction reference *' : 'Transaction reference'} error={errors.transactionRef} {...register('transactionRef', { required: method === 'upi' && type === 'payment' ? 'UPI payments need a reference' : false })} />
        <FormField label="Payment date" type="date" {...register('paymentDate')} />
        <FormField label="Notes" className="sm:col-span-2" {...register('notes')} />
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy || max <= 0}>{busy && <Spinner className="!text-white" />}{type === 'refund' ? 'Record refund' : 'Record payment'}</button></div>
    </form>
  );
}
