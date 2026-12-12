import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { PackageCheck, PackagePlus, Plus, Trash2, Truck, Undo2 } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch, useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import { Badge, ConfirmDialog, DataTable, EmptyState, FilterBar, FormField, Modal, PageHeader, SearchInput, Select, Spinner, Tabs } from '../components/ui.jsx';
import { ITEM_TYPES, TSHIRT_SIZES, fmtDateTime, inr, label } from '../lib/format.js';

const DIST_TONE = { not_received: 'grey', not_distributed: 'blue', partially_distributed: 'amber', fully_distributed: 'green' };

function ItemForm({ eventId, events, onDone }) {
  const { register, handleSubmit, watch, formState: { errors } } = useForm({ defaultValues: { itemType: 'wristband', eventId: eventId || '', ordered: 0, received: 0, unitCost: 0 } });
  const type = watch('itemType'), ev = events.find((e) => e._id === watch('eventId'));
  const vendors = useFetch('/vendors', { limit: 100, branchId: ev?.branchId }, { enabled: !!ev });
  const { busy, run } = useAction();
  const submit = (d) => run(async () => { await api.post('/inventory', { eventId: d.eventId, itemType: d.itemType, name: d.name, size: type === 'tshirt' ? d.size : '', vendorId: d.vendorId || undefined, unitCost: Number(d.unitCost), ordered: Number(d.ordered), received: Number(d.received), notes: d.notes }); onDone(); }, 'Item added');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField as="select" label="Event" error={errors.eventId} {...register('eventId', { required: 'Choose an event' })}><option value="">Select…</option>{events.map((e) => <option key={e._id} value={e._id}>{e.title}</option>)}</FormField>
        <FormField as="select" label="Item type" {...register('itemType')}>{ITEM_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</FormField>
        <FormField label="Item name" error={errors.name} {...register('name', { required: 'Required', minLength: { value: 2, message: 'Too short' } })} />
        {type === 'tshirt' && <FormField as="select" label="Size" error={errors.size} {...register('size', { required: 'Choose a size' })}><option value="">Select…</option>{TSHIRT_SIZES.map((s) => <option key={s}>{s}</option>)}</FormField>}
        <FormField as="select" label="Vendor" {...register('vendorId')} disabled={!ev}><option value="">None</option>{vendors.data?.items.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}</FormField>
        <FormField label="Unit cost (₹)" type="number" step="0.01" min="0" {...register('unitCost')} />
        <FormField label="Ordered quantity" type="number" min="0" {...register('ordered', { min: 0 })} />
        <FormField label="Already received" type="number" min="0" error={errors.received} {...register('received', { min: 0, validate: (v, f) => Number(v) <= Number(f.ordered) || 'Cannot exceed ordered' })} />
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}Add item</button></div>
    </form>
  );
}

function TshirtSetForm({ eventId, events, onDone }) {
  const { register, handleSubmit, watch, formState: { errors } } = useForm({ defaultValues: { eventId: eventId || '', name: 'KING FDFS T-shirt', unitCost: 0, ordered: { S: 0, M: 0, L: 0, XL: 0, XXL: 0 } } });
  const ev = events.find((e) => e._id === watch('eventId'));
  const vendors = useFetch('/vendors', { limit: 100, branchId: ev?.branchId }, { enabled: !!ev });
  const { busy, run } = useAction();
  const submit = (d) => run(async () => { await api.post('/inventory/tshirt-set', { eventId: d.eventId, name: d.name, vendorId: d.vendorId || undefined, unitCost: Number(d.unitCost), ordered: Object.fromEntries(TSHIRT_SIZES.map((s) => [s, Number(d.ordered[s] || 0)])) }); onDone(); }, 'T-shirt sizes created');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField as="select" label="Event" error={errors.eventId} {...register('eventId', { required: 'Choose an event' })}><option value="">Select…</option>{events.map((e) => <option key={e._id} value={e._id}>{e.title}</option>)}</FormField>
        <FormField label="T-shirt name" error={errors.name} {...register('name', { required: 'Required' })} />
        <FormField as="select" label="Vendor" {...register('vendorId')} disabled={!ev}><option value="">None</option>{vendors.data?.items.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}</FormField>
        <FormField label="Unit cost (₹)" type="number" step="0.01" min="0" {...register('unitCost')} />
      </div>
      <div><p className="label">Quantity ordered per size</p><div className="grid grid-cols-5 gap-2">{TSHIRT_SIZES.map((s) => <div key={s}><span className="mb-1 block text-center text-xs text-muted">{s}</span><input type="number" min="0" className="input text-center" aria-label={`Size ${s}`} {...register(`ordered.${s}`)} /></div>)}</div></div>
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}Create all sizes</button></div>
    </form>
  );
}

function StockForm({ item, onDone }) {
  const { register, handleSubmit, formState: { errors } } = useForm({ defaultValues: { action: 'receive', quantity: Math.max(1, item.ordered - item.received) } });
  const { busy, run } = useAction();
  const submit = (d) => run(async () => { await api.post(`/inventory/${item._id}/stock`, { action: d.action, quantity: Number(d.quantity), note: d.note }); onDone(); }, 'Stock updated');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <p className="text-sm text-muted">Ordered <b className="text-white">{item.ordered}</b> · Received <b className="text-white">{item.received}</b> · Distributed <b className="text-white">{item.distributed}</b> · Remaining <b className="text-white">{item.remaining}</b></p>
      <FormField as="select" label="Action" {...register('action')}>
        <option value="receive">Receive stock from vendor</option><option value="order">Order more</option>
        <option value="adjust_received">Correct received count (+/−)</option><option value="adjust_ordered">Correct ordered count (+/−)</option>
      </FormField>
      <FormField label="Quantity" type="number" error={errors.quantity} hint="Use a negative number only for corrections" {...register('quantity', { required: 'Required', validate: (v) => Number(v) !== 0 || 'Cannot be zero' })} />
      <FormField label="Note" {...register('note')} />
      <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}Update stock</button></div>
    </form>
  );
}

function StockTab({ eventId, events }) {
  const { can } = useAuth();
  const list = useList('/inventory', { limit: 100, eventId: eventId || undefined });
  useEffect(() => { list.setParam('eventId', eventId || undefined); }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [modal, setModal] = useState(null);
  const { busy, run } = useAction();
  const w = can('inventory:write');
  const close = () => setModal(null); const done = () => { close(); list.reload(); };
  const columns = [
    { key: 'name', label: 'Item', render: (i) => <div><p className="font-medium">{i.name}{i.size && <Badge tone="blue">{i.size}</Badge>}</p><p className="text-xs text-muted">{label(i.itemType)} · {i.event?.title}</p></div> },
    { key: 'vendor', label: 'Vendor', hideOnMobile: true, render: (i) => i.vendor?.name || '—' },
    { key: 'ordered', label: 'Ordered', render: (i) => i.ordered },
    { key: 'received', label: 'Received', render: (i) => <span>{i.received}{i.pendingReceipt > 0 && <span className="ml-1 text-xs text-amber-300">(+{i.pendingReceipt} due)</span>}</span> },
    { key: 'distributed', label: 'Distributed', render: (i) => i.distributed },
    { key: 'remaining', label: 'Remaining', render: (i) => <span className={`font-semibold ${i.remaining === 0 && i.received > 0 ? 'text-amber-300' : ''}`}>{i.remaining}</span> },
    { key: 'cost', label: 'Cost', hideOnMobile: true, render: (i) => <span className="tabular-nums">{inr(i.totalCost)}<span className="block text-xs text-muted">@ {inr(i.unitCost)}</span></span> },
    { key: 'status', label: 'Distribution', render: (i) => <Badge tone={DIST_TONE[i.distributionStatus]}>{label(i.distributionStatus)}</Badge> },
    ...(w ? [{ key: 'a', label: '', render: (i) => <div className="flex gap-1"><button className="btn-ghost btn-sm" onClick={() => setModal({ type: 'stock', item: i })}><Truck size={13} />Stock</button>{i.distributed === 0 && <button className="btn-danger btn-sm" aria-label="Delete item" onClick={() => setModal({ type: 'delete', item: i })}><Trash2 size={13} /></button>}</div> }] : []),
  ];
  return (
    <>
      {w && <div className="mb-4 flex flex-wrap gap-2"><button className="btn-primary" onClick={() => setModal({ type: 'item' })}><Plus size={16} />Add item</button><button className="btn-ghost" onClick={() => setModal({ type: 'set' })}><PackagePlus size={16} />Add T-shirt sizes (S–XXL)</button></div>}
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} pagination={list.pagination} onPage={(n) => list.setParam('page', n)} empty={{ title: 'No inventory yet', hint: 'Track T-shirts, wristbands, tickets and banners for each event.' }} />
      <Modal open={modal?.type === 'item'} onClose={close} title="Add inventory item"><ItemForm eventId={eventId} events={events} onDone={done} /></Modal>
      <Modal open={modal?.type === 'set'} onClose={close} title="Add T-shirt sizes"><TshirtSetForm eventId={eventId} events={events} onDone={done} /></Modal>
      <Modal open={modal?.type === 'stock'} onClose={close} title={`Stock · ${modal?.item?.name || ''} ${modal?.item?.size || ''}`}>{modal?.type === 'stock' && <StockForm item={modal.item} onDone={done} />}</Modal>
      <ConfirmDialog open={modal?.type === 'delete'} danger busy={busy} title="Delete item?" confirmLabel="Delete" onClose={close} message={`Delete ${modal?.item?.name} ${modal?.item?.size || ''}?`}
        onConfirm={async () => { if (await run(() => api.delete(`/inventory/${modal.item._id}`), 'Item deleted')) done(); }} />
    </>
  );
}

function DistributionTab({ eventId }) {
  const { can } = useAuth();
  const list = useList('/inventory/distribution/list', { limit: 20, eventId }, { enabled: !!eventId });
  const [q, setQ] = useSearch(list);
  useEffect(() => { list.setParam('eventId', eventId); }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps
  const { busy, run } = useAction();
  const w = can('inventory:write');
  const act = (b, itemType, revert) => run(async () => { await api.post(revert ? '/inventory/distribute/revert' : '/inventory/distribute', { bookingId: b._id, itemType }); list.reload(); }, revert ? 'Reverted' : 'Marked as distributed');
  if (!eventId) return <div className="card"><EmptyState title="Choose an event" hint="Pick an event above to hand out items to confirmed members." /></div>;
  const columns = [
    { key: 'fullName', label: 'Member', render: (b) => <div><p className="font-medium">{b.fullName}</p><p className="text-xs text-muted">{b.bookingCode} · {b.mobile}</p></div> },
    { key: 'packageName', label: 'Package', hideOnMobile: true, render: (b) => <span>{b.packageName}{b.tshirtSize && <Badge tone="blue">{b.tshirtSize}</Badge>}</span> },
    { key: 'items', label: 'Items', render: (b) => <div className="flex flex-wrap gap-1.5">{b.items.map((i) => (
      <span key={i.itemType} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${i.distributed ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-line text-zinc-300'}`}>
        {i.label}
        {w && (i.distributed ? <button title="Undo" disabled={busy} onClick={() => act(b, i.itemType, true)}><Undo2 size={12} /></button> : <button title="Mark distributed" disabled={busy} className="text-brand hover:text-white" onClick={() => act(b, i.itemType)}><PackageCheck size={13} /></button>)}
      </span>))}</div> },
    { key: 'complete', label: 'Status', render: (b) => b.complete ? <Badge tone="green">Complete</Badge> : <Badge tone="amber">Pending</Badge> },
  ];
  return (
    <>
      <FilterBar><SearchInput value={q} onChange={setQ} placeholder="Name, mobile or booking ID" className="lg:w-80" /></FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} pagination={list.pagination} onPage={(n) => list.setParam('page', n)} empty={{ title: 'No confirmed bookings', hint: 'Only confirmed bookings can receive items.' }} />
    </>
  );
}

function DemandTab({ eventId }) {
  const { data, loading, error, reload } = useFetch('/inventory/tshirt-demand', { eventId }, { enabled: !!eventId });
  if (!eventId) return <div className="card"><EmptyState title="Choose an event" /></div>;
  return (
    <DataTable loading={loading} error={error} onRetry={reload} rows={(data?.items || []).map((r) => ({ ...r, _id: r.size }))}
      columns={[{ key: 'size', label: 'Size', render: (r) => <Badge tone="blue">{r.size}</Badge> }, { key: 'booked', label: 'Booked (active)' }, { key: 'confirmed', label: 'Confirmed' }, { key: 'ordered', label: 'Ordered' }, { key: 'received', label: 'Received' }, { key: 'distributed', label: 'Distributed' },
        { key: 'gap', label: 'Shortfall', render: (r) => { const gap = r.booked - r.ordered; return gap > 0 ? <span className="font-semibold text-red-400">Order {gap} more</span> : <span className="text-emerald-400">Covered</span>; } }]}
      empty={{ title: 'No T-shirt bookings yet' }} />
  );
}

export default function Inventory() {
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const [eventId, setEventId] = useState('');
  const [tab, setTab] = useState('stock');
  useEffect(() => { if (!eventId && events.data?.items.length) setEventId(events.data.items[0]._id); }, [events.data, eventId]);
  return (
    <>
      <PageHeader title="Inventory & Distribution" subtitle="Track stock from order to hand-over. T-shirts are tracked per size."
        actions={<Select value={eventId} onChange={setEventId} options={(events.data?.items || []).map((e) => ({ value: e._id, label: e.title + (e.branch ? ` · ${e.branch.name}` : '') }))} aria-label="Event" />} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'Stock' }, { value: 'dist', label: 'Distribution to members' }, { value: 'demand', label: 'T-shirt demand' }]} />
      {tab === 'stock' && <StockTab eventId={eventId} events={events.data?.items || []} />}
      {tab === 'dist' && <DistributionTab eventId={eventId} />}
      {tab === 'demand' && <DemandTab eventId={eventId} />}
    </>
  );
}
