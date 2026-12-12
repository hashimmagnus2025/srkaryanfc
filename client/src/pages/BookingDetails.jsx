import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Ban, BellRing, CheckCircle2, Pencil, Plus, RotateCcw, Undo2, PackageCheck } from 'lucide-react';
import api, { errMsg } from '../lib/api.js';
import { useFetch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { useToast } from '../context/Toast.jsx';
import PaymentForm from '../components/PaymentForm.jsx';
import { Badge, ConfirmDialog, DL, ErrorState, FormField, Modal, PageHeader, PageLoader, Section, Spinner, StatCard, StatusBadge } from '../components/ui.jsx';
import { TSHIRT_SIZES, fmtDate, fmtDateTime, inr, label } from '../lib/format.js';

function EditForm({ booking, pkgs, hasPaid, onDone }) {
  const cur = pkgs.find((p) => p._id === booking.packageId);
  const { register, handleSubmit, watch, formState: { errors } } = useForm({ defaultValues: { fullName: booking.fullName, mobile: booking.mobile, whatsapp: booking.whatsapp, tshirtSize: booking.tshirtSize, packageId: booking.packageId, paymentReference: booking.paymentReference, adminNotes: booking.adminNotes } });
  const { busy, run } = useAction();
  const sel = pkgs.find((p) => p._id === watch('packageId')) || cur;
  const submit = (d) => run(async () => { await api.patch(`/bookings/${booking._id}`, { fullName: d.fullName, mobile: d.mobile, whatsapp: d.whatsapp, packageId: d.packageId, tshirtSize: sel?.hasTshirt ? d.tshirtSize : '', paymentReference: d.paymentReference, adminNotes: d.adminNotes }); onDone(); }, 'Booking updated');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Full name" error={errors.fullName} {...register('fullName', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        <FormField label="Mobile" error={errors.mobile} {...register('mobile', { required: 'Required', pattern: { value: /^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Invalid mobile number' } })} />
        <FormField label="WhatsApp" error={errors.whatsapp} {...register('whatsapp', { pattern: { value: /^$|^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Invalid number' } })} />
        <FormField as="select" label="Package" disabled={hasPaid} hint={hasPaid ? 'Locked once a payment is recorded' : undefined} {...register('packageId')}>{pkgs.filter((p) => p.active || p._id === booking.packageId).map((p) => <option key={p._id} value={p._id}>{p.name} – {inr(p.price)}</option>)}</FormField>
        {sel?.hasTshirt && <FormField as="select" label="T-shirt size" error={errors.tshirtSize} {...register('tshirtSize', { required: 'Choose a size' })}><option value="">Select…</option>{TSHIRT_SIZES.map((s) => <option key={s}>{s}</option>)}</FormField>}
        <FormField label="Payment reference (claimed)" {...register('paymentReference')} />
        <FormField as="textarea" label="Admin notes" className="sm:col-span-2" {...register('adminNotes')} />
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}Save changes</button></div>
    </form>
  );
}

export default function BookingDetails() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useFetch(`/bookings/${id}`);
  const pkgs = useFetch('/packages', { eventId: data?.booking?.eventId }, { enabled: !!data });
  const [modal, setModal] = useState(null);
  const { busy, run } = useAction();
  const [reason, setReason] = useState('');
  const close = () => setModal(null);
  const done = () => { close(); reload(); };

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const { booking: b, event, branch, member, payments, entitlements } = data;
  const cancelled = b.status === 'cancelled';
  const wb = can('booking:write'), wp = can('payment:write'), wi = can('inventory:write');

  const changeStatus = async (status, extra = {}) => {
    try {
      const r = await api.post(`/bookings/${b._id}/status`, { status, ...extra });
      r.data.warnings?.forEach((w) => toast.error(w));
      toast.success(`Booking ${status}`); done();
    } catch (e) {
      if (e.response?.data?.details?.needsOverride && window.confirm(`${e.response.data.message}\n\nConfirm anyway? This will be recorded in the audit log.`)) return changeStatus(status, { ...extra, override: true });
      toast.error(errMsg(e));
    }
  };
  const doDistribute = (itemType, revert) => run(async () => { await api.post(revert ? '/inventory/distribute/revert' : '/inventory/distribute', { bookingId: b._id, itemType }); reload(); }, revert ? 'Distribution reverted' : 'Marked as distributed');
  const voidPay = (p) => setModal({ type: 'void', payment: p });

  return (
    <>
      <PageHeader back={{ to: '/bookings', label: 'Bookings' }} title={b.bookingCode} subtitle={`${b.fullName} · booked ${fmtDateTime(b.bookingDate)} · ${b.source === 'public' ? 'public form' : 'manual entry'}`}
        actions={<>
          <StatusBadge status={b.status} /><StatusBadge status={b.paymentStatus} />
          {wb && !cancelled && <button className="btn-ghost" onClick={() => setModal({ type: 'edit' })}><Pencil size={15} />Edit</button>}
          {wb && b.status === 'pending' && <button className="btn-primary" onClick={() => changeStatus('confirmed')}><CheckCircle2 size={15} />Confirm</button>}
          {wb && b.status === 'confirmed' && <button className="btn-ghost" onClick={() => changeStatus('pending')}><Undo2 size={15} />Mark pending</button>}
          {wb && cancelled && <button className="btn-primary" onClick={() => changeStatus('pending')}><RotateCcw size={15} />Reactivate</button>}
          {wb && !cancelled && <button className="btn-danger" onClick={() => setModal({ type: 'cancel' })}><Ban size={15} />Cancel</button>}
        </>} />

      {b.status === 'pending' && <p className="mb-4 rounded-lg border border-amber-800/60 bg-amber-950/30 px-4 py-2.5 text-sm text-amber-200">Not confirmed yet. Confirmation process for this branch: <strong>{label(branch.settings.confirmationMode)}</strong>.</p>}
      {cancelled && <p className="mb-4 rounded-lg border border-red-900 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">Cancelled {fmtDate(b.cancelledAt)}{b.cancelReason ? ` – ${b.cancelReason}` : ''}. {b.netPaid > 0 && `${inr(b.netPaid)} is still recorded as paid – refund it from the payments section if needed.`}</p>}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard title="Package amount" value={inr(b.totalAmount)} sub={b.packageName} />
        <StatCard title="Net paid" value={inr(b.netPaid)} tone="good" sub={b.refundedTotal ? `${inr(b.refundedTotal)} refunded` : undefined} />
        <StatCard title="Outstanding" value={inr(b.outstanding)} tone={b.outstanding > 0 ? 'bad' : 'default'} />
        <StatCard title="T-shirt size" value={b.tshirtSize || '—'} sub={event.title} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Section title="Payments" actions={wp && !cancelled && <button className="btn-primary btn-sm" onClick={() => setModal({ type: 'pay' })}><Plus size={14} />Record payment</button>}>
            {payments === null ? <p className="text-sm text-muted">Payment history is visible to finance roles only.</p> : !payments.length ? <p className="py-4 text-center text-sm text-muted">No payments recorded yet.</p> : (
              <div className="overflow-x-auto"><table className="w-full min-w-max text-sm"><thead><tr><th className="th">Date</th><th className="th">Type</th><th className="th text-right">Amount</th><th className="th">Method</th><th className="th">Reference</th><th className="th">By</th><th className="th" /></tr></thead>
                <tbody className="divide-y divide-line">{payments.map((p) => (
                  <tr key={p._id} className={p.voided ? 'opacity-50' : ''}>
                    <td className="td">{fmtDate(p.paymentDate)}</td><td className="td">{p.type === 'refund' ? <Badge tone="violet">Refund</Badge> : 'Payment'}{p.voided && <Badge tone="red">Voided</Badge>}</td>
                    <td className={`td text-right font-semibold tabular-nums ${p.type === 'refund' ? 'text-red-400' : 'text-emerald-400'}`}>{p.type === 'refund' ? '−' : ''}{inr(p.amount)}</td>
                    <td className="td">{label(p.method)}</td><td className="td text-muted">{p.transactionRef || '—'}</td><td className="td text-muted">{p.receivedByName}</td>
                    <td className="td">{wp && !p.voided && <button className="text-xs text-red-400 hover:underline" onClick={() => voidPay(p)}>Void</button>}</td>
                  </tr>))}</tbody></table></div>
            )}
          </Section>

          <Section title="Items & distribution">
            {!entitlements.length ? <p className="text-sm text-muted">This package has no tracked items.</p> : (
              <ul className="divide-y divide-line">{entitlements.map((e) => {
                const d = b.distributions.find((x) => x.itemType === e.itemType);
                return (
                  <li key={e.itemType} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div><p className="font-medium">{e.label}{e.itemType === 'tshirt' && b.tshirtSize ? ` (${b.tshirtSize})` : ''}</p><p className="text-xs text-muted">{d ? `Handed over ${fmtDateTime(d.at)}` : 'Not yet handed over'}</p></div>
                    {d ? <div className="flex items-center gap-2"><Badge tone="green">Distributed</Badge>{wi && <button className="text-xs text-muted hover:text-white hover:underline" onClick={() => doDistribute(e.itemType, true)}>Undo</button>}</div>
                      : wi && <button className="btn-ghost btn-sm" disabled={busy || b.status !== 'confirmed'} title={b.status !== 'confirmed' ? 'Booking must be confirmed' : ''} onClick={() => doDistribute(e.itemType)}><PackageCheck size={14} />Mark distributed</button>}
                  </li>);
              })}</ul>)}
          </Section>
        </div>

        <div className="space-y-4">
          <Section title="Member"><DL items={[['Name', b.fullName], ['Mobile', b.mobile], ['WhatsApp', b.whatsapp || 'Same as mobile'], ['Member since', fmtDate(member?.createdAt)]]} /></Section>
          <Section title="Event"><DL items={[['Event', event.title], ['Date', fmtDateTime(event.date)], ['Venue', event.venue], ['Branch', branch.name]]} /></Section>
          <Section title="Notes"><DL items={[['Payment reference (claimed)', b.paymentReference], ['Admin notes', b.adminNotes]]} />
            {wp && b.outstanding > 0 && !cancelled && <button className="btn-ghost btn-sm mt-4" onClick={() => run(async () => toast.success((await api.post(`/bookings/${b._id}/remind`)).data.message))}><BellRing size={14} />Send payment reminder</button>}
          </Section>
        </div>
      </div>

      <Modal open={modal?.type === 'edit'} onClose={close} title="Edit booking" wide>{modal?.type === 'edit' && <EditForm booking={b} pkgs={pkgs.data?.items || []} hasPaid={b.paidTotal > 0} onDone={done} />}</Modal>
      <Modal open={modal?.type === 'pay'} onClose={close} title="Record payment">{modal?.type === 'pay' && <PaymentForm booking={b} onDone={done} />}</Modal>
      <ConfirmDialog open={modal?.type === 'cancel'} danger busy={busy} title="Cancel this booking?" confirmLabel="Cancel booking" onClose={close} message="The slot is released. Any payment already received stays on record until you refund it."
        onConfirm={async () => { await changeStatus('cancelled', { reason }); }}>
        <FormField label="Reason (optional)" className="mt-3" value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
      <ConfirmDialog open={modal?.type === 'void'} danger busy={busy} title="Void this payment?" confirmLabel="Void payment" onClose={close} message={`Void ${modal?.payment ? inr(modal.payment.amount) : ''}? It stays visible in the ledger but no longer counts.`}
        onConfirm={async () => { if (reason.trim().length < 3) return toast.error('Please enter a reason'); if (await run(() => api.post(`/payments/${modal.payment._id}/void`, { reason }), 'Payment voided')) { setReason(''); done(); } }}>
        <FormField label="Reason" className="mt-3" value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
    </>
  );
}
