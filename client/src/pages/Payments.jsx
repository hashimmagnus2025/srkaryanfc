import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, Plus } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { useToast } from '../context/Toast.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import PaymentForm, { BookingPicker } from '../components/PaymentForm.jsx';
import { Badge, ConfirmDialog, DataTable, FilterBar, FormField, Modal, PageHeader, SearchInput, Select, StatCard, StatusBadge } from '../components/ui.jsx';
import { PAYMENT_METHODS, fmtDate, inr, label } from '../lib/format.js';

export default function Payments() {
  const { can, isSuper } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const list = useList('/payments', { limit: 20, sort: '-paymentDate' });
  const [q, setQ] = useSearch(list);
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const [modal, setModal] = useState(null);
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();
  const p = list.params;
  const t = list.data?.totals;
  const close = () => setModal(null);
  const done = () => { close(); list.reload(); };

  const columns = [
    { key: 'paymentDate', label: 'Date', sortable: true, render: (x) => fmtDate(x.paymentDate) },
    { key: 'bookingCode', label: 'Booking', sortable: true, render: (x) => <button className="text-left hover:text-brand" onClick={() => x.bookingId && nav(`/bookings/${x.bookingId}`)}><p className="font-medium">{x.bookingCode}</p><p className="text-xs text-muted">{x.memberName}</p></button> },
    { key: 'event', label: 'Event', hideOnMobile: true, render: (x) => <div><p className="max-w-[11rem] truncate">{x.event?.title}</p>{isSuper && <p className="text-xs text-muted">{x.branch?.name}</p>}</div> },
    { key: 'packageAmount', label: 'Package', hideOnMobile: true, render: (x) => inr(x.packageAmount) },
    { key: 'amount', label: 'Amount', sortable: true, render: (x) => <span className={`font-semibold tabular-nums ${x.type === 'refund' ? 'text-red-400' : 'text-emerald-400'} ${x.voided ? 'line-through opacity-50' : ''}`}>{x.type === 'refund' ? '−' : ''}{inr(x.amount)}</span> },
    { key: 'remainingAfter', label: 'Remaining', hideOnMobile: true, render: (x) => inr(x.remainingAfter) },
    { key: 'method', label: 'Method', render: (x) => <div><p>{label(x.method)}</p>{x.transactionRef && <p className="text-xs text-muted">{x.transactionRef}</p>}</div> },
    { key: 'status', label: 'Status', render: (x) => x.voided ? <Badge tone="red">Voided</Badge> : x.type === 'refund' ? <Badge tone="violet">Refund</Badge> : <StatusBadge status={x.status} /> },
    { key: 'receivedBy', label: 'Received by', hideOnMobile: true, render: (x) => x.receivedBy?.name || '—' },
    ...(can('payment:write') ? [{ key: 'a', label: '', render: (x) => !x.voided && <button className="text-xs text-red-400 hover:underline" onClick={() => { setReason(''); setModal({ type: 'void', payment: x }); }}>Void</button> }] : []),
  ];
  return (
    <>
      <PageHeader title="Payments" subtitle="Every transaction is recorded. Booking payment status is derived from these records only."
        actions={<>
          <ExportMenu url="/reports/payment-collection" params={{ ...p, branchId: undefined }} />
          {can('notification:send') && <button className="btn-ghost" onClick={() => setModal({ type: 'remind' })}><BellRing size={15} />Reminders</button>}
          {can('payment:write') && <button className="btn-primary" onClick={() => setModal({ type: 'pick' })}><Plus size={16} />Record payment</button>}
        </>} />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard title="Received" value={inr(t?.received)} tone="good" /><StatCard title="Refunded" value={inr(t?.refunded)} /><StatCard title="Net collected" value={inr(t?.net)} />
      </div>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Booking ID, member, reference" className="lg:w-72" />
        <Select value={p.eventId} onChange={(v) => list.setParam('eventId', v || undefined)} placeholder="All events" options={(events.data?.items || []).map((e) => ({ value: e._id, label: e.title }))} />
        <Select value={p.method} onChange={(v) => list.setParam('method', v || undefined)} placeholder="Any method" options={PAYMENT_METHODS} />
        <Select value={p.type} onChange={(v) => list.setParam('type', v || undefined)} placeholder="Payments & refunds" options={[{ value: 'payment', label: 'Payments' }, { value: 'refund', label: 'Refunds' }]} />
        <input type="date" className="input lg:w-auto" aria-label="From date" value={p.from || ''} onChange={(e) => list.setParam('from', e.target.value || undefined)} />
        <input type="date" className="input lg:w-auto" aria-label="To date" value={p.to || ''} onChange={(e) => list.setParam('to', e.target.value || undefined)} />
        <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" className="accent-[#E50914]" checked={p.includeVoided === 'true'} onChange={(e) => list.setParam('includeVoided', e.target.checked ? 'true' : undefined)} />Show voided</label>
      </FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={p.sort} onSort={list.setSort} pagination={list.pagination} onPage={(n) => list.setParam('page', n)} empty={{ title: 'No payments recorded', hint: 'Record a payment from a booking or with the button above.' }} />

      <Modal open={modal?.type === 'pick'} onClose={close} title="Record payment">
        {modal?.booking ? <PaymentForm booking={modal.booking} onDone={done} /> : <BookingPicker onPick={(b) => setModal({ type: 'pick', booking: b })} />}
      </Modal>
      <Modal open={modal?.type === 'remind'} onClose={close} title="Send payment reminders">
        <p className="mb-3 text-sm text-muted">Sends a “payment pending” message to every member with an outstanding balance for the chosen event (via WhatsApp if enabled for the branch, otherwise just logged).</p>
        <Select className="w-full" value={modal?.eventId} onChange={(v) => setModal({ ...modal, eventId: v })} placeholder="Choose event" options={(events.data?.items || []).map((e) => ({ value: e._id, label: e.title }))} />
        <div className="mt-4 flex justify-end"><button className="btn-primary" disabled={busy || !modal?.eventId} onClick={() => run(async () => { toast.success((await api.post('/payments/remind-pending', { eventId: modal.eventId })).data.message); close(); })}>Send reminders</button></div>
      </Modal>
      <ConfirmDialog open={modal?.type === 'void'} danger busy={busy} title="Void this transaction?" confirmLabel="Void" onClose={close} message={`Void ${modal?.payment ? inr(modal.payment.amount) : ''} for ${modal?.payment?.bookingCode}? It stays in the ledger but no longer counts.`}
        onConfirm={async () => { if (reason.trim().length < 3) return toast.error('Please enter a reason'); if (await run(() => api.post(`/payments/${modal.payment._id}/void`, { reason }), 'Payment voided')) done(); }}>
        <FormField label="Reason" className="mt-3" value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
    </>
  );
}
